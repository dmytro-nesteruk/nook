import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import { svelte } from '@sveltejs/vite-plugin-svelte'

export default defineConfig({
  main: {},
  preload: {
    build: {
      // Preload працює в пісочниці й не може підвантажити модуль із node_modules під час роботи:
      // код кнопок розширень вбудовуємо в сам preload.
      externalizeDeps: { exclude: ['electron-chrome-extensions'] },
    },
  },
  renderer: {
    plugins: [svelte()],
    build: {
      rollupOptions: {
        // Сторінки: інтерфейс вікна, верхній шар над сайтом (пошук, палітра), вікно налаштувань,
        // смуга міні-вікна.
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
