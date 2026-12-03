const {
  app,
  BrowserWindow,
  Tray,
  Menu,
  ipcMain,
  screen,
  dialog,
  shell,
  nativeImage,
  powerMonitor,
  globalShortcut,
} = require('electron');
const os = require('os');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const {
  ConfigStore,
  computeOverlayBounds,
  computeWidgetBounds,
} = require('./services/configStore');
const winIntegration = require('./services/windowsIntegration');
const { chatWithGemini } = require('./services/geminiService');

let configStore = null;
let settingsWin = null;
let notchWin = null;
let taskbarWin = null;
let trayPopupWin = null;
let taskbarAutoHideTimer = null;
let taskbarLeaveTimer = null;
let taskbarHideDoneTimer = null;
let taskbarAutoHidden = false;
let trayOpenedAt = 0;
let trayIsOpen = false;
let widgetWin = null;
let liveWallpaperWin = null;
let tray = null;
let isQuitting = false;
let notchExpanded = false;
let notchCollapseTimer = null;
let notchToastTimer = null;
let didGreetOnStart = false;
let lastDiscreteGpu = null;
let lastNotchHideShare = null;
let notchHiddenForFullscreen = false;
let liveWallpaperPaused = false;
let desktopActiveNow = true;
let fullscreenActiveNow = false;
let fullscreenPollTimer = null;

const dragStates = {
  notch: null,
  taskbar: null,
  widget: null,
};

if (process.platform === 'win32') {
  app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
  app.commandLine.appendSwitch('disable-features', 'HardwareMediaKeyHandling,MediaSessionService');
}

function getPreloadPath() {
  return path.join(__dirname, 'preload.js');
}

function getPrimaryDisplayBounds() {
  return screen.getPrimaryDisplay().bounds;
}

function broadcastConfig(cfg) {
  for (const win of [settingsWin, notchWin, taskbarWin, widgetWin]) {
    if (win && !win.isDestroyed()) {
      win.webContents.send('config:changed', cfg);
    }
  }
  updateTrayMenu();
}

function createTrayIcon() {
  const iconPath = path.join(__dirname, 'assets', 'icon.png');
  if (fs.existsSync(iconPath)) {
    const img = nativeImage.createFromPath(iconPath);
    if (!img.isEmpty()) return img.resize({ width: 16, height: 16 });
  }
  // Fallback 16x16 bitmap
  const size = 16;
  const buf = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const inCorner = (x < 2 || x > 13) && (y < 2 || y > 13);
      if (inCorner) {
        buf[idx + 3] = 0;
        continue;
      }
      const isBorder = x === 0 || x === 15 || y === 0 || y === 15;
      const isNotchBar = y >= 3 && y <= 5 && x >= 4 && x <= 11;
      const isTaskBar = y >= 11 && y <= 13 && x >= 3 && x <= 12;

      if (isTaskBar || isBorder) {
        // Blue->purple gradient accent (BGRA)
        const t = x / (size - 1);
        buf[idx] = Math.round(250 - t * 3); // B
        buf[idx + 1] = Math.round(165 - t * 80); // G
        buf[idx + 2] = Math.round(96 + t * 72); // R
        buf[idx + 3] = 255;
      } else if (isNotchBar) {
        buf[idx] = 240;
        buf[idx + 1] = 232;
        buf[idx + 2] = 226;
        buf[idx + 3] = 255;
      } else {
        buf[idx] = 23;
        buf[idx + 1] = 15;
        buf[idx + 2] = 11;
        buf[idx + 3] = 255;
      }
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function setOverlayBounds(win, bounds) {
  if (!win || win.isDestroyed()) return;
  const target = {
    x: Math.round(bounds.x),
    y: Math.round(bounds.y),
    width: Math.max(1, Math.round(bounds.width)),
    height: Math.max(1, Math.round(bounds.height)),
  };
  const cur = win.getBounds();
  if (cur.x === target.x && cur.y === target.y && cur.width === target.width && cur.height === target.height) {
    return;
  }
  win.setResizable(true);
  win.setMinimumSize(1, 1);
  win.setBounds(target);
  win.setResizable(false);
}

function createSettingsWindow(initialTab = null) {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (settingsWin.isMinimized()) settingsWin.restore();
    settingsWin.show();
    settingsWin.focus();
    if (initialTab) settingsWin.webContents.send('settings:navigate', initialTab);
    return;
  }

  settingsWin = new BrowserWindow({
    width: 1140,
    height: 760,
    minWidth: 920,
    minHeight: 620,
    frame: false,
    backgroundColor: '#090d14',
    show: false,
    title: 'Villy UI — Windows Enhancer',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    webPreferences: {
      preload: getPreloadPath(),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: true,
    },
  });

  settingsWin.loadFile(path.join(__dirname, 'renderer', 'settings', 'index.html'));

  settingsWin.once('ready-to-show', () => {
    settingsWin.show();
    if (initialTab) {
      settingsWin.webContents.send('settings:navigate', initialTab);
    }
  });

  settingsWin.on('closed', () => {
    settingsWin = null;
  });

  settingsWin.on('closed', () => {
    settingsWin = null;
  });
}

function getNotchBounds(cfg, expanded = false) {
  const displayBounds = getPrimaryDisplayBounds();
  const earPadding = cfg.notch.design === 'attached' ? 22 : 0;
  if (expanded && (cfg.notch.expandOnHover || cfg.notch.expandOnClick)) {
    const expW = Math.max(Number(cfg.notch.width) || 320, 500);
    const expH = Math.max(Number(cfg.notch.height) || 36, 274);
    return computeOverlayBounds(cfg.notch, displayBounds, {
      earPadding,
      overrideWidth: expW,
      overrideHeight: expH,
    });
  }
  return computeOverlayBounds(cfg.notch, displayBounds, { earPadding });
}

function syncNotchWindow(cfg) {
  if (!cfg.notch.enabled) {
    notchExpanded = false;
    clearTimeout(notchCollapseTimer);
    if (notchWin && !notchWin.isDestroyed()) {
      notchWin.destroy();
      notchWin = null;
    }
    return;
  }
  if (notchHiddenForFullscreen) {
    notchExpanded = false;
    clearTimeout(notchCollapseTimer);
    if (notchWin && !notchWin.isDestroyed()) {
      notchWin.hide();
    }
    return;
  }
  if (!cfg.notch.expandOnHover && !cfg.notch.expandOnClick) {
    notchExpanded = false;
    clearTimeout(notchCollapseTimer);
  }

  const bounds = getNotchBounds(cfg, notchExpanded);

  if (!notchWin || notchWin.isDestroyed()) {
    notchWin = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      transparent: true,
      frame: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      focusable: true,
      show: false,
      webPreferences: {
        preload: getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    notchWin.setContentProtection(cfg.notch.hideInScreenShare !== false);
    notchWin.setAlwaysOnTop(true, 'screen-saver');
    notchWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
    notchWin.loadFile(path.join(__dirname, 'renderer', 'notch', 'index.html'));
    notchWin.once('ready-to-show', () => {
      if (notchWin && !notchWin.isDestroyed() && configStore.get().notch.enabled && !notchHiddenForFullscreen) {
        notchWin.showInactive();
        notchWin.setContentProtection(configStore.get().notch.hideInScreenShare !== false);
        notchWin.setAlwaysOnTop(true, 'screen-saver');
        notchWin.webContents.send('config:changed', configStore.get());
        if (!didGreetOnStart && process.env.LUMINA_SMOKE_TEST !== '1') {
          didGreetOnStart = true;
          setTimeout(() => {
            const c = configStore.get();
            const hr = new Date().getHours();
            const salutation = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : hr < 21 ? 'Good evening' : 'Still up';
            const uName = c.startup && c.startup.userName ? c.startup.userName.trim() : '';
            const title = uName ? `${salutation}, ${uName}!` : `${salutation}!`;
            sendNotchToast({ kind: 'greet', title, subtitle: 'Villy is ready', durationMs: 4200 });
          }, 900);
        }
      }
    });
    notchWin.on('closed', () => {
      notchWin = null;
    });
  } else {
    setOverlayBounds(notchWin, bounds);
    if (!notchWin.isVisible()) notchWin.showInactive();
  }
}

function sendNotchToast(payload) {
  if (process.env.LUMINA_SMOKE_TEST === '1') return;
  const cfg = configStore ? configStore.get() : null;
  if (!cfg || !cfg.notch.enabled || notchHiddenForFullscreen || notchExpanded) return;
  if (!notchWin || notchWin.isDestroyed()) return;

  if (!notchWin.isVisible()) notchWin.showInactive();
  notchWin.setAlwaysOnTop(true, 'screen-saver');
  notchWin.webContents.send('notch:toast', payload);
}

function stopTaskbarAutoHide() {
  clearInterval(taskbarAutoHideTimer);
  taskbarAutoHideTimer = null;
  clearTimeout(taskbarLeaveTimer);
  taskbarLeaveTimer = null;
  clearTimeout(taskbarHideDoneTimer);
  taskbarHideDoneTimer = null;
  taskbarAutoHidden = false;
}

function showTaskbarAnimated() {
  if (!taskbarWin || taskbarWin.isDestroyed()) return;
  clearTimeout(taskbarHideDoneTimer);
  taskbarHideDoneTimer = null;
  taskbarAutoHidden = false;
  if (!taskbarWin.isVisible()) {
    taskbarWin.webContents.send('taskbar:slide', { hidden: true, immediate: true });
    taskbarWin.showInactive();
    taskbarWin.setAlwaysOnTop(true, 'screen-saver');
    setTimeout(() => {
      if (taskbarWin && !taskbarWin.isDestroyed() && !taskbarAutoHidden) {
        taskbarWin.webContents.send('taskbar:slide', { hidden: false });
      }
    }, 24);
  } else {
    taskbarWin.setAlwaysOnTop(true, 'screen-saver');
    taskbarWin.webContents.send('taskbar:slide', { hidden: false });
  }
}

function hideTaskbarAnimated() {
  if (!taskbarWin || taskbarWin.isDestroyed() || taskbarAutoHidden) return;
  taskbarAutoHidden = true;
  taskbarWin.webContents.send('taskbar:slide', { hidden: true });
  clearTimeout(taskbarHideDoneTimer);
  taskbarHideDoneTimer = setTimeout(() => {
    taskbarHideDoneTimer = null;
    if (taskbarWin && !taskbarWin.isDestroyed() && taskbarAutoHidden) {
      taskbarWin.hide();
    }
  }, 260);
}

function syncTaskbarAutoHide(cfg) {
  if (process.env.LUMINA_SMOKE_TEST === '1' || !cfg.taskbar || !cfg.taskbar.enabled || !cfg.taskbar.autoHide) {
    stopTaskbarAutoHide();
    if (taskbarWin && !taskbarWin.isDestroyed()) {
      taskbarWin.webContents.send('taskbar:slide', { hidden: false });
    }
    return;
  }
  if (taskbarAutoHideTimer) return;

  taskbarAutoHideTimer = setInterval(() => {
    if (isQuitting || !taskbarWin || taskbarWin.isDestroyed()) return;
    const curCfg = configStore.get();
    if (!curCfg.taskbar.enabled || !curCfg.taskbar.autoHide || fullscreenActiveNow) {
      if (fullscreenActiveNow && taskbarWin.isVisible()) taskbarWin.hide();
      return;
    }

    const display = getPrimaryDisplayBounds();
    const cursor = screen.getCursorScreenPoint();
    const tb = taskbarWin.getBounds();
    const isTop = String(curCfg.taskbar.positionPreset || 'bottom-center').startsWith('top');

    const nearEdge = isTop
      ? cursor.y <= display.y + 4
      : cursor.y >= display.y + display.height - 5;
    const insideTb =
      cursor.x >= tb.x &&
      cursor.x <= tb.x + tb.width &&
      cursor.y >= tb.y &&
      cursor.y <= tb.y + tb.height;
    const trayOpen = Boolean(trayPopupWin && !trayPopupWin.isDestroyed() && trayPopupWin.isVisible());

    if (nearEdge || insideTb || trayOpen) {
      clearTimeout(taskbarLeaveTimer);
      taskbarLeaveTimer = null;
      showTaskbarAnimated();
    } else if (taskbarWin.isVisible() && !taskbarAutoHidden && !taskbarLeaveTimer) {
      taskbarLeaveTimer = setTimeout(() => {
        taskbarLeaveTimer = null;
        if (!taskbarWin || taskbarWin.isDestroyed()) return;
        const c2 = configStore.get();
        if (!c2.taskbar.enabled || !c2.taskbar.autoHide) return;
        const trayStillOpen = Boolean(trayPopupWin && !trayPopupWin.isDestroyed() && trayPopupWin.isVisible());
        if (!trayStillOpen && taskbarWin.isVisible()) {
          hideTaskbarAnimated();
        }
      }, 420);
    }
  }, 120);
}

function syncTaskbarWindow(_cfg) {
  stopTaskbarAutoHide();
  if (trayPopupWin && !trayPopupWin.isDestroyed()) {
    trayPopupWin.destroy();
    trayPopupWin = null;
  }
  if (taskbarWin && !taskbarWin.isDestroyed()) {
    taskbarWin.destroy();
    taskbarWin = null;
  }
}

function isWidgetVisibleOnScreen(cfg) {
  if (!cfg.widget.enabled) return false;
  if (process.env.LUMINA_SMOKE_TEST === '1') return true;
  if (fullscreenActiveNow && !cfg.widget.alwaysOnTop) return false;
  return true;
}

let lastWidgetAlwaysOnTop = null;
function positionWidgetZOrder(cfg) {
  if (!widgetWin || widgetWin.isDestroyed()) return;
  if (process.env.LUMINA_SMOKE_TEST === '1') return;
  const wantTop = Boolean(cfg.widget.alwaysOnTop);
  if (lastWidgetAlwaysOnTop === wantTop) return;
  lastWidgetAlwaysOnTop = wantTop;
  const hwnd = getNativeHwndNumber(widgetWin);
  if (wantTop) {
    winIntegration.detachLiveWallpaper(hwnd).catch(() => {});
    widgetWin.setAlwaysOnTop(true, 'floating');
  } else {
    widgetWin.setAlwaysOnTop(false);
    winIntegration.sendWindowToBottom(hwnd);
  }
}

function syncWidgetWindow(cfg) {
  if (!cfg.widget.enabled) {
    lastWidgetAlwaysOnTop = null;
    if (widgetWin && !widgetWin.isDestroyed()) {
      winIntegration.detachLiveWallpaper(getNativeHwndNumber(widgetWin)).catch(() => {});
      widgetWin.destroy();
      widgetWin = null;
    }
    return;
  }

  const bounds = computeWidgetBounds(cfg.widget, getPrimaryDisplayBounds());
  const shouldShow = isWidgetVisibleOnScreen(cfg);

  if (!widgetWin || widgetWin.isDestroyed()) {
    widgetWin = new BrowserWindow({
      x: bounds.x,
      y: bounds.y,
      width: bounds.width,
      height: bounds.height,
      transparent: true,
      frame: false,
      alwaysOnTop: Boolean(cfg.widget.alwaysOnTop),
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      focusable: true,
      show: false,
      webPreferences: {
        preload: getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: true,
      },
    });
    widgetWin.setIgnoreMouseEvents(Boolean(cfg.widget.clickThrough), { forward: false });
    widgetWin.loadFile(path.join(__dirname, 'renderer', 'widget', 'index.html'));
    widgetWin.once('ready-to-show', () => {
      if (!widgetWin || widgetWin.isDestroyed()) return;
      const curCfg = configStore.get();
      if (isWidgetVisibleOnScreen(curCfg)) {
        positionWidgetZOrder(curCfg);
        widgetWin.showInactive();
      }
      widgetWin.webContents.send('config:changed', curCfg);
    });
    widgetWin.on('closed', () => {
      widgetWin = null;
    });
  } else {
    widgetWin.setIgnoreMouseEvents(Boolean(cfg.widget.clickThrough), { forward: false });
    setOverlayBounds(widgetWin, bounds);
    if (shouldShow) {
      if (!widgetWin.isVisible()) widgetWin.showInactive();
      positionWidgetZOrder(cfg);
    } else if (widgetWin.isVisible()) {
      widgetWin.hide();
    }
  }
}

let lastLaunchAtLogin = null;
function syncLoginItem(cfg) {
  if (!app.isPackaged || process.env.LUMINA_SMOKE_TEST === '1') return;
  try {
    const enabled = cfg && cfg.startup ? Boolean(cfg.startup.launchAtLogin) : true;
    if (lastLaunchAtLogin === enabled) return;
    lastLaunchAtLogin = enabled;
    app.setLoginItemSettings({
      openAtLogin: enabled,
      args: ['--autostart'],
    });
  } catch {
    // ignore unsupported platform / policy error
  }
}

function syncAllOverlays(cfg) {
  syncLoginItem(cfg);
  syncNotchWindow(cfg);
  syncTaskbarWindow(cfg);
  syncWidgetWindow(cfg);
  broadcastConfig(cfg);
}

function updateTrayMenu() {
  if (!tray) return;
  const cfg = configStore.get();
  const menu = Menu.buildFromTemplate([
    {
      label: 'Open Villy UI Control Center',
      click: () => createSettingsWindow(),
    },
    { type: 'separator' },
    {
      label: 'Notch Overlay',
      type: 'checkbox',
      checked: cfg.notch.enabled,
      click: (item) => {
        const updated = configStore.update({ notch: { enabled: item.checked } });
        syncAllOverlays(updated);
      },
    },
    {
      label: 'Custom Taskbar',
      type: 'checkbox',
      checked: cfg.taskbar.enabled,
      click: (item) => {
        const updated = configStore.update({ taskbar: { enabled: item.checked } });
        syncAllOverlays(updated);
      },
    },
    {
      label: 'Day & Time Widget',
      type: 'checkbox',
      checked: cfg.widget.enabled,
      click: (item) => {
        const updated = configStore.update({ widget: { enabled: item.checked } });
        syncAllOverlays(updated);
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Villy UI',
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
}

function setupTray() {
  tray = new Tray(createTrayIcon());
  tray.setToolTip('Villy UI — Windows Enhancer');
  tray.on('double-click', () => createSettingsWindow());
  updateTrayMenu();
}

const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mkv', '.mov', '.m4v', '.avi']);

function isVideoWallpaperPath(filePath) {
  return VIDEO_EXTS.has(path.extname(String(filePath || '')).toLowerCase());
}

function detectImageExtensionFromBuffer(buf) {
  if (!buf || buf.length < 4) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return '.png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return '.jpg';
  if (buf[0] === 0x42 && buf[1] === 0x4d) return '.bmp';
  return null;
}

function normalizeImageForWindows(rawBuffer, extHint = '') {
  const realExt = detectImageExtensionFromBuffer(rawBuffer);
  const lowerHint = String(extHint || '').toLowerCase();
  if (realExt && (realExt === lowerHint || (realExt === '.jpg' && lowerHint === '.jpeg'))) {
    return { buffer: rawBuffer, ext: realExt === '.jpg' ? '.jpg' : realExt };
  }
  if (realExt) {
    return { buffer: rawBuffer, ext: realExt };
  }
  const img = nativeImage.createFromBuffer(rawBuffer);
  if (img.isEmpty()) {
    throw new Error('Could not decode uploaded image file.');
  }
  return { buffer: img.toPNG(), ext: '.png' };
}

function getNativeHwndNumber(win) {
  if (!win || win.isDestroyed()) return 0;
  const buf = win.getNativeWindowHandle();
  if (!buf || !buf.length) return 0;
  return buf.length >= 8 ? Number(buf.readBigUInt64LE(0)) : buf.readUInt32LE(0);
}

function pushLiveWallpaperState(cfg) {
  if (!liveWallpaperWin || liveWallpaperWin.isDestroyed()) return;
  const wp = (cfg && cfg.wallpaper) || {};
  const active = Boolean(wp.livePath && fs.existsSync(wp.livePath));
  try {
    liveWallpaperWin.webContents.setFrameRate(!active || liveWallpaperPaused ? 1 : 60);
  } catch {
    // ignore
  }
  liveWallpaperWin.webContents.send('wallpaper:live-state', {
    active,
    path: wp.livePath || '',
    muted: Boolean(wp.liveMuted),
    paused: Boolean(liveWallpaperPaused),
    fitMode: wp.fitMode || 'fill',
  });
}

async function stopLiveWallpaper() {
  if (!liveWallpaperWin || liveWallpaperWin.isDestroyed()) {
    liveWallpaperWin = null;
    return;
  }
  const hwnd = getNativeHwndNumber(liveWallpaperWin);
  try {
    liveWallpaperWin.webContents.send('wallpaper:live-state', { active: false, path: '', muted: true });
  } catch {
    // ignore
  }
  await winIntegration.detachLiveWallpaper(hwnd);
  if (liveWallpaperWin && !liveWallpaperWin.isDestroyed()) {
    liveWallpaperWin.destroy();
  }
  liveWallpaperWin = null;
}

async function syncLiveWallpaperWindow(cfg) {
  const wp = (cfg && cfg.wallpaper) || {};
  if (!wp.livePath || !fs.existsSync(wp.livePath)) {
    await stopLiveWallpaper();
    return false;
  }

  const primary = getPrimaryDisplayBounds();
  if (!liveWallpaperWin || liveWallpaperWin.isDestroyed()) {
    liveWallpaperWin = new BrowserWindow({
      x: primary.x,
      y: primary.y,
      width: primary.width,
      height: primary.height,
      frame: false,
      skipTaskbar: true,
      focusable: false,
      resizable: false,
      hasShadow: false,
      show: false,
      backgroundColor: '#000000',
      webPreferences: {
        preload: getPreloadPath(),
        contextIsolation: true,
        nodeIntegration: false,
        backgroundThrottling: false,
      },
    });
    liveWallpaperWin.setIgnoreMouseEvents(true);
    liveWallpaperWin.on('closed', () => {
      liveWallpaperWin = null;
    });

    await new Promise((resolve, reject) => {
      liveWallpaperWin.webContents.once('did-finish-load', resolve);
      liveWallpaperWin.webContents.once('did-fail-load', (_e, code, desc) =>
        reject(new Error(`Live wallpaper view failed (${code}): ${desc}`))
      );
      liveWallpaperWin.loadFile(path.join(__dirname, 'renderer', 'wallpaper', 'index.html'));
    });

    const hwnd = getNativeHwndNumber(liveWallpaperWin);
    const attached = await winIntegration.attachLiveWallpaper(hwnd);
    if (liveWallpaperWin && !liveWallpaperWin.isDestroyed() && attached) {
      liveWallpaperWin.showInactive();
      await winIntegration.attachLiveWallpaper(hwnd);
    }
  }

  const state = await winIntegration.getScreenState(process.pid, getNativeHwndNumber(settingsWin));
  liveWallpaperPaused = Boolean(state.fullscreen || !state.desktopActive);
  pushLiveWallpaperState(cfg);
  return true;
}

async function importWallpaperFile(srcPath) {
  const absSrc = path.resolve(srcPath);
  if (!fs.existsSync(absSrc)) {
    throw new Error('Selected file does not exist.');
  }

  const ext = path.extname(absSrc).toLowerCase();
  const baseName = path.basename(absSrc, ext);
  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const isVideo = isVideoWallpaperPath(absSrc);

  let targetExt = ext;
  let buffer = fs.readFileSync(absSrc);

  if (!isVideo) {
    const normalized = normalizeImageForWindows(buffer, ext);
    buffer = normalized.buffer;
    targetExt = normalized.ext;
  }

  const destName = `${id}${targetExt || (isVideo ? '.mp4' : '.png')}`;
  const destPath = path.join(configStore.wallpapersDir, destName);
  fs.writeFileSync(destPath, buffer);

  const cfg = configStore.get();
  const entry = {
    id,
    name: baseName,
    path: destPath,
    kind: isVideo ? 'video' : 'image',
    addedAt: new Date().toISOString(),
  };

  const library = [entry, ...(cfg.wallpaper.library || [])];
  const updated = configStore.update({ wallpaper: { library } });
  broadcastConfig(updated);
  return { entry, config: updated };
}

async function importWallpaperDataUrl(name, dataUrl) {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(String(dataUrl || ''));
  if (!match) {
    throw new Error('Invalid media data.');
  }

  const mime = match[1].toLowerCase();
  const rawBuffer = Buffer.from(match[2], 'base64');
  const id = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

  const extHint = mime === 'image/jpeg' || mime === 'image/jpg' ? '.jpg' : mime === 'image/bmp' ? '.bmp' : '.png';
  const normalized = normalizeImageForWindows(rawBuffer, extHint);
  const destPath = path.join(configStore.wallpapersDir, `${id}${normalized.ext}`);
  fs.writeFileSync(destPath, normalized.buffer);

  const cleanName = path.basename(String(name || 'Wallpaper'), path.extname(String(name || ''))) || 'Wallpaper';
  const entry = {
    id,
    name: cleanName,
    path: destPath,
    kind: 'image',
    addedAt: new Date().toISOString(),
  };

  const cfg = configStore.get();
  const library = [entry, ...(cfg.wallpaper.library || [])];
  const updated = configStore.update({ wallpaper: { library } });
  broadcastConfig(updated);
  return { entry, config: updated };
}

function registerIpc() {
  ipcMain.handle('config:get', () => configStore.get());

  ipcMain.handle('config:update', async (_e, patch) => {
    const updated = configStore.update(patch);
    syncAllOverlays(updated);
    if (patch && patch.wallpaper && updated.wallpaper.livePath) {
      pushLiveWallpaperState(updated);
    } else if (patch && patch.wallpaper && typeof patch.wallpaper.fitMode === 'string' && updated.wallpaper.currentPath && !updated.wallpaper.livePath) {
      winIntegration.applyWallpaper(updated.wallpaper.currentPath, updated.wallpaper.fitMode).catch(() => {});
    }
    return updated;
  });

  ipcMain.handle('config:reset', (_e, section) => {
    const updated = configStore.resetSection(section);
    syncAllOverlays(updated);
    return updated;
  });

  ipcMain.handle('display:info', () => {
    const primary = screen.getPrimaryDisplay();
    return {
      bounds: primary.bounds,
      workArea: primary.workArea,
      scaleFactor: primary.scaleFactor,
    };
  });

  ipcMain.on('settings:window-control', (_e, action) => {
    if (!settingsWin || settingsWin.isDestroyed()) return;
    if (action === 'minimize') settingsWin.minimize();
    else if (action === 'maximize') {
      if (settingsWin.isMaximized()) settingsWin.unmaximize();
      else settingsWin.maximize();
    } else if (action === 'close') settingsWin.close();
    else if (action === 'quit') {
      isQuitting = true;
      app.quit();
    }
  });

  ipcMain.on('settings:open', (_e, tab) => {
    createSettingsWindow(tab || null);
  });

  ipcMain.on('notch:set-expanded', (_e, payload) => {
    const cfg = configStore.get();
    if (!cfg.notch.enabled || (!cfg.notch.expandOnHover && !cfg.notch.expandOnClick)) return;
    const isObj = payload && typeof payload === 'object';
    const expanded = isObj ? Boolean(payload.expanded) : Boolean(payload);
    const focusInput = isObj ? Boolean(payload.focusInput) : false;

    clearTimeout(notchCollapseTimer);
    notchExpanded = expanded;
    if (!notchWin || notchWin.isDestroyed()) return;

    if (notchExpanded) {
      const bounds = getNotchBounds(cfg, true);
      setOverlayBounds(notchWin, bounds);
      notchWin.webContents.send('notch:expand-sync', { expanded: true, focusInput });
      if (focusInput) {
        notchWin.focus();
      }
    } else {
      notchCollapseTimer = setTimeout(() => {
        if (!notchWin || notchWin.isDestroyed() || notchExpanded) return;
        const compactBounds = getNotchBounds(configStore.get(), false);
        setOverlayBounds(notchWin, compactBounds);
        notchWin.blur();
      }, 440);
    }
  });

  ipcMain.on('notch:focus', () => {
    if (notchWin && !notchWin.isDestroyed()) {
      notchWin.focus();
    }
  });

  ipcMain.on('notch:set-compact-width', (_e, targetW) => {
    const cfg = configStore.get();
    if (!cfg.notch.enabled || notchExpanded || notchHiddenForFullscreen || notchToastTimer) return;
    if (!notchWin || notchWin.isDestroyed()) return;
    const compact = getNotchBounds(cfg, false);
    const earPad = cfg.notch.design === 'attached' ? 44 : 0;
    const innerW = targetW ? Math.max(compact.width - earPad, Number(targetW)) : compact.width - earPad;
    const totalW = innerW + earPad;
    const display = getPrimaryDisplayBounds();
    const nextX = Math.max(display.x + 8, Math.min(display.x + display.width - totalW - 8, Math.round(compact.x + (compact.width - totalW) / 2)));
    setOverlayBounds(notchWin, { x: nextX, y: compact.y, width: totalW, height: compact.height });
  });

  ipcMain.on('overlay:drag-start', (_e, { kind, screenX, screenY }) => {
    const winMap = { notch: notchWin, taskbar: taskbarWin, widget: widgetWin };
    const win = winMap[kind];
    if (!win || win.isDestroyed()) return;
    if (dragStates[kind] && dragStates[kind].timer) {
      clearInterval(dragStates[kind].timer);
    }
    const b = win.getBounds();
    const cur = screen.getCursorScreenPoint();
    const state = {
      startCursorX: cur.x,
      startCursorY: cur.y,
      startMouseX: screenX,
      startMouseY: screenY,
      startWinX: b.x,
      startWinY: b.y,
      width: b.width,
      height: b.height,
      timer: null,
    };
    state.timer = setInterval(() => {
      if (!win || win.isDestroyed() || !dragStates[kind]) {
        clearInterval(state.timer);
        return;
      }
      const p = screen.getCursorScreenPoint();
      const nx = Math.round(state.startWinX + (p.x - state.startCursorX));
      const ny = Math.round(state.startWinY + (p.y - state.startCursorY));
      win.setBounds({ x: nx, y: ny, width: state.width, height: state.height });
    }, 16);
    dragStates[kind] = state;
  });

  ipcMain.on('overlay:drag-move', (_e, { kind, screenX, screenY }) => {
    const state = dragStates[kind];
    const winMap = { notch: notchWin, taskbar: taskbarWin, widget: widgetWin };
    const win = winMap[kind];
    if (!state || !win || win.isDestroyed()) return;
    const p = screen.getCursorScreenPoint();
    const newX = Math.round(state.startWinX + (p.x - state.startCursorX));
    const newY = Math.round(state.startWinY + (p.y - state.startCursorY));
    win.setBounds({ x: newX, y: newY, width: state.width, height: state.height });
  });

  ipcMain.on('overlay:drag-end', (_e, { kind }) => {
    const state = dragStates[kind];
    const winMap = { notch: notchWin, taskbar: taskbarWin, widget: widgetWin };
    const win = winMap[kind];
    if (state && state.timer) clearInterval(state.timer);
    dragStates[kind] = null;
    if (!state || !win || win.isDestroyed()) return;

    const b = win.getBounds();
    const displayBounds = getPrimaryDisplayBounds();
    const relX = b.x - (displayBounds.x || 0);
    const relY = b.y - (displayBounds.y || 0);

    let patch = null;
    if (kind === 'notch') {
      patch = { notch: { positionPreset: 'custom', customX: relX, customY: relY } };
    } else if (kind === 'taskbar') {
      patch = { taskbar: { positionPreset: 'custom', customX: relX, customY: relY } };
    } else if (kind === 'widget') {
      patch = { widget: { x: relX, y: relY } };
    }

    if (patch) {
      const updated = configStore.update(patch);
      broadcastConfig(updated);
      if (kind === 'widget') {
        win.blur();
        positionWidgetZOrder(updated);
      }
    }
  });

  // Wallpaper handlers
  ipcMain.handle('wallpaper:pick-dialog', async () => {
    const res = await dialog.showOpenDialog(settingsWin || undefined, {
      title: 'Upload Wallpaper Image or Video',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Images & Videos', extensions: ['png', 'jpg', 'jpeg', 'webp', 'jfif', 'bmp', 'mp4', 'webm', 'mkv', 'mov', 'm4v', 'avi'] },
        { name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'jfif', 'bmp'] },
        { name: 'Videos (Live Wallpaper)', extensions: ['mp4', 'webm', 'mkv', 'mov', 'm4v', 'avi'] },
      ],
    });
    if (res.canceled || !res.filePaths.length) return { canceled: true };

    const entries = [];
    let latestCfg = configStore.get();
    for (const filePath of res.filePaths) {
      const imported = await importWallpaperFile(filePath);
      entries.push(imported.entry);
      latestCfg = imported.config;
    }
    return { canceled: false, entries, config: latestCfg };
  });

  ipcMain.handle('wallpaper:save-path', async (_e, filePath) => {
    return importWallpaperFile(filePath);
  });

  ipcMain.handle('wallpaper:save-dataurl', async (_e, { name, dataUrl }) => {
    return importWallpaperDataUrl(name, dataUrl);
  });

  ipcMain.handle('wallpaper:apply', async (_e, { filePath, fitMode }) => {
    const absPath = path.resolve(filePath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Wallpaper file does not exist: ${absPath}`);
    }
    const mode = fitMode || configStore.get().wallpaper.fitMode || 'fill';
    if (isVideoWallpaperPath(absPath)) {
      const updated = configStore.update({
        wallpaper: {
          livePath: absPath,
          fitMode: mode,
        },
      });
      await syncLiveWallpaperWindow(updated);
      broadcastConfig(updated);
      return { appliedPath: absPath, kind: 'video', externalLiveApp: '', config: updated };
    }

    await stopLiveWallpaper();
    const res = await winIntegration.applyWallpaper(absPath, mode);
    const updated = configStore.update({
      wallpaper: {
        currentPath: res.appliedPath,
        livePath: '',
        fitMode: mode,
      },
    });
    broadcastConfig(updated);
    return {
      appliedPath: res.appliedPath,
      kind: 'image',
      externalLiveApp: res.externalLiveApp || '',
      config: updated,
    };
  });

  ipcMain.handle('wallpaper:set-live-muted', (_e, muted) => {
    const updated = configStore.update({
      wallpaper: { liveMuted: Boolean(muted) },
    });
    pushLiveWallpaperState(updated);
    broadcastConfig(updated);
    return updated;
  });

  ipcMain.handle('wallpaper:stop-live', async () => {
    await stopLiveWallpaper();
    const updated = configStore.update({ wallpaper: { livePath: '' } });
    broadcastConfig(updated);
    return updated;
  });

  ipcMain.handle('wallpaper:delete', async (_e, id) => {
    const cfg = configStore.get();
    const target = (cfg.wallpaper.library || []).find((item) => item.id === id);
    const deletingLive = Boolean(
      target && cfg.wallpaper.livePath && target.path.toLowerCase() === cfg.wallpaper.livePath.toLowerCase()
    );
    if (deletingLive) {
      await stopLiveWallpaper();
    }
    if (target && target.path && fs.existsSync(target.path)) {
      try {
        fs.unlinkSync(target.path);
      } catch {
        // ignore if locked by OS
      }
    }
    const library = (cfg.wallpaper.library || []).filter((item) => item.id !== id);
    const patch = deletingLive ? { library, livePath: '' } : { library };
    const updated = configStore.update({ wallpaper: patch });
    broadcastConfig(updated);
    return updated;
  });

  ipcMain.handle('wallpaper:current', () => winIntegration.getCurrentWallpaper());

  // System, Plugins & Taskbar handlers
  ipcMain.handle('system:stats', () => winIntegration.getSystemStats());
  ipcMain.handle('system:vitals', () => winIntegration.getVitals());
  ipcMain.handle('media:now-playing', () => winIntegration.getNowPlayingMedia());
  ipcMain.handle('system:controls-get', () => winIntegration.getSystemControlState());
  ipcMain.handle('system:set-volume', (_e, level) => winIntegration.setVolume(level));
  ipcMain.handle('system:set-mute', (_e, muted) => winIntegration.setVolumeMuted(muted));
  ipcMain.handle('system:set-brightness', (_e, level) => winIntegration.setBrightness(level));
  ipcMain.handle('system:set-wifi', (_e, enabled) => winIntegration.setWifiEnabled(enabled));
  ipcMain.handle('system:set-bluetooth', (_e, enabled) => winIntegration.setBluetoothEnabled(enabled));
  ipcMain.handle('system:set-hotspot', (_e, enabled) => winIntegration.setHotspotEnabled(enabled));
  ipcMain.handle('system:set-airplane', (_e, enabled) => winIntegration.setAirplaneEnabled(enabled));
  ipcMain.handle('system:set-nightlight', (_e, enabled) => winIntegration.setNightLightEnabled(enabled));
  ipcMain.handle('ai:chat', (_e, messages) => {
    const cfg = configStore.get();
    const aiCfg = cfg.notch?.plugins?.ai || {};
    return chatWithGemini({
      apiKey: aiCfg.apiKey,
      model: aiCfg.model || 'gemini-2.5-flash',
      messages,
    });
  });
  const appIconCache = new Map();
  const pinnedIconCache = new Map();
  ipcMain.handle('system:pinned-icons', async (_e, apps) => {
    const list = Array.isArray(apps) ? apps : [];
    const missing = list.filter((a) => a && a.id && !pinnedIconCache.has(a.id));
    if (missing.length) {
      const paths = await winIntegration.resolveAppPaths(missing);
      await Promise.all(
        missing.map(async (a) => {
          const resolvedPath = paths[a.id];
          let iconDataUrl = null;
          if (resolvedPath) {
            try {
              if (resolvedPath.toLowerCase().endsWith('.png') && fs.existsSync(resolvedPath)) {
                iconDataUrl = `data:image/png;base64,${fs.readFileSync(resolvedPath).toString('base64')}`;
              } else {
                const img = await app.getFileIcon(resolvedPath, { size: 'normal' });
                iconDataUrl = img && !img.isEmpty() ? img.toDataURL() : null;
              }
            } catch {
              iconDataUrl = null;
            }
          }
          pinnedIconCache.set(a.id, iconDataUrl);
        })
      );
    }
    const out = {};
    for (const a of list) {
      if (a && a.id) out[a.id] = pinnedIconCache.get(a.id) || null;
    }
    return out;
  });
  ipcMain.handle('system:running-windows', async () => {
    const list = await winIntegration.getRunningWindows(process.pid);
    return Promise.all(
      list.map(async (w) => {
        if (w.iconDataUrl) return w;
        let iconDataUrl = null;
        if (w.exePath) {
          if (appIconCache.has(w.exePath)) {
            iconDataUrl = appIconCache.get(w.exePath);
          } else {
            try {
              const img = await app.getFileIcon(w.exePath, { size: 'normal' });
              iconDataUrl = img && !img.isEmpty() ? img.toDataURL() : null;
            } catch {
              iconDataUrl = null;
            }
            if (appIconCache.size >= 64) appIconCache.clear();
            appIconCache.set(w.exePath, iconDataUrl);
          }
        }
        return { ...w, iconDataUrl };
      })
    );
  });

  ipcMain.handle('system:windows-pinned', async () => {
    const apps = await winIntegration.getWindowsPinnedApps();
    return Promise.all(
      apps.map(async (a) => {
        let iconDataUrl = null;
        if (a.iconPath) {
          if (appIconCache.has(a.iconPath)) {
            iconDataUrl = appIconCache.get(a.iconPath);
          } else {
            try {
              const img = await app.getFileIcon(a.iconPath, { size: 'normal' });
              iconDataUrl = img && !img.isEmpty() ? img.toDataURL() : null;
            } catch {
              iconDataUrl = null;
            }
            if (appIconCache.size >= 64) appIconCache.clear();
            appIconCache.set(a.iconPath, iconDataUrl);
          }
        }
        return { ...a, iconDataUrl };
      })
    );
  });

  ipcMain.handle('system:tray-apps', async () => {
    const apps = await winIntegration.getStartupTrayApps();
    const luminaIconPath = path.join(__dirname, 'assets', 'icon.png');
    let luminaIconUrl = null;
    try {
      if (fs.existsSync(luminaIconPath)) {
        luminaIconUrl = `data:image/png;base64,${fs.readFileSync(luminaIconPath).toString('base64')}`;
      }
    } catch {
      luminaIconUrl = null;
    }

    const enriched = await Promise.all(
      apps.map(async (a) => {
        let iconDataUrl = null;
        if (a.exePath) {
          if (appIconCache.has(a.exePath)) {
            iconDataUrl = appIconCache.get(a.exePath);
          } else {
            try {
              const img = await app.getFileIcon(a.exePath, { size: 'normal' });
              iconDataUrl = img && !img.isEmpty() ? img.toDataURL() : null;
            } catch {
              iconDataUrl = null;
            }
            if (appIconCache.size >= 64) appIconCache.clear();
            appIconCache.set(a.exePath, iconDataUrl);
          }
        }
        return { ...a, iconDataUrl };
      })
    );
    const allTray = [{ name: 'Lumina UI', isLumina: true, iconDataUrl: luminaIconUrl }, ...enriched];
    if (trayPopupWin && !trayPopupWin.isDestroyed() && taskbarWin && !taskbarWin.isDestroyed()) {
      const tb = taskbarWin.getBounds();
      const display = getPrimaryDisplayBounds();
      const popW = Math.max(96, Math.min(360, Math.max(1, allTray.length) * 40 + 18));
      const popH = 46;
      const isTop = tb.y < display.y + display.height / 2;
      const popX = Math.max(display.x + 8, Math.min(display.x + display.width - popW - 8, tb.x + tb.width - popW - 8));
      const popY = isTop ? tb.y + tb.height + 8 : tb.y - popH - 8;
      trayPopupWin.setBounds({ x: popX, y: popY, width: popW, height: popH });
    }
    return allTray;
  });

  ipcMain.on('taskbar:toggle-tray', () => {
    if (!taskbarWin || taskbarWin.isDestroyed()) return;
    if (trayIsOpen) {
      trayIsOpen = false;
      if (trayPopupWin && !trayPopupWin.isDestroyed()) trayPopupWin.hide();
      taskbarWin.webContents.send('taskbar:tray-state', { open: false });
      return;
    }

    const tb = taskbarWin.getBounds();
    const display = getPrimaryDisplayBounds();
    const popW = 176;
    const popH = 46;
    const isTop = tb.y < display.y + display.height / 2;
    const popX = Math.max(display.x + 8, Math.min(display.x + display.width - popW - 8, tb.x + tb.width - popW - 8));
    const popY = isTop ? tb.y + tb.height + 8 : tb.y - popH - 8;

    trayIsOpen = true;
    if (!trayPopupWin || trayPopupWin.isDestroyed()) {
      trayPopupWin = new BrowserWindow({
        x: popX,
        y: popY,
        width: popW,
        height: popH,
        transparent: true,
        frame: false,
        alwaysOnTop: true,
        skipTaskbar: true,
        resizable: false,
        hasShadow: false,
        show: false,
        webPreferences: {
          preload: getPreloadPath(),
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: true,
        },
      });
      trayPopupWin.setAlwaysOnTop(true, 'screen-saver');
      trayPopupWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
      trayPopupWin.loadFile(path.join(__dirname, 'renderer', 'taskbar', 'tray.html'));
      trayPopupWin.once('ready-to-show', () => {
        if (!trayPopupWin || trayPopupWin.isDestroyed() || !trayIsOpen) return;
        trayOpenedAt = Date.now();
        trayPopupWin.webContents.send('config:changed', configStore.get());
        trayPopupWin.show();
        trayPopupWin.focus();
        if (taskbarWin && !taskbarWin.isDestroyed()) {
          taskbarWin.webContents.send('taskbar:tray-state', { open: true });
        }
      });
      trayPopupWin.on('blur', () => {
        if (!trayIsOpen || Date.now() - trayOpenedAt < 350) return;
        if (taskbarWin && !taskbarWin.isDestroyed()) {
          const c = screen.getCursorScreenPoint();
          const curTb = taskbarWin.getBounds();
          const overTrayBtn =
            c.x >= curTb.x + curTb.width - 170 &&
            c.x <= curTb.x + curTb.width &&
            c.y >= curTb.y &&
            c.y <= curTb.y + curTb.height;
          if (overTrayBtn) return;
        }
        trayIsOpen = false;
        if (trayPopupWin && !trayPopupWin.isDestroyed()) trayPopupWin.hide();
        if (taskbarWin && !taskbarWin.isDestroyed()) {
          taskbarWin.webContents.send('taskbar:tray-state', { open: false });
        }
      });
      trayPopupWin.on('closed', () => {
        trayIsOpen = false;
        trayPopupWin = null;
      });
    } else {
      trayOpenedAt = Date.now();
      trayPopupWin.setBounds({ x: popX, y: popY, width: popW, height: popH });
      trayPopupWin.setAlwaysOnTop(true, 'screen-saver');
      trayPopupWin.webContents.send('config:changed', configStore.get());
      trayPopupWin.webContents.executeJavaScript('if (typeof refreshTray === "function") refreshTray();').catch(() => {});
      trayPopupWin.show();
      trayPopupWin.focus();
      taskbarWin.webContents.send('taskbar:tray-state', { open: true });
    }
  });
  ipcMain.handle('system:focus-window', (_e, hwnd) => winIntegration.focusWindow(hwnd));
  ipcMain.handle('system:launch-app', (_e, { target, fallback }) =>
    winIntegration.launchTarget(target, fallback, shell)
  );
  ipcMain.handle('system:open-start', () => winIntegration.openStartMenu());
  ipcMain.handle('system:media-key', (_e, action) => winIntegration.sendMediaKey(action));
}

if (process.env.LUMINA_SMOKE_TEST === '1') {
  app.setPath('userData', path.join(os.tmpdir(), `lumina-smoke-${process.pid}`));
}

const gotLock = process.env.LUMINA_SMOKE_TEST === '1' ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    createSettingsWindow();
  });
}

app.whenReady().then(() => {
  const dataFolder = app.isPackaged ? 'lumina-app-data' : 'lumina-data';
  const dataDir = path.join(app.getPath('userData'), dataFolder);
  configStore = new ConfigStore(dataDir);

  const launchedAtLogin =
    process.argv.includes('--autostart') ||
    (process.platform === 'win32' && app.getLoginItemSettings({ args: ['--autostart'] }).wasOpenedAtLogin);

  registerIpc();
  setupTray();
  if (!launchedAtLogin || process.env.LUMINA_SMOKE_TEST === '1') {
    createSettingsWindow();
  }

  const initialCfg = configStore.get();
  let smokeOrigCfg = null;
  if (process.env.LUMINA_SMOKE_TEST === '1') {
    smokeOrigCfg = initialCfg;
    configStore.update({
      notch: { enabled: true },
      taskbar: { enabled: true },
      widget: { enabled: true },
    });
  }
  syncAllOverlays(configStore.get());
  if (process.env.LUMINA_SMOKE_TEST !== '1' && initialCfg.wallpaper && initialCfg.wallpaper.livePath) {
    syncLiveWallpaperWindow(initialCfg).catch(() => {});
  }

  screen.on('display-metrics-changed', () => {
    const cur = configStore.get();
    syncAllOverlays(cur);
    if (process.env.LUMINA_SMOKE_TEST !== '1' && cur.wallpaper && cur.wallpaper.livePath) {
      syncLiveWallpaperWindow(cur).catch(() => {});
    }
  });

  const notifyPowerChanged = async (isAc) => {
    winIntegration.invalidateBatteryCache();
    if (notchWin && !notchWin.isDestroyed()) {
      notchWin.webContents.send('power:changed');
    }
    try {
      const stats = await winIntegration.getSystemStats();
      const pct = stats && stats.battery && stats.battery.hasBattery ? ` • ${stats.battery.percent}%` : '';
      sendNotchToast({
        kind: isAc ? 'charge' : 'battery',
        title: isAc ? `Charging${pct}` : `On Battery${pct}`,
        subtitle: isAc ? 'Power connected' : 'Running on battery',
        durationMs: 3600,
      });
    } catch {
      // ignore stats lookup error
    }
  };
  powerMonitor.on('on-ac', () => notifyPowerChanged(true));
  powerMonitor.on('on-battery', () => notifyPowerChanged(false));

  if (process.env.LUMINA_SMOKE_TEST !== '1') {
    globalShortcut.register('Alt+J', () => {
      const cfg = configStore.get();
      if (!cfg.notch.enabled || !notchWin || notchWin.isDestroyed()) return;
      clearTimeout(notchCollapseTimer);
      clearTimeout(notchToastTimer);
      if (notchExpanded) {
        notchExpanded = false;
        notchWin.webContents.send('notch:expand-sync', { expanded: false });
        notchCollapseTimer = setTimeout(() => {
          if (!notchWin || notchWin.isDestroyed() || notchExpanded) return;
          setOverlayBounds(notchWin, getNotchBounds(configStore.get(), false));
          notchWin.blur();
        }, 440);
      } else {
        notchExpanded = true;
        setOverlayBounds(notchWin, getNotchBounds(cfg, true));
        notchWin.show();
        notchWin.setContentProtection(true);
    notchWin.setAlwaysOnTop(true, 'screen-saver');
        notchWin.focus();
        notchWin.webContents.send('notch:expand-sync', { expanded: true, focusInput: true, tab: 'ai' });
      }
    });
  }

  if (process.env.LUMINA_SMOKE_TEST !== '1') {
    let checkingScreenState = false;
    let pollTick = 0;
    fullscreenPollTimer = setInterval(async () => {
      if (checkingScreenState || isQuitting) return;
      checkingScreenState = true;
      pollTick++;
      try {
        const cfg = configStore.get();
        const hasLiveWp = Boolean(cfg.wallpaper && cfg.wallpaper.livePath && liveWallpaperWin && !liveWallpaperWin.isDestroyed());

        if (!cfg.notch.enabled && !hasLiveWp) return;

        const state = await winIntegration.getScreenState(process.pid, getNativeHwndNumber(settingsWin), hasLiveWp);
        const fsActive = Boolean(state.fullscreen);
        const desktopActive = Boolean(state.desktopActive);
        fullscreenActiveNow = fsActive;
        desktopActiveNow = desktopActive;

        if (cfg.notch.enabled) {
          if (fsActive !== notchHiddenForFullscreen) {
            notchHiddenForFullscreen = fsActive;
            if (fsActive) {
              notchExpanded = false;
              clearTimeout(notchCollapseTimer);
              if (notchWin && !notchWin.isDestroyed()) {
                notchWin.webContents.send('notch:expand-sync', { expanded: false });
                notchWin.hide();
              }
            } else {
              syncNotchWindow(cfg);
            }
          } else if (!fsActive && notchWin && !notchWin.isDestroyed()) {
            if (!notchWin.isVisible()) notchWin.showInactive();
            notchWin.setContentProtection(true);
    notchWin.setAlwaysOnTop(true, 'screen-saver');
          }
        } else {
          notchHiddenForFullscreen = false;
        }

        if (hasLiveWp) {
          const shouldPause = fsActive || !desktopActive;
          if (shouldPause !== liveWallpaperPaused) {
            liveWallpaperPaused = shouldPause;
            pushLiveWallpaperState(cfg);
          }
        } else {
          liveWallpaperPaused = false;
        }
      } catch {
        // ignore transient probe failure
      } finally {
        checkingScreenState = false;
      }
    }, 750);
  }

  if (process.env.LUMINA_SMOKE_TEST === '1') {
    const windows = [settingsWin, notchWin, taskbarWin, widgetWin].filter(Boolean);
    setTimeout(() => {
      console.error(
        'SMOKE_TIMEOUT',
        windows.map((w) => ({
          title: w.isDestroyed() ? 'destroyed' : w.getTitle(),
          loading: w.isDestroyed() ? null : w.webContents.isLoading(),
          url: w.isDestroyed() ? null : w.webContents.getURL(),
        }))
      );
      isQuitting = true;
      app.exit(2);
    }, 25000);
    const consoleErrors = [];
    for (const w of windows) {
      w.webContents.on('console-message', (ev) => {
        if (ev && ev.level >= 2) consoleErrors.push(ev.message);
      });
      w.webContents.on('render-process-gone', (_ev, details) => {
        console.error('RENDER_GONE:', w.getTitle(), details);
      });
      w.webContents.on('did-fail-load', (_ev, code, desc, url) => {
        console.error('DID_FAIL_LOAD:', w.getTitle(), code, desc, url);
      });
    }
    Promise.all(
      windows.map(
        (w) =>
          new Promise((resolve, reject) => {
            if (!w.webContents.isLoading() && w.webContents.getURL()) return resolve();
            w.webContents.once('did-finish-load', resolve);
            w.webContents.once('did-fail-load', (_ev, code, desc) =>
              reject(new Error(`Window failed to load (${code}): ${desc}`))
            );
          })
      )
    )
      .then(async () => {
        // Test real-time IPC updates from Settings renderer to Notch & Taskbar overlays
        const origCfg = smokeOrigCfg || configStore.get();
        try {
          const evalSmoke = async (win, label, fnSrc) => {
            const res = await win.webContents.executeJavaScript(`(async () => {
              try { return { ok: true, value: await (${fnSrc})() }; }
              catch (e) { return { ok: false, message: e && e.message ? e.message : String(e) }; }
            })()`);
            if (!res || !res.ok) throw new Error(`${label} -> ${res ? res.message : 'unknown'}`);
            return res.value;
          };
          // Verify HSVA Color Wheel + 3 HSV bars + Transparency bar exist and drive live updates
          const hsvaState = await evalSmoke(settingsWin, 'hsvaState', `() => {
            const root = document.getElementById('notch-hsva-picker');
            const hBar = root.querySelector('[data-role="h-bar"]');
            const sBar = root.querySelector('[data-role="s-bar"]');
            const vBar = root.querySelector('[data-role="v-bar"]');
            const aBar = root.querySelector('[data-role="a-bar"]');
            const wheel = root.querySelector('.hsva-wheel');
            if (!wheel || !hBar || !sBar || !vBar || !aBar) throw new Error('Missing HSVA picker elements');
            hBar.value = 180;
            hBar.dispatchEvent(new Event('input'));
            sBar.value = 100;
            sBar.dispatchEvent(new Event('input'));
            vBar.value = 100;
            vBar.dispatchEvent(new Event('input'));
            aBar.value = 50;
            aBar.dispatchEvent(new Event('input'));
            return { hex: root.querySelector('[data-role="hex"]').value, a: aBar.value };
          }`);
          if (hsvaState.hex !== '#00ffff' || hsvaState.a !== '50') {
            throw new Error(`HSVA picker mismatch: ${JSON.stringify(hsvaState)}`);
          }

          await new Promise((r) => setTimeout(r, 120));

          // Verify Plugins UI separation and saving Gemini API Key in Settings
          const pluginCheck = await evalSmoke(settingsWin, 'pluginCheck', `() => {
            const ids = ['notch-plugin-music', 'notch-plugin-ai', 'notch-plugin-system', 'notch-plugin-vitals', 'notch-ai-key', 'btn-save-ai-key'];
            for (const id of ids) {
              if (!document.getElementById(id)) throw new Error('Missing plugin element: ' + id);
            }
            document.getElementById('notch-ai-key').value = 'test-gemini-key-123';
            document.getElementById('btn-save-ai-key').click();
            return document.getElementById('ai-key-status').textContent;
          }`);
          if (!pluginCheck.includes('saved')) {
            throw new Error(`AI key save UI check failed: ${pluginCheck}`);
          }

          // Verify Notch Display (Left / Right only), 250x70 size limits, unified expand mode toggle, removed drag/mid controls, Villy & Battery
          const displayCheck = await evalSmoke(settingsWin, 'displayCheck', `() => {
            for (const id of ['notch-display-left', 'notch-display-right']) {
              if (!document.getElementById(id)) throw new Error('Missing Notch Display select: ' + id);
            }
            if (document.getElementById('notch-display-mid')) throw new Error('Removed Mid Display select still present');
            const wEl = document.getElementById('notch-width');
            const hEl = document.getElementById('notch-height');
            if (!wEl || wEl.max !== '250' || !hEl || hEl.max !== '70') {
              throw new Error('Unexpected Notch size max limits: ' + (wEl && wEl.max) + 'x' + (hEl && hEl.max));
            }
            if (!document.getElementById('btn-notch-expand-mode')) throw new Error('Missing unified expand mode toggle');
            for (const removedId of ['notch-unlockDrag', 'notch-expandOnHover', 'notch-expandOnClick']) {
              if (document.getElementById(removedId)) throw new Error('Removed control still present: ' + removedId);
            }
            return window.luminaAPI.updateConfig({
              notch: { display: { left: 'villy', right: 'battery' } }
            }).then(() => true);
          }`);
          if (!displayCheck) throw new Error('Display check failed');
          await new Promise((r) => setTimeout(r, 150));

          const notchSlotsOk = await evalSmoke(notchWin, 'notchSlotsOk', `() => {
            if (document.querySelector('.pulse-dot')) throw new Error('Old white dot still present');
            const idle = document.getElementById('compact-idle');
            const left = document.getElementById('slot-left');
            const right = document.getElementById('slot-right');
            if (document.getElementById('slot-mid')) throw new Error('Removed middle notch slot still present');
            if (!left.querySelector('.villy-face')) throw new Error('Villy face missing in left slot');
            if (!right.querySelector('.bat-body .bat-pct')) throw new Error('Battery percentage missing inside .bat-body');
            if (!document.querySelector('#pview-ai .ai-villy-orb svg')) throw new Error('Villy face missing inside Gemini AI chat');
            if (!document.querySelector('[data-ptab="ai"] .ptab-villy-icon')) throw new Error('Static Villy icon missing in AI navigation tab');
            const ir = idle.getBoundingClientRect();
            const lr = left.getBoundingClientRect();
            const rr = right.getBoundingClientRect();
            if (!(lr.right < rr.left && rr.right > ir.width * 0.65)) {
              throw new Error('2 slots not evenly distributed: ' + JSON.stringify({ ir: ir.width, lr: lr.left, rr: rr.right }));
            }
            return true;
          }`);
          if (!notchSlotsOk) throw new Error('Notch slots verification failed');

          // Verify Click-to-Expand on Notch (with expandOnHover=false, expandOnClick=true)
          await settingsWin.webContents.executeJavaScript(`
            window.luminaAPI.updateConfig({
              notch: { enabled: true, expandOnHover: false, expandOnClick: true, width: 220, height: 36 }
            })
          `);
          await new Promise((r) => setTimeout(r, 120));
          const compactHeight = notchWin.getBounds().height;

          await notchWin.webContents.executeJavaScript(`(() => {
            const st = document.getElementById('notch-stage');
            st.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, screenX: 100, screenY: 10 }));
            window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, screenX: 100, screenY: 10 }));
          })()`);
          await new Promise((r) => setTimeout(r, 220));
          const expandedHeight = notchWin.getBounds().height;
          if (expandedHeight < 250 || expandedHeight <= compactHeight) {
            throw new Error(`Click-to-expand failed: compact=${compactHeight}, expanded=${expandedHeight}`);
          }

          // Switch through all 4 icon plugin tabs inside expanded Notch and verify UI upgrades
          const tabsOk = await notchWin.webContents.executeJavaScript(`(() => {
            const tabs = ['music', 'ai', 'system', 'vitals'];
            for (const t of tabs) {
              const tabBtn = document.querySelector('[data-ptab="' + t + '"]');
              if (!tabBtn || !tabBtn.querySelector('svg')) throw new Error('Missing icon for tab: ' + t);
              tabBtn.click();
              if (!document.getElementById('pview-' + t).classList.contains('active')) {
                throw new Error('Plugin tab failed to activate: ' + t);
              }
            }
            // Verify Play/Pause icon switch
            syncPlayPauseIcon(true);
            if (document.querySelector('#btn-play-pause .icon-pause').style.display !== 'block') {
              throw new Error('Pause icon did not show when playing');
            }
            syncPlayPauseIcon(false);
            if (document.querySelector('#btn-play-pause .icon-play').style.display !== 'block') {
              throw new Error('Play icon did not show when paused');
            }
            // Verify System 5 tiles, vertical bars & removed Snip/Settings/Audio buttons
            if (document.getElementById('sys-mute-btn') || document.getElementById('sys-snip-btn')) {
              throw new Error('Old System buttons still present');
            }
            for (const sid of ['sys-wifi-btn', 'sys-bt-btn', 'sys-hotspot-btn', 'sys-airplane-btn', 'sys-nightlight-btn']) {
              if (!document.getElementById(sid)) throw new Error('Missing System toggle: ' + sid);
            }
            if (!document.getElementById('vbar-volume') || !document.getElementById('vbar-brightness')) {
              throw new Error('Missing vertical Volume/Brightness bars');
            }
            // Verify uniform 3x2 Circular Vitals rings
            for (const rid of ['ring-cpu', 'ring-gpu', 'ring-ram', 'ring-temp', 'ring-ping', 'ring-disk']) {
              if (!document.getElementById(rid)) throw new Error('Missing vital ring: ' + rid);
            }
            // Verify Villy face appears only on latest AI response
            appendAiMessage('model', 'First response');
            appendAiMessage('model', 'Second response');
            const modelRows = document.querySelectorAll('.ai-msg-row-model');
            const latestRows = document.querySelectorAll('.ai-msg-row-model.is-latest-model');
            if (modelRows.length !== 2 || latestRows.length !== 1 || !modelRows[1].classList.contains('is-latest-model')) {
              throw new Error('Villy avatar should only appear on latest AI response');
            }
            return true;
          })()`);
          if (!tabsOk) throw new Error('Plugin tabs check failed');

          await notchWin.webContents.executeJavaScript(`(() => {
            const st = document.getElementById('notch-stage');
            st.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, screenX: 100, screenY: 10 }));
            window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, screenX: 100, screenY: 10 }));
          })()`);
          await new Promise((r) => setTimeout(r, 520));
          const collapsedHeight = notchWin.getBounds().height;
          if (collapsedHeight !== compactHeight) {
            throw new Error(`Click-to-collapse failed: expected ${compactHeight}, got ${collapsedHeight}`);
          }

          // Verify centering when one side is none, and default centered time when both are none
          await settingsWin.webContents.executeJavaScript(`
            window.luminaAPI.updateConfig({ notch: { display: { left: 'cpu', right: 'none' } } })
          `);
          await new Promise((r) => setTimeout(r, 120));
          const oneNoneOk = await evalSmoke(notchWin, 'oneNoneCenter', `() => {
            const idle = document.getElementById('compact-idle');
            if (!idle.classList.contains('is-centered')) throw new Error('Compact bar should center when one slot is none');
            if (!document.getElementById('slot-left').textContent.includes('CPU')) throw new Error('Expected CPU centered');
            if (document.getElementById('slot-right').style.display !== 'none') throw new Error('Right slot should be hidden');
            return true;
          }`);
          if (!oneNoneOk) throw new Error('Single-none centering check failed');

          await settingsWin.webContents.executeJavaScript(`
            window.luminaAPI.updateConfig({ notch: { display: { left: 'none', right: 'none' } } })
          `);
          await new Promise((r) => setTimeout(r, 120));
          const bothNoneOk = await evalSmoke(notchWin, 'bothNoneDefaultTime', `() => {
            const idle = document.getElementById('compact-idle');
            const left = document.getElementById('slot-left');
            if (!idle.classList.contains('is-centered')) throw new Error('Both-none bar should center');
            if (!left.textContent.trim()) throw new Error('Both-none bar should default to centered time');
            if (document.getElementById('slot-right').style.display !== 'none') throw new Error('Right slot should be hidden');
            return true;
          }`);
          if (!bothNoneOk) throw new Error('Both-none default time check failed');

          await settingsWin.webContents.executeJavaScript(`
            window.luminaAPI.updateConfig({
              notch: { enabled: true, design: 'attached', color: '#ff3366', opacity: 0.72, width: 240, height: 48, positionPreset: 'top-left' }
            })
          `);
          await new Promise((r) => setTimeout(r, 180));

          const nb = notchWin.getBounds();
          const notchStyle = await notchWin.webContents.executeJavaScript(`({
            cls: document.getElementById('notch-stage').className,
            bg: document.getElementById('notch-body').style.background,
            earStroke: Boolean(document.querySelector('#ear-left .ear-stroke'))
          })`);

          if (nb.width !== 284 || nb.height !== 48) {
            throw new Error(`Notch bounds mismatch: ${JSON.stringify(nb)}`);
          }
          if (!notchStyle.cls.includes('attached') || !notchStyle.bg.includes('255, 51, 102') || !notchStyle.earStroke) {
            throw new Error(`Notch style mismatch: ${JSON.stringify(notchStyle)}`);
          }
          // Verify Wallpaper Manager image + video upload cards and live sound toggle UI
          const wpCheck = await evalSmoke(settingsWin, 'wallpaperControls', `async () => {
            const soundBtn = document.getElementById('btn-wp-sound');
            const stopBtn = document.getElementById('btn-wp-stop-live');
            if (!soundBtn || !stopBtn) throw new Error('Missing live wallpaper controls');
            if (!soundBtn.textContent.includes('On')) throw new Error('Sound should default to On');
            soundBtn.click();
            await new Promise((r) => setTimeout(r, 80));
            if (!soundBtn.textContent.includes('Muted')) throw new Error('Sound toggle did not switch to Muted');
            soundBtn.click();
            await new Promise((r) => setTimeout(r, 80));
            if (!soundBtn.textContent.includes('On')) throw new Error('Sound toggle did not switch back to On');
            // 1x1 valid PNG import test
            const png1x1 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
            const imp = await window.luminaAPI.saveWallpaperFromDataUrl('smoke-img.png', png1x1);
            if (!imp || !imp.entry || imp.entry.kind !== 'image') throw new Error('Image upload failed');
            return true;
          }`);
          if (!wpCheck) throw new Error('Wallpaper controls check failed');

          if (consoleErrors.length) {
            throw new Error(`Renderer console errors: ${consoleErrors.join('; ')}`);
          }
          console.log(`SMOKE_OK:${windows.length}`);
        } finally {
          // Restore user's original config
          configStore.config = origCfg;
          configStore.save();
        }
        isQuitting = true;
        app.exit(0);
      })
      .catch((err) => {
        console.error('SMOKE_FAIL:', err, 'consoleErrors:', consoleErrors);
        isQuitting = true;
        app.exit(1);
      });
  }
});

app.on('window-all-closed', (e) => {
  if (!isQuitting) {
    e.preventDefault();
  }
});

let taskbarRestoredOnQuit = false;
app.on('before-quit', (e) => {
  isQuitting = true;
  clearInterval(fullscreenPollTimer);
  clearTimeout(notchToastTimer);
  stopTaskbarAutoHide();
  try { globalShortcut.unregisterAll(); } catch {}
  if (process.env.LUMINA_SMOKE_TEST !== '1' && !taskbarRestoredOnQuit) {
    e.preventDefault();
    taskbarRestoredOnQuit = true;
    const timer = setTimeout(() => {
      winIntegration.dispose();
      app.quit();
    }, 450);
    Promise.allSettled([
      winIntegration.setNativeTaskbarVisible(true),
      liveWallpaperWin && !liveWallpaperWin.isDestroyed()
        ? winIntegration.detachLiveWallpaper(getNativeHwndNumber(liveWallpaperWin))
        : Promise.resolve(),
      widgetWin && !widgetWin.isDestroyed()
        ? winIntegration.detachLiveWallpaper(getNativeHwndNumber(widgetWin))
        : Promise.resolve(),
    ]).finally(() => {
      clearTimeout(timer);
      winIntegration.dispose();
      app.quit();
    });
    return;
  }
  winIntegration.dispose();
});
