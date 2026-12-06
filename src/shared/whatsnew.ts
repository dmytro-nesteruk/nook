// "What's new": short notes for people, per version, in every interface language (not the commit
// changelog). Shown once after an update: a card in the sidebar opens them in the intro window
// (main/intro.ts). A release with something worth telling gets an entry here before it is made;
// one without (a fix) can do without, then no card appears.
import type { Lang } from './i18n'

export interface WhatsNewItem {
  /** An icon name of the UI's Icon.svelte. */
  icon: string
  title: Record<Lang, string>
  /** Keys written the Windows way (Ctrl+K) are shown as ⌘K on macOS. */
  text: Record<Lang, string>
}

export interface WhatsNewEntry {
  version: string
  items: WhatsNewItem[]
}

/** Newest first. */
export const WHATS_NEW: WhatsNewEntry[] = [
  {
    version: '0.11.0',
    items: [
      {
        icon: 'sparkle',
        title: { en: 'Welcome and what’s new', uk: 'Привітання і «Що нового»' },
        text: {
          en: 'A new Nook starts with a short setup: language, import from Arc, default browser, privacy. After an update, a card in the sidebar tells what changed, like this one.',
          uk: 'Новий Nook починається з короткого налаштування: мова, імпорт з Arc, браузер за замовчуванням, приватність. Після оновлення картка в боковій панелі розповідає, що змінилося, як оця.',
        },
      },
      {
        icon: 'palette',
        title: { en: 'Gradient spaces', uk: 'Градієнтні простори' },
        text: {
          en: 'New spaces get a two-color gradient with a light grain, and the color picker offers eight such looks: Dusk, Sunset, Lagoon and more. Right-click a space → “Color…” to try them.',
          uk: 'Нові простори отримують градієнт із двох кольорів і легке зерно, а у виборі кольору є вісім таких тем: «Вечір», «Захід сонця», «Лагуна» та інші. Правий клік по простору → «Колір…», щоб спробувати.',
        },
      },
    ],
  },
  {
    version: '0.10.0',
    items: [
      {
        icon: 'archive',
        title: { en: 'Tabs tidy themselves up', uk: 'Вкладки прибираються самі' },
        text: {
          en: 'Unpinned tabs you haven’t opened for 12 hours go to the archive. Find them with Ctrl+K → “Archived tabs”; change the time or turn it off in Settings → General.',
          uk: 'Незакріплені вкладки, які ти не відкривав 12 годин, ідуть в архів. Знайти їх: Ctrl+K → «Архівовані вкладки»; змінити час або вимкнути — в Налаштуваннях → Загальні.',
        },
      },
    ],
  },
  {
    version: '0.9.0',
    items: [
      {
        icon: 'siteControls',
        title: { en: 'Site controls', uk: 'Панель сайту' },
        text: {
          en: 'The button next to the shield: pin, copy the link, find, tracking protection and the site’s permissions (camera, microphone, location, notifications) in one place.',
          uk: 'Кнопка біля щита: закріпити, скопіювати посилання, пошук, захист від стеження і дозволи сайту (камера, мікрофон, геолокація, сповіщення) в одному місці.',
        },
      },
      {
        icon: 'photo',
        title: { en: 'Screenshots', uk: 'Скріншоти' },
        text: {
          en: 'Ctrl+Shift+2: select an area, or take the visible part or the whole page. It goes to the clipboard; save it as a file from the card.',
          uk: 'Ctrl+Shift+2: виділи область або зніми видиму частину чи всю сторінку. Знімок іде в буфер обміну, а з картки його можна зберегти файлом.',
        },
      },
      {
        icon: 'folderPlus',
        title: { en: 'New folder button', uk: 'Кнопка нової папки' },
        text: {
          en: 'Hover over a space’s name for the button that makes a folder in its pinned tabs.',
          uk: 'Наведи на назву простору — з’явиться кнопка, що створює папку серед закріплених вкладок.',
        },
      },
    ],
  },
]

/** -1, 0 or 1: a before, equal to or after b ("0.10.0" after "0.9.1"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0)
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return Math.sign(d)
  }
  return 0
}

/**
 * The notes not seen yet: every entry after `seen` up to the running version, newest first.
 * Nothing seen yet (a profile from before "What's new"): the latest entry only.
 */
export function notesSince(seen: string | undefined, current: string): WhatsNewEntry[] {
  const released = WHATS_NEW.filter((e) => compareVersions(e.version, current) <= 0)
  if (!seen) return released.slice(0, 1)
  return released.filter((e) => compareVersions(e.version, seen) > 0)
}

/** The notes of the running version and earlier, for the palette's "What's new": the latest. */
export const latestNotes = (current: string): WhatsNewEntry[] =>
  WHATS_NEW.filter((e) => compareVersions(e.version, current) <= 0).slice(0, 1)
