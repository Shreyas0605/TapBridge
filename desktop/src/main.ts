import { app, BrowserWindow, clipboard, desktopCapturer, ipcMain, Menu, nativeImage, safeStorage, screen, session, shell, Tray } from 'electron';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { parseCommand } from '../../src/core/commands';
import { KeyboardHook } from './hook';
import { perform, releaseAll } from './input';

let win: BrowserWindow | null = null;
let banner: BrowserWindow | null = null;
let tray: Tray | null = null;
let active = false;
let quitting = false;
let windowMode: 'home' | 'android' | 'windows' = 'home';
let savedHomeBounds: Electron.Rectangle | null = null;
let captureWanted = false;

const kbHook = new KeyboardHook({
  onKey: (code, down) => {
    win?.webContents.send('remote-key', code, down);
  },
  onEscape: () => {
    captureWanted = false;
    syncHook(true);
    if (win?.isFullScreen()) win.setFullScreen(false);
    win?.webContents.send('capture-escape');
  },
});

function syncHook(releaseIfStopping = false) {
  const shouldRun = captureWanted && !quitting && !!win && win.isVisible() && !win.isMinimized() && win.isFocused();
  if (shouldRun) {
    kbHook.start();
  } else {
    const released = kbHook.stop();
    if (releaseIfStopping && released.length) {
      for (const code of released) {
        win?.webContents.send('remote-key', code, false);
      }
    }
  }
}

const file = () => path.join(app.getPath('userData'), 'tapbridge.dat');
const icon = () => nativeImage.createFromPath(path.join(app.getAppPath(), 'build', 'icon.png'));
const web = { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false };

function show() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow(hidden: boolean) {
  win = new BrowserWindow({
    width: 460, height: 740, minWidth: 380, minHeight: 540, show: !hidden, title: 'TapBridge', icon: icon(),
    backgroundColor: '#101312', autoHideMenuBar: true,
    // The connection lives in this window, so it must keep running while hidden.
    webPreferences: { ...web, backgroundThrottling: false },
  });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('focus', () => syncHook());
  win.on('blur', () => {
    syncHook(true);
    win?.webContents.send('blur-release');
  });
  win.on('minimize', () => {
    syncHook(true);
    win?.webContents.send('blur-release');
  });
  win.on('hide', () => {
    syncHook(true);
    win?.webContents.send('blur-release');
  });
  win.on('leave-full-screen', () => win?.webContents.send('fullscreen', false));
  win.on('enter-full-screen', () => win?.webContents.send('fullscreen', true));
  win.on('close', (e) => {
    captureWanted = false;
    syncHook(true);
    if (quitting) return;
    e.preventDefault();
    win?.hide();
  });
}

function resizeForMode(mode: 'home' | 'android' | 'windows') {
  if (!win || mode === windowMode) return;
  if (windowMode === 'home' && mode !== 'home') savedHomeBounds = win.getBounds();
  windowMode = mode;
  if (mode === 'home') {
    if (savedHomeBounds) {
      win.setBounds(savedHomeBounds);
      savedHomeBounds = null;
    } else {
      win.setSize(460, 740);
    }
    return;
  }
  const area = screen.getDisplayMatching(win.getBounds()).workArea;
  const targetW = mode === 'windows' ? Math.min(1200, Math.max(820, area.width - 48)) : Math.min(540, area.width - 48);
  const targetH = mode === 'windows' ? Math.min(780, Math.max(560, area.height - 48)) : Math.min(860, area.height - 48);
  const x = Math.round(area.x + (area.width - targetW) / 2);
  const y = Math.round(area.y + (area.height - targetH) / 2);
  win.setBounds({ x, y, width: targetW, height: targetH });
}

function showBanner(labels: unknown) {
  closeBanner();
  const w = 340;
  const area = screen.getPrimaryDisplay().workArea;
  banner = new BrowserWindow({
    width: w, height: 60, x: Math.round(area.x + (area.width - w) / 2), y: area.y + 8,
    frame: false, transparent: true, resizable: false, skipTaskbar: true, focusable: false, alwaysOnTop: true,
    maximizable: false, minimizable: false, fullscreenable: false, hasShadow: false, webPreferences: web,
  });
  banner.setAlwaysOnTop(true, 'screen-saver');
  banner.loadFile(path.join(__dirname, 'banner.html'));
  banner.webContents.once('did-finish-load', () => banner?.webContents.send('labels', labels));
}
function closeBanner() {
  banner?.destroy();
  banner = null;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', show);
  app.on('before-quit', () => {
    quitting = true;
    captureWanted = false;
    kbHook.stop();
    releaseAll();
  });
  app.on('window-all-closed', () => {});

  app.whenReady().then(() => {
    const own = (e: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => e.sender === win?.webContents;

    session.defaultSession.setDisplayMediaRequestHandler((_req, done) => {
      const id = String(screen.getPrimaryDisplay().id);
      desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then((all) => {
        const video = all.find((s) => s.display_id === id) ?? all[0];
        if (video && active) done({ video });
        else done({});
      }, () => done({}));
    });
    session.defaultSession.setPermissionRequestHandler((wc, what, done) =>
      done(wc === win?.webContents && (what === 'media' || what === 'display-capture'))
    );

    ipcMain.handle('load', (e) => {
      if (!own(e)) return null;
      const s = screen.getPrimaryDisplay().size;
      let saved = null;
      try {
        if (existsSync(file())) {
          const raw = readFileSync(file());
          saved = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString('utf8'));
        }
      } catch {}
      return { saved, name: hostname(), locale: app.getLocale(), screen: { w: s.width, h: s.height }, login: app.getLoginItemSettings().openAtLogin };
    });
    ipcMain.on('save', (e, v) => {
      if (!own(e)) return;
      const text = JSON.stringify(v);
      writeFileSync(file(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(text) : text);
    });
    ipcMain.on('begin', (e, labels) => {
      if (!own(e)) return;
      active = true;
      showBanner(labels);
    });
    ipcMain.on('share', (e) => {
      if (own(e) && active) win?.webContents.executeJavaScript('void window.shareScreen()', true).catch(() => {});
    });
    ipcMain.on('finish', (e) => {
      if (!own(e)) return;
      if (active) releaseAll();
      active = false;
      closeBanner();
    });
    ipcMain.on('run', (e, raw) => {
      if (!own(e) || !active) return;
      const c = parseCommand(raw);
      if (c) perform(c);
    });
    ipcMain.on('show', (e) => own(e) && show());
    ipcMain.on('hide', (e) => own(e) && win?.hide());
    ipcMain.on('login', (e, on) => own(e) && app.setLoginItemSettings({ openAtLogin: !!on, args: ['--hidden'] }));
    ipcMain.on('copy', (e, text) => own(e) && clipboard.writeText(String(text ?? '')));
    ipcMain.handle('paste', (e) => (own(e) ? clipboard.readText() : ''));
    ipcMain.on('openLink', (e, url) => {
      if (!own(e) || typeof url !== 'string' || !/^https:\/\/wa\.me\//.test(url)) return;
      shell.openExternal(url).catch(() => {});
    });
    ipcMain.on('resize', (e, mode) => {
      if (!own(e)) return;
      if (mode === 'home' || mode === 'android' || mode === 'windows') {
        if (mode === 'home') {
          captureWanted = false;
          syncHook(true);
          if (win?.isFullScreen()) win.setFullScreen(false);
        }
        resizeForMode(mode);
      }
    });
    ipcMain.handle('setCapture', (e, on) => {
      if (!own(e)) return false;
      captureWanted = !!on;
      syncHook(true);
      return kbHook.active;
    });
    ipcMain.on('setFullscreen', (e, on) => {
      if (!own(e) || !win) return;
      win.setFullScreen(!!on);
    });
    ipcMain.on('stop', () => {
      // Control is cut here first, then the window tidies up.
      active = false;
      captureWanted = false;
      kbHook.stop();
      releaseAll();
      closeBanner();
      win?.webContents.send('stop');
    });
    const resized = () => {
      const s = screen.getPrimaryDisplay().size;
      win?.webContents.send('screen', { w: s.width, h: s.height });
    };
    screen.on('display-metrics-changed', resized);
    screen.on('display-added', resized);
    screen.on('display-removed', resized);

    createWindow(process.argv.includes('--hidden'));
    tray = new Tray(icon().resize({ width: 16, height: 16 }));
    tray.setToolTip('TapBridge');
    tray.on('click', show);
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open TapBridge', click: show },
        { label: 'Quit', click: () => ((quitting = true), app.quit()) },
      ])
    );
  });
}
