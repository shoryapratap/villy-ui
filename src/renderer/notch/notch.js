let cfg = null;
let collapseTimer = null;
let expandRaf = null;
let wantExpanded = false;
let clickExpanded = false;
let aiInputFocused = false;
let activePluginTab = 'music';
let aiHistory = [];
let sysState = null;
let latestVitals = null;
const renderedSlotKinds = { left: null, right: null };

const VILLY_SVG = `
<span class="villy-face" title="Villy — AI Companion">
  <svg viewBox="0 0 28 20" fill="none">
    <g class="villy-eye">
      <ellipse cx="8.5" cy="8.2" rx="2.3" ry="3.4" fill="currentColor"/>
      <circle cx="7.7" cy="6.8" r="0.85" fill="#090d14" opacity="0.7"/>
      <circle cx="9.3" cy="9.2" r="0.45" fill="#090d14" opacity="0.45"/>
    </g>
    <g class="villy-eye">
      <ellipse cx="19.5" cy="8.2" rx="2.3" ry="3.4" fill="currentColor"/>
      <circle cx="18.7" cy="6.8" r="0.85" fill="#090d14" opacity="0.7"/>
      <circle cx="20.3" cy="9.2" r="0.45" fill="#090d14" opacity="0.45"/>
    </g>
    <ellipse cx="5.2" cy="12" rx="1.6" ry="0.9" fill="#fda4af" opacity="0.42"/>
    <ellipse cx="22.8" cy="12" rx="1.6" ry="0.9" fill="#fda4af" opacity="0.42"/>
    <path d="M11.4 13.3 Q14 15.8 16.6 13.3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
  </svg>
</span>`;

const BATTERY_HTML = `
<span class="bat-widget">
  <span class="bat-shell">
    <span class="bat-body">
      <span class="bat-fill" style="width:100%"></span>
      <span class="bat-pct">100%</span>
    </span>
    <span class="bat-nub"></span>
  </span>
  <svg class="bat-bolt" viewBox="0 0 12 16" fill="currentColor"><path d="M7 1L1 9h4l-1 6 6-8H6l1-6z"/></svg>
</span>`;

const RING_CIRCUMFERENCE = 2 * Math.PI * 20; // r = 20 -> 125.66

const stage = document.getElementById('notch-stage');
const bodyEl = document.getElementById('notch-body');
const earLeft = document.getElementById('ear-left').querySelector('path');
const earRight = document.getElementById('ear-right').querySelector('path');

function hexToRgba(hex, alpha) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#0b0f17';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function isLightColor(hex) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#0b0f17';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return (r * 0.299 + g * 0.587 + b * 0.114) > 165;
}

function getPlugins(n) {
  const p = (n && n.plugins) || {};
  return {
    music: p.music?.enabled !== false,
    ai: p.ai?.enabled !== false,
    system: p.system?.enabled !== false,
    vitals: p.vitals?.enabled !== false,
  };
}

function selectPluginTab(tab) {
  activePluginTab = tab;
  document.querySelectorAll('.ptab').forEach((b) => {
    b.classList.toggle('active', b.dataset.ptab === tab);
  });
  document.querySelectorAll('.pview').forEach((v) => {
    v.classList.toggle('active', v.id === `pview-${tab}`);
  });
  if (tab === 'system') refreshSystemControls();
  if (tab === 'vitals') updateVitals();
  if (tab === 'ai') {
    window.luminaAPI.focusNotch();
    setTimeout(() => document.getElementById('ai-input')?.focus(), 40);
  }
}

function applyConfig(fullCfg) {
  cfg = fullCfg;
  const n = cfg.notch;
  const plugins = getPlugins(n);

  stage.classList.toggle('pill', n.design === 'pill');
  stage.classList.toggle('attached', n.design === 'attached');
  stage.classList.toggle('bottom-attached', n.design === 'attached' && n.positionPreset.startsWith('bottom'));
  stage.classList.toggle('align-bottom', n.positionPreset.startsWith('bottom'));
  stage.classList.toggle('align-left', n.positionPreset.endsWith('left'));
  stage.classList.toggle('align-right', n.positionPreset.endsWith('right'));
  stage.classList.toggle('unlocked', !n.locked);
  stage.classList.toggle('clickable', Boolean(n.expandOnClick));

  const compactW = Math.min(250, Math.max(140, Number(n.width) || 220));
  const compactH = Math.min(70, Math.max(26, Number(n.height) || 36));
  const expW = Math.max(compactW, 500);
  const expH = Math.max(compactH, 274);
  stage.style.setProperty('--compact-w', `${compactW}px`);
  stage.style.setProperty('--compact-h', `${compactH}px`);
  stage.style.setProperty('--exp-w', `${expW}px`);
  stage.style.setProperty('--exp-h', `${expH}px`);

  if (!n.expandOnClick) clickExpanded = false;
  if (!n.expandOnHover && !n.expandOnClick) {
    wantExpanded = false;
    stage.classList.remove('expanded');
  }

  const bg = hexToRgba(n.color, n.opacity);
  const borderOp = Number(n.borderOpacity) || 0;
  bodyEl.style.background = bg;
  stage.style.setProperty('--notch-bg', bg);
  bodyEl.style.color = isLightColor(n.color) ? '#0f172a' : '#f8fafc';
  bodyEl.style.border = 'none';
  bodyEl.style.setProperty('--glow-opacity', borderOp > 0 ? '1' : '0');
  bodyEl.style.setProperty('--glow-base', hexToRgba(n.borderColor, Math.max(0.14, borderOp)));
  bodyEl.style.setProperty('--glow-mid', hexToRgba('#93c5fd', Math.min(0.85, Math.max(0.32, borderOp * 2.2))));
  bodyEl.style.setProperty('--glow-highlight', hexToRgba(n.borderColor, Math.min(1, Math.max(0.65, borderOp * 3.2))));
  bodyEl.style.backdropFilter = n.blur ? 'blur(14px)' : 'none';
  stage.style.setProperty('--notch-blur', n.blur ? 'blur(14px)' : 'none');

  const earStroke = borderOp > 0 ? hexToRgba(n.borderColor, Math.max(0.22, Math.min(0.88, borderOp * 1.6))) : 'none';
  [earLeft, earRight].forEach((ear) => {
    const fillPath = ear.querySelector('.ear-fill');
    const strokePath = ear.querySelector('.ear-stroke');
    if (fillPath) fillPath.setAttribute('fill', bg);
    if (strokePath) strokePath.setAttribute('stroke', earStroke);
  });

  renderCompactDisplay();

  const tabOrder = ['music', 'ai', 'system', 'vitals'];
  const enabledTabs = tabOrder.filter((k) => plugins[k]);
  document.querySelectorAll('.ptab').forEach((btn) => {
    btn.style.display = plugins[btn.dataset.ptab] ? '' : 'none';
  });
  if (enabledTabs.length && !enabledTabs.includes(activePluginTab)) {
    selectPluginTab(enabledTabs[0]);
  }
}

function getSlotText(kind) {
  const now = new Date();
  if (kind === 'time') {
    return now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }
  if (kind === 'date') {
    return now.toLocaleDateString([], { day: 'numeric', month: 'short' });
  }
  if (kind === 'cpu') {
    const cpu = latestVitals ? latestVitals.cpuPercent : 0;
    return `CPU ${cpu}%`;
  }
  if (kind === 'battery') {
    if (latestVitals && latestVitals.battery && latestVitals.battery.hasBattery) {
      const chg = latestVitals.battery.charging ? '⚡' : '';
      return `${latestVitals.battery.percent}%${chg}`;
    }
    return 'AC';
  }
  return '';
}

function renderSingleSlot(slotKey, kind) {
  const el = document.getElementById(`slot-${slotKey}`);
  if (!el) return;

  if (kind === 'none' || !kind) {
    if (renderedSlotKinds[slotKey] !== 'none') {
      el.innerHTML = '';
      renderedSlotKinds[slotKey] = 'none';
    }
    return;
  }

  if (kind === 'villy') {
    if (renderedSlotKinds[slotKey] !== 'villy') {
      el.innerHTML = VILLY_SVG;
      renderedSlotKinds[slotKey] = 'villy';
    }
    return;
  }

  if (kind === 'battery') {
    if (renderedSlotKinds[slotKey] !== 'battery') {
      el.innerHTML = BATTERY_HTML;
      renderedSlotKinds[slotKey] = 'battery';
    }
    const widget = el.firstElementChild;
    const bat = latestVitals && latestVitals.battery;
    const hasBat = Boolean(bat && bat.hasBattery && typeof bat.percent === 'number');
    const pct = hasBat ? Math.max(0, Math.min(100, bat.percent)) : 100;
    const charging = hasBat ? Boolean(bat.charging) : false;
    if (widget) {
      widget.classList.toggle('charging', charging);
      widget.classList.toggle('low', !charging && pct <= 20);
      widget.classList.toggle('mid-low', !charging && pct < 50);
      const pctEl = widget.querySelector('.bat-pct');
      const fillEl = widget.querySelector('.bat-fill');
      if (pctEl) pctEl.textContent = hasBat ? `${pct}%` : 'AC';
      if (fillEl) fillEl.style.width = `${pct}%`;
    }
    return;
  }

  const cls = kind === 'cpu' ? 'slot-pill' : 'slot-text';
  if (renderedSlotKinds[slotKey] !== kind) {
    el.innerHTML = `<span class="${cls}"></span>`;
    renderedSlotKinds[slotKey] = kind;
  }
  const span = el.firstElementChild;
  if (span) span.textContent = getSlotText(kind);
}

function resolveCompactSlots(disp) {
  const left = disp?.left || 'villy';
  const right = disp?.right || 'time';
  if (left === 'none' && right === 'none') {
    return { centered: true, left: 'time', right: 'none' };
  }
  if (right === 'none') {
    return { centered: true, left, right: 'none' };
  }
  if (left === 'none') {
    return { centered: true, left: 'none', right };
  }
  return { centered: false, left, right };
}

let compactToastTimer = null;
let typewriterTimer = null;
let toastActive = false;
let activeLottie = null;
let compactSwapTimer = null;

function destroyLottie() {
  if (activeLottie && typeof activeLottie.destroy === 'function') {
    try { activeLottie.destroy(); } catch {}
  }
  activeLottie = null;
}

function transitionCompactRow(applyFn, onDone) {
  const row = document.getElementById('compact-row');
  clearTimeout(compactSwapTimer);
  if (!row) {
    applyFn();
    if (onDone) onDone();
    return;
  }
  row.classList.add('is-fading');
  compactSwapTimer = setTimeout(() => {
    applyFn();
    void row.offsetWidth;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        row.classList.remove('is-fading');
        if (onDone) onDone();
      });
    });
  }, 430);
}

function clearCompactToast(immediate = false) {
  clearTimeout(compactToastTimer);
  compactToastTimer = null;
  clearInterval(typewriterTimer);
  typewriterTimer = null;
  toastActive = false;
  destroyLottie();

  const applyHide = () => {
    stage.classList.remove('is-toast');
    const toastEl = document.getElementById('compact-toast');
    if (toastEl) toastEl.style.display = 'none';
    const idleEl = document.getElementById('compact-idle');
    const musicEl = document.getElementById('compact-music');
    if (idleEl && (!musicEl || musicEl.style.display === 'none')) {
      idleEl.style.display = '';
    }
  };

  if (immediate) {
    clearTimeout(compactSwapTimer);
    document.getElementById('compact-row')?.classList.remove('is-fading');
    applyHide();
  } else {
    transitionCompactRow(applyHide, () => updateMusic());
  }
}

function showCompactToast(payload) {
  if (!payload || wantExpanded) return;
  const toastEl = document.getElementById('compact-toast');
  const animEl = document.getElementById('toast-anim-visual');
  const greetBox = document.getElementById('toast-greet-box');
  const typeEl = document.getElementById('toast-typewriter');
  const idleEl = document.getElementById('compact-idle');
  const musicEl = document.getElementById('compact-music');
  if (!toastEl || !animEl || !greetBox || !typeEl) return;

  clearInterval(typewriterTimer);
  typewriterTimer = null;
  clearTimeout(compactToastTimer);
  toastActive = true;

  const kind = String(payload.kind || 'greet');

  transitionCompactRow(() => {
    destroyLottie();
    stage.classList.add('is-toast');
    if (idleEl) idleEl.style.display = 'none';
    if (musicEl) musicEl.style.display = 'none';
    toastEl.style.display = 'flex';

    if (kind === 'greet') {
      animEl.style.display = 'none';
      greetBox.style.display = 'flex';
      const fullText = String(payload.title || 'Hello!');
      typeEl.textContent = '';
      let idx = 0;
      typewriterTimer = setInterval(() => {
        idx++;
        typeEl.textContent = fullText.slice(0, idx);
        if (idx >= fullText.length) {
          clearInterval(typewriterTimer);
          typewriterTimer = null;
        }
      }, 45);
    } else {
      greetBox.style.display = 'none';
      animEl.style.display = 'flex';
      if (kind === 'charge' || kind === 'battery') {
        const isCharge = kind === 'charge';
        animEl.innerHTML = `
          <div class="plug-scene ${isCharge ? 'is-in' : 'is-out'}">
            <svg class="plug-half-left" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M2 12h6"/>
              <path d="M8 8h5a3 3 0 0 1 3 3v2a3 3 0 0 1-3 3H8V8Z"/>
              <line x1="16" y1="10" x2="20" y2="10"/>
              <line x1="16" y1="14" x2="20" y2="14"/>
            </svg>
            <svg class="plug-spark" viewBox="0 0 24 24" fill="currentColor">
              ${isCharge
                ? '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>'
                : '<circle cx="12" cy="12" r="4"/>'}
            </svg>
            <svg class="plug-half-right" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="4" y="7" width="14" height="10" rx="2"/>
              <line x1="20" y1="10" x2="20" y2="14"/>
              <rect x="7" y="10" width="6" height="4" rx="1" fill="currentColor" stroke="none"/>
            </svg>
          </div>
        `;
      } else if (kind === 'gpu') {
        const isEco = payload.active === false;
        animEl.innerHTML = `
          <div class="gpu-anim-wrap${isEco ? ' eco' : ''}">
            <svg class="gpu-pad-svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <line x1="6" y1="12" x2="10" y2="12"/><line x1="8" y1="10" x2="8" y2="14"/>
              <line x1="15" y1="13" x2="15.01" y2="13"/><line x1="18" y1="11" x2="18.01" y2="11"/>
              <rect x="2" y="6" width="20" height="12" rx="5"/>
            </svg>
            <div class="gpu-wave-bars">
              <span></span><span></span><span></span><span></span><span></span>
            </div>
          </div>
        `;
      }
    }
  });

  const ms = Math.max(2000, Number(payload.durationMs) || 3800);
  compactToastTimer = setTimeout(() => {
    clearCompactToast(false);
  }, ms);
}

function renderCompactDisplay() {
  const disp = (cfg && cfg.notch && cfg.notch.display) || { left: 'villy', right: 'time' };
  const resolved = resolveCompactSlots(disp);
  const idleEl = document.getElementById('compact-idle');
  const leftEl = document.getElementById('slot-left');
  const rightEl = document.getElementById('slot-right');
  if (idleEl) idleEl.classList.toggle('is-centered', resolved.centered);
  if (leftEl) leftEl.style.display = resolved.left === 'none' ? 'none' : '';
  if (rightEl) rightEl.style.display = resolved.right === 'none' ? 'none' : '';
  renderSingleSlot('left', resolved.left);
  renderSingleSlot('right', resolved.right);
}

function updateClock() {
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  document.getElementById('exp-time').textContent = timeStr;
  renderCompactDisplay();
}

function setRingProgress(ringId, percent, circumference = RING_CIRCUMFERENCE) {
  const el = document.getElementById(ringId);
  if (!el) return;
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));
  const offset = circumference * (1 - clamped / 100);
  el.style.strokeDashoffset = offset.toFixed(2);
}

function formatRate(kbps) {
  if (kbps == null) return 'Network';
  if (kbps >= 1024) return `↓ ${(kbps / 1024).toFixed(1)} MB/s`;
  return `↓ ${kbps} KB/s`;
}

async function updateVitals(forceFull = false) {
  try {
    const isVitalsOpen = stage.classList.contains('expanded') && activePluginTab === 'vitals';
    const disp = (cfg && cfg.notch && cfg.notch.display) || {};
    const needsCompactStats = disp.left === 'cpu' || disp.left === 'battery' || disp.right === 'cpu' || disp.right === 'battery';

    if (!forceFull && !isVitalsOpen) {
      if (!needsCompactStats) return;
      const stats = await window.luminaAPI.getSystemStats();
      latestVitals = { ...(latestVitals || {}), ...stats };
      renderCompactDisplay();
      return;
    }

    const v = await window.luminaAPI.getVitals();
    latestVitals = v;
    renderCompactDisplay();

    document.getElementById('v-cpu').textContent = `${v.cpuPercent}%`;
    setRingProgress('ring-cpu', v.cpuPercent);

    if (v.gpuPercent != null) {
      document.getElementById('v-gpu').textContent = `${v.gpuPercent}%`;
      setRingProgress('ring-gpu', v.gpuPercent);
    } else {
      document.getElementById('v-gpu').textContent = 'N/A';
      setRingProgress('ring-gpu', 0);
    }

    document.getElementById('v-ram').textContent = `${v.ramPercent}%`;
    setRingProgress('ring-ram', v.ramPercent);
    const ramSub = document.getElementById('v-ram-sub');
    if (ramSub && v.ramUsedGb && v.ramTotalGb) {
      ramSub.textContent = `${v.ramUsedGb}/${v.ramTotalGb} GB`;
    }

    const tempStatusEl = document.getElementById('v-temp-status');
    if (v.tempCelsius != null) {
      document.getElementById('v-temp').textContent = `${v.tempCelsius}°C`;
      const tempPct = Math.max(5, Math.min(100, ((v.tempCelsius - 20) / 80) * 100));
      setRingProgress('ring-temp', tempPct);
      if (tempStatusEl) {
        tempStatusEl.textContent = v.tempCelsius >= 80 ? 'Hot' : v.tempCelsius >= 65 ? 'Warm' : 'Normal';
      }
    } else {
      document.getElementById('v-temp').textContent = 'N/A';
      setRingProgress('ring-temp', 0);
      if (tempStatusEl) tempStatusEl.textContent = 'N/A';
    }

    const netSpeedEl = document.getElementById('v-net-speed');
    if (v.pingMs != null) {
      document.getElementById('v-ping').textContent = `${v.pingMs} ms`;
      const pingQuality = Math.max(10, Math.min(100, 100 - (v.pingMs / 150) * 90));
      setRingProgress('ring-ping', pingQuality);
      if (netSpeedEl) netSpeedEl.textContent = formatRate(v.netDownKbps);
    } else {
      document.getElementById('v-ping').textContent = 'N/A';
      setRingProgress('ring-ping', 0);
      if (netSpeedEl) netSpeedEl.textContent = 'Offline';
    }

    // Disk & Battery ring
    const diskEl = document.getElementById('v-disk');
    const diskLbl = document.getElementById('v-disk-label');
    const batSub = document.getElementById('v-bat-sub');
    if (v.disk) {
      diskLbl.textContent = `DISK ${v.disk.drive}`;
      diskEl.textContent = `${v.disk.usedPercent}%`;
      setRingProgress('ring-disk', v.disk.usedPercent);
    } else {
      diskEl.textContent = 'N/A';
      setRingProgress('ring-disk', 0);
    }
    if (v.battery && v.battery.hasBattery) {
      batSub.textContent = `${v.battery.percent}% ${v.battery.charging ? 'AC' : 'Bat'}`;
    } else if (v.disk) {
      batSub.textContent = `${v.disk.freeGb} GB free`;
    }
  } catch {
    // ignore transient poll failures
  }
}

function applyDiscArt(discEl, imgEl, thumbnail) {
  if (thumbnail) {
    imgEl.src = thumbnail;
    discEl.classList.add('has-art');
  } else {
    imgEl.removeAttribute('src');
    discEl.classList.remove('has-art');
  }
}

function syncPlayPauseIcon(isPlaying) {
  const btn = document.getElementById('btn-play-pause');
  if (!btn) return;
  const playIcon = btn.querySelector('.icon-play');
  const pauseIcon = btn.querySelector('.icon-pause');
  if (isPlaying) {
    playIcon.style.display = 'none';
    pauseIcon.style.display = 'block';
    btn.title = 'Pause';
  } else {
    playIcon.style.display = 'block';
    pauseIcon.style.display = 'none';
    btn.title = 'Resume / Play';
  }
}

let lastCompactMusic = false;
async function updateMusic() {
  if (!cfg) return;
  const plugins = getPlugins(cfg.notch);
  const idleEl = document.getElementById('compact-idle');
  const musicEl = document.getElementById('compact-music');

  if (!plugins.music) {
    if (!toastActive && lastCompactMusic) {
      lastCompactMusic = false;
      transitionCompactRow(() => {
        idleEl.style.display = 'grid';
        musicEl.style.display = 'none';
      });
    } else if (!toastActive) {
      idleEl.style.display = 'grid';
      musicEl.style.display = 'none';
    }
    return;
  }

  try {
    const media = await window.luminaAPI.getNowPlayingMedia();
    const showCompactMusic = Boolean(media && media.isPlaying);

    if (!toastActive) {
      if (showCompactMusic !== lastCompactMusic) {
        lastCompactMusic = showCompactMusic;
        transitionCompactRow(() => {
          if (toastActive) return;
          stage.classList.toggle('is-music', showCompactMusic);
          idleEl.style.display = showCompactMusic ? 'none' : 'grid';
          musicEl.style.display = showCompactMusic ? 'flex' : 'none';
        });
      } else {
        stage.classList.toggle('is-music', showCompactMusic);
        idleEl.style.display = showCompactMusic ? 'none' : 'grid';
        musicEl.style.display = showCompactMusic ? 'flex' : 'none';
      }
    }

    const compactDisc = document.getElementById('compact-disc');
    const compactImg = document.getElementById('compact-disc-img');
    const compactEq = document.getElementById('compact-eq');
    applyDiscArt(compactDisc, compactImg, media.thumbnail);
    compactDisc.classList.toggle('spinning', Boolean(media.isPlaying));
    compactEq.classList.toggle('playing', Boolean(media.isPlaying));
    document.getElementById('compact-track').textContent = media.title || media.artist || 'Playing';

    const expDisc = document.getElementById('exp-disc');
    const expImg = document.getElementById('exp-disc-img');
    const expEq = document.getElementById('exp-eq');
    const ambientEl = document.getElementById('music-ambient');
    applyDiscArt(expDisc, expImg, media.thumbnail);
    if (ambientEl) {
      ambientEl.style.backgroundImage = media.thumbnail ? `url("${media.thumbnail}")` : 'none';
      ambientEl.style.opacity = media.thumbnail ? '0.16' : '0';
    }
    expDisc.classList.toggle('spinning', Boolean(media.isPlaying));
    expEq.classList.toggle('playing', Boolean(media.isPlaying));
    syncPlayPauseIcon(Boolean(media.isPlaying));

    document.getElementById('music-status-badge').textContent = media.isPlaying
      ? 'Playing'
      : media.active
      ? media.status || 'Paused'
      : 'Idle';
    document.getElementById('music-title').textContent = media.title || 'No Media Playing';
    document.getElementById('music-artist').textContent =
      media.artist || media.albumTitle || 'Play music in Spotify, browser, or any app';
  } catch {
    // ignore transient poll failures
  }
}

function setVerticalBarUI(fillId, valId, level, available = true, cardEl = null) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
  const fillEl = document.getElementById(fillId);
  const valEl = document.getElementById(valId);
  if (fillEl) fillEl.style.height = `${available ? pct : 0}%`;
  if (valEl) valEl.textContent = available ? `${pct}%` : 'N/A';
  if (cardEl) cardEl.classList.toggle('disabled', !available);
}

function syncTileState(btnId, stateId, info, onLabel = 'On', offLabel = 'Off') {
  const btn = document.getElementById(btnId);
  const tag = document.getElementById(stateId);
  if (!btn || !tag) return;
  const avail = Boolean(info && info.available);
  const enabled = Boolean(info && info.enabled);
  btn.disabled = !avail;
  btn.classList.toggle('active', enabled);
  tag.textContent = !avail ? 'N/A' : enabled ? onLabel : offLabel;
}

async function refreshSystemControls() {
  try {
    sysState = await window.luminaAPI.getSystemControlState();
    syncTileState('sys-wifi-btn', 'sys-wifi-state', sysState.wifi);
    syncTileState('sys-bt-btn', 'sys-bt-state', sysState.bluetooth);
    syncTileState('sys-hotspot-btn', 'sys-hotspot-state', sysState.hotspot);
    syncTileState('sys-airplane-btn', 'sys-airplane-state', sysState.airplane);
    syncTileState('sys-nightlight-btn', 'sys-nightlight-state', sysState.nightlight);

    setVerticalBarUI('vbar-vol-fill', 'sys-vol-val', sysState.volume.level, true);
    setVerticalBarUI(
      'vbar-bright-fill',
      'sys-bright-val',
      sysState.brightness.level,
      sysState.brightness.available,
      document.getElementById('vbar-brightness')
    );
  } catch {
    // ignore
  }
}

function bindVerticalBar(cardId, fillId, valId, isAvailableFn, onCommit) {
  const card = document.getElementById(cardId);
  let draggingBar = false;
  let sendTimer = null;

  function computeLevel(clientY) {
    const rect = card.getBoundingClientRect();
    const ratio = 1 - (clientY - rect.top) / Math.max(1, rect.height);
    return Math.max(0, Math.min(100, Math.round(ratio * 100)));
  }

  function applyPointer(clientY, immediate = false) {
    if (!isAvailableFn()) return;
    const pct = computeLevel(clientY);
    setVerticalBarUI(fillId, valId, pct, true, card);
    if (sendTimer) clearTimeout(sendTimer);
    if (immediate) {
      onCommit(pct);
    } else {
      sendTimer = setTimeout(() => onCommit(pct), 40);
    }
  }

  card.addEventListener('pointerdown', (e) => {
    if (!isAvailableFn()) return;
    e.stopPropagation();
    draggingBar = true;
    card.setPointerCapture(e.pointerId);
    applyPointer(e.clientY, false);
  });

  card.addEventListener('pointermove', (e) => {
    if (!draggingBar) return;
    applyPointer(e.clientY, false);
  });

  card.addEventListener('pointerup', (e) => {
    if (!draggingBar) return;
    draggingBar = false;
    card.releasePointerCapture(e.pointerId);
    applyPointer(e.clientY, true);
  });
}

function applyExpandVisual() {
  if (!wantExpanded) return;
  if (expandRaf) cancelAnimationFrame(expandRaf);
  expandRaf = requestAnimationFrame(() => {
    expandRaf = requestAnimationFrame(() => {
      expandRaf = null;
      if (wantExpanded) stage.classList.add('expanded');
    });
  });
}

function expandNotch(focusInput = false) {
  clearCompactToast(true);
  if (collapseTimer) {
    clearTimeout(collapseTimer);
    collapseTimer = null;
  }
  wantExpanded = true;
  window.luminaAPI.setNotchExpanded(true, focusInput);
  if (activePluginTab === 'system') refreshSystemControls();
  if (activePluginTab === 'vitals') updateVitals();
  if (activePluginTab === 'music') updateMusic();
}

function collapseNotch() {
  wantExpanded = false;
  clickExpanded = false;
  aiInputFocused = false;
  if (expandRaf) {
    cancelAnimationFrame(expandRaf);
    expandRaf = null;
  }
  stage.classList.remove('expanded');
  window.luminaAPI.setNotchExpanded(false, false);
}

// Hover Expand on the visible notch pill itself
bodyEl.addEventListener('mouseenter', () => {
  if (!cfg || !cfg.notch.expandOnHover) return;
  expandNotch(false);
});

bodyEl.addEventListener('mouseleave', () => {
  if (!cfg || !cfg.notch.expandOnHover || clickExpanded || aiInputFocused) return;
  collapseTimer = setTimeout(() => {
    if (clickExpanded || aiInputFocused) return;
    collapseNotch();
  }, 200);
});

// Plugin tabs
document.querySelectorAll('.ptab').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    selectPluginTab(btn.dataset.ptab);
  });
});

// Media controls
document.querySelectorAll('.media-btn').forEach((btn) => {
  btn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (btn.dataset.media === 'playpause') {
      const pauseVisible = btn.querySelector('.icon-pause').style.display !== 'none';
      syncPlayPauseIcon(!pauseVisible);
    }
    await window.luminaAPI.sendMediaKey(btn.dataset.media);
    setTimeout(updateMusic, 220);
  });
});

// System 5 quick tiles (Wi-Fi, Bluetooth, Hotspot, Airplane, Night Light)
function bindSystemToggle(btnId, stateId, key, apiCall) {
  document.getElementById(btnId).addEventListener('click', async (e) => {
    e.stopPropagation();
    if (!sysState || !sysState[key] || !sysState[key].available) return;
    const next = !sysState[key].enabled;
    sysState[key].enabled = next;
    syncTileState(btnId, stateId, sysState[key]);
    try {
      await apiCall(next);
    } catch {
      // revert on next refresh if OS rejected
    }
    setTimeout(refreshSystemControls, 550);
  });
}

bindSystemToggle('sys-wifi-btn', 'sys-wifi-state', 'wifi', (en) => window.luminaAPI.setWifiEnabled(en));
bindSystemToggle('sys-bt-btn', 'sys-bt-state', 'bluetooth', (en) => window.luminaAPI.setBluetoothEnabled(en));
bindSystemToggle('sys-hotspot-btn', 'sys-hotspot-state', 'hotspot', (en) => window.luminaAPI.setHotspotEnabled(en));
bindSystemToggle('sys-airplane-btn', 'sys-airplane-state', 'airplane', (en) => window.luminaAPI.setAirplaneEnabled(en));
bindSystemToggle('sys-nightlight-btn', 'sys-nightlight-state', 'nightlight', (en) => window.luminaAPI.setNightLightEnabled(en));

// Vertical Volume & Brightness bars
bindVerticalBar(
  'vbar-volume',
  'vbar-vol-fill',
  'sys-vol-val',
  () => true,
  (pct) => window.luminaAPI.setVolume(pct)
);

bindVerticalBar(
  'vbar-brightness',
  'vbar-bright-fill',
  'sys-bright-val',
  () => Boolean(sysState && sysState.brightness && sysState.brightness.available),
  (pct) => window.luminaAPI.setBrightness(pct)
);

// AI Chat
function syncLatestVillyAvatar() {
  const box = document.getElementById('ai-messages');
  if (!box) return;
  const rows = box.querySelectorAll('.ai-msg-row-model');
  rows.forEach((r, idx) => {
    r.classList.toggle('is-latest-model', idx === rows.length - 1);
  });
}

function appendAiMessage(role, text) {
  const welcome = document.getElementById('ai-welcome');
  if (welcome) welcome.style.display = 'none';
  const box = document.getElementById('ai-messages');
  const div = document.createElement('div');
  div.className = `ai-msg ${role === 'user' ? 'ai-msg-user' : role === 'error' ? 'ai-msg-error' : 'ai-msg-model'}`;
  div.textContent = text;
  if (role === 'user') {
    box.appendChild(div);
  } else {
    const row = document.createElement('div');
    row.className = 'ai-msg-row-model';
    const avatar = document.createElement('div');
    avatar.className = 'ai-villy-mini';
    avatar.innerHTML = VILLY_SVG;
    row.appendChild(avatar);
    row.appendChild(div);
    box.appendChild(row);
    syncLatestVillyAvatar();
  }
  box.scrollTop = box.scrollHeight;
  return div;
}

async function submitAiPrompt(text) {
  const sendBtn = document.getElementById('ai-send');
  const trimmed = String(text || '').trim();
  if (!trimmed) return;

  appendAiMessage('user', trimmed);
  aiHistory.push({ role: 'user', text: trimmed });
  const thinkingEl = appendAiMessage('model', 'Thinking...');
  sendBtn.disabled = true;

  try {
    const reply = await window.luminaAPI.chatWithGemini(aiHistory);
    thinkingEl.textContent = reply;
    aiHistory.push({ role: 'model', text: reply });
  } catch (err) {
    thinkingEl.className = 'ai-msg ai-msg-error';
    thinkingEl.textContent = err.message || 'Failed to reach Gemini.';
  } finally {
    sendBtn.disabled = false;
    document.getElementById('ai-input')?.focus();
  }
}

document.querySelectorAll('.ai-chip').forEach((chip) => {
  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    submitAiPrompt(chip.dataset.prompt);
  });
});

const aiInputEl = document.getElementById('ai-input');
aiInputEl.addEventListener('mousedown', (e) => {
  e.stopPropagation();
  aiInputFocused = true;
  window.luminaAPI.focusNotch();
});
aiInputEl.addEventListener('focus', () => {
  aiInputFocused = true;
});
aiInputEl.addEventListener('blur', () => {
  aiInputFocused = false;
});
aiInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    const box = document.getElementById('ai-messages');
    if (box) {
      e.preventDefault();
      box.scrollBy({ top: e.key === 'ArrowUp' ? -64 : 64, behavior: 'smooth' });
    }
  }
});

document.getElementById('ai-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  e.stopPropagation();
  const text = aiInputEl.value;
  aiInputEl.value = '';
  await submitAiPrompt(text);
});

// Header buttons
document.getElementById('btn-notch-collapse').addEventListener('click', (e) => {
  e.stopPropagation();
  collapseNotch();
});

document.getElementById('btn-notch-settings').addEventListener('click', (e) => {
  e.stopPropagation();
  window.luminaAPI.openSettings('notch');
});

// Click-to-Expand & Drag when unlocked
let dragging = false;
let pointerDown = false;
let downX = 0;
let downY = 0;
let moved = false;

stage.addEventListener('mousedown', (e) => {
  const targetEl = e.target instanceof Element ? e.target : null;
  if (!cfg || (targetEl && targetEl.closest('button, input, form, .exp-views'))) return;
  pointerDown = true;
  downX = e.screenX;
  downY = e.screenY;
  moved = false;

  if (!cfg.notch.locked) {
    dragging = true;
    window.luminaAPI.dragOverlayStart('notch', e.screenX, e.screenY);
  }
});

window.addEventListener('mousemove', (e) => {
  if (pointerDown && Math.hypot(e.screenX - downX, e.screenY - downY) > 4) {
    moved = true;
  }
  if (!dragging) return;
  window.luminaAPI.dragOverlayMove('notch', e.screenX, e.screenY);
});

window.addEventListener('mouseup', (e) => {
  if (dragging) {
    dragging = false;
    window.luminaAPI.dragOverlayEnd('notch');
  }
  const targetEl = e.target instanceof Element ? e.target : null;
  if (
    pointerDown &&
    !moved &&
    !(targetEl && targetEl.closest('button, input, form, .exp-views')) &&
    cfg &&
    cfg.notch.expandOnClick
  ) {
    clickExpanded = !clickExpanded;
    if (clickExpanded) {
      expandNotch(true);
    } else {
      collapseNotch();
    }
  }
  pointerDown = false;
});

async function init() {
  const initial = await window.luminaAPI.getConfig();
  applyConfig(initial);
  window.luminaAPI.onConfigChange(applyConfig);
  window.luminaAPI.onPowerChange(() => updateVitals());
  if (typeof window.luminaAPI.onNotchToast === 'function') {
    window.luminaAPI.onNotchToast(showCompactToast);
  }
  window.luminaAPI.onNotchExpandSync((payload) => {
    if (payload && payload.expanded) {
      clearCompactToast(true);
      if (payload.tab) {
        wantExpanded = true;
        clickExpanded = true;
        selectPluginTab(payload.tab);
      }
      if (wantExpanded) applyExpandVisual();
      if (payload.focusInput) {
        aiInputFocused = true;
        setTimeout(() => document.getElementById('ai-input')?.focus(), 100);
        setTimeout(() => document.getElementById('ai-input')?.focus(), 360);
      }
    } else if (payload && payload.expanded === false) {
      wantExpanded = false;
      clickExpanded = false;
      aiInputFocused = false;
      if (expandRaf) {
        cancelAnimationFrame(expandRaf);
        expandRaf = null;
      }
      stage.classList.remove('expanded');
    }
  });

  updateClock();
  setTimeout(() => {
    updateVitals();
    updateMusic();
  }, 500);
  setInterval(updateClock, 10000);
  setInterval(updateVitals, 3000);
  setInterval(updateMusic, 4000);
}

init();
