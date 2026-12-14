'use strict';

const { app, BrowserWindow, Menu, Tray, clipboard, dialog, ipcMain, nativeImage, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { ClassicServerManager } = require('./server-manager');

const APP_TITLE = 'DigiPath Classic Switch';
const ICON_PATH = path.join(__dirname, 'assets', 'seal-of-vinzons.png');

let mainWindow = null;
let tray = null;
let manager = null;
let isQuitting = false;
let hasShownTrayNotice = false;

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'classic-switch-settings.json');
}

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(getSettingsPath(), 'utf8'));
  } catch {
    return {};
  }
}

function saveSettings(partial) {
  try {
    const next = { ...loadSettings(), ...partial };
    fs.mkdirSync(path.dirname(getSettingsPath()), { recursive: true });
    fs.writeFileSync(getSettingsPath(), JSON.stringify(next, null, 2), 'utf8');
  } catch {
    // Best-effort persistence
  }
}

function getAppIcon(size) {
  const img = nativeImage.createFromPath(ICON_PATH);
  if (size && !img.isEmpty()) {
    return img.resize({ width: size, height: size, quality: 'best' });
  }
  return img;
}

function isServerActive() {
  return Boolean(manager && (manager.state === 'running' || manager.state === 'starting'));
}

function showMainWindow() {
  if (!mainWindow) {
    createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function updateTray() {
  if (!tray || !manager) return;
  const status = manager.getStatus();
  const active = status.state === 'running' || status.state === 'starting';
  const tunnelLabel =
    status.tunnelState === 'public'
      ? 'Public Port 5000: LIVE'
      : status.tunnelState === 'connecting'
        ? 'Public Port 5000: Connecting...'
        : 'Public Port 5000: Off';

  const statusLabel =
    status.state === 'running'
      ? `Online (Port ${status.port}) • ${tunnelLabel}`
      : status.state === 'starting'
        ? 'Starting backend...'
        : status.state === 'stopping'
          ? 'Stopping...'
          : status.state === 'error'
            ? 'Error'
            : 'Offline';

  tray.setToolTip(`${APP_TITLE} — ${statusLabel}`);

  const menu = Menu.buildFromTemplate([
    { label: statusLabel, enabled: false },
    { type: 'separator' },
    { label: 'Show Switch Window', click: () => showMainWindow() },
    {
      label: active ? 'Turn OFF (Stop Server & Port)' : 'Turn ON (Server + Public Port)',
      enabled: status.state !== 'stopping',
      click: () => (active ? manager.stop() : manager.start()),
    },
    {
      label: 'Copy Public Backend URL',
      enabled: Boolean(status.tunnelUrl),
      click: () => {
        if (status.tunnelUrl) clipboard.writeText(status.tunnelUrl);
      },
    },
    {
      label: 'Open DigiPath App',
      enabled: status.state === 'running',
      click: () => {
        if (status.openUrl) shell.openExternal(status.openUrl);
      },
    },
    { type: 'separator' },
    {
      label: active ? 'Quit (Stop Server & Tunnel)' : 'Quit',
      click: () => quitCleanly(),
    },
  ]);

  tray.setContextMenu(menu);
}

function createTray() {
  if (tray) return;
  tray = new Tray(getAppIcon(32));
  tray.on('click', () => {
    if (mainWindow && mainWindow.isVisible() && mainWindow.isFocused()) {
      mainWindow.hide();
    } else {
      showMainWindow();
    }
  });
  tray.on('double-click', () => showMainWindow());
  updateTray();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 660,
    height: 780,
    minWidth: 520,
    minHeight: 620,
    title: APP_TITLE,
    icon: getAppIcon(),
    backgroundColor: '#f1f5f9',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  mainWindow.once('ready-to-show', () => {
    if (mainWindow) mainWindow.show();
  });

  mainWindow.on('close', (event) => {
    if (isQuitting) return;
    if (isServerActive()) {
      event.preventDefault();
      mainWindow.hide();
      if (!hasShownTrayNotice && tray && process.platform === 'win32') {
        hasShownTrayNotice = true;
        tray.displayBalloon({
          icon: getAppIcon(64),
          title: APP_TITLE,
          content: 'Backend and public port 5000 stay running in the tray. Click the tray icon to reopen or stop.',
        });
      }
      return;
    }
    isQuitting = true;
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

async function quitCleanly() {
  if (isQuitting) return;
  isQuitting = true;
  if (manager && manager.state !== 'stopped') {
    await manager.stop();
  }
  if (tray) {
    tray.destroy();
    tray = null;
  }
  app.quit();
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function registerIpc() {
  ipcMain.handle('switch:get-state', async () => ({
    status: manager.getStatus(),
    logs: manager.getLogs(),
  }));

  ipcMain.handle('switch:toggle', async () => {
    if (manager.state === 'stopping') return manager.getStatus();
    if (manager.state === 'running' || manager.state === 'starting') return manager.stop();
    return manager.start();
  });

  ipcMain.handle('switch:retry-tunnel', async () => manager.retryTunnel());

  ipcMain.handle('switch:devtunnel-login', async () => {
    manager.launchDevTunnelLogin();
    return true;
  });

  ipcMain.handle('switch:update-config', async (_event, partial) => {
    const status = manager.updateConfig(partial || {});
    saveSettings({
      autoForwardPublic: status.autoForwardPublic,
      tunnelMode: status.tunnelMode,
      customTunnelId: status.customTunnelId,
      startDashboard: status.startDashboard,
    });
    return status;
  });

  ipcMain.handle('switch:clear-logs', async () => {
    manager.clearLogs();
    return true;
  });

  ipcMain.handle('switch:open-url', async (_event, requestedUrl) => {
    const status = manager.getStatus();
    const target = typeof requestedUrl === 'string' && /^https?:\/\//i.test(requestedUrl)
      ? requestedUrl
      : status.openUrl;
    if (target) {
      await shell.openExternal(target);
      return true;
    }
    return false;
  });

  ipcMain.handle('switch:choose-project-dir', async () => {
    if (isServerActive()) {
      return { ok: false, message: 'Turn the switch OFF before changing the project folder.' };
    }
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Select VinzonsDIGIPATH Project Folder',
      defaultPath: manager.projectDir,
      properties: ['openDirectory'],
    });
    if (result.canceled || !result.filePaths.length) {
      return { ok: false, canceled: true };
    }
    const chosen = result.filePaths[0];
    saveSettings({ projectDir: chosen });
    return { ok: true, status: manager.setProjectDir(chosen) };
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => showMainWindow());

  app.whenReady().then(async () => {
    const settings = loadSettings();
    manager = new ClassicServerManager({
      projectDir: settings.projectDir,
      autoForwardPublic: settings.autoForwardPublic,
      tunnelMode: settings.tunnelMode,
      customTunnelId: settings.customTunnelId,
      startDashboard: settings.startDashboard,
    });

    manager.on('status', (status) => {
      sendToRenderer('switch:status', status);
      updateTray();
    });
    manager.on('log', (entry) => sendToRenderer('switch:log', entry));
    manager.on('logs-cleared', () => sendToRenderer('switch:logs-cleared'));

    registerIpc();
    createTray();
    createWindow();
    await manager.probeExisting();
  });

  app.on('before-quit', async (event) => {
    if (isQuitting) return;
    if (manager && manager.state !== 'stopped') {
      event.preventDefault();
      await quitCleanly();
    }
  });

  app.on('window-all-closed', () => {
    if (!isServerActive()) app.quit();
  });
}
