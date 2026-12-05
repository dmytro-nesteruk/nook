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
    },
  },
  renderer: {
    plugins: [svelte()],
    build: {
      rollupOptions: {
        // Pages: the window UI, the overlay above the site (find, palette), the settings window,
        // the mini window bar.
        input: {
          index: resolve(__dirname, 'src/renderer/index.html'),
          overlay: resolve(__dirname, 'src/renderer/overlay.html'),
          settings: resolve(__dirname, 'src/renderer/settings.html'),
          mini: resolve(__dirname, 'src/renderer/mini.html'),
        },
      },
    },
  },
})
