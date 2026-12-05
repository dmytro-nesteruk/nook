// Фільтрація палітри команд. Без Svelte: лише дані на вході, впорядкований список на виході.
import type { PaletteAction, PaletteTab } from '../../../shared/types'
import { isSearchUrl, toUrl } from '../../../shared/url'
import { t } from './i18n.svelte'

export type PaletteItem =
  | { kind: 'open'; id: string; label: string; detail: string }
  | { kind: 'tab'; id: string; label: string; detail: string; favicon: string | null; color: string }
  | { kind: 'action'; id: string; label: string; hint?: string }

const MAX_ITEMS = 50
/** Без запиту: скільки вкладок поточного простору показати перед діями. */
const IDLE_TABS = 6

/** Відкриється як адреса (а не пошук)? Те саме правило, за яким потім відкриває головний процес. */
const looksLikeUrl = (q: string): boolean => {
  const url = toUrl(q)
  return !!url && !isSearchUrl(url)
}

const shortUrl = (url: string): string => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/**
 * Бали відповідності: кожне слово запиту має знайтися. Початок назви — 3, початок
 * слова в назві — 2, будь-де в назві — 1, лише в додатковому тексті — 0.5.
 * null — не підходить.
 */
function score(terms: string[], label: string, extra: string): number | null {
  const l = label.toLowerCase()
  const e = extra.toLowerCase()
  let total = 0
  for (const term of terms) {
    const at = l.indexOf(term)
    if (at === 0) total += 3
    else if (at > 0 && /[\s«"'(\-/.]/.test(l[at - 1])) total += 2
    else if (at > 0) total += 1
    else if (e.includes(term)) total += 0.5
    else return null
  }
  return total
}

export function buildItems(query: string, tabs: PaletteTab[], actions: PaletteAction[]): PaletteItem[] {
  const q = query.trim()
  const tabItem = (t: PaletteTab): PaletteItem => ({
    kind: 'tab',
    id: t.id,
    label: t.title,
    detail: t.here ? shortUrl(t.url) : `${t.wsName} · ${shortUrl(t.url)}`,
    favicon: t.favicon,
    color: t.wsColor,
  })
  const actionItem = (a: PaletteAction): PaletteItem => ({ kind: 'action', id: a.id, label: a.label, hint: a.hint })

  if (!q) {
    return [...tabs.filter((t) => t.here).slice(0, IDLE_TABS).map(tabItem), ...actions.map(actionItem)]
  }

  const terms = q.toLowerCase().split(/\s+/)
  const scored: { item: PaletteItem; score: number; order: number }[] = []
  let order = 0
  for (const t of tabs) {
    const s = score(terms, t.title, `${t.url} ${t.wsName}`)
    // Вкладки поточного простору трохи вище за такі самі з інших просторів.
    if (s !== null) scored.push({ item: tabItem(t), score: s + (t.here ? 0.25 : 0), order: order++ })
  }
  for (const a of actions) {
    const s = score(terms, a.label, a.keywords ?? '')
    if (s !== null) scored.push({ item: actionItem(a), score: s, order: order++ })
  }
  scored.sort((a, b) => b.score - a.score || a.order - b.order)

  const open: PaletteItem = looksLikeUrl(q)
    ? { kind: 'open', id: q, label: t('palette.open', { url: q }), detail: t('palette.inNewTab') }
    : { kind: 'open', id: q, label: t('palette.search', { q }), detail: t('palette.searchDetail') }

  const rest = scored.slice(0, MAX_ITEMS - 1).map((s) => s.item)
  // Назва найкращого збігу починається з набраного («тимч» → «Тимчасовий простір»):
  // найімовірніше, шукали саме його, тож він перший і під Enter, а «Шукати…» — другий.
  const best = rest[0]
  if (best && q.length >= 2 && best.label.toLowerCase().startsWith(q.toLowerCase())) {
    return [best, open, ...rest.slice(1)]
  }
  return [open, ...rest]
}
