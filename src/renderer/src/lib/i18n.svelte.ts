// The interface language in a renderer. Every window gets the resolved language with its
// state from the main process and calls setLang(); t() is reactive, so text updates at once.
import { type Lang, type MessageKey, type Params, translate } from '../../../shared/i18n'

const locale = $state({ lang: 'en' as Lang })

export function setLang(lang: Lang): void {
  if (locale.lang === lang && document.documentElement.lang === lang) return
  locale.lang = lang
  document.documentElement.lang = lang
}

export const currentLang = (): Lang => locale.lang

export const t = (key: MessageKey, params?: Params): string => translate(locale.lang, key, params)
