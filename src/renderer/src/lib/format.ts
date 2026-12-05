import { currentLang, t } from './i18n.svelte'
/** Коротка адреса для показу: лише домен, як в Arc. */
export function prettyUrl(url: string): string {
  if (url === 'about:blank') return t('tabs.newTab')
  try {
    const u = new URL(url)
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.hostname.replace(/^www\./, '')
  } catch {
    // не URL: показуємо як є
  }
  return url
}

const UNITS = ['unit.b', 'unit.kb', 'unit.mb', 'unit.gb'] as const

/** Розмір файлу: «840 КБ», «2,1 МБ». */
export function formatBytes(bytes: number): string {
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit++
  }
  const number = new Intl.NumberFormat(currentLang(), { maximumFractionDigits: 1 })
  return `${number.format(unit === 0 ? value : value >= 100 ? Math.round(value) : value)} ${t(UNITS[unit])}`
}

const segmenter = new Intl.Segmenter('uk', { granularity: 'grapheme' })

/** Перший символ рядка з урахуванням емодзі (наприклад, «🏠 Дім» → «🏠»). */
export function firstGrapheme(s: string): string {
  const first = segmenter.segment(s.trim()).containing(0)
  return first ? first.segment.toUpperCase() : '•'
}
