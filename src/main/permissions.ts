// Правила дозволів сайтів: що дозволяти мовчки, про що питати, як читати збережені рішення.
import type { PermissionKey, SitePermissions } from '../shared/types'

/**
 * Дозволяємо без запиту, як Chrome: або безпечні, або такі, що користувач і так помічає
 * (повний екран, захоплений курсор у грі).
 */
const ALWAYS_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock'])

export const isAlwaysAllowed = (permission: string): boolean => ALWAYS_ALLOW.has(permission)

/**
 * Перекладає назву дозволу Chromium у наші ключі. Порожній масив означає «не видаємо
 * взагалі» (USB, керування вікнами, доступ до локальної мережі, зовнішні протоколи…).
 * Камера й мікрофон приходять одним запитом 'media', а зберігаємо ми їх окремо.
 */
export function keysFor(permission: string, mediaTypes?: readonly string[]): PermissionKey[] {
  switch (permission) {
    case 'media': {
      const any = !mediaTypes?.length
      const keys: PermissionKey[] = []
      if (any || mediaTypes.includes('video')) keys.push('camera')
      if (any || mediaTypes.includes('audio')) keys.push('microphone')
      return keys
    }
    case 'geolocation':
    case 'geolocation-approximate':
      return ['geolocation']
    case 'notifications':
      return ['notifications']
    case 'clipboard-read':
      return ['clipboard-read']
    case 'midi':
    case 'midiSysex':
      return ['midi']
    default:
      return []
  }
}

/**
 * Рішення за збереженими налаштуваннями сайту:
 * хоч один ключ заборонено → 'deny'; усі дозволено → 'allow'; інакше треба питати.
 */
export function decide(saved: SitePermissions | undefined, keys: PermissionKey[]): 'allow' | 'deny' | 'ask' {
  if (keys.some((k) => saved?.[k] === 'deny')) return 'deny'
  if (keys.every((k) => saved?.[k] === 'allow')) return 'allow'
  return 'ask'
}

/** Origin адреси (https://example.com:8080) або null для неякісних адрес. */
export function originOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : null
  } catch {
    return null
  }
}
