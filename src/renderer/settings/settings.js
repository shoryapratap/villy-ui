let currentConfig = null;
let activeTab = 'notch';
let saveTimer = null;
let pendingPatch = {};
let lastLocalFlushAt = 0;
let lastWallpaperGridKey = '';
let notchPicker = null;
let taskbarPicker = null;
let widgetPicker = null;

function $(id) {
  return document.getElementById(id);
}

function hexToRgba(hex, alpha) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#0b0f17';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mergeLocal(target, patch) {
  for (const k of Object.keys(patch)) {
    if (patch[k] && typeof patch[k] === 'object' && !Array.isArray(patch[k])) {
      target[k] = target[k] || {};
      mergeLocal(target[k], patch[k]);
    } else {
      target[k] = patch[k];
    }
  }
}

function updateApplyButton(dirty) {
  const btn = $('btn-apply-changes');
  if (!btn) return;
  btn.disabled = !dirty;
  btn.classList.toggle('is-dirty', Boolean(dirty));
  if (dirty) btn.textContent = 'Apply Changes';
}

function updateValuePills(cfg) {
  if (!cfg) return;
  const n = cfg.notch || {};
  const w = cfg.widget || {};
  if ($('notch-border-val')) $('notch-border-val').textContent = `${Math.round((n.borderOpacity || 0) * 100)}%`;
  if ($('notch-width-val')) $('notch-width-val').textContent = `${n.width} px`;
  if ($('notch-height-val')) $('notch-height-val').textContent = `${n.height} px`;
  if ($('notch-offsetX-val')) $('notch-offsetX-val').textContent = `${n.offsetX} px`;
  if ($('notch-offsetY-val')) $('notch-offsetY-val').textContent = `${n.offsetY} px`;
  if ($('widget-shadow-val')) $('widget-shadow-val').textContent = `${Math.round((w.shadowOpacity || 0) * 100)}%`;
  if ($('widget-scale-val')) $('widget-scale-val').textContent = `${Math.round((w.scale || 1) * 100)}%`;
  if ($('widget-spacing-val')) $('widget-spacing-val').textContent = `${w.letterSpacing ?? 14} px`;
}

async function flushPendingChanges() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  const toSend = pendingPatch;
  pendingPatch = {};
  updateApplyButton(false);
  if (!Object.keys(toSend).length) return;
  lastLocalFlushAt = Date.now();
  const updated = await window.luminaAPI.updateConfig(toSend);
  currentConfig = updated;
  renderAll(updated);
}

function scheduleUpdate(patch, immediate = false) {
  if (currentConfig) {
    mergeLocal(currentConfig, patch);
    if (immediate) {
      renderAll(currentConfig);
    } else {
      updateValuePills(currentConfig);
      if (patch.notch && currentConfig.notch) renderNotchPreview(currentConfig.notch);
      if (patch.widget && currentConfig.widget) renderWidgetPreview(currentConfig.widget);
    }
  }
  mergeLocal(pendingPatch, patch);

  if (immediate) {
    flushPendingChanges();
  } else {
    updateApplyButton(true);
  }
}

function switchTab(tab) {
  activeTab = tab;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-panel').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `tab-${tab}`);
  });
}

function formatPreviewSlot(kind) {
  if (kind === 'time') return '9:11 PM';
  if (kind === 'date') return '30 Nov';
  if (kind === 'cpu') return 'CPU 14%';
  if (kind === 'battery') return 'BAT 100%';
  if (kind === 'villy') return '◡‿◡';
  return '';
}

function renderNotchPreview(n) {
  const el = $('notch-preview-el');
  el.classList.toggle('attached', n.design === 'attached');
  el.style.background = hexToRgba(n.color, n.opacity);
  el.style.border = `1px solid ${hexToRgba(n.borderColor, n.borderOpacity)}`;
  el.style.width = `${Math.min(250, Math.max(130, Math.round(n.width * 0.85)))}px`;
  el.style.height = `${Math.min(70, Math.max(24, Math.round(n.height * 0.85)))}px`;

  const disp = n.display || { left: 'villy', right: 'time' };
  const dLeft = disp.left || 'villy';
  const dRight = disp.right || 'time';
  const leftEl = $('pn-left');
  const rightEl = $('pn-right');
  if (dLeft === 'none' && dRight === 'none') {
    el.classList.add('is-centered');
    leftEl.style.display = '';
    rightEl.style.display = 'none';
    leftEl.textContent = formatPreviewSlot('time');
  } else if (dRight === 'none') {
    el.classList.add('is-centered');
    leftEl.style.display = '';
    rightEl.style.display = 'none';
    leftEl.textContent = formatPreviewSlot(dLeft);
  } else if (dLeft === 'none') {
    el.classList.add('is-centered');
    leftEl.style.display = 'none';
    rightEl.style.display = '';
    rightEl.textContent = formatPreviewSlot(dRight);
  } else {
    el.classList.remove('is-centered');
    leftEl.style.display = '';
    rightEl.style.display = '';
    leftEl.textContent = formatPreviewSlot(dLeft);
    rightEl.textContent = formatPreviewSlot(dRight);
  }

  if (n.positionPreset.startsWith('bottom')) {
    el.style.top = 'auto';
    el.style.bottom = n.design === 'attached' ? '0px' : '10px';
    if (n.design === 'attached') el.style.borderRadius = '14px 14px 0 0';
  } else {
    el.style.bottom = 'auto';
    el.style.top = n.design === 'attached' ? '0px' : '10px';
    if (n.design === 'attached') el.style.borderRadius = '0 0 14px 14px';
  }
  if (n.design === 'pill') {
    el.style.borderRadius = '999px';
  }
}

function renderTaskbarPreview(_t) {}

function renderWidgetPreview(w) {
  const box = $('widget-preview-box');
  const formatted = window.LuminaKana.formatWidgetDateTime(Date.now(), {
    use24Hour: w.use24Hour,
    style: w.style,
  });
  $('wp-time').textContent = formatted.timeText;
  $('wp-day').textContent = formatted.dayText;
  $('wp-date').textContent = formatted.dateText;

  box.style.color = w.color;
  box.style.opacity = String(w.opacity);
  box.style.textShadow = `0 4px 16px rgba(0, 0, 0, ${w.shadowOpacity})`;

  const dayEl = $('wp-day');
  dayEl.style.letterSpacing = `${Math.min(22, Math.max(2, Math.round(w.letterSpacing * 0.75)))}px`;
  dayEl.style.paddingLeft = `${Math.min(22, Math.max(2, Math.round(w.letterSpacing * 0.75)))}px`;
}

function isVideoItem(item) {
  if (!item) return false;
  if (item.kind === 'video') return true;
  return /\.(mp4|webm|mkv|mov|m4v|avi)$/i.test(item.path || '');
}

function renderWallpaperControls(wp) {
  const muted = Boolean(wp && wp.liveMuted);
  const hasLive = Boolean(wp && wp.livePath);
  const soundBtn = $('btn-wp-sound');
  if (soundBtn) {
    soundBtn.classList.toggle('muted', muted);
    soundBtn.classList.toggle('sound-on', !muted);
    soundBtn.textContent = muted ? 'Live Sound: Muted' : 'Live Sound: On';
    soundBtn.setAttribute('aria-pressed', String(!muted));
  }
  const stopBtn = $('btn-wp-stop-live');
  if (stopBtn) {
    stopBtn.disabled = !hasLive;
  }
}

function renderWallpaperGrid(wp) {
  const nextKey = JSON.stringify({
    lib: (wp.library || []).map((i) => i.path),
    cur: wp.currentPath || '',
    live: wp.livePath || '',
  });
  if (nextKey === lastWallpaperGridKey) return;
  lastWallpaperGridKey = nextKey;

  const grid = $('wallpaper-grid');
  grid.innerHTML = '';

  const list = wp.library || [];
  if (!list.length) {
    grid.innerHTML = `<div class="empty-wallpapers">No wallpapers uploaded yet. Drop an image or video above or click <strong>+ Upload Image / Video</strong> to add one.</div>`;
    return;
  }

  for (const item of list) {
    const isVid = isVideoItem(item);
    const activeTarget = isVid ? wp.livePath : wp.currentPath;
    const isActive = activeTarget && activeTarget.toLowerCase() === item.path.toLowerCase();
    const card = document.createElement('div');
    card.className = `wp-card ${isActive ? 'active-wp' : ''}`;

    const thumbWrap = document.createElement('div');
    thumbWrap.className = 'wp-thumb-wrap';
    const mediaUrl = encodeURI(`file:///${item.path.replace(/\\/g, '/').replace(/^\/+/, '')}`).replace(/#/g, '%23');

    if (isVid) {
      const vid = document.createElement('video');
      vid.className = 'wp-thumb';
      vid.src = `${mediaUrl}#t=0.5`;
      vid.muted = true;
      vid.loop = true;
      vid.autoplay = false;
      vid.preload = 'metadata';
      vid.playsInline = true;
      card.addEventListener('mouseenter', () => {
        vid.play().catch(() => {});
      });
      card.addEventListener('mouseleave', () => {
        vid.pause();
      });
      thumbWrap.appendChild(vid);
    } else {
      const img = document.createElement('img');
      img.className = 'wp-thumb';
      img.src = mediaUrl;
      img.alt = item.name;
      thumbWrap.appendChild(img);
    }

    const badge = document.createElement('span');
    badge.className = `wp-type-badge ${isVid ? 'live' : ''}`;
    badge.textContent = isVid ? 'VIDEO' : 'IMAGE';
    thumbWrap.appendChild(badge);

    const body = document.createElement('div');
    body.className = 'wp-card-body';

    const name = document.createElement('div');
    name.className = 'wp-card-name';
    name.textContent = item.name;

    const actions = document.createElement('div');
    actions.className = 'wp-card-actions';

    const applyBtn = document.createElement('button');
    applyBtn.className = 'btn-primary';
    applyBtn.textContent = isActive ? (isVid ? 'Running Live' : 'Applied') : (isVid ? 'Apply Live Video' : 'Apply to Screen');
    applyBtn.addEventListener('click', async () => {
      await applyWallpaperFromCard(item.path);
    });

    const delBtn = document.createElement('button');
    delBtn.className = 'btn-danger-ghost';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', async () => {
      const updated = await window.luminaAPI.deleteWallpaper(item.id);
      currentConfig = updated;
      renderAll(updated);
      refreshCurrentWallpaperLabel();
    });

    actions.appendChild(applyBtn);
    actions.appendChild(delBtn);
    body.appendChild(name);
    body.appendChild(actions);
    card.appendChild(thumbWrap);
    card.appendChild(body);
    grid.appendChild(card);
  }
}

async function applyWallpaperFromCard(filePath) {
  const statusEl = $('wallpaper-status');
  statusEl.classList.remove('error');
  statusEl.textContent = 'Applying wallpaper to Windows desktop...';
  try {
    const fitMode = $('wallpaper-fitMode').value;
    const res = await window.luminaAPI.applyWallpaper(filePath, fitMode);
    currentConfig = res.config;
    renderAll(res.config);
    if (res.kind === 'video') {
      statusEl.textContent = res.config.wallpaper.liveMuted
        ? 'Live video wallpaper running (sound muted).'
        : 'Live video wallpaper running continuously with sound!';
    } else if (res.externalLiveApp) {
      statusEl.textContent = `Image applied! Note: ${res.externalLiveApp} is covering the desktop — close it to reveal Windows images.`;
    } else {
      statusEl.textContent = 'Wallpaper applied to your Windows desktop!';
    }
    refreshCurrentWallpaperLabel();
  } catch (err) {
    statusEl.classList.add('error');
    statusEl.textContent = `Failed to apply wallpaper: ${err.message}`;
  }
}

async function refreshCurrentWallpaperLabel() {
  const wp = currentConfig && currentConfig.wallpaper;
  if (wp && wp.livePath) {
    const fileName = wp.livePath.split(/[\\/]/).pop();
    $('current-wp-info').textContent = `Active live wallpaper: ${fileName} (${wp.liveMuted ? 'Muted' : 'Sound On'})`;
    return;
  }
  const cur = await window.luminaAPI.getCurrentWallpaper();
  $('current-wp-info').textContent = cur
    ? `Active desktop: ${cur}`
    : 'Active desktop wallpaper: (system default)';
}

function renderAll(cfg) {
  // Quick pills
  document.querySelectorAll('.quick-pill').forEach((btn) => {
    const key = btn.dataset.quickToggle;
    btn.classList.toggle('active', Boolean(cfg[key]?.enabled));
  });

  // STARTUP
  $('startup-launchAtLogin').checked = cfg.startup ? Boolean(cfg.startup.launchAtLogin) : true;
  if (document.activeElement !== $('startup-userName')) {
    $('startup-userName').value = (cfg.startup && cfg.startup.userName) || '';
  }

  // NOTCH
  const n = cfg.notch;
  $('notch-enabled').checked = n.enabled;
  document.querySelectorAll('input[name="notch-design"]').forEach((r) => {
    r.checked = r.value === n.design;
  });
  if (notchPicker) notchPicker.setValue(n.color, n.opacity);
  $('notch-borderOpacity').value = Math.round(n.borderOpacity * 100);
  $('notch-border-val').textContent = `${Math.round(n.borderOpacity * 100)}%`;
  $('notch-width').value = n.width;
  $('notch-width-val').textContent = `${n.width} px`;
  $('notch-height').value = n.height;
  $('notch-height-val').textContent = `${n.height} px`;
  $('notch-offsetX').value = n.offsetX;
  $('notch-offsetX-val').textContent = `${n.offsetX} px`;
  $('notch-offsetY').value = n.offsetY;
  $('notch-offsetY-val').textContent = `${n.offsetY} px`;
  $('notch-customX').value = n.customX;
  $('notch-customY').value = n.customY;
  const expandModeBtn = $('btn-notch-expand-mode');
  if (expandModeBtn) {
    const expandMode = n.expandOnClick && !n.expandOnHover ? 'click' : 'hover';
    expandModeBtn.dataset.mode = expandMode;
    expandModeBtn.setAttribute('aria-pressed', String(expandMode === 'click'));
    expandModeBtn.querySelectorAll('.mtb-opt').forEach((opt) => {
      opt.classList.toggle('active', opt.dataset.opt === expandMode);
    });
  }
  const disp = n.display || { left: 'villy', right: 'time' };
  $('notch-display-left').value = disp.left || 'villy';
  $('notch-display-right').value = disp.right || 'time';

  const plugins = n.plugins || {};
  $('notch-plugin-music').checked = plugins.music?.enabled !== false;
  $('notch-plugin-system').checked = plugins.system?.enabled !== false;
  $('notch-plugin-vitals').checked = plugins.vitals?.enabled !== false;
  $('notch-plugin-ai').checked = plugins.ai?.enabled !== false;
  if (document.activeElement !== $('notch-ai-key')) {
    $('notch-ai-key').value = plugins.ai?.apiKey || '';
  }
  $('notch-ai-model').value = [
    'gemini-3-flash-preview',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
    'gemini-3.8-flash',
    'gemini-flash-latest',
  ].includes(plugins.ai?.model)
    ? plugins.ai.model
    : 'gemini-3-flash-preview';
  $('ai-key-status').textContent = plugins.ai?.apiKey
    ? 'Gemini API key saved locally and ready in expanded Notch.'
    : '';
  document.querySelectorAll('[data-pos-group="notch"] button').forEach((b) => {
    b.classList.toggle('active', b.dataset.pos === n.positionPreset);
  });
  renderNotchPreview(n);

  // TASKBAR removed — uses Windows default taskbar

  // WIDGET
  const w = cfg.widget;
  $('widget-enabled').checked = w.enabled;
  document.querySelectorAll('input[name="widget-style"]').forEach((r) => {
    r.checked = r.value === w.style;
  });
  if (widgetPicker) widgetPicker.setValue(w.color, w.opacity);
  $('widget-shadowOpacity').value = Math.round(w.shadowOpacity * 100);
  $('widget-shadow-val').textContent = `${Math.round(w.shadowOpacity * 100)}%`;
  $('widget-scale').value = Math.round(w.scale * 100);
  $('widget-scale-val').textContent = `${w.scale.toFixed(2)}x`;
  $('widget-letterSpacing').value = w.letterSpacing;
  $('widget-letterSpacing-val').textContent = `${w.letterSpacing} px`;
  $('widget-x').value = w.x == null ? '' : w.x;
  $('widget-y').value = w.y == null ? 220 : w.y;
  $('widget-use24Hour').checked = w.use24Hour;
  $('widget-unlockDrag').checked = !w.locked;
  $('widget-alwaysOnTop').checked = w.alwaysOnTop;
  $('widget-clickThrough').checked = w.clickThrough;
  renderWidgetPreview(w);

  // WALLPAPER
  $('wallpaper-fitMode').value = cfg.wallpaper.fitMode || 'fill';
  renderWallpaperControls(cfg.wallpaper);
  renderWallpaperGrid(cfg.wallpaper);
}

function bindEvents() {
  // Titlebar controls
  $('btn-min').addEventListener('click', () => window.luminaAPI.windowControl('minimize'));
  $('btn-max').addEventListener('click', () => window.luminaAPI.windowControl('maximize'));
  $('btn-close').addEventListener('click', () => window.luminaAPI.windowControl('close'));
  $('btn-quit').addEventListener('click', () => window.luminaAPI.windowControl('quit'));
  const applyBtn = $('btn-apply-changes');
  if (applyBtn) {
    applyBtn.addEventListener('click', async () => {
      await flushPendingChanges();
      applyBtn.textContent = 'Applied ✓';
      setTimeout(() => {
        if (!Object.keys(pendingPatch).length) applyBtn.textContent = 'Apply Changes';
      }, 1200);
    });
  }

  // Nav tabs
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Quick toggles
  document.querySelectorAll('.quick-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.quickToggle;
      scheduleUpdate({ [key]: { enabled: !currentConfig[key].enabled } }, true);
    });
  });

  // Reset tab
  $('btn-reset-tab').addEventListener('click', async () => {
    const updated = await window.luminaAPI.resetSection(activeTab);
    currentConfig = updated;
    renderAll(updated);
  });

  // HSVA Color Wheel + 3 HSV Bars + Transparency Bar instances
  notchPicker = window.LuminaColorPicker.createHsvaPicker($('notch-hsva-picker'), {
    swatches: ['#0b0f17', '#111827', '#1e1b4b', '#0f292e', '#2b1222', '#f8fafc'],
    showAlpha: true,
    alphaMin: 0,
    onChange: ({ hex, alpha }) => {
      scheduleUpdate({ notch: { color: hex, opacity: alpha } }, false);
    },
  });

  widgetPicker = window.LuminaColorPicker.createHsvaPicker($('widget-hsva-picker'), {
    swatches: ['#ffffff', '#e2e8f0', '#93c5fd', '#fde68a', '#fda4af'],
    showAlpha: true,
    alphaMin: 5,
    onChange: ({ hex, alpha }) => {
      scheduleUpdate({ widget: { color: hex, opacity: alpha } }, false);
    },
  });

  // Helper for accent hex input
  function bindColorPair(section, prop) {
    const picker = $(`${section}-${prop}`);
    const hex = $(`${section}-${prop}-hex`);
    picker.addEventListener('input', () => scheduleUpdate({ [section]: { [prop]: picker.value } }));
    hex.addEventListener('change', () => {
      const v = hex.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
        scheduleUpdate({ [section]: { [prop]: v } }, true);
      } else {
        hex.value = currentConfig[section][prop];
      }
    });
  }

  // STARTUP control
  $('startup-userName').addEventListener('input', (e) =>
    scheduleUpdate({ startup: { userName: String(e.target.value || '').slice(0, 32) } })
  );
  $('startup-launchAtLogin').addEventListener('change', (e) =>
    scheduleUpdate({ startup: { launchAtLogin: e.target.checked } }, true)
  );

  // NOTCH controls
  $('notch-enabled').addEventListener('change', (e) => scheduleUpdate({ notch: { enabled: e.target.checked } }, true));
  document.querySelectorAll('input[name="notch-design"]').forEach((r) => {
    r.addEventListener('change', () => scheduleUpdate({ notch: { design: r.value } }, true));
  });
  $('notch-borderOpacity').addEventListener('input', (e) => scheduleUpdate({ notch: { borderOpacity: e.target.value / 100 } }));
  $('notch-width').addEventListener('input', (e) => scheduleUpdate({ notch: { width: Number(e.target.value) } }));
  $('notch-height').addEventListener('input', (e) => scheduleUpdate({ notch: { height: Number(e.target.value) } }));
  $('notch-offsetX').addEventListener('input', (e) => scheduleUpdate({ notch: { offsetX: Number(e.target.value) } }));
  $('notch-offsetY').addEventListener('input', (e) => scheduleUpdate({ notch: { offsetY: Number(e.target.value) } }));
  $('notch-customX').addEventListener('input', (e) =>
    scheduleUpdate({ notch: { positionPreset: 'custom', customX: Number(e.target.value) || 0 } })
  );
  $('notch-customY').addEventListener('input', (e) =>
    scheduleUpdate({ notch: { positionPreset: 'custom', customY: Number(e.target.value) || 0 } })
  );
  document.querySelectorAll('[data-pos-group="notch"] button').forEach((b) => {
    b.addEventListener('click', () => scheduleUpdate({ notch: { positionPreset: b.dataset.pos } }, true));
  });
  $('btn-notch-expand-mode').addEventListener('click', () => {
    const btn = $('btn-notch-expand-mode');
    const nextClick = btn.dataset.mode !== 'click';
    const nextMode = nextClick ? 'click' : 'hover';
    btn.dataset.mode = nextMode;
    btn.setAttribute('aria-pressed', String(nextClick));
    btn.querySelectorAll('.mtb-opt').forEach((opt) => {
      opt.classList.toggle('active', opt.dataset.opt === nextMode);
    });
    scheduleUpdate({ notch: { expandOnHover: !nextClick, expandOnClick: nextClick, locked: true } }, true);
  });
  $('notch-display-left').addEventListener('change', (e) =>
    scheduleUpdate({ notch: { display: { left: e.target.value } } }, true)
  );
  $('notch-display-right').addEventListener('change', (e) =>
    scheduleUpdate({ notch: { display: { right: e.target.value } } }, true)
  );

  // NOTCH Plugins
  $('notch-plugin-music').addEventListener('change', (e) =>
    scheduleUpdate({ notch: { plugins: { music: { enabled: e.target.checked } } } }, true)
  );
  $('notch-plugin-system').addEventListener('change', (e) =>
    scheduleUpdate({ notch: { plugins: { system: { enabled: e.target.checked } } } }, true)
  );
  $('notch-plugin-vitals').addEventListener('change', (e) =>
    scheduleUpdate({ notch: { plugins: { vitals: { enabled: e.target.checked } } } }, true)
  );
  $('notch-plugin-ai').addEventListener('change', (e) =>
    scheduleUpdate({ notch: { plugins: { ai: { enabled: e.target.checked } } } }, true)
  );
  $('btn-toggle-ai-key').addEventListener('click', () => {
    const inp = $('notch-ai-key');
    const showing = inp.type === 'text';
    inp.type = showing ? 'password' : 'text';
    $('btn-toggle-ai-key').textContent = showing ? 'Show' : 'Hide';
  });
  $('notch-ai-model').addEventListener('change', (e) =>
    scheduleUpdate({ notch: { plugins: { ai: { model: e.target.value } } } }, true)
  );
  $('btn-save-ai-key').addEventListener('click', () => {
    const key = $('notch-ai-key').value.trim();
    scheduleUpdate({ notch: { plugins: { ai: { apiKey: key, model: $('notch-ai-model').value } } } }, true);
    $('ai-key-status').textContent = key
      ? 'Gemini API key saved!'
      : 'API key cleared.';
  });

  // WIDGET controls
  $('widget-enabled').addEventListener('change', (e) => scheduleUpdate({ widget: { enabled: e.target.checked } }, true));
  document.querySelectorAll('input[name="widget-style"]').forEach((r) => {
    r.addEventListener('change', () => scheduleUpdate({ widget: { style: r.value } }, true));
  });
  $('widget-shadowOpacity').addEventListener('input', (e) => scheduleUpdate({ widget: { shadowOpacity: e.target.value / 100 } }));
  $('widget-scale').addEventListener('input', (e) => scheduleUpdate({ widget: { scale: Number(e.target.value) / 100 } }));
  $('widget-letterSpacing').addEventListener('input', (e) => scheduleUpdate({ widget: { letterSpacing: Number(e.target.value) } }));
  $('widget-x').addEventListener('input', (e) => {
    const v = e.target.value === '' ? null : Number(e.target.value);
    scheduleUpdate({ widget: { x: v } });
  });
  $('widget-y').addEventListener('input', (e) => {
    scheduleUpdate({ widget: { y: Number(e.target.value) || 0 } });
  });
  $('widget-use24Hour').addEventListener('change', (e) => scheduleUpdate({ widget: { use24Hour: e.target.checked } }, true));
  $('widget-unlockDrag').addEventListener('change', (e) => scheduleUpdate({ widget: { locked: !e.target.checked } }, true));
  $('widget-alwaysOnTop').addEventListener('change', (e) => scheduleUpdate({ widget: { alwaysOnTop: e.target.checked } }, true));
  $('widget-clickThrough').addEventListener('change', (e) => scheduleUpdate({ widget: { clickThrough: e.target.checked } }, true));

  // WALLPAPER controls
  const uploadViaDialog = async () => {
    const res = await window.luminaAPI.pickWallpaperDialog();
    if (!res.canceled && res.config) {
      currentConfig = res.config;
      renderAll(res.config);
      $('wallpaper-status').classList.remove('error');
      $('wallpaper-status').textContent = `Uploaded ${res.entries.length} file(s). Click Apply on any item below!`;
    }
  };

  $('btn-upload-wallpaper').addEventListener('click', uploadViaDialog);
  $('btn-wp-sound').addEventListener('click', async () => {
    const nextMuted = !(currentConfig && currentConfig.wallpaper && currentConfig.wallpaper.liveMuted);
    const updated = await window.luminaAPI.setLiveWallpaperMuted(nextMuted);
    currentConfig = updated;
    renderAll(updated);
    $('wallpaper-status').classList.remove('error');
    $('wallpaper-status').textContent = nextMuted ? 'Live wallpaper sound muted.' : 'Live wallpaper sound enabled!';
  });
  $('btn-wp-stop-live').addEventListener('click', async () => {
    const updated = await window.luminaAPI.stopLiveWallpaper();
    currentConfig = updated;
    renderAll(updated);
    $('wallpaper-status').classList.remove('error');
    $('wallpaper-status').textContent = 'Live video wallpaper stopped.';
    refreshCurrentWallpaperLabel();
  });
  const dz = $('wallpaper-dropzone');
  dz.addEventListener('click', uploadViaDialog);

  dz.addEventListener('dragover', (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', async (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    const files = Array.from(e.dataTransfer.files || []);
    if (!files.length) return;

    const statusEl = $('wallpaper-status');
    statusEl.classList.remove('error');
    statusEl.textContent = 'Importing dropped file(s)...';

    try {
      for (const file of files) {
        const diskPath = window.luminaAPI.getPathForFile(file);
        if (diskPath) {
          const res = await window.luminaAPI.saveWallpaperFromPath(diskPath);
          currentConfig = res.config;
        } else {
          const dataUrl = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          const res = await window.luminaAPI.saveWallpaperFromDataUrl(file.name, dataUrl);
          currentConfig = res.config;
        }
      }
      renderAll(currentConfig);
      statusEl.textContent = 'Wallpaper file(s) uploaded! Click Apply on any item below.';
    } catch (err) {
      statusEl.classList.add('error');
      statusEl.textContent = `Import failed: ${err.message}`;
    }
  });

  $('wallpaper-fitMode').addEventListener('change', (e) => {
    scheduleUpdate({ wallpaper: { fitMode: e.target.value } }, true);
  });
}

async function init() {
  bindEvents();
  const [cfg, display] = await Promise.all([
    window.luminaAPI.getConfig(),
    window.luminaAPI.getDisplayInfo(),
  ]);
  currentConfig = cfg;

  if (display && display.bounds) {
    $('display-badge').textContent = `Display: ${display.bounds.width} × ${display.bounds.height}`;
    $('notch-width').max = String(Math.min(250, display.bounds.width));
  }

  renderAll(cfg);
  setTimeout(refreshCurrentWallpaperLabel, 400);

  window.luminaAPI.onConfigChange((updated) => {
    currentConfig = updated;
    if (Date.now() - lastLocalFlushAt > 150 && Object.keys(pendingPatch).length === 0) {
      renderAll(updated);
    }
  });

  window.luminaAPI.onNavigateTab((tab) => {
    if (tab) switchTab(tab);
  });

  setInterval(() => {
    if (currentConfig && activeTab === 'widget') {
      renderWidgetPreview(currentConfig.widget);
    }
  }, 15000);
}

init();
