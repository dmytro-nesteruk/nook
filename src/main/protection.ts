// Tracking protections beyond ad blocking (types.ts, PROTECTIONS): each can be turned off in settings,
// and a site in the shield's exceptions (adblock.ts, the allowlist) has them all off, the way one
// switch turns a site's protection off in Brave. privacy.ts calls the network stages from here.
import { createHmac, randomBytes } from 'node:crypto'

import { Request } from '@ghostery/adblocker-electron'
import { type Session, ipcMain } from 'electron'

import {
  FRAME_PROTECTION,
  type FrameProtection,
  PROTECTIONS_DEFAULT,
  type Protection,
  type Protections,
} from '../shared/types'
import { allowlistEntry } from './adblock'
import { isGoogleSignIn } from './google-signin'

let current: Protections = { ...PROTECTIONS_DEFAULT }

export function setProtections(p: Protections): void {
  current = { ...p }
}

/** Whether a protection works on a page (pageUrl: the tab's address; '' when unknown). */
export function protectionOn(key: Protection, pageUrl: string): boolean {
  return current[key] && !(pageUrl && allowlistEntry(pageUrl))
}

// ---------- Clean links ----------
// Parameters that only tell a site (or an ad network) where a click came from: they are dropped
// from the address before the page is requested. Only these: a page's own parameters stay.

const TRACKING_PARAMS = new Set([
  // Ad clicks: Google, Microsoft, Facebook, Yandex, TikTok, X, LinkedIn…
  'gclid',
  'gclsrc',
  'dclid',
  'gbraid',
  'wbraid',
  'msclkid',
  'fbclid',
  'yclid',
  'ttclid',
  'twclid',
  'li_fat_id',
  'igshid',
  'srsltid',
  // Mailings: Mailchimp, HubSpot, Marketo, Vero, Olytics.
  'mc_cid',
  'mc_eid',
  '_hsenc',
  '_hsmi',
  'mkt_tok',
  'vero_id',
  'vero_conv',
  'oly_anon_id',
  'oly_enc_id',
  // Others: Adobe, Reddit, Twitter's old share source.
  's_cid',
  'rb_clickid',
  'ref_src',
])

/** Parameters tracking only on some sites (elsewhere the same name may mean something). */
const SITE_PARAMS: [RegExp, string[]][] = [
  [/(^|\.)(youtube\.com|youtu\.be)$/, ['si', 'pp', 'feature']],
  [/(^|\.)spotify\.com$/, ['si']],
  [/(^|\.)instagram\.com$/, ['igsh']],
  [/(^|\.)amazon\.[a-z.]+$/, ['ref_', 'pf_rd_r', 'pf_rd_p', 'pd_rd_r', 'pd_rd_w', 'pd_rd_wg', 'content-id']],
]

const isTracking = (name: string, siteParams: string[]): boolean =>
  TRACKING_PARAMS.has(name) || name.startsWith('utm_') || siteParams.includes(name)

/** The address without tracking parameters, or null if there are none. */
export function cleanUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return null
  }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.search) return null
  const siteParams = SITE_PARAMS.filter(([re]) => re.test(u.hostname)).flatMap(([, names]) => names)
  const names = [...new Set(u.searchParams.keys())]
  const drop = names.filter((n) => isTracking(n.toLowerCase(), siteParams))
  if (!drop.length) return null
  for (const n of drop) u.searchParams.delete(n)
  return u.toString()
}

/** A page (or frame) request: the clean address to go to instead, if the link had tracking in it. */
export function cleanNavigation(details: { url: string; method: string; resourceType?: string }): string | null {
  if (details.method !== 'GET') return null
  if (details.resourceType !== 'mainFrame' && details.resourceType !== 'subFrame') return null
  if (!protectionOn('cleanLinks', details.resourceType === 'mainFrame' ? details.url : '')) return null
  return cleanUrl(details.url)
}

// ---------- Client hints ----------
// Chromium sends the low-entropy hints to every site (brand, "mobile", platform: the same for
// millions). A site may ask for the detailed ones: exact OS and browser versions, CPU architecture,
// device model. Those aren't sent.

const DETAILED_HINTS = new Set([
  'sec-ch-ua-full-version',
  'sec-ch-ua-full-version-list',
  'sec-ch-ua-platform-version',
  'sec-ch-ua-arch',
  'sec-ch-ua-bitness',
  'sec-ch-ua-model',
  'sec-ch-ua-wow64',
  'sec-ch-ua-form-factors',
])

/** Request headers without the detailed client hints (in place). */
export function trimClientHints(headers: Record<string, string>, pageUrl: string): void {
  if (!protectionOn('clientHints', pageUrl)) return
  for (const k of Object.keys(headers)) if (DETAILED_HINTS.has(k.toLowerCase())) delete headers[k]
}

// ---------- Third-party cookies ----------
// A request to another site than the tab's page (another registrable domain: cdn.site.com is the
// same site as www.site.com) neither sends nor sets cookies. That's how counters, like buttons and ads
// recognize you from site to site. Same-site requests and the page itself are untouched. Cookies set by
// a script in another site's frame (document.cookie) are handled in the page (preload/protect.ts).

/** Whether a request goes to another site than the page's. Unknown page (a service worker): no. */
export function isThirdParty(url: string, page: string): boolean {
  if (!page) return false
  // Any type but main_frame: for that one Ghostery takes the page itself as the source. Sites are compared
  // by the public suffix list's ICANN part: a.github.io and b.github.io count as one site.
  return Request.fromRawDetails({ url, sourceUrl: page, type: 'other' }).isThirdParty === true
}

const deleteHeader = (headers: Record<string, unknown>, name: string): boolean => {
  let any = false
  for (const k of Object.keys(headers)) {
    if (k.toLowerCase() !== name) continue
    delete headers[k]
    any = true
  }
  return any
}

/** Request headers: no Cookie to another site (in place). */
export function dropThirdPartyCookie(headers: Record<string, string>, url: string, page: string): void {
  if (protectionOn('thirdPartyCookies', page) && isThirdParty(url, page)) deleteHeader(headers, 'cookie')
}

/** Response headers: another site's Set-Cookie dropped; null when nothing changed. */
export function dropThirdPartySetCookie(
  headers: Record<string, string[]> | undefined,
  url: string,
  page: string,
): Record<string, string[]> | null {
  if (!headers || !protectionOn('thirdPartyCookies', page) || !isThirdParty(url, page)) return null
  const out = { ...headers }
  return deleteHeader(out, 'set-cookie') ? out : null
}

// ---------- In pages (preload/protect.ts) ----------

/** A random secret per session (profile) and launch: the noise seeds are made from it. */
const secrets = new WeakMap<Session, Buffer>()

/**
 * The noise seed of a site (its registrable domain, so all of a site's subdomains and frames agree) in
 * a profile: stable for the site until Nook restarts, unrelated between sites, profiles and launches.
 */
function noiseSeed(ses: Session, topUrl: string): number {
  let secret = secrets.get(ses)
  if (!secret) secrets.set(ses, (secret = randomBytes(32)))
  const r = Request.fromRawDetails({ url: topUrl })
  return createHmac('sha256', secret)
    .update(r.domain || r.hostname)
    .digest()
    .readUInt32LE(0)
}

/** What applies to a frame: frameUrl inside the tab's page topUrl, in the session ses. */
export function frameProtection(ses: Session, frameUrl: string, topUrl: string): FrameProtection {
  // Google's sign-in pages notice replaced browser functions and refuse sign-in (google-signin.ts).
  const signIn = isGoogleSignIn(topUrl) || isGoogleSignIn(frameUrl)
  return {
    blockCookies: frameUrl !== topUrl && protectionOn('thirdPartyCookies', topUrl) && isThirdParty(frameUrl, topUrl),
    hideHints: !signIn && protectionOn('clientHints', topUrl),
    noiseSeed:
      !signIn && /^https?:/.test(topUrl) && protectionOn('fingerprint', topUrl) ? noiseSeed(ses, topUrl) : null,
  }
}

let ipcReady = false

/** The page preload's question, answered once for all sessions. */
export function answerFrames(): void {
  if (ipcReady) return
  ipcReady = true
  ipcMain.on(FRAME_PROTECTION, (event) => {
    const frame = event.senderFrame
    event.returnValue = frame ? frameProtection(event.sender.session, frame.url, frame.top?.url ?? frame.url) : null
  })
}
