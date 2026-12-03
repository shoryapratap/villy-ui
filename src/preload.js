const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('luminaAPI', {
  getPathForFile: (file) => {
    try {
      if (webUtils && typeof webUtils.getPathForFile === 'function') {
        return webUtils.getPathForFile(file) || '';
      }
    } catch {
      // fallback below
    }
    return (file && file.path) || '';
  },
  // Config
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateConfig: (patch) => ipcRenderer.invoke('config:update', patch),
  resetSection: (section) => ipcRenderer.invoke('config:reset', section),
  getDisplayInfo: () => ipcRenderer.invoke('display:info'),
  onConfigChange: (callback) => {
    const handler = (_event, cfg) => callback(cfg);
    ipcRenderer.on('config:changed', handler);
    return () => ipcRenderer.removeListener('config:changed', handler);
  },
  onNavigateTab: (callback) => {
    const handler = (_event, tab) => callback(tab);
    ipcRenderer.on('settings:navigate', handler);
    return () => ipcRenderer.removeListener('settings:navigate', handler);
  },
  onPowerChange: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('power:changed', handler);
    return () => ipcRenderer.removeListener('power:changed', handler);
  },
  onNotchExpandSync: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('notch:expand-sync', handler);
    return () => ipcRenderer.removeListener('notch:expand-sync', handler);
  },
  onNotchToast: (callback) => {
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('notch:toast', handler);
    return () => ipcRenderer.removeListener('notch:toast', handler);
  },

  // Window controls
  windowControl: (action) => ipcRenderer.send('settings:window-control', action),
  openSettings: (tab) => ipcRenderer.send('settings:open', tab),
  setNotchExpanded: (expanded, focusInput = false) =>
    ipcRenderer.send('notch:set-expanded', { expanded: Boolean(expanded), focusInput: Boolean(focusInput) }),
  focusNotch: () => ipcRenderer.send('notch:focus'),
  setNotchCompactWidth: (width) => ipcRenderer.send('notch:set-compact-width', width),
  dragOverlayStart: (kind, screenX, screenY) => ipcRenderer.send('overlay:drag-start', { kind, screenX, screenY }),
  dragOverlayMove: (kind, screenX, screenY) => ipcRenderer.send('overlay:drag-move', { kind, screenX, screenY }),
  dragOverlayEnd: (kind) => ipcRenderer.send('overlay:drag-end', { kind }),

  // Wallpaper
  pickWallpaperDialog: () => ipcRenderer.invoke('wallpaper:pick-dialog'),
  saveWallpaperFromPath: (filePath) => ipcRenderer.invoke('wallpaper:save-path', filePath),
  saveWallpaperFromDataUrl: (name, dataUrl) => ipcRenderer.invoke('wallpaper:save-dataurl', { name, dataUrl }),
  applyWallpaper: (filePath, fitMode) => ipcRenderer.invoke('wallpaper:apply', { filePath, fitMode }),
  setLiveWallpaperMuted: (muted) => ipcRenderer.invoke('wallpaper:set-live-muted', muted),
  stopLiveWallpaper: () => ipcRenderer.invoke('wallpaper:stop-live'),
  onLiveWallpaperState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('wallpaper:live-state', handler);
    return () => ipcRenderer.removeListener('wallpaper:live-state', handler);
  },
  deleteWallpaper: (id) => ipcRenderer.invoke('wallpaper:delete', id),
  getCurrentWallpaper: () => ipcRenderer.invoke('wallpaper:current'),

  // System, Plugins & Taskbar
  getSystemStats: () => ipcRenderer.invoke('system:stats'),
  getVitals: () => ipcRenderer.invoke('system:vitals'),
  getNowPlayingMedia: () => ipcRenderer.invoke('media:now-playing'),
  getSystemControlState: () => ipcRenderer.invoke('system:controls-get'),
  setVolume: (level) => ipcRenderer.invoke('system:set-volume', level),
  setVolumeMuted: (muted) => ipcRenderer.invoke('system:set-mute', muted),
  setBrightness: (level) => ipcRenderer.invoke('system:set-brightness', level),
  setWifiEnabled: (enabled) => ipcRenderer.invoke('system:set-wifi', enabled),
  setBluetoothEnabled: (enabled) => ipcRenderer.invoke('system:set-bluetooth', enabled),
  setHotspotEnabled: (enabled) => ipcRenderer.invoke('system:set-hotspot', enabled),
  setAirplaneEnabled: (enabled) => ipcRenderer.invoke('system:set-airplane', enabled),
  setNightLightEnabled: (enabled) => ipcRenderer.invoke('system:set-nightlight', enabled),
  chatWithGemini: (messages) => ipcRenderer.invoke('ai:chat', messages),
  getRunningWindows: () => ipcRenderer.invoke('system:running-windows'),
  getPinnedIcons: (apps) => ipcRenderer.invoke('system:pinned-icons', apps),
  getWindowsPinnedApps: () => ipcRenderer.invoke('system:windows-pinned'),
  getStartupTrayApps: () => ipcRenderer.invoke('system:tray-apps'),
  toggleTrayPopup: () => ipcRenderer.send('taskbar:toggle-tray'),
  onTrayState: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('taskbar:tray-state', handler);
    return () => ipcRenderer.removeListener('taskbar:tray-state', handler);
  },
  onTaskbarSlide: (callback) => {
    const handler = (_event, state) => callback(state);
    ipcRenderer.on('taskbar:slide', handler);
    return () => ipcRenderer.removeListener('taskbar:slide', handler);
  },
  focusWindow: (hwnd) => ipcRenderer.invoke('system:focus-window', hwnd),
  launchApp: (target, fallback) => ipcRenderer.invoke('system:launch-app', { target, fallback }),
  openStartMenu: () => ipcRenderer.invoke('system:open-start'),
  sendMediaKey: (action) => ipcRenderer.invoke('system:media-key', action),
});
