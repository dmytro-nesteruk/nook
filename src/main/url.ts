// Адреси у вкладках. Перетворення введеного тексту на URL — у shared/url.ts.
export { searchUrl, toUrl } from '../shared/url'

/** Адреси, які можна відкривати у вкладці. */
export function isWebUrl(url: string): boolean {
  return /^(https?|blob):/i.test(url) || url === 'about:blank'
}

/** Адреси, які можна відкривати у вкладці: веб і сторінки розширень (налаштування тощо). */
export function isTabUrl(url: string): boolean {
  return isWebUrl(url) || /^chrome-extension:\/\/[a-p]{32}\//.test(url)
}
