'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('classicSwitch', {
  getState: () => ipcRenderer.invoke('switch:get-state'),
  toggleServer: () => ipcRenderer.invoke('switch:toggle'),
  retryTunnel: () => ipcRenderer.invoke('switch:retry-tunnel'),
  devTunnelLogin: () => ipcRenderer.invoke('switch:devtunnel-login'),
  updateConfig: (partial) => ipcRenderer.invoke('switch:update-config', partial),
  clearLogs: () => ipcRenderer.invoke('switch:clear-logs'),
  openSystemUrl: (url) => ipcRenderer.invoke('switch:open-url', url),
  chooseProjectDir: () => ipcRenderer.invoke('switch:choose-project-dir'),
  onStatus: (callback) => {
    const handler = (_event, status) => callback(status);
    ipcRenderer.on('switch:status', handler);
    return () => ipcRenderer.removeListener('switch:status', handler);
  },
  onLog: (callback) => {
    const handler = (_event, entry) => callback(entry);
    ipcRenderer.on('switch:log', handler);
    return () => ipcRenderer.removeListener('switch:log', handler);
  },
  onLogsCleared: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('switch:logs-cleared', handler);
    return () => ipcRenderer.removeListener('switch:logs-cleared', handler);
  },
});
