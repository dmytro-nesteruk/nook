// Interface languages. English is the source; a missing translation falls back to it.
import { en } from './en'
import { uk } from './uk'

export type Lang = 'en' | 'uk'
/** The user's choice: a language, or follow the Windows display language. */
export type LangSetting = Lang | 'system'
export type MessageKey = keyof typeof en
export type Messages = Record<MessageKey, string>
export type Params = Record<string, string | number>

const dictionaries: Record<Lang, Messages> = { en, uk }

/** Language names, each in its own language (shown in the language picker). */
export const LANG_NAMES: Record<Lang, string> = { en: 'English', uk: 'Українська' }

export const isLangSetting = (v: unknown): v is LangSetting => v === 'system' || v === 'en' || v === 'uk'

/** The language to show for a setting; locale is the system's, e.g. 'uk-UA' or 'en-US'. */
export function resolveLang(setting: LangSetting, locale: string): Lang {
  if (setting !== 'system') return setting
  return locale.toLowerCase().startsWith('uk') ? 'uk' : 'en'
}

export function translate(lang: Lang, key: MessageKey, params?: Params): string {
  const text = dictionaries[lang][key] ?? en[key] ?? key
  if (!params) return text
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}
