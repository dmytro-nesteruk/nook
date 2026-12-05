// Сторінка помилки. Electron при невдалому завантаженні показує порожню сторінку,
// тож ми вставляємо в неї свій HTML через executeJavaScript. Адреса вкладки при цьому
// лишається тією, що не відкрилася, тож Ctrl+R просто повторює спробу.
import { tr } from './i18n'

interface ErrorInfo {
  code: number
  description: string
  url: string
  /** Адресу підмінили з http на https, і HTTPS не спрацював. */
  httpsFailed: boolean
}

const escapeHtml = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return url
  }
}

function httpVersion(url: string): string {
  const u = new URL(url)
  u.protocol = 'http:'
  if (u.port === '443') u.port = ''
  return u.toString()
}

/** Заголовок і пояснення за кодом помилки Chromium (net_error_list.h). */
function describe(info: ErrorInfo, host: string): { title: string; text: string } {
  if (info.httpsFailed) {
    return { title: tr('err.httpsTitle'), text: tr('err.httpsText', { host }) }
  }
  const c = info.code
  if (c <= -200 && c > -300) {
    return { title: tr('err.certTitle'), text: tr('err.certText', { host }) }
  }
  switch (c) {
    case -106:
      return { title: tr('err.offlineTitle'), text: tr('err.offlineText') }
    case -105:
    case -137:
      return { title: tr('err.notFoundTitle'), text: tr('err.notFoundText', { host }) }
    case -310:
      return { title: tr('err.redirectsTitle'), text: tr('err.redirectsText', { host }) }
    case -7:
    case -118:
    case -102:
    case -101:
    case -100:
    case -324:
      return { title: tr('err.noResponseTitle'), text: tr('err.noResponseText', { host }) }
    default:
      return { title: tr('err.otherTitle'), text: tr('err.otherText', { host }) }
  }
}

/** Скрипт для executeJavaScript, що замінює вміст сторінки на сторінку помилки. */
export function errorPageScript(info: ErrorInfo): string {
  const host = hostOf(info.url)
  const { title, text } = describe(info, host)
  const buttons = info.httpsFailed
    ? `<a class="btn primary" href="${escapeHtml(info.url)}">${escapeHtml(tr('err.retry'))}</a>
       <a class="btn" href="${escapeHtml(httpVersion(info.url))}">${escapeHtml(tr('err.continueHttp'))}</a>`
    : `<a class="btn primary" href="${escapeHtml(info.url)}">${escapeHtml(tr('err.retry'))}</a>
       <a class="btn" id="back" href="#">${escapeHtml(tr('err.back'))}</a>`

  const html = `<head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    :root { color-scheme: light dark; font: 15px/1.5 'Segoe UI Variable Text', 'Segoe UI', system-ui, sans-serif; }
    body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: Canvas; color: CanvasText; }
    main { max-width: 520px; padding: 32px; }
    h1 { font-size: 22px; margin: 0 0 10px; }
    p { margin: 0 0 8px; opacity: .8; }
    .code { font-size: 12px; opacity: .5; margin-top: 16px; }
    .row { display: flex; gap: 8px; margin-top: 22px; }
    .btn { padding: 8px 16px; border-radius: 8px; text-decoration: none; color: inherit;
           background: color-mix(in srgb, CanvasText 8%, transparent); font-weight: 600; }
    .btn.primary { background: #7c5cff; color: #fff; }
  </style></head><body><main>
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(text)}</p>
    <div class="row">${buttons}</div>
    <div class="code">${escapeHtml(info.description)} (${info.code})</div>
  </main></body>`

  return `document.documentElement.innerHTML = ${JSON.stringify(html)};
    document.getElementById('back')?.addEventListener('click', (e) => { e.preventDefault(); history.back() });`
}
