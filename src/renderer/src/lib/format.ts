import { currentLang, t } from './i18n.svelte'

/** Short address for display: just the domain, as in Arc. */
export function prettyUrl(url: string): string {
  if (url === 'about:blank') return t('tabs.newTab')
  try {
    const u = new URL(url)
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.hostname.replace(/^www\./, '')
  } catch {
    // not a URL: show as is
  }
  return url
}

const UNITS = ['unit.b', 'unit.kb', 'unit.mb', 'unit.gb'] as const

/** File size: "840 KB", "2.1 MB". */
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

/** First character of a string, emoji-aware (e.g. "🏠 Home" → "🏠"). */
export function firstGrapheme(s: string): string {
  const first = segmenter.segment(s.trim()).containing(0)
  return first ? first.segment.toUpperCase() : '•'
}
