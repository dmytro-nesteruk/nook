// Signing in to Google. Google refuses sign-in in browsers built on embedded Chromium ("Couldn't sign
// you in. This browser or app may not be secure"), even with a plain Chrome User-Agent. Like other
// Electron browsers (Min, Ferdium), Nook presents itself as Firefox to the sign-in pages only
// (accounts.google.com): Google doesn't check Firefox that way. Every other site, Gmail and the rest
// of Google included, sees the usual User-Agent.

const SIGN_IN_HOSTS = new Set(['accounts.google.com'])

/** URL patterns of the sign-in pages (for registerPreloadScript's excludeMatches). */
export const SIGN_IN_MATCHES = [...SIGN_IN_HOSTS].map((h) => `https://${h}/*`)

export function isGoogleSignIn(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && SIGN_IN_HOSTS.has(u.hostname)
  } catch {
    return false
  }
}

/**
 * A current Firefox version: Firefox 128 came out on 2024-07-09 and a new one every 4 weeks.
 * Counted from the date, so it doesn't get old (an old browser gets refused too); one version back
 * so that it is surely released.
 */
export function firefoxVersion(now = Date.now()): number {
  const weeks4 = Math.floor((now - Date.UTC(2024, 6, 9)) / (28 * 24 * 3600 * 1000))
  return Math.max(128, 128 + weeks4 - 1)
}

export function firefoxUserAgent(platform: NodeJS.Platform = process.platform, now = Date.now()): string {
  const v = `${firefoxVersion(now)}.0`
  const os = platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10.15' : 'Windows NT 10.0; Win64; x64'
  return `Mozilla/5.0 (${os}; rv:${v}) Gecko/20100101 Firefox/${v}`
}

/** Request headers for a sign-in page: Firefox's User-Agent and no Chromium client hints. */
export function signInHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) {
    const key = k.toLowerCase()
    if (key === 'user-agent' || key.startsWith('sec-ch-ua')) continue
    out[k] = v
  }
  out['User-Agent'] = firefoxUserAgent()
  return out
}
