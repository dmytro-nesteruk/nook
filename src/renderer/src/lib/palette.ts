// Command palette filtering. No Svelte: just data in, an ordered list out.
import type { PaletteAction, PaletteArchived, PaletteTab } from '../../../shared/types'
import { isSearchUrl, toUrl } from '../../../shared/url'
import { timeAgo } from './format'
import { t } from './i18n.svelte'

export type PaletteItem =
  | { kind: 'open'; id: string; label: string; detail: string }
  | { kind: 'tab' | 'archived'; id: string; label: string; detail: string; favicon: string | null; color: string }
  | { kind: 'action'; id: string; label: string; hint?: string }

const MAX_ITEMS = 50
/** The palette action that shows only the archive (handled in Palette.svelte, not in the main process). */
export const ARCHIVE_ACTION = 'archive'
/** Archived tabs rank below open ones that match as well. */
const ARCHIVED_PENALTY = 1
/** With no query: how many tabs of the current space to show before the actions. */
const IDLE_TABS = 6

/** Will it open as an address (rather than a search)? Same rule the main process then uses to open it. */
const looksLikeUrl = (q: string): boolean => {
  const url = toUrl(q)
  return !!url && !isSearchUrl(url)
}

const shortUrl = (url: string): string => url.replace(/^https?:\/\//, '').replace(/\/$/, '')

/**
 * Match score: every query word must be found. Start of the title: 3, start of
 * a word in the title: 2, anywhere in the title: 1, only in the extra text: 0.5.
 * null: no match.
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

/** The archive alone (the "Archived tabs" action): all of it, newest first, or what matches the query. */
function archiveItems(q: string, archived: PaletteArchived[]): PaletteItem[] {
  const terms = q.toLowerCase().split(/s+/).filter(Boolean)
  const scored = archived
    .map((a, order) => ({ a, order, score: terms.length ? score(terms, a.title, `${a.url} ${a.wsName}`) : 0 }))
    .filter((x) => x.score !== null)
  if (terms.length) scored.sort((x, y) => y.score! - x.score! || x.order - y.order)
  return scored.slice(0, MAX_ITEMS).map((x) => archivedItem(x.a))
}

function archivedItem(a: PaletteArchived): PaletteItem {
  const ago = t('palette.archivedAgo', { ago: timeAgo(a.archivedAt) })
  return {
    kind: 'archived',
    id: a.id,
    label: a.title,
    detail: a.wsName ? `${a.wsName} · ${ago}` : ago,
    favicon: a.favicon,
    color: a.wsColor,
  }
}

/** scope 'archive': only archived tabs (the "Archived tabs" action). */
export function buildItems(
  query: string,
  tabs: PaletteTab[],
  actions: PaletteAction[],
  archived: PaletteArchived[] = [],
  scope: 'all' | 'archive' = 'all',
): PaletteItem[] {
  const q = query.trim()
  if (scope === 'archive') return archiveItems(q, archived)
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
    return [
      ...tabs
        .filter((t) => t.here)
        .slice(0, IDLE_TABS)
        .map(tabItem),
      ...actions.map(actionItem),
    ]
  }

  const terms = q.toLowerCase().split(/\s+/)
  const scored: { item: PaletteItem; score: number; order: number }[] = []
  let order = 0
  for (const t of tabs) {
    const s = score(terms, t.title, `${t.url} ${t.wsName}`)
    // Tabs of the current space rank slightly higher than equal ones from other spaces.
    if (s !== null) scored.push({ item: tabItem(t), score: s + (t.here ? 0.25 : 0), order: order++ })
  }
  for (const a of archived) {
    const s = score(terms, a.title, `${a.url} ${a.wsName}`)
    if (s !== null) scored.push({ item: archivedItem(a), score: s - ARCHIVED_PENALTY, order: order++ })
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
  // The best match title starts with the typed text ("temp" → "Temporary space"):
  // most likely that is what was sought, so it goes first and under Enter, and "Search…" second.
  const best = rest[0]
  if (best && q.length >= 2 && best.label.toLowerCase().startsWith(q.toLowerCase())) {
    return [best, open, ...rest.slice(1)]
  }
  return [open, ...rest]
}
