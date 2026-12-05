// The interface language in the main process: menus, dialogs, the command palette,
// error pages. Renderers get the resolved language in their state (UiState.lang etc.).
import { app } from 'electron'

import { type Lang, type LangSetting, type MessageKey, type Params, resolveLang, translate } from '../shared/i18n'

let current: Lang = 'en'

/** Applies the user's choice; 'system' follows the Windows display language. Call after app is ready. */
export function setLanguage(setting: LangSetting): Lang {
  current = resolveLang(setting, systemLocale())
  return current
}

/** What 'system' means right now (shown next to that choice in settings). */
export const systemLang = (): Lang => resolveLang('system', systemLocale())

const systemLocale = (): string => app.getPreferredSystemLanguages()[0] ?? app.getLocale()

export const currentLang = (): Lang => current

export const tr = (key: MessageKey, params?: Params): string => translate(current, key, params)
