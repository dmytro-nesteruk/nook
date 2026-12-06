// Ad and tracker blocking via the Ghostery engine (EasyList, EasyPrivacy, uBlock Origin lists).
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

import { ElectronBlocker } from '@ghostery/adblocker-electron'
import { app, ipcMain, net, webContents } from 'electron'
import type { Session } from 'electron'

const IPC_INJECT = '@ghostery/adblocker/inject-cosmetic-filters'
const IPC_MUTATION = '@ghostery/adblocker/is-mutation-observer-enabled'

/** How long the lists are considered fresh before downloading new ones. */
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000
/** How long to wait for the lists on first launch (no cache yet). */
const FIRST_RUN_TIMEOUT_MS = 10_000

const cacheFile = (): string => join(app.getPath('userData'), 'adblock-engine.bin')

let blocker: ElectronBlocker | null = null
/** All sessions that need blocking (including those that appeared before the engine was ready). */
const sessions = new Set<Session>()

/** Downloads fresh lists, builds the engine and saves it to the cache. */
async function download(): Promise<ElectronBlocker | null> {
  try {
    const fresh = await ElectronBlocker.fromPrebuiltAdsAndTracking((url) => net.fetch(url))
    await writeFile(cacheFile(), fresh.serialize())
    return fresh
  } catch (err) {
    console.warn('Failed to load the block lists:', err)
    return null
  }
}

async function isFresh(path: string): Promise<boolean> {
  try {
    return Date.now() - (await stat(path)).mtimeMs < MAX_AGE_MS
  } catch {
    return false
  }
}

// ---------- Exceptions (sites where blocking is disabled) ----------

let allowlist = new Set<string>()

export function setAllowlist(hosts: Iterable<string>): void {
  allowlist = new Set(hosts)
}

/** The exceptions entry covering the address (the host itself or a parent domain), or null. */
export function allowlistEntry(url: string): string | null {
  let host: string
  try {
    host = new URL(url).hostname
  } catch {
    return null
  }
  for (let h = host; h;) {
    if (allowlist.has(h)) return h
    const dot = h.indexOf('.')
    if (dot < 0) return null
    h = h.slice(dot + 1)
  }
  return null
}

/**
 * The address of the page the request belongs to. We take the tab's address, not the referrer:
 * this way requests from iframes and requests without a referrer are also tied to the right site.
 */
export function pageUrl(details: { url: string; resourceType?: string; webContentsId?: number }): string {
  if (details.resourceType === 'mainFrame') return details.url
  const wc = details.webContentsId === undefined ? undefined : webContents.fromId(details.webContentsId)
  return wc && !wc.isDestroyed() ? wc.getURL() : ''
}

// ---------- Counter ----------

let blockedListener: (webContentsId: number, url: string) => void = () => {}

/** Called for every blocked (or stub-replaced) request. */
export function onBlocked(listener: (webContentsId: number, url: string) => void): void {
  blockedListener = listener
}

// ---------- Network pipeline stages (called by privacy.ts) ----------
//
// Electron allows only one onBeforeRequest/onHeadersReceived handler per session, so
// privacy.ts owns them and calls the blocking stages from here. Ghostery itself registers
// nothing: we don't call enableBlockingInSession(), since it would overwrite our handlers.

type BeforeRequestDetails = Parameters<ElectronBlocker['onBeforeRequest']>[0]
type BeforeRequestCallback = Parameters<ElectronBlocker['onBeforeRequest']>[1]
type HeadersDetails = Parameters<ElectronBlocker['onHeadersReceived']>[0]
type HeadersCallback = Parameters<ElectronBlocker['onHeadersReceived']>[1]

/** Network filters: blocks ads and trackers or replaces them with a stub, counts what was blocked. */
export function filterRequest(details: BeforeRequestDetails, callback: BeforeRequestCallback): void {
  const b = blocker
  if (!b || allowlistEntry(pageUrl(details))) return callback({})
  b.onBeforeRequest(details, (response) => {
    if ((response.cancel || response.redirectURL) && details.webContentsId !== undefined) {
      blockedListener(details.webContentsId, details.url)
    }
    callback(response)
  })
}

/** Response headers: Ghostery adds CSP rules from the lists to pages and frames. */
export function filterHeaders(details: HeadersDetails, callback: HeadersCallback): void {
  const b = blocker
  if (!b || allowlistEntry(pageUrl(details))) return callback({})
  b.onHeadersReceived(details, callback)
}

// ---------- Cosmetic filters (hide ad blocks on the page) ----------

/** Ghostery's preload script: asks the main process for the page's CSS and injects it. */
const COSMETIC_PRELOAD = require.resolve('@ghostery/adblocker-electron-preload')
const cosmeticSessions = new WeakSet<Session>()
let ipcReady = false

function attach(ses: Session): void {
  const b = blocker
  if (!b || cosmeticSessions.has(ses)) return
  cosmeticSessions.add(ses)
  ses.registerPreloadScript({ type: 'frame', filePath: COSMETIC_PRELOAD })
  // IPC handlers are shared by all sessions, so we register them once.
  if (ipcReady) return
  ipcReady = true
  ipcMain.handle(IPC_INJECT, (event, url: string, msg) => {
    if (!blocker || allowlistEntry(event.sender.getURL())) return
    return blocker.onInjectCosmeticFilters(event, url, msg)
  })
  ipcMain.handle(IPC_MUTATION, (event) => blocker?.onIsMutationObserverEnabled(event) ?? false)
}

function setBlocker(b: ElectronBlocker): void {
  blocker = b
  for (const ses of sessions) attach(ses)
}

/**
 * Prepares the engine for browser startup. If there is a cache, uses it right away (protection from the first second),
 * and refreshes a stale cache in the background: the new lists take effect from the next launch.
 */
export async function initAdblock(): Promise<void> {
  const path = cacheFile()
  const cached = await readFile(path)
    .then((buf) => ElectronBlocker.deserialize(buf))
    .catch(() => null)

  if (cached) {
    setBlocker(cached)
    if (!(await isFresh(path))) void download()
    return
  }

  // First launch: wait for the lists, but no longer than the timeout. If they don't make it,
  // the engine attaches to all sessions as soon as it loads.
  const pending = download().then((b) => {
    if (b && !blocker) setBlocker(b)
  })
  await Promise.race([pending, new Promise((r) => setTimeout(r, FIRST_RUN_TIMEOUT_MS))])
}

/** Enables cosmetic filters in a session (now, or as soon as the engine is ready). */
export function enableAdblock(ses: Session): void {
  sessions.add(ses)
  attach(ses)
}
