// Налаштування приватності для кожної сесії (кожен простір має власну сесію).
//
// Тут єдиний власник мережевих обробників сесії. Electron дозволяє лише один обробник
// на кожну подію webRequest (новий тихо замінює старий), тому етапи викликаються по черзі
// з одного місця:
//
//   onBeforeRequest:     тайм-аут HTTPS → HTTPS (http→https) → блокування реклами й трекерів
//   onBeforeSendHeaders: сигнали «не відстежувати» (GPC, DNT)
//   onHeadersReceived:   CSP-правила блокувальника
//
// Дозволи сайтів (камера, геолокація…) налаштовує Browser: йому потрібні вкладки,
// інтерфейс і збережені рішення простору. Див. permissions.ts.
import type { Session } from 'electron'
import { enableAdblock, filterHeaders, filterRequest } from './adblock'
import { failFast, httpsUpgrade } from './https'

const hardened = new WeakSet<Session>()

export function harden(ses: Session): void {
  if (hardened.has(ses)) return
  hardened.add(ses)

  // Перевірка орфографії в Electron завантажує словники із серверів Google.
  ses.setSpellCheckerEnabled(false)

  ses.webRequest.onBeforeRequest((details, callback) => {
    if (failFast(details)) return callback({ cancel: true })
    const https = httpsUpgrade(details)
    if (https) return callback({ redirectURL: https })
    filterRequest(details, callback)
  })

  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = details.requestHeaders
    headers['Sec-GPC'] = '1'
    headers['DNT'] = '1'
    callback({ requestHeaders: headers })
  })

  ses.webRequest.onHeadersReceived((details, callback) => filterHeaders(details, callback))

  // Косметичні фільтри блокувальника (preload-скрипт у сторінках).
  enableAdblock(ses)
}
