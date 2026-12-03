let cfg = null;
const stageEl = document.getElementById('taskbar-stage');
const shellEl = document.getElementById('taskbar-shell');
const earLeft = document.getElementById('ear-left');
const earRight = document.getElementById('ear-right');
const pinnedEl = document.getElementById('tb-pinned');
const runningEl = document.getElementById('tb-running');

const APP_ICONS = {
  folder: '<svg viewBox="0 0 24 24"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg>',
  globe: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>',
  terminal: '<svg viewBox="0 0 24 24"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>',
  'file-text': '<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>',
  sliders: '<svg viewBox="0 0 24 24"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>',
};

function hexToRgba(hex, alpha) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#0f141e';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLightColor(hex) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#0f141e';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 165;
}

let pinnedIconsMap = {};
let windowsPinnedApps = null;
let lastWindows = [];

function getPinnedMatchNames(app) {
  const id = String(app.id || '').toLowerCase();
  const target = String(app.target || '').toLowerCase();
  const base = target.split(/[\\/]/).pop().replace(/\.exe$/i, '');
  const names = new Set([id, target.replace(/\.exe$/i, ''), base]);
  if (id === 'file-explorer' || base === 'explorer') names.add('explorer');
  if (id === 'google-chrome' || base === 'chrome') names.add('chrome');
  if (id === 'visual-studio-code' || base === 'code') names.add('code');
  if (id === 'terminal' || base === 'wt') {
    names.add('windowsterminal');
    names.add('cmd');
    names.add('powershell');
  }
  if (id === 'settings' || target.includes('ms-settings')) {
    names.add('systemsettings');
  }
  return names;
}

function getEffectivePinnedApps() {
  if (Array.isArray(windowsPinnedApps) && windowsPinnedApps.length > 0) {
    return windowsPinnedApps;
  }
  return cfg?.taskbar?.pinnedApps || [];
}

function renderPinned(apps) {
  pinnedEl.innerHTML = '';
  const list = apps && apps.length ? apps : getEffectivePinnedApps();
  for (const app of list) {
    const matchNames = getPinnedMatchNames(app);
    const matchedWins = lastWindows.filter((w) => matchNames.has(String(w.name || '').toLowerCase()));
    const isOpen = matchedWins.length > 0;
    const isActive = matchedWins.some((w) => w.active);

    const btn = document.createElement('button');
    btn.className = `tb-app-btn${isActive ? ' is-active' : isOpen ? ' is-open' : ''}`;
    const realIcon = app.iconDataUrl || pinnedIconsMap[app.id] || (matchedWins[0] && matchedWins[0].iconDataUrl);
    if (realIcon) {
      const img = document.createElement('img');
      img.className = 'tb-real-icon';
      img.src = realIcon;
      img.alt = '';
      btn.appendChild(img);
    } else {
      btn.innerHTML = APP_ICONS[app.icon] || APP_ICONS.sliders;
    }
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isOpen && matchedWins[0]) {
        window.luminaAPI.focusWindow(matchedWins[0].hwnd);
      } else {
        window.luminaAPI.launchApp(app.lnkPath || app.target, app.fallback);
      }
    });
    pinnedEl.appendChild(btn);
  }
}

async function ensurePinnedIcons(apps) {
  const list = apps || [];
  const need = list.some((a) => a && a.id && !(a.id in pinnedIconsMap));
  if (!need || typeof window.luminaAPI.getPinnedIcons !== 'function') return;
  try {
    const icons = await window.luminaAPI.getPinnedIcons(list);
    if (icons && typeof icons === 'object') {
      pinnedIconsMap = { ...pinnedIconsMap, ...icons };
      renderPinned(cfg?.taskbar?.pinnedApps);
    }
  } catch {
    // ignore icon lookup error
  }
}

function applyConfig(fullCfg) {
  cfg = fullCfg;
  const t = cfg.taskbar;
  const isAttached = t.design === 'attached';
  const isTop = String(t.positionPreset || 'bottom-center').startsWith('top');

  stageEl.classList.toggle('attached', isAttached);
  stageEl.classList.toggle('is-top', isTop);
  stageEl.classList.toggle('bottom-attached', isAttached && !isTop);
  stageEl.classList.toggle('top-attached', isAttached && isTop);

  shellEl.classList.toggle('pill', t.design === 'pill');
  shellEl.classList.toggle('attached', isAttached);
  shellEl.classList.toggle('partial-bottom', isAttached && !isTop);
  shellEl.classList.toggle('partial-top', isAttached && isTop);
  shellEl.classList.toggle('unlocked', !t.locked);

  const bg = hexToRgba(t.color, t.opacity);
  shellEl.style.background = bg;
  shellEl.style.color = isLightColor(t.color) ? '#0f172a' : '#f8fafc';
  shellEl.style.setProperty('--accent', t.accentColor || '#60a5fa');
  const borderOp = Number(t.borderOpacity) || 0;
  shellEl.style.border = 'none';
  shellEl.style.setProperty('--glow-opacity', borderOp > 0 ? '1' : '0');
  shellEl.style.setProperty('--glow-base', hexToRgba(t.borderColor, Math.max(0.14, borderOp)));
  shellEl.style.setProperty('--glow-mid', hexToRgba(t.accentColor || '#93c5fd', Math.min(0.85, Math.max(0.32, borderOp * 2.2))));
  shellEl.style.setProperty('--glow-highlight', hexToRgba(t.borderColor, Math.min(1, Math.max(0.65, borderOp * 3.2))));
  shellEl.style.backdropFilter = t.blur ? 'blur(20px)' : 'none';

  const earStroke = borderOp > 0 ? hexToRgba(t.borderColor, Math.max(0.22, Math.min(0.88, borderOp * 1.6))) : 'none';
  [earLeft, earRight].forEach((ear) => {
    if (!ear) return;
    const fillPath = ear.querySelector('.ear-fill');
    const strokePath = ear.querySelector('.ear-stroke');
    if (fillPath) fillPath.setAttribute('fill', bg);
    if (strokePath) strokePath.setAttribute('stroke', earStroke);
  });

  runningEl.style.display = t.showRunningApps ? 'flex' : 'none';
  document.getElementById('tb-clock-box').style.display = t.showClock ? 'flex' : 'none';

  renderPinned(getEffectivePinnedApps());
  if (!windowsPinnedApps || !windowsPinnedApps.length) {
    ensurePinnedIcons(t.pinnedApps);
  }
}

function updateClock() {
  const now = new Date();
  document.getElementById('tb-time').textContent = now.toLocaleTimeString([], {
    hour: 'numeric',
    minute: '2-digit',
  });
  document.getElementById('tb-date').textContent = now.toLocaleDateString([], {
    day: 'numeric',
    month: 'short',
  });
}

async function pollSystemAndWindows() {
  try {
    const windows = await window.luminaAPI.getRunningWindows();
    lastWindows = Array.isArray(windows) ? windows : [];
    const pinnedApps = getEffectivePinnedApps();
    renderPinned(pinnedApps);

    if (cfg?.taskbar?.showRunningApps) {
      const pinnedMatchers = pinnedApps.flatMap((a) => Array.from(getPinnedMatchNames(a)));
      const pinnedSet = new Set(pinnedMatchers);

      runningEl.innerHTML = '';
      for (const win of lastWindows) {
        if (pinnedSet.has(String(win.name || '').toLowerCase())) continue;
        const btn = document.createElement('button');
        btn.className = `tb-app-btn win-btn ${win.active ? 'is-active' : 'is-open'}`;
        if (win.iconDataUrl) {
          const img = document.createElement('img');
          img.className = 'tb-real-icon';
          img.src = win.iconDataUrl;
          img.alt = '';
          btn.appendChild(img);
        } else {
          const dot = document.createElement('span');
          dot.className = 'win-pill-dot';
          btn.appendChild(dot);
        }
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          window.luminaAPI.focusWindow(win.hwnd);
        });
        runningEl.appendChild(btn);
      }
    } else {
      runningEl.innerHTML = '';
    }
  } catch {
    // ignore transient poll failures
  }
}

document.getElementById('btn-start').addEventListener('click', (e) => {
  e.stopPropagation();
  window.luminaAPI.openStartMenu();
});

document.getElementById('btn-tb-settings').addEventListener('click', (e) => {
  e.stopPropagation();
  window.luminaAPI.openSettings('taskbar');
});

const trayBtn = document.getElementById('btn-tray-toggle');
if (trayBtn) {
  trayBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    window.luminaAPI.toggleTrayPopup();
  });
}
if (typeof window.luminaAPI.onTrayState === 'function') {
  window.luminaAPI.onTrayState((state) => {
    if (trayBtn) trayBtn.classList.toggle('open', Boolean(state && state.open));
  });
}
async function refreshPinnedApps() {
  if (typeof window.luminaAPI.getWindowsPinnedApps !== 'function') return;
  try {
    const winPinned = await window.luminaAPI.getWindowsPinnedApps();
    if (Array.isArray(winPinned) && winPinned.length > 0) {
      windowsPinnedApps = winPinned;
      renderPinned(windowsPinnedApps);
    }
  } catch {
    // fallback to config pinnedApps
  }
}

if (typeof window.luminaAPI.onTaskbarSlide === 'function') {
  window.luminaAPI.onTaskbarSlide((state) => {
    const hidden = Boolean(state && state.hidden);
    const immediate = Boolean(state && state.immediate);
    if (immediate) stageEl.classList.add('no-anim');
    stageEl.classList.toggle('is-autohidden', hidden);
    if (immediate) {
      void stageEl.offsetHeight;
      stageEl.classList.remove('no-anim');
    }
    if (!hidden) {
      refreshPinnedApps();
    }
  });
}

// Drag when unlocked
let dragging = false;
shellEl.addEventListener('mousedown', (e) => {
  if (!cfg || cfg.taskbar.locked || e.target.closest('button')) return;
  dragging = true;
  window.luminaAPI.dragOverlayStart('taskbar', e.screenX, e.screenY);
});

window.addEventListener('mousemove', (e) => {
  if (!dragging) return;
  window.luminaAPI.dragOverlayMove('taskbar', e.screenX, e.screenY);
});

window.addEventListener('mouseup', () => {
  if (!dragging) return;
  dragging = false;
  window.luminaAPI.dragOverlayEnd('taskbar');
});

async function init() {
  const initial = await window.luminaAPI.getConfig();
  await refreshPinnedApps();
  applyConfig(initial);
  window.luminaAPI.onConfigChange(applyConfig);

  updateClock();
  setTimeout(pollSystemAndWindows, 700);
  setInterval(updateClock, 10000);
  setInterval(pollSystemAndWindows, 4000);
}

init();
