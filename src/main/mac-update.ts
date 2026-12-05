// Self-update on macOS without Squirrel.Mac. electron-updater hands macOS updates to Squirrel.Mac,
// which refuses any update that isn't signed with the same Apple Developer ID certificate as the
// running app; Nook is only ad-hoc signed (electron-builder.yml, mac.identity). So electron-updater
// only checks for a new version (latest-mac.yml), and the rest happens here:
//
// 1. download the release's .zip (the file latest-mac.yml lists), verifying its SHA-512 from latest-mac.yml;
// 2. unpack it with ditto (keeps the bundle's symlinks, permissions and signature);
// 3. after Nook quits, a small shell script swaps the old Nook.app for the new one and starts it.
//
// Trust is the same as on Windows, where the installer isn't signed either: HTTPS to GitHub plus the checksum.
// A file Nook downloads itself isn't quarantined by macOS, so the new version starts without the
// "unidentified developer" prompt.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  accessSync,
  constants,
  createWriteStream,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

import { app, net } from 'electron'

/** A file from latest-mac.yml: its name in the release and its checksum (base64). */
export interface UpdateFile {
  url: string
  sha512: string
  size?: number
}

/** The bundle of the running app: …/Nook.app (the executable is Nook.app/Contents/MacOS/Nook). */
export function appBundle(): string {
  return resolve(dirname(app.getPath('exe')), '..', '..')
}

/**
 * Whether Nook can replace itself: a real .app bundle in a folder we may write to. Not the case when
 * running from the mounted .dmg or from a folder of another user.
 */
export function canReplaceApp(): boolean {
  const bundle = appBundle()
  if (!bundle.endsWith('.app')) return false
  try {
    accessSync(dirname(bundle), constants.W_OK)
    accessSync(bundle, constants.W_OK)
    return true
  } catch {
    return false
  }
}

/** The release the update comes from: owner and repo from app-update.yml (electron-builder.yml, publish). */
function releaseBase(version: string): string {
  const yml = readFileSync(join(process.resourcesPath, 'app-update.yml'), 'utf8')
  const owner = /^owner:\s*(\S+)/m.exec(yml)?.[1]
  const repo = /^repo:\s*(\S+)/m.exec(yml)?.[1]
  if (!owner || !repo) throw new Error('app-update.yml has no owner/repo')
  return `https://github.com/${owner}/${repo}/releases/download/v${version}/`
}

/** Downloads `url` into `file`, reporting progress (0–100), and returns the SHA-512 in base64. */
async function download(url: string, file: string, onProgress: (percent: number) => void): Promise<string> {
  const res = await net.fetch(url)
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} for ${basename(url)}`)
  const total = Number(res.headers.get('content-length')) || 0
  const hash = createHash('sha512')
  const out = createWriteStream(file)
  let received = 0
  try {
    const reader = res.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      hash.update(value)
      received += value.length
      if (!out.write(value)) await new Promise((r) => out.once('drain', r))
      if (total) onProgress(Math.floor((received / total) * 100))
    }
  } finally {
    await new Promise((r) => out.end(r))
  }
  return hash.digest('base64')
}

const run = (cmd: string, args: string[]): Promise<void> =>
  new Promise((ok, fail) => execFile(cmd, args, (err) => (err ? fail(err) : ok())))

/** The swap script: waits for Nook to quit, replaces the bundle (or puts the old one back) and starts Nook. */
const SWAP_SCRIPT = `#!/bin/sh
pid="$1"; app="$2"; new="$3"; work="$4"
while kill -0 "$pid" 2>/dev/null; do sleep 0.2; done
old="$app.old-$$"
if mv "$app" "$old"; then
  if mv "$new" "$app"; then rm -rf "$old"; else mv "$old" "$app"; fi
fi
xattr -dr com.apple.quarantine "$app" 2>/dev/null
open "$app"
rm -rf "$work"
`

/**
 * Downloads and unpacks version `version`, then quits Nook; the new version starts by itself.
 * Throws if the download fails or the checksum doesn't match (then nothing has been changed).
 */
export async function downloadAndInstall(
  version: string,
  file: UpdateFile,
  onProgress: (percent: number) => void,
): Promise<void> {
  const bundle = appBundle()
  const work = mkdtempSync(join(tmpdir(), 'nook-update-'))
  try {
    const zip = join(work, 'update.zip')
    const sha512 = await download(releaseBase(version) + encodeURIComponent(file.url), zip, onProgress)
    if (sha512 !== file.sha512) throw new Error('checksum mismatch')
    const unpacked = join(work, 'unpacked')
    await run('/usr/bin/ditto', ['-x', '-k', zip, unpacked])
    const newApp = join(unpacked, basename(bundle))
    if (!existsSync(join(newApp, 'Contents', 'MacOS'))) throw new Error(`${basename(bundle)} not found in the update`)
    rmSync(zip)
    const script = join(work, 'swap.sh')
    writeFileSync(script, SWAP_SCRIPT, { mode: 0o755 })
    spawn('/bin/sh', [script, String(process.pid), bundle, newApp, work], { detached: true, stdio: 'ignore' }).unref()
  } catch (err) {
    rmSync(work, { recursive: true, force: true })
    throw err
  }
  // Tabs and spaces are saved when the window closes, just like on a normal exit.
  app.quit()
}
