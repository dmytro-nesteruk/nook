// Режим «тільки HTTPS»: головний документ за адресою http:// відкриваємо через https://.
// Якщо сайт HTTPS не підтримує, browser.ts показує сторінку з кнопкою «Продовжити через HTTP».

/** Хости, для яких користувач погодився на HTTP (до перезапуску браузера, як у Chrome). */
const httpAllowed = new Set<string>()

/** Адреси, які ми самі підмінили з http на https (щоб відрізнити «немає HTTPS» від інших помилок). */
const upgraded = new Set<string>()
const UPGRADED_MAX = 500

/** Локальні адреси: у домашній мережі HTTPS майже ніколи немає, тож їх не чіпаємо. */
function isLocal(host: string): boolean {
  if (!host.includes('.') || host.endsWith('.local') || host.endsWith('.localhost')) return true
  if (host === '[::1]' || /^127\./.test(host)) return true
  // Приватні діапазони IPv4: 10/8, 192.168/16, 172.16/12, 169.254/16
  return /^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)
}

/** Повертає https-адресу, якщо головний документ треба підмінити, інакше null. */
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

/** Чи це адреса, яку ми підмінили з http (і, отже, оригінал був http). */
export function wasUpgraded(url: string): boolean {
  return upgraded.has(url)
}

export function allowHttp(host: string): void {
  httpAllowed.add(host)
}

/**
 * Скільки чекати відповіді від сайту на підмінену https-адресу. Якщо сайт на порту 443
 * просто мовчить, тайм-аут Chromium настав би лише за 20+ секунд; Chrome у режимі
 * «HTTPS спершу» чекає 3 секунди.
 */
export const HTTPS_TIMEOUT_MS = 3000

/** Адреси, чий наступний запит треба одразу скасувати (див. failFast). */
const failNext = new Set<string>()

/**
 * Позначає адресу, щоб наступний запит на неї скасувався одразу. Browser після тайм-ауту
 * зупиняє завантаження і відкриває адресу ще раз: так Chromium показує сторінку помилки
 * саме для неї, а не лишає попередню сторінку.
 */
export function failNextRequest(url: string): void {
  failNext.add(url)
}

/** Етап onBeforeRequest: true, якщо запит треба скасувати (одноразово). */
export function failFast(details: { url: string; resourceType?: string }): boolean {
  if (details.resourceType !== 'mainFrame') return false
  return failNext.delete(details.url)
}
