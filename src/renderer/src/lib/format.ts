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

/** How long ago, in words: "just now", "5 minutes ago", "yesterday", "3 days ago". */
export function timeAgo(ms: number, now = Date.now()): string {
  const rtf = new Intl.RelativeTimeFormat(currentLang(), { numeric: 'auto' })
  const min = Math.round((ms - now) / 60_000)
  if (min > -1) return t('time.justNow')
  if (min > -60) return rtf.format(min, 'minute')
  const hours = Math.round(min / 60)
  if (hours > -24) return rtf.format(hours, 'hour')
  return rtf.format(Math.round(hours / 24), 'day')
}
