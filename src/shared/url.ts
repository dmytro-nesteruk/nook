// Turns what was typed into the address bar or the palette into a URL. Shared between the main
// process (opens it) and the UI (suggests “Open…” or “Search…”), so there's a single rule.

const SEARCH = 'https://duckduckgo.com/?q='

export const searchUrl = (query: string): string => SEARCH + encodeURIComponent(query)

export const isSearchUrl = (url: string): boolean => url.startsWith(SEARCH)

const isValid = (url: string): boolean => {
  try {
    new URL(url)
    return true
  } catch {
    return false
  }
}

export function toUrl(input: string): string | null {
  const s = input.trim()
  if (!s) return null
  if (s === 'about:blank') return s
  if (/^https?:\/\//i.test(s)) return isValid(s) ? s : searchUrl(s)
  // Extension pages (settings, etc.), like in Chrome.
  if (/^chrome-extension:\/\/[a-p]{32}\//.test(s)) return s
  if (/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?([/?#].*)?$/i.test(s)) return 'http://' + s
  // Looks like a domain: example.com, sub.example.com.ua/path, 192.168.0.1:8080
  if (!/\s/.test(s) && /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+(:\d+)?([/?#].*)?$/u.test(s)) {
    const url = 'https://' + s
    if (isValid(url)) return url
  }
  return searchUrl(s)
}
