const { contextBridge, ipcRenderer } = require('electron');
// Menus and dialogs consume Escape before it reaches the window.
window.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.defaultPrevented) ipcRenderer.send('hide-menu-bar-panel');
});
contextBridge.exposeInMainWorld('routerDesktop', {
  showNativeMenu: request => ipcRenderer.invoke('show-native-menu', request),
  startupSettings: () => ipcRenderer.invoke('startup-settings'),
  setStartupSettings: enabled => ipcRenderer.invoke('set-startup-settings', enabled),
  menuBarMode: () => ipcRenderer.invoke('menu-bar-mode'),
  setMenuBarMode: mode => ipcRenderer.invoke('set-menu-bar-mode', mode),
  openMainWindow: () => ipcRenderer.invoke('open-main-window'),
  checkUpdates: manual => ipcRenderer.invoke('check-updates', manual),
  skipUpdate: version => ipcRenderer.invoke('skip-update', version),
  installUpdate: version => ipcRenderer.invoke('install-update', version),
  onUpdateStatus: callback => { const handler = (_event,state) => callback(state); ipcRenderer.on('update-status',handler); return () => ipcRenderer.removeListener('update-status',handler); },
  openUpdateNotes: version => ipcRenderer.invoke('open-update-notes', version),
  downloadUpdate: version => ipcRenderer.invoke('download-update', version),
  openPublisher: () => ipcRenderer.invoke('open-publisher'),
  openRepository: () => ipcRenderer.invoke('open-repository'),
  openIssues: () => ipcRenderer.invoke('open-issues'),
  openLicenses: () => ipcRenderer.invoke('open-licenses'),
  onPopoverOpen: callback => { const handler = () => callback(); ipcRenderer.on('focus-popover', handler); return () => ipcRenderer.removeListener('focus-popover', handler); },
  onShowAbout: callback => { const handler = () => callback(); ipcRenderer.on('show-about', handler); return () => ipcRenderer.removeListener('show-about', handler); },
  integratedTitleBar: ['darwin', 'win32'].includes(process.platform),
  titleBarPlatform: process.platform,
  toolbarDrag: phase => ipcRenderer.send('toolbar-drag',phase),
  openProject: (shortName,destination,region) => ipcRenderer.invoke('open-project',shortName,destination,region),
  openOAuth: url => ipcRenderer.invoke('open-oauth', url),
  setTheme: theme => ipcRenderer.invoke('set-theme',theme),
  copyClientConfig: format => ipcRenderer.invoke('copy-client-config',format),
  clientDownload: id => ipcRenderer.invoke('client-download',id),
  clientStatus: () => ipcRenderer.invoke('client-status'),
  connectClient: id => ipcRenderer.invoke('connect-client', id)
});
