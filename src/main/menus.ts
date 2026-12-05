// Меню програми. Саме меню приховане, але його гарячі клавіші працюють завжди,
// навіть коли фокус на сторінці сайту.
import { Menu } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'
import type { Browser } from './browser'

export function buildAppMenu(b: Browser): Menu {
  const workspaceItems: MenuItemConstructorOptions[] = Array.from({ length: 9 }, (_, i) => ({
    label: `Простір ${i + 1}`,
    accelerator: `CmdOrCtrl+${i + 1}`,
    click: () => b.switchWorkspaceIndex(i),
  }))

  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Файл',
      submenu: [
        { label: 'Нова вкладка', accelerator: 'CmdOrCtrl+T', click: () => b.focusAddress('new') },
        { label: 'Міні-вікно', accelerator: 'CmdOrCtrl+Alt+N', click: () => b.openMini() },
        { label: 'Відкрити закриту вкладку', accelerator: 'CmdOrCtrl+Shift+T', click: () => b.reopenClosed() },
        { label: 'Закрити вкладку', accelerator: 'CmdOrCtrl+W', click: () => b.closeActiveTab() },
        { label: 'Адресний рядок', accelerator: 'CmdOrCtrl+L', click: () => b.focusAddress('edit') },
        { label: 'Палітра команд', accelerator: 'CmdOrCtrl+K', click: () => b.togglePalette() },
        { label: 'Налаштування', accelerator: 'CmdOrCtrl+,', click: () => b.openSettings() },
        { type: 'separator' },
        { label: 'Вийти', role: 'quit' },
      ],
    },
    {
      label: 'Правка',
      submenu: [
        { label: 'Скасувати', role: 'undo' },
        { label: 'Повторити', role: 'redo' },
        { type: 'separator' },
        { label: 'Вирізати', role: 'cut' },
        { label: 'Копіювати', role: 'copy' },
        { label: 'Вставити', role: 'paste' },
        { label: 'Виділити все', role: 'selectAll' },
        { type: 'separator' },
        { label: 'Знайти на сторінці', accelerator: 'CmdOrCtrl+F', click: () => b.openFind() },
        { label: 'Знайти далі', accelerator: 'F3', click: () => b.findStep(1) },
        { label: 'Знайти попереднє', accelerator: 'Shift+F3', click: () => b.findStep(-1) },
        { label: 'Знайти далі', accelerator: 'CmdOrCtrl+G', click: () => b.findStep(1) },
        { label: 'Знайти попереднє', accelerator: 'CmdOrCtrl+Shift+G', click: () => b.findStep(-1) },
      ],
    },
    {
      label: 'Вигляд',
      submenu: [
        { label: 'Перезавантажити', accelerator: 'CmdOrCtrl+R', click: () => b.reload(false) },
        { label: 'Перезавантажити без кешу', accelerator: 'CmdOrCtrl+Shift+R', click: () => b.reload(true) },
        { label: 'Назад', accelerator: 'Alt+Left', click: () => b.back() },
        { label: 'Вперед', accelerator: 'Alt+Right', click: () => b.forward() },
        { type: 'separator' },
        { label: 'Сховати або показати панель', accelerator: 'CmdOrCtrl+S', click: () => b.toggleSidebar() },
        { label: 'Збільшити', accelerator: 'CmdOrCtrl+=', click: () => b.zoom(0.5) },
        { label: 'Зменшити', accelerator: 'CmdOrCtrl+-', click: () => b.zoom(-0.5) },
        { label: 'Скинути масштаб', accelerator: 'CmdOrCtrl+0', click: () => b.zoom(0) },
        { type: 'separator' },
        { label: 'Інструменти розробника', accelerator: 'F12', click: () => b.devtools() },
        { label: 'Інструменти розробника для інтерфейсу', accelerator: 'CmdOrCtrl+Alt+Shift+I', click: () => b.uiDevtools() },
      ],
    },
    {
      label: 'Вкладки',
      submenu: [
        { label: 'Наступна', accelerator: 'Ctrl+Tab', click: () => b.cycleTab(1) },
        { label: 'Попередня', accelerator: 'Ctrl+Shift+Tab', click: () => b.cycleTab(-1) },
        { label: 'Закріпити або відкріпити', accelerator: 'CmdOrCtrl+D', click: () => b.togglePinActive() },
      ],
    },
    {
      label: 'Простори',
      submenu: [
        { label: 'Новий простір', click: () => b.addWorkspace() },
        { label: 'Тимчасовий простір', accelerator: 'CmdOrCtrl+Shift+N', click: () => b.addTempWorkspace() },
        { type: 'separator' },
        ...workspaceItems,
      ],
    },
  ]
  return Menu.buildFromTemplate(template)
}
