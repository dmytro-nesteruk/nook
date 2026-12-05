// "HTTPS only" mode: a main document at an http:// address is opened via https://.
// If the site doesn't support HTTPS, browser.ts shows a page with a "Continue over HTTP" button.

/** Hosts for which the user agreed to HTTP (until the browser restarts, like in Chrome). */
const httpAllowed = new Set<string>()

/** Addresses we switched from http to https ourselves (to tell "no HTTPS" apart from other errors). */
const upgraded = new Set<string>()
const UPGRADED_MAX = 500

/** Local addresses: home networks almost never have HTTPS, so we leave them alone. */
function isLocal(host: string): boolean {
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.localhost')) return true
  if (host === '[::1]' || /^127\./.test(host)) return true
  // Private IPv4 ranges: 10/8, 192.168/16, 172.16/12, 169.254/16
  return /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
}

/** Returns the https address if the main document should be switched, otherwise null. */
export function httpsUpgrade(details: { url: string; resourceType?: string }): string | null {
  if (details.resourceType !== 'mainFrame' || !details.url.startsWith('http://')) return null
  let u: URL
  try {
    u = new URL(details.url)
  } catch {
    return null
  }
  if (isLocal(u.hostname) || httpAllowed.has(u.hostname)) return null
  u.protocol = 'https:'
  if (u.port === '80') u.port = ''
  const url = u.toString()
  if (upgraded.size >= UPGRADED_MAX) upgraded.clear()
  upgraded.add(url)
  return url
}

/** Whether this is an address we switched from http (and so the original was http). */
export function wasUpgraded(url: string): boolean {
  return upgraded.has(url)
}

export function allowHttp(host: string): void {
  httpAllowed.add(host)
}

/**
 * How long to wait for a response from the site at the switched https address. If the site on port 443
 * just stays silent, Chromium's timeout would only kick in after 20+ seconds; Chrome in
 * "HTTPS-First" mode waits 3 seconds.
 */
export const HTTPS_TIMEOUT_MS = 3000

/** Addresses whose next request must be cancelled immediately (see failFast). */
const failNext = new Set<string>()

/**
 * Marks an address so the next request to it is cancelled immediately. After the timeout, Browser
 * stops loading and opens the address again: this way Chromium shows the error page
 * for that address specifically, rather than leaving the previous page.
 */
export function failNextRequest(url: string): void {
  failNext.add(url)
}

/** onBeforeRequest stage: true if the request should be cancelled (once). */
export function failFast(details: { url: string; resourceType?: string }): boolean {
  if (details.resourceType !== 'mainFrame') return false
  return failNext.delete(details.url)
}
