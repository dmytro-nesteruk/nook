// Import from Arc: spaces, pinned tabs (with folders) and open tabs from Arc's sidebar file
// StorableSidebar.json, which the user picks by hand. Passwords, history and cookies aren't imported.
//
// The format isn't documented; what is relied on:
// - sidebar.containers[]: one of them has `spaces` and `items`. Both are lists where an entity's id
//   (a string) is followed by the entity itself ({ id, ... }); here only the objects with an id count.
// - a space: { id, title, containerIDs, customInfo }. containerIDs pairs a label with an item id:
//   "pinned", "<id>", "unpinned", "<id>" (newer versions: { pinned: {} } instead of the string).
// - an item: { id, title, childrenIds, data }, where data says what it is: data.tab
//   { savedURL, savedTitle } — a tab, data.list — a folder, data.itemContainer — the pinned/unpinned
//   container, data.splitView — a split view (its tabs are imported as separate tabs); the rest
//   (notes, easels…) is skipped.
// Anything unexpected is skipped rather than failing the whole import.
import type { SpaceIcon } from '../shared/space-icons'
import { type ArcSpaceSummary, COLORS, type Folder, type Tab, type Workspace } from '../shared/types'

export type ArcNode =
  { kind: 'tab'; title: string; url: string } | { kind: 'folder'; title: string; children: ArcNode[] }

export interface ArcSpace {
  id: string
  title: string
  /** The space's color as #rrggbb, if found. */
  color: string | null
  /** The nearest of Nook's icons to the space's Arc icon or emoji, if there is one. */
  icon: SpaceIcon | null
  pinned: ArcNode[]
  unpinned: ArcNode[]
}

type Json = Record<string, unknown>

/**
 * Arc's own icon names (iconType.icon: "code", "fileTrayFull", "apps"…) by the words in them,
 * in this order: the first match wins.
 */
const ARC_ICON_WORDS: [RegExp, SpaceIcon][] = [
  [/house|home/, 'home'],
  [/briefcase|work|business/, 'briefcase'],
  [/person|user|profile/, 'user'],
  [/terminal|console/, 'terminal'],
  [/code|curlybraces|developer/, 'code'],
  [/graduation|school|study/, 'graduation'],
  [/book|library/, 'book'],
  [/flask|lab|science|atom/, 'flask'],
  [/pencil|pen|edit|write/, 'pen'],
  [/paint|palette|brush|design/, 'palette'],
  [/camera|photo/, 'camera'],
  [/film|movie|tv|video|play/, 'film'],
  [/headphone/, 'headphones'],
  [/music|note|song/, 'music'],
  [/game|controller/, 'game'],
  [/news|paper/, 'news'],
  [/bubble|chat|message/, 'chat'],
  [/envelope|mail|inbox/, 'mail'],
  [/calendar/, 'calendar'],
  [/chart|graph|stats/, 'chart'],
  [/wallet|creditcard|card|dollar|money|bank|finance/, 'wallet'],
  [/cart/, 'cart'],
  [/bag|shop/, 'bag'],
  [/plane|travel|flight/, 'plane'],
  [/map|location|pin/, 'map'],
  [/globe|world|earth|web/, 'globe'],
  [/car/, 'car'],
  [/cup|coffee|mug|tea/, 'coffee'],
  [/dumbbell|fitness|sport|gym|figure/, 'fitness'],
  [/heart/, 'heart'],
  [/leaf|plant|tree|nature/, 'leaf'],
  [/sun/, 'sun'],
  [/moon|night/, 'moon'],
  [/cloud/, 'cloud'],
  [/star|sparkle/, 'star'],
  [/bolt|lightning|zap/, 'bolt'],
  [/rocket/, 'rocket'],
  [/flag/, 'flag'],
  [/bookmark/, 'bookmark'],
  [/lock|key|shield/, 'lock'],
  [/tray|archive|box|folder|file/, 'tray'],
  [/apps|grid|square/, 'apps'],
]

/** Common emoji (iconType.emoji_v2) and the Nook icon nearest in meaning. */
const ARC_EMOJI: Record<string, SpaceIcon> = {
  '🏠': 'home',
  '🏡': 'home',
  '💼': 'briefcase',
  '👤': 'user',
  '🙂': 'user',
  '😀': 'user',
  '💻': 'code',
  '🖥️': 'terminal',
  '⌨️': 'terminal',
  '📚': 'book',
  '📖': 'book',
  '📕': 'book',
  '🎓': 'graduation',
  '🧪': 'flask',
  '🔬': 'flask',
  '✏️': 'pen',
  '📝': 'pen',
  '🖊️': 'pen',
  '🎨': 'palette',
  '📷': 'camera',
  '📸': 'camera',
  '🎬': 'film',
  '🍿': 'film',
  '📺': 'film',
  '🎵': 'music',
  '🎶': 'music',
  '🎧': 'headphones',
  '🎮': 'game',
  '🕹️': 'game',
  '📰': 'news',
  '💬': 'chat',
  '🗨️': 'chat',
  '✉️': 'mail',
  '📧': 'mail',
  '📅': 'calendar',
  '🗓️': 'calendar',
  '📈': 'chart',
  '📊': 'chart',
  '💰': 'wallet',
  '💵': 'wallet',
  '💳': 'wallet',
  '🏦': 'wallet',
  '🛒': 'cart',
  '🛍️': 'bag',
  '✈️': 'plane',
  '🧳': 'plane',
  '🗺️': 'map',
  '📍': 'map',
  '🌍': 'globe',
  '🌎': 'globe',
  '🌏': 'globe',
  '🌐': 'globe',
  '🚗': 'car',
  '🚘': 'car',
  '🚙': 'car',
  '🚕': 'car',
  '🏎️': 'car',
  '☕': 'coffee',
  '🍵': 'coffee',
  '🏋️': 'fitness',
  '💪': 'fitness',
  '⚽': 'fitness',
  '❤️': 'heart',
  '💜': 'heart',
  '💙': 'heart',
  '🌿': 'leaf',
  '🌱': 'leaf',
  '🍀': 'leaf',
  '🌳': 'leaf',
  '☀️': 'sun',
  '🌞': 'sun',
  '🌙': 'moon',
  '☁️': 'cloud',
  '⭐': 'star',
  '🌟': 'star',
  '✨': 'star',
  '⚡': 'bolt',
  '🔥': 'bolt',
  '🚀': 'rocket',
  '🚩': 'flag',
  '🎏': 'flag',
  '🏁': 'flag',
  '🔖': 'bookmark',
  '🔒': 'lock',
  '🔐': 'lock',
  '🔑': 'lock',
  '📥': 'tray',
  '🗂️': 'tray',
  '📁': 'tray',
  '📂': 'tray',
  '📦': 'tray',
}

/** The space's Arc icon, as one of Nook's (null: none, or nothing close). */
function spaceIcon(customInfo: unknown): SpaceIcon | null {
  const type = isObj(customInfo) && isObj(customInfo.iconType) ? customInfo.iconType : null
  if (!type) return null
  const name = str(type.icon)?.toLowerCase()
  if (name) return ARC_ICON_WORDS.find(([re]) => re.test(name))?.[1] ?? null
  const emoji = str(type.emoji_v2)
  if (!emoji) return null
  // With and without the emoji variation selector (U+FE0F): Arc may store either.
  return ARC_EMOJI[emoji] ?? ARC_EMOJI[emoji.replace(/️/g, '')] ?? ARC_EMOJI[emoji + '️'] ?? null
}

const MAX_TABS = 2000
const MAX_DEPTH = 32
const TITLE_MAX = 200

const isObj = (v: unknown): v is Json => !!v && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null)

/** Only regular web pages: no arc://, chrome-extension://, file:// etc. */
function webUrl(v: unknown): string | null {
  const s = str(v)
  if (!s) return null
  try {
    const u = new URL(s)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : null
  } catch {
    return null
  }
}

/** The entities of an "id, object, id, object" list, by id. */
function entities(list: unknown): Map<string, Json> {
  const out = new Map<string, Json>()
  if (Array.isArray(list)) for (const e of list) if (isObj(e) && str(e.id)) out.set(e.id as string, e)
  return out
}

/** The first { red, green, blue } found (depth first) in a space's settings, as #rrggbb. */
function findColor(v: unknown, depth = 0): string | null {
  if (depth > 12) return null
  if (Array.isArray(v)) {
    for (const x of v) {
      const c = findColor(x, depth + 1)
      if (c) return c
    }
    return null
  }
  if (!isObj(v)) return null
  const { red, green, blue } = v
  if (typeof red === 'number' && typeof green === 'number' && typeof blue === 'number') {
    // Arc stores 0..1 (extended sRGB can go a little beyond); some fields are 0..255.
    const scale = Math.max(red, green, blue) > 1.5 ? 1 : 255
    const hex = (n: number): string =>
      Math.round(Math.min(255, Math.max(0, n * scale)))
        .toString(16)
        .padStart(2, '0')
    return `#${hex(red)}${hex(green)}${hex(blue)}`
  }
  for (const x of Object.values(v)) {
    const c = findColor(x, depth + 1)
    if (c) return c
  }
  return null
}

/** A space's color: the main tone of its theme; spaces with the default theme have none. */
function spaceColor(customInfo: unknown): string | null {
  const theme = isObj(customInfo) && isObj(customInfo.windowTheme) ? customInfo.windowTheme : null
  const palette = theme && isObj(theme.primaryColorPalette) ? theme.primaryColorPalette : null
  return findColor(palette?.midTone) ?? findColor(theme)
}

/** Hue (0..360) and saturation (0..1, as in HSL) of #rrggbb. */
function hueSat(hex: string): { h: number; s: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  let h = 0
  if (d) {
    if (max === r) h = ((g - b) / d) % 6
    else if (max === g) h = (b - r) / d + 2
    else h = (r - g) / d + 4
  }
  return { h: (h * 60 + 360) % 360, s }
}

/**
 * The nearest of Nook's space colors, by hue: Arc's themes are often pastel or dark, and by plain RGB
 * distance those come out gray. Nearly unsaturated colors are gray.
 */
export function nearestColor(hex: string | null, fallback: number): string {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return COLORS[fallback % COLORS.length].value
  const gray: string = COLORS.find((c) => c.key === 'color.gray')!.value
  const { h, s } = hueSat(hex)
  if (s < 0.15) return gray
  let best = gray
  let bestD = Infinity
  for (const c of COLORS) {
    if (c.value === gray) continue
    const diff = Math.abs(hueSat(c.value).h - h)
    const d = Math.min(diff, 360 - diff)
    if (d < bestD) {
      bestD = d
      best = c.value
    }
  }
  return best
}

/** The pinned/unpinned container ids of a space. */
function containerIds(space: Json): { pinned: string | null; unpinned: string | null } {
  const out = { pinned: null as string | null, unpinned: null as string | null }
  const list = Array.isArray(space.containerIDs) ? space.containerIDs : []
  let label: 'pinned' | 'unpinned' | null = null
  for (const e of list) {
    if (e === 'pinned' || e === 'unpinned') label = e
    else if (isObj(e) && ('pinned' in e || 'unpinned' in e)) label = 'pinned' in e ? 'pinned' : 'unpinned'
    else if (label && typeof e === 'string') {
      out[label] = e
      label = null
    }
  }
  return out
}

/**
 * Parses StorableSidebar.json. Throws if it isn't an Arc sidebar at all; spaces without
 * anything to import are kept (they can be empty in Arc too).
 */
export function parseArc(raw: unknown): ArcSpace[] {
  const containers = isObj(raw) && isObj(raw.sidebar) ? raw.sidebar.containers : null
  const main = Array.isArray(containers) ? containers.find((c) => isObj(c) && Array.isArray(c.spaces)) : null
  if (!isObj(main)) throw new Error('not an Arc sidebar')
  const spaces = entities(main.spaces)
  const items = entities(main.items)
  let tabs = 0

  const nodes = (ids: unknown, seen: Set<string>, depth: number): ArcNode[] => {
    const out: ArcNode[] = []
    if (!Array.isArray(ids) || depth > MAX_DEPTH) return out
    for (const id of ids) {
      if (typeof id !== 'string' || seen.has(id) || tabs >= MAX_TABS) continue
      const item = items.get(id)
      if (!item) continue
      seen.add(id)
      const data = isObj(item.data) ? item.data : {}
      if (isObj(data.tab)) {
        const url = webUrl(data.tab.savedURL)
        if (!url) continue
        tabs++
        const title = str(item.title) ?? str(data.tab.savedTitle) ?? new URL(url).hostname
        out.push({ kind: 'tab', title: title.slice(0, TITLE_MAX), url })
      } else if ('list' in data) {
        const title = str(item.title) ?? 'Folder'
        out.push({ kind: 'folder', title: title.slice(0, 60), children: nodes(item.childrenIds, seen, depth + 1) })
      } else if ('splitView' in data || 'itemContainer' in data) {
        out.push(...nodes(item.childrenIds, seen, depth + 1))
      }
    }
    return out
  }

  const out: ArcSpace[] = []
  for (const [id, space] of spaces) {
    const { pinned, unpinned } = containerIds(space)
    const seen = new Set<string>()
    const kids = (cid: string | null): unknown => (cid ? items.get(cid)?.childrenIds : null)
    out.push({
      id,
      title: (str(space.title) ?? `Arc ${out.length + 1}`).slice(0, 40),
      color: spaceColor(space.customInfo),
      icon: spaceIcon(space.customInfo),
      pinned: nodes(kids(pinned), seen, 0),
      // Open tabs aren't foldered in Arc: anything nested there is flattened.
      unpinned: flatten(nodes(kids(unpinned), seen, 0)),
    })
  }
  return out
}

function flatten(list: ArcNode[]): ArcNode[] {
  return list.flatMap((n) => (n.kind === 'tab' ? [n] : flatten(n.children)))
}

function count(list: ArcNode[]): { tabs: number; folders: number } {
  let tabs = 0
  let folders = 0
  for (const n of list) {
    if (n.kind === 'tab') tabs++
    else {
      const c = count(n.children)
      folders += 1 + c.folders
      tabs += c.tabs
    }
  }
  return { tabs, folders }
}

export function summarize(spaces: ArcSpace[]): ArcSpaceSummary[] {
  return spaces.map((s, i) => {
    const p = count(s.pinned)
    return {
      id: s.id,
      title: s.title,
      color: nearestColor(s.color, i),
      pinned: p.tabs,
      folders: p.folders,
      unpinned: s.unpinned.length,
    }
  })
}

/** A Nook space from an Arc space. Nothing is loaded: tabs load when clicked. */
export function toWorkspace(space: ArcSpace, color: string, withUnpinned: boolean, uid: () => string): Workspace {
  const tabs: Tab[] = []
  const folders: Folder[] = []
  const pinnedOrder: string[] = []
  const walk = (list: ArcNode[], parentId: string | null): void => {
    for (const n of list) {
      const id = uid()
      pinnedOrder.push(id)
      if (n.kind === 'tab') {
        tabs.push({
          id,
          url: n.url,
          title: n.title,
          favicon: null,
          pinned: true,
          pinnedUrl: n.url,
          ...(parentId ? { folderId: parentId } : {}),
        })
      } else {
        folders.push({ id, name: n.title, parentId, collapsed: true })
        walk(n.children, id)
      }
    }
  }
  walk(space.pinned, null)
  if (withUnpinned) {
    for (const n of space.unpinned) {
      if (n.kind === 'tab') tabs.push({ id: uid(), url: n.url, title: n.title, favicon: null, pinned: false })
    }
  }
  return {
    id: uid(),
    name: space.title,
    color,
    activeTabId: null,
    tabs,
    permissions: {},
    splits: [],
    folders,
    pinnedOrder,
    ...(space.icon ? { icon: space.icon } : {}),
  }
}
