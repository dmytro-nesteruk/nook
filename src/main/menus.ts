// Application menu. The menu itself is hidden, but its keyboard shortcuts always work,
// even when focus is on a site's page.
import { Menu } from 'electron'
import type { MenuItemConstructorOptions } from 'electron'

import type { Browser } from './browser'
import { tr } from './i18n'

export function buildAppMenu(b: Browser): Menu {
  const workspaceItems: MenuItemConstructorOptions[] = Array.from({ length: 9 }, (_, i) => ({
    label: tr('ws.numbered', { n: i + 1 }),
    accelerator: `CmdOrCtrl+${i + 1}`,
    click: () => b.switchWorkspaceIndex(i),
  }))

  const template: MenuItemConstructorOptions[] = [
    {
      label: tr('menu.file'),
      submenu: [
        { label: tr('menu.newTab'), accelerator: 'CmdOrCtrl+T', click: () => b.focusAddress('new') },
        { label: tr('menu.mini'), accelerator: 'CmdOrCtrl+Alt+N', click: () => b.openMini() },
        { label: tr('menu.reopenTab'), accelerator: 'CmdOrCtrl+Shift+T', click: () => b.reopenClosed() },
        { label: tr('menu.closeTab'), accelerator: 'CmdOrCtrl+W', click: () => b.closeActiveTab() },
        { label: tr('menu.address'), accelerator: 'CmdOrCtrl+L', click: () => b.focusAddress('edit') },
        { label: tr('menu.palette'), accelerator: 'CmdOrCtrl+K', click: () => b.togglePalette() },
        { label: tr('menu.settings'), accelerator: 'CmdOrCtrl+,', click: () => b.openSettings() },
        { type: 'separator' },
        { label: tr('menu.quit'), role: 'quit' },
      ],
    },
    {
      label: tr('menu.edit'),
      submenu: [
        { label: tr('menu.undo'), role: 'undo' },
        { label: tr('menu.redo'), role: 'redo' },
        { type: 'separator' },
        { label: tr('edit.cut'), role: 'cut' },
        { label: tr('edit.copy'), role: 'copy' },
        { label: tr('edit.paste'), role: 'paste' },
        { label: tr('edit.selectAll'), role: 'selectAll' },
        { type: 'separator' },
        { label: tr('menu.find'), accelerator: 'CmdOrCtrl+F', click: () => b.openFind() },
        { label: tr('menu.findNext'), accelerator: 'F3', click: () => b.findStep(1) },
        { label: tr('menu.findPrev'), accelerator: 'Shift+F3', click: () => b.findStep(-1) },
        { label: tr('menu.findNext'), accelerator: 'CmdOrCtrl+G', click: () => b.findStep(1) },
        { label: tr('menu.findPrev'), accelerator: 'CmdOrCtrl+Shift+G', click: () => b.findStep(-1) },
      ],
    },
    {
      label: tr('menu.view'),
      submenu: [
        { label: tr('menu.reload'), accelerator: 'CmdOrCtrl+R', click: () => b.reload(false) },
        { label: tr('menu.reloadHard'), accelerator: 'CmdOrCtrl+Shift+R', click: () => b.reload(true) },
        { label: tr('nav.back'), accelerator: 'Alt+Left', click: () => b.back() },
        { label: tr('nav.forward'), accelerator: 'Alt+Right', click: () => b.forward() },
        { type: 'separator' },
        { label: tr('menu.toggleSidebar'), accelerator: 'CmdOrCtrl+S', click: () => b.toggleSidebar() },
        { label: tr('menu.zoomIn'), accelerator: 'CmdOrCtrl+=', click: () => b.zoom(0.5) },
        { label: tr('menu.zoomOut'), accelerator: 'CmdOrCtrl+-', click: () => b.zoom(-0.5) },
        { label: tr('menu.zoomReset'), accelerator: 'CmdOrCtrl+0', click: () => b.zoom(0) },
        { type: 'separator' },
        { label: tr('menu.devtools'), accelerator: 'F12', click: () => b.devtools() },
        { label: tr('menu.uiDevtools'), accelerator: 'CmdOrCtrl+Alt+Shift+I', click: () => b.uiDevtools() },
      ],
    },
    {
      label: tr('menu.tabs'),
      submenu: [
        { label: tr('menu.nextTab'), accelerator: 'Ctrl+Tab', click: () => b.cycleTab(1) },
        { label: tr('menu.prevTab'), accelerator: 'Ctrl+Shift+Tab', click: () => b.cycleTab(-1) },
        { label: tr('menu.togglePin'), accelerator: 'CmdOrCtrl+D', click: () => b.togglePinActive() },
      ],
    },
    {
      label: tr('menu.spaces'),
      submenu: [
        { label: tr('menu.newSpace'), click: () => b.addWorkspace() },
        { label: tr('menu.tempSpace'), accelerator: 'CmdOrCtrl+Shift+N', click: () => b.addTempWorkspace() },
        { type: 'separator' },
        ...workspaceItems,
      ],
    },
  ]
  return Menu.buildFromTemplate(template)
}
