// Encrypted DNS (DNS-over-HTTPS). To open a site, the browser first asks a DNS server
// for its IP address. A regular DNS query travels in plain text, so the ISP or a public
// Wi-Fi network sees every domain, even when the sites themselves are opened over HTTPS.
// DoH wraps these queries in HTTPS to the chosen server.
//
// The setting is global for the whole browser (all spaces): Chromium has a single DNS resolver.
import { app } from 'electron'

import type { DnsProvider } from '../shared/types'

/** DoH server addresses (RFC 8484 templates). */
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
  // 'secure' rather than 'automatic': if the DoH server is unreachable, the site won't open, but
  // the query won't silently fall back to plain DNS. Chromium resolves the server itself (dns.quad9.net)
  // once via the system DNS: otherwise there's no way to reach it.
  app.configureHostResolver({ secureDnsMode: 'secure', secureDnsServers: [TEMPLATES[provider]] })
}
