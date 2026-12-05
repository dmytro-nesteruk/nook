/// <reference lib="dom" />
// A preload for web pages, macOS only (privacy.ts registers it). Sites get nothing from it: it only
// changes how passkeys behave.
//
// Passkeys on a Mac (iCloud Keychain, Touch ID) go through Apple's system sheet, which only an app
// signed with an Apple Developer ID and Apple's browser entitlement may open. Nook is signed ad hoc,
// so such a request reaches no one and the page waits forever ("Face, fingerprint, PIN or security
// key" on login.microsoft.com). Here a modal passkey request fails at once, as in a browser without
// passkeys: the site then offers another way to sign in (password, code, an authenticator app).
// Passkey autofill (mediation: 'conditional') is left alone: it only waits quietly and blocks nothing.
import { contextBridge } from 'electron'

contextBridge.executeInMainWorld({
  func: () => {
    const proto = typeof CredentialsContainer === 'undefined' ? null : CredentialsContainer.prototype
    if (!proto) return
    type Options = { publicKey?: unknown; mediation?: string }
    // never: the originals take their own option types; this one only looks at two fields.
    const wrap = (original: (options?: never) => Promise<Credential | null>) =>
      function (this: CredentialsContainer, options?: Options): Promise<Credential | null> {
        if (options?.publicKey && options.mediation !== 'conditional') {
          console.warn('Nook: passkeys are not available on macOS (the app is not signed by Apple).')
          return Promise.reject(new DOMException('Passkeys are not available in this browser.', 'NotAllowedError'))
        }
        return original.call(this, options as never)
      }
    const { get, create } = proto
    // Redefining keeps the originals' other attributes (enumerable etc.), so it looks the same to the page.
    Object.defineProperty(proto, 'get', { value: wrap(get), writable: true, configurable: true })
    Object.defineProperty(proto, 'create', { value: wrap(create), writable: true, configurable: true })
  },
})
