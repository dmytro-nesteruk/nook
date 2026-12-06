// Privacy settings for each session (every space has its own session).
//
// This is the sole owner of the session's network handlers. Electron allows only one handler
// per webRequest event (a new one silently replaces the old one), so the stages are called in turn
// from a single place:
//
//   onBeforeRequest:     HTTPS timeout → HTTPS (http→https) → clean links → ad and tracker blocking
//   onBeforeSendHeaders: Google sign-in as Firefox → detailed client hints → third-party cookies →
//                        “do not track” signals (GPC, DNT)
//   onHeadersReceived:   third-party Set-Cookie → blocker CSP rules
//
// Site permissions (camera, geolocation…) are set up by Browser: it needs the tabs,
// the UI and the space's saved decisions. See permissions.ts.
import { join } from 'node:path'

import type { Session } from 'electron'

import { enableAdblock, filterHeaders, filterRequest, pageUrl } from './adblock'
import { SIGN_IN_MATCHES, isGoogleSignIn, signInHeaders } from './google-signin'
import { failFast, httpsUpgrade } from './https'
import {
  answerFrames,
  cleanNavigation,
  dropThirdPartyCookie,
  dropThirdPartySetCookie,
  trimClientHints,
} from './protection'

const hardened = new WeakSet<Session>()

export function harden(ses: Session): void {
  if (hardened.has(ses)) return
  hardened.add(ses)

  // Spellchecking in Electron downloads dictionaries from Google's servers.
  ses.setSpellCheckerEnabled(false)

  ses.webRequest.onBeforeRequest((details, callback) => {
    if (failFast(details)) return callback({ cancel: true })
    const https = httpsUpgrade(details)
    if (https) return callback({ redirectURL: https })
    const clean = cleanNavigation(details)
    if (clean) return callback({ redirectURL: clean })
    filterRequest(details, callback)
  })

  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    // Google's sign-in pages: as Firefox (google-signin.ts).
    const headers = isGoogleSignIn(details.url) ? signInHeaders(details.requestHeaders) : details.requestHeaders
    const page = pageUrl(details)
    trimClientHints(headers, page)
    dropThirdPartyCookie(headers, details.url, page)
    headers['Sec-GPC'] = '1'
    headers['DNT'] = '1'
    callback({ requestHeaders: headers })
  })

  ses.webRequest.onHeadersReceived((details, callback) => {
    const stripped = dropThirdPartySetCookie(details.responseHeaders, details.url, pageUrl(details))
    if (!stripped) return filterHeaders(details, callback)
    // The blocker answers {} when it adds nothing: then the headers without Set-Cookie go as they are.
    filterHeaders({ ...details, responseHeaders: stripped }, (res) =>
      callback(res.responseHeaders ? res : { ...res, responseHeaders: stripped }),
    )
  })

  // Tracking protection inside pages: third-party frames' cookies (preload/protect.ts).
  answerFrames()
  ses.registerPreloadScript({ type: 'frame', filePath: join(__dirname, '../preload/protect.js') })

  // The blocker's cosmetic filters (a preload script in pages).
  enableAdblock(ses)

  // macOS: passkey requests fail at once instead of hanging (see preload/site.ts). Not on Google's
  // sign-in pages: Google notices the replaced navigator.credentials and refuses sign-in ("This browser
  // or app may not be secure"); a passkey request there has its own "Try another way".
  if (process.platform === 'darwin') {
    ses.registerPreloadScript({
      type: 'frame',
      filePath: join(__dirname, '../preload/site.js'),
      excludeMatches: SIGN_IN_MATCHES,
    })
  }
}
