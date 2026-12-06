import { resolve } from 'node:path'

import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'electron-vite'

export default defineConfig({
  main: {},
  preload: {
    build: {
      // The preload runs in a sandbox and can't load a module from node_modules at runtime:
      // the extension buttons code is bundled into the preload itself.
      externalizeDeps: { exclude: ['electron-chrome-extensions'] },
      rollupOptions: {
        // index: our windows (UI, settings, mini window bar); site: web pages on macOS (passkeys).
        input: {
          index: resolve(__dirname, 'src/preload/index.ts'),
          site: resolve(__dirname, 'src/preload/site.ts'),
          protect: resolve(__dirname, 'src/preload/protect.ts'),
        },
      },
    },
  },
  renderer: {
    plugins: [svelte()],
    build: {
      rollupOptions: {
        // Pages: the window UI, the overlay above the site (find, palette), the settings window,
        // the mini window bar, the welcome / What's new screen.
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          overlay: resolve(__dirname, 'src/renderer/overlay.html'),
          settings: resolve(__dirname, 'src/renderer/settings.html'),
          mini: resolve(__dirname, 'src/renderer/mini.html'),
          intro: resolve(__dirname, 'src/renderer/intro.html'),
        },
      },
    },
  },
})
