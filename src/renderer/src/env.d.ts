/// <reference types="vite/client" />
import type { HTMLAttributes } from 'svelte/elements'

import type {
  AddressMode,
  Command,
  IntroState,
  MiniState,
  OverlayMessage,
  SettingsState,
  UiState,
} from '../../shared/types'

// Extension buttons (web component from electron-chrome-extensions, inserted by preload).
declare module 'svelte/elements' {
  interface SvelteHTMLElements {
    'browser-action-list': HTMLAttributes<HTMLElement> & { partition?: string; alignment?: string; tab?: string }
  }
}

declare global {
  interface Window {
    nook: {
      platform: string
      cmd(command: Command): void
      on(channel: 'state', fn: (state: UiState) => void): void
      on(channel: 'focus-address', fn: (mode: AddressMode) => void): void
      on(channel: 'start-rename', fn: (workspaceId: string) => void): void
      on(channel: 'icon-picker', fn: (workspaceId: string) => void): void
      on(channel: 'color-picker', fn: (workspaceId: string) => void): void
      on(channel: 'overlay', fn: (state: OverlayMessage) => void): void
      on(channel: 'settings', fn: (state: SettingsState) => void): void
      on(channel: 'mini', fn: (state: MiniState) => void): void
      on(channel: 'intro', fn: (state: IntroState) => void): void
    }
  }
}

export {}
