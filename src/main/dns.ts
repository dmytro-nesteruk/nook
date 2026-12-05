// Зашифрований DNS (DNS-over-HTTPS). Щоб відкрити сайт, браузер спершу питає DNS-сервер
// його IP-адресу. Звичайний DNS-запит іде відкритим текстом, тож провайдер чи публічна
// Wi-Fi мережа бачать усі домени, навіть коли самі сайти відкриваються через HTTPS.
// DoH загортає ці запити в HTTPS до обраного сервера.
//
// Налаштування глобальне для всього браузера (усіх просторів): DNS-резолвер у Chromium один.
import { app } from 'electron'
import type { DnsProvider } from '../shared/types'

/** Адреси DoH-серверів (шаблони RFC 8484). */
const TEMPLATES: Record<Exclude<DnsProvider, 'system'>, string> = {
  quad9: 'https://dns.quad9.net/dns-query',
  mullvad: 'https://dns.mullvad.net/dns-query',
  cloudflare: 'https://cloudflare-dns.com/dns-query',
}

export function applyDns(provider: DnsProvider): void {
  if (provider === 'system') {
    app.configureHostResolver({ secureDnsMode: 'off' })
    return
  }
  // 'secure', а не 'automatic': якщо DoH-сервер недоступний, сайт не відкриється, але
  // запит не піде тихо через відкритий DNS. Сам сервер (dns.quad9.net) Chromium один раз
  // знаходить через системний DNS: інакше до нього ніяк не дістатися.
  app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: [TEMPLATES[provider]] })
}
