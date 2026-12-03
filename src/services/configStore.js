const fs = require('fs');
const path = require('path');

const DEFAULT_CONFIG = {
  notch: {
    enabled: true,
    design: 'pill', // 'pill' | 'attached'
    color: '#0b0f17',
    opacity: 0.88, // 0.0 - 1.0
    blur: true,
    borderColor: '#ffffff',
    borderOpacity: 0.14,
    width: 220,
    height: 36,
    positionPreset: 'top-center', // top-left, top-center, top-right, bottom-left, bottom-center, bottom-right, custom
    offsetX: 0,
    offsetY: 10,
    customX: 800,
    customY: 10,
    expandOnHover: true,
    expandOnClick: false,
    hideInScreenShare: true,
    showClock: true,
    locked: true,
    display: {
      left: 'villy', // 'time' | 'date' | 'cpu' | 'battery' | 'villy' | 'none'
      right: 'time',
    },
    plugins: {
      music: { enabled: true },
      ai: { enabled: true, apiKey: '', model: 'gemini-3-flash-preview' },
      system: { enabled: true },
      vitals: { enabled: true },
    },
  },
  taskbar: {
    enabled: true,
    design: 'pill', // 'pill' | 'attached'
    color: '#0f141e',
    opacity: 0.84,
    blur: true,
    borderColor: '#ffffff',
    borderOpacity: 0.14,
    accentColor: '#60a5fa',
    width: 780,
    height: 54,
    fullWidthAttached: false,
    positionPreset: 'bottom-center', // bottom-left, bottom-center, bottom-right, top-left, top-center, top-right, custom
    offsetX: 0,
    offsetY: 12,
    customX: 570,
    customY: 1000,
    showRunningApps: false,
    showClock: true,
    showSystemStatus: true,
    autoHide: true,
    locked: true,
    pinnedApps: [
      { id: 'explorer', name: 'Files', target: 'explorer.exe', icon: 'folder' },
      { id: 'edge', name: 'Browser', target: 'msedge.exe', icon: 'globe' },
      { id: 'terminal', name: 'Terminal', target: 'wt.exe', fallback: 'cmd.exe', icon: 'terminal' },
      { id: 'notepad', name: 'Notepad', target: 'notepad.exe', icon: 'file-text' },
      { id: 'settings', name: 'Win Settings', target: 'ms-settings:', icon: 'sliders' },
    ],
  },
  widget: {
    enabled: true,
    style: 'kana', // 'kana' | 'clean'
    use24Hour: false,
    color: '#ffffff',
    opacity: 0.96,
    scale: 1.0, // 0.5 - 2.0
    shadowOpacity: 0.45,
    letterSpacing: 14,
    x: null, // null = centered horizontally
    y: 220,
    alwaysOnTop: false,
    clickThrough: false,
    locked: false,
  },
  wallpaper: {
    currentPath: '',
    livePath: '',
    liveMuted: false,
    fitMode: 'fill', // 'fill' | 'fit' | 'stretch' | 'tile' | 'center' | 'span'
    library: [], // array of { id, name, path, kind: 'image'|'video', addedAt }
  },
  startup: {
    launchAtLogin: true,
    userName: '',
  },
};

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function mergeDeep(target, source) {
  const result = deepClone(target);
  if (!source || typeof source !== 'object') return result;

  for (const key of Object.keys(source)) {
    const val = source[key];
    if (val && typeof val === 'object' && !Array.isArray(val) && target[key] && typeof target[key] === 'object' && !Array.isArray(target[key])) {
      result[key] = mergeDeep(target[key], val);
    } else if (val !== undefined) {
      result[key] = deepClone(val);
    }
  }
  return result;
}

function clamp(val, min, max) {
  return Math.min(max, Math.max(min, val));
}

function normalizeHexColor(hex, fallback = '#0b0f17') {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

function hexToRgba(hex, alpha = 1) {
  const norm = normalizeHexColor(hex);
  const r = parseInt(norm.slice(1, 3), 16);
  const g = parseInt(norm.slice(3, 5), 16);
  const b = parseInt(norm.slice(5, 7), 16);
  const a = clamp(Number(alpha) || 0, 0, 1);
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`;
}

/**
 * Computes screen bounds { x, y, width, height } for an overlay (notch or taskbar)
 * given a display bounds rectangle { x, y, width, height }.
 */
function computeOverlayBounds(sectionCfg, displayBounds, options = {}) {
  const {
    earPadding = 0, // extra horizontal space for attached SVG concave ears
    overrideWidth = null,
    overrideHeight = null,
    isTaskbar = false,
  } = options;

  const screenX = displayBounds.x || 0;
  const screenY = displayBounds.y || 0;
  const screenW = displayBounds.width || 1920;
  const screenH = displayBounds.height || 1080;

  let w = overrideWidth != null ? overrideWidth : Number(sectionCfg.width) || 320;
  w = clamp(Math.round(w), 140, screenW);

  const h = clamp(Math.round(overrideHeight != null ? overrideHeight : Number(sectionCfg.height) || 40), 24, Math.round(screenH * 0.5));
  const totalW = clamp(w + earPadding * 2, 140, screenW);

  const preset = sectionCfg.positionPreset || (isTaskbar ? 'bottom-center' : 'top-center');
  const offsetX = Number(sectionCfg.offsetX) || 0;
  const edgeGap = sectionCfg.design === 'attached' ? 0 : Math.max(0, Number(sectionCfg.offsetY) || 0);

  let x;
  let y;

  if (preset === 'custom') {
    x = screenX + clamp(Math.round(Number(sectionCfg.customX) || 0), 0, Math.max(0, screenW - totalW));
    y = screenY + clamp(Math.round(Number(sectionCfg.customY) || 0), 0, Math.max(0, screenH - h));
    return { x, y, width: totalW, height: h, innerWidth: w };
  }

  // Horizontal alignment
  if (preset.endsWith('left')) {
    x = screenX + (sectionCfg.design === 'attached' ? 0 : 16) + offsetX;
  } else if (preset.endsWith('right')) {
    x = screenX + screenW - totalW - (sectionCfg.design === 'attached' ? 0 : 16) + offsetX;
  } else {
    // center
    x = screenX + Math.round((screenW - totalW) / 2) + offsetX;
  }

  // Vertical alignment
  if (preset.startsWith('bottom')) {
    y = screenY + screenH - h - edgeGap;
  } else {
    y = screenY + edgeGap;
  }

  x = clamp(Math.round(x), screenX, screenX + Math.max(0, screenW - totalW));
  y = clamp(Math.round(y), screenY, screenY + Math.max(0, screenH - h));

  return { x, y, width: totalW, height: h, innerWidth: w };
}

function computeWidgetBounds(widgetCfg, displayBounds) {
  const screenX = displayBounds.x || 0;
  const screenY = displayBounds.y || 0;
  const screenW = displayBounds.width || 1920;
  const screenH = displayBounds.height || 1080;

  const scale = clamp(Number(widgetCfg.scale) || 1, 0.5, 2.2);
  const width = Math.round(620 * scale);
  const height = Math.round(250 * scale);

  const x = widgetCfg.x == null
    ? screenX + Math.round((screenW - width) / 2)
    : clamp(Math.round(Number(widgetCfg.x)), screenX - 100, screenX + screenW - 100);
  const y = widgetCfg.y == null
    ? screenY + Math.round(screenH * 0.22)
    : clamp(Math.round(Number(widgetCfg.y)), screenY - 40, screenY + screenH - 80);

  return { x, y, width, height };
}

class ConfigStore {
  constructor(dataDir) {
    this.dataDir = dataDir;
    this.configPath = path.join(dataDir, 'config.json');
    this.wallpapersDir = path.join(dataDir, 'wallpapers');
    this.config = deepClone(DEFAULT_CONFIG);
    this.ensureDirs();
    this.load();
  }

  ensureDirs() {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.mkdirSync(this.wallpapersDir, { recursive: true });
  }

  load() {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf8');
        const parsed = JSON.parse(raw);
        this.config = mergeDeep(DEFAULT_CONFIG, parsed);
        // Filter out missing wallpaper files from library
        this.config.wallpaper.library = (this.config.wallpaper.library || []).filter(
          (item) => item && item.path && fs.existsSync(item.path)
        );
      } else {
        this.save();
      }
    } catch (err) {
      console.error('Failed to load config, using defaults:', err);
      this.config = deepClone(DEFAULT_CONFIG);
    }
    this.normalizeConfig();
    return this.get();
  }

  normalizeConfig() {
    const n = this.config.notch;
    n.color = normalizeHexColor(n.color, DEFAULT_CONFIG.notch.color);
    n.borderColor = normalizeHexColor(n.borderColor, DEFAULT_CONFIG.notch.borderColor);
    n.opacity = clamp(Number(n.opacity), 0, 1);
    n.width = clamp(Math.round(Number(n.width) || DEFAULT_CONFIG.notch.width), 140, 250);
    n.height = clamp(Math.round(Number(n.height) || DEFAULT_CONFIG.notch.height), 26, 70);
    if (!n.display || typeof n.display !== 'object') {
      n.display = deepClone(DEFAULT_CONFIG.notch.display);
    } else {
      delete n.display.mid;
      if (!n.display.left) n.display.left = DEFAULT_CONFIG.notch.display.left;
      if (!n.display.right) n.display.right = DEFAULT_CONFIG.notch.display.right;
    }

    const tb = this.config.taskbar;
    tb.color = normalizeHexColor(tb.color, DEFAULT_CONFIG.taskbar.color);
    tb.borderColor = normalizeHexColor(tb.borderColor, DEFAULT_CONFIG.taskbar.borderColor);
    tb.accentColor = normalizeHexColor(tb.accentColor, DEFAULT_CONFIG.taskbar.accentColor);
    tb.opacity = clamp(Number(tb.opacity), 0, 1);

    this.config.widget.color = normalizeHexColor(this.config.widget.color, DEFAULT_CONFIG.widget.color);
    this.config.widget.opacity = clamp(Number(this.config.widget.opacity), 0.05, 1);

    const wp = this.config.wallpaper;
    if (typeof wp.livePath !== 'string') wp.livePath = '';
    if (wp.livePath && !fs.existsSync(wp.livePath)) wp.livePath = '';
    wp.liveMuted = Boolean(wp.liveMuted);
    if (!Array.isArray(wp.library)) wp.library = [];
  }

  save() {
    this.ensureDirs();
    const tmpPath = `${this.configPath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(this.config, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.configPath);
  }

  get() {
    return deepClone(this.config);
  }

  update(patch) {
    this.config = mergeDeep(this.config, patch);
    this.normalizeConfig();
    this.save();
    return this.get();
  }

  resetSection(section) {
    if (section === 'all') {
      const library = this.config.wallpaper.library;
      const currentPath = this.config.wallpaper.currentPath;
      this.config = deepClone(DEFAULT_CONFIG);
      this.config.wallpaper.library = library;
      this.config.wallpaper.currentPath = currentPath;
    } else if (DEFAULT_CONFIG[section]) {
      if (section === 'wallpaper') {
        const library = this.config.wallpaper.library;
        this.config.wallpaper = deepClone(DEFAULT_CONFIG.wallpaper);
        this.config.wallpaper.library = library;
      } else {
        this.config[section] = deepClone(DEFAULT_CONFIG[section]);
      }
    }
    this.save();
    return this.get();
  }
}

module.exports = {
  DEFAULT_CONFIG,
  ConfigStore,
  computeOverlayBounds,
  computeWidgetBounds,
  hexToRgba,
  normalizeHexColor,
  clamp,
  mergeDeep,
};
