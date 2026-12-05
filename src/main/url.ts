// Addresses in tabs. Turning typed text into a URL lives in shared/url.ts.
export { searchUrl, toUrl } from '../shared/url'

/** Addresses that can be opened in a tab. */
export function isWebUrl(url: string): boolean {
  return /^(https?|blob):/i.test(url) || url === 'about:blank'
}

/** Addresses that can be opened in a tab: web and extension pages (settings, etc.). */
export function isTabUrl(url: string): boolean {
  return isWebUrl(url) || /^chrome-extension:\/\/[a-p]{32}\//.test(url)
}
