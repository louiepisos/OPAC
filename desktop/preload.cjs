// the bridge between the catalog screens and the windows app.
// the screens see it as window.opacDesktop (see resources/js/lib/desktop.js).
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('opacDesktop', {
  isDesktop: true,
  version: ipcRenderer.sendSync('opac:version'),
  autoPrint: () => ipcRenderer.sendSync('opac:autoPrint'),
  getConfig: () => ipcRenderer.invoke('opac:getConfig'),
  setConfig: (patch) => ipcRenderer.invoke('opac:setConfig', patch),
  getPrinters: () => ipcRenderer.invoke('opac:getPrinters'),
  lanUrls: () => ipcRenderer.invoke('opac:lanUrls'),
  printSlip: (opts) => ipcRenderer.invoke('opac:printSlip', opts),
  openSlip: (opts) => ipcRenderer.invoke('opac:openSlip', opts),
  openKiosk: () => ipcRenderer.invoke('opac:openKiosk'),
  openDataFolder: () => ipcRenderer.invoke('opac:openDataFolder'),
  backupDatabase: () => ipcRenderer.invoke('opac:backup'),
  backupStatus: () => ipcRenderer.invoke('opac:backupStatus'),
  backupNow: () => ipcRenderer.invoke('opac:backupNow'),
  setAutoBackup: (on) => ipcRenderer.invoke('opac:setAutoBackup', on),
  useGoogleDrive: () => ipcRenderer.invoke('opac:useGoogleDrive'),
  chooseBackupFolder: () => ipcRenderer.invoke('opac:chooseBackupFolder'),
  openBackupFolder: () => ipcRenderer.invoke('opac:openBackupFolder'),
  restoreDatabase: () => ipcRenderer.invoke('opac:restore'),
  getStartup: () => ipcRenderer.invoke('opac:getStartup'),
  setStartup: (on) => ipcRenderer.invoke('opac:setStartup', on),
});
