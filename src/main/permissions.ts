// Site permission rules: what to allow silently, what to ask about, how to read saved decisions.
import type { PermissionKey, SitePermissions } from '../shared/types'

/**
 * Allowed without prompting, like Chrome: either harmless ones or ones the user notices anyway
 * (fullscreen, pointer lock in a game).
 */
const ALWAYS_ALLOW = new Set(['fullscreen', 'clipboard-sanitized-write', 'pointerLock', 'keyboardLock'])

export const isAlwaysAllowed = (permission: string): boolean => ALWAYS_ALLOW.has(permission)

/**
 * Maps a Chromium permission name to our keys. An empty array means “never granted
 * at all” (USB, window management, local network access, external protocols…).
 * Camera and microphone arrive as a single 'media' request, but we store them separately.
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
 * Decision based on the site's saved settings:
 * any key denied → 'deny'; all allowed → 'allow'; otherwise we need to ask.
 */
export function decide(saved: SitePermissions | undefined, keys: PermissionKey[]): 'allow' | 'deny' | 'ask' {
  if (keys.some((k) => saved?.[k] === 'deny')) return 'deny'
  if (keys.every((k) => saved?.[k] === 'allow')) return 'allow'
  return 'ask'
}

/** Origin of an address (https://example.com:8080), or null for unsuitable addresses. */
export function originOf(url: string | undefined): string | null {
  if (!url) return null
  try {
    const u = new URL(url)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : null
  } catch {
    return null
  }
}
