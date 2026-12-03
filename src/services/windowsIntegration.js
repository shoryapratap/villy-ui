const { execFile, spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const psWorker = require('./psWorker');

const WALLPAPER_STYLES = {
  fill: { style: '10', tile: '0' },
  fit: { style: '6', tile: '0' },
  stretch: { style: '2', tile: '0' },
  tile: { style: '0', tile: '1' },
  center: { style: '0', tile: '0' },
  span: { style: '22', tile: '0' },
};

function runPowerShell(script, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (process.platform !== 'win32') {
      return reject(new Error('Windows integration is only supported on win32.'));
    }
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
      { timeout: timeoutMs, windowsHide: true },
      (error, stdout, stderr) => {
        if (error) {
          return reject(new Error(stderr ? stderr.trim() : error.message));
        }
        resolve((stdout || '').trim());
      }
    );
  });
}

function escapePsSingleQuotes(str) {
  return String(str).replace(/'/g, "''");
}

async function applyWallpaper(imagePath, fitMode = 'fill') {
  const absPath = path.resolve(imagePath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Wallpaper file does not exist: ${absPath}`);
  }

  const preset = WALLPAPER_STYLES[fitMode] || WALLPAPER_STYLES.fill;
  const res = await psWorker.call(
    'set_wallpaper',
    { path: absPath, style: preset.style, tile: preset.tile, pid: process.pid },
    8000
  );
  return {
    appliedPath: absPath,
    externalLiveApp: (res && res.externalLiveApp) || '',
  };
}

async function attachLiveWallpaper(hwndVal) {
  try {
    const res = await psWorker.call('attach_wallpaper', { hwnd: Number(hwndVal) }, 4000);
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

async function detachLiveWallpaper(hwndVal = 0) {
  try {
    const res = await psWorker.call('detach_wallpaper', { hwnd: Number(hwndVal) || 0 }, 3000);
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

async function sendWindowToBottom(hwndVal) {
  try {
    const res = await psWorker.call('send_to_bottom', { hwnd: Number(hwndVal) || 0 }, 1500);
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

async function getCurrentWallpaper() {
  try {
    const out = await runPowerShell(
      "(Get-ItemProperty -Path 'HKCU:\\Control Panel\\Desktop' -Name WallPaper -ErrorAction SilentlyContinue).WallPaper",
      4000
    );
    return out || '';
  } catch {
    return '';
  }
}

// ============================================================================
// Accurate shared 1-second CPU sampler (never corrupted by concurrent callers)
// ============================================================================
function readCpuTotals() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    for (const type of Object.keys(cpu.times)) {
      total += cpu.times[type];
    }
    idle += cpu.times.idle;
  }
  return { idle, total };
}

let prevCpuSample = readCpuTotals();
let latestCpuPercent = 0;
let cpuSamplerStarted = false;

function sampleCpuNow() {
  const cur = readCpuTotals();
  const idleDiff = cur.idle - prevCpuSample.idle;
  const totalDiff = cur.total - prevCpuSample.total;
  if (totalDiff > 50) {
    prevCpuSample = cur;
    latestCpuPercent = Math.max(0, Math.min(100, Math.round((1 - idleDiff / totalDiff) * 100)));
  }
  return latestCpuPercent;
}

function ensureCpuSampler() {
  if (cpuSamplerStarted) return;
  cpuSamplerStarted = true;
  const timer = setInterval(sampleCpuNow, 1000);
  if (timer.unref) timer.unref();
}

function getCpuPercent() {
  ensureCpuSampler();
  return sampleCpuNow();
}

let cachedBattery = { hasBattery: false, percent: null, charging: false, acOnline: false, updatedAt: 0 };
function invalidateBatteryCache() {
  cachedBattery.updatedAt = 0;
}
async function getBatteryInfo() {
  const now = Date.now();
  if (now - cachedBattery.updatedAt < 400) {
    return cachedBattery;
  }
  try {
    const res = await psWorker.call('get_power', {}, 2500);
    cachedBattery = {
      hasBattery: Boolean(res?.hasBattery),
      percent: typeof res?.percent === 'number' ? Math.min(100, Math.max(0, res.percent)) : null,
      charging: Boolean(res?.charging),
      acOnline: Boolean(res?.acOnline),
      updatedAt: now,
    };
  } catch {
    // keep last known
  }
  return cachedBattery;
}

async function getSystemStats() {
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const ramPercent = totalMem > 0 ? Math.round(((totalMem - freeMem) / totalMem) * 100) : 0;
  const cpuPercent = getCpuPercent();
  const battery = await getBatteryInfo();
  return {
    cpuPercent,
    ramPercent,
    ramUsedGb: ((totalMem - freeMem) / (1024 ** 3)).toFixed(1),
    ramTotalGb: (totalMem / (1024 ** 3)).toFixed(0),
    battery,
  };
}

// ============================================================================
// Vitals (CPU, GPU, RAM, Temperature, Ping)
// ============================================================================
let cachedVitalsExtra = {
  updatedAt: 0,
  gpuPercent: null,
  tempCelsius: null,
  pingMs: null,
  netDownKbps: null,
  netUpKbps: null,
};
let prevNetSample = null;

function getDiskInfo() {
  try {
    const drive = (process.env.SystemDrive || 'C:').replace(/\\+$/, '') + '\\';
    if (typeof fs.statfsSync === 'function') {
      const s = fs.statfsSync(drive);
      const total = s.blocks * s.bsize;
      const free = s.bfree * s.bsize;
      const used = Math.max(0, total - free);
      const usedPercent = total > 0 ? Math.round((used / total) * 100) : 0;
      return {
        drive: drive.slice(0, 2),
        usedPercent,
        freeGb: Math.round(free / (1024 ** 3)),
        totalGb: Math.round(total / (1024 ** 3)),
      };
    }
  } catch {
    // ignore
  }
  return null;
}

function pingHost(host) {
  return new Promise((resolve) => {
    execFile('ping', ['-n', '1', '-w', '1000', host], { timeout: 1800, windowsHide: true }, (_err, stdout) => {
      const text = String(stdout || '');
      const m = /time[=<]\s*(\d+)\s*ms/i.exec(text);
      if (m) return resolve(Number(m[1]));
      if (/time<1ms/i.test(text)) return resolve(1);
      resolve(null);
    });
  });
}

async function measurePingMs() {
  const p1 = await pingHost('1.1.1.1');
  if (p1 !== null) return p1;
  return pingHost('8.8.8.8');
}

function queryNvidiaSmi() {
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=utilization.gpu,temperature.gpu', '--format=csv,noheader,nounits'],
      { timeout: 1500, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout) return resolve(null);
        const line = stdout.trim().split(/\r?\n/)[0] || '';
        const parts = line.split(',').map((s) => Number(s.trim()));
        if (parts.length >= 2 && Number.isFinite(parts[0])) {
          resolve({
            gpuPercent: Math.max(0, Math.min(100, Math.round(parts[0]))),
            tempCelsius: Number.isFinite(parts[1]) ? Math.round(parts[1]) : null,
          });
        } else {
          resolve(null);
        }
      }
    );
  });
}

async function getVitals() {
  const base = await getSystemStats();
  const now = Date.now();
  if (now - cachedVitalsExtra.updatedAt >= 2500) {
    const [pingMs, nv, winMetrics] = await Promise.all([
      measurePingMs(),
      queryNvidiaSmi(),
      psWorker.call('get_vitals_extra', {}, 4000).catch(() => ({ gpuPercent: null, tempCelsius: null })),
    ]);

    const gpuCandidates = [nv?.gpuPercent, winMetrics?.gpuPercent].filter((v) => typeof v === 'number');
    const gpuPercent = gpuCandidates.length ? Math.max(...gpuCandidates) : null;

    const tempCelsius =
      typeof winMetrics?.tempCelsius === 'number'
        ? winMetrics.tempCelsius
        : typeof nv?.tempCelsius === 'number'
        ? nv.tempCelsius
        : null;

    let netDownKbps = cachedVitalsExtra.netDownKbps;
    let netUpKbps = cachedVitalsExtra.netUpKbps;
    if (typeof winMetrics?.netRxBytes === 'number' && typeof winMetrics?.netTxBytes === 'number') {
      if (prevNetSample) {
        const dtSec = (now - prevNetSample.ts) / 1000;
        if (dtSec > 0.4) {
          netDownKbps = Math.max(0, Math.round((winMetrics.netRxBytes - prevNetSample.rx) / 1024 / dtSec));
          netUpKbps = Math.max(0, Math.round((winMetrics.netTxBytes - prevNetSample.tx) / 1024 / dtSec));
        }
      }
      prevNetSample = { ts: now, rx: winMetrics.netRxBytes, tx: winMetrics.netTxBytes };
    }

    cachedVitalsExtra = {
      updatedAt: now,
      gpuPercent,
      tempCelsius,
      pingMs,
      netDownKbps,
      netUpKbps,
    };
  }

  return {
    ...base,
    gpuPercent: cachedVitalsExtra.gpuPercent,
    tempCelsius: cachedVitalsExtra.tempCelsius,
    pingMs: cachedVitalsExtra.pingMs,
    netDownKbps: cachedVitalsExtra.netDownKbps,
    netUpKbps: cachedVitalsExtra.netUpKbps,
    disk: getDiskInfo(),
  };
}

// ============================================================================
// Media (Windows GSMTC via persistent psWorker)
// ============================================================================
let cachedMedia = {
  updatedAt: 0,
  data: { active: false, isPlaying: false, status: 'Closed', title: '', artist: '', albumTitle: '', thumbnail: '' },
};

async function getNowPlayingMedia() {
  const now = Date.now();
  if (now - cachedMedia.updatedAt < 900) {
    return cachedMedia.data;
  }
  try {
    const res = await psWorker.call('get_media', {}, 4000);
    cachedMedia = {
      updatedAt: now,
      data: {
        active: Boolean(res?.active),
        isPlaying: Boolean(res?.isPlaying),
        status: res?.status || 'Closed',
        title: res?.title || '',
        artist: res?.artist || '',
        albumTitle: res?.albumTitle || '',
        thumbnail: res?.thumbnail || '',
      },
    };
  } catch {
    // retain previous on transient error
  }
  return cachedMedia.data;
}

async function sendMediaKey(action) {
  try {
    const res = await psWorker.call('media_ctrl', { action }, 3000);
    cachedMedia.updatedAt = 0; // force fresh media read next poll
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

// ============================================================================
// System Controls (Wi-Fi, Bluetooth, Brightness, Volume) via persistent psWorker
// ============================================================================
async function getSystemControlState() {
  try {
    return await psWorker.call('get_sys', {}, 5000);
  } catch {
    return {
      wifi: { available: false, enabled: false, name: 'Wi-Fi' },
      bluetooth: { available: false, enabled: false },
      hotspot: { available: false, enabled: false },
      airplane: { available: false, enabled: false },
      nightlight: { available: false, enabled: false },
      brightness: { available: false, level: 100 },
      volume: { level: 50, muted: false },
    };
  }
}

async function setVolume(level) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
  await psWorker.call('set_volume', { level: pct }, 2500);
  return pct;
}

async function setVolumeMuted(muted) {
  await psWorker.call('set_mute', { muted: Boolean(muted) }, 2500);
  return Boolean(muted);
}

async function setBrightness(level) {
  const pct = Math.max(0, Math.min(100, Math.round(Number(level) || 0)));
  const res = await psWorker.call('set_brightness', { level: pct }, 3000);
  if (!res?.ok) throw new Error(res?.error || 'Could not change brightness');
  return pct;
}

async function setWifiEnabled(enabled) {
  const res = await psWorker.call('set_wifi', { enabled: Boolean(enabled) }, 4500);
  if (!res?.ok) throw new Error(res?.error || 'Could not toggle Wi-Fi');
  return Boolean(enabled);
}

async function setBluetoothEnabled(enabled) {
  const res = await psWorker.call('set_bt', { enabled: Boolean(enabled) }, 4500);
  if (!res?.ok) throw new Error(res?.error || 'Could not toggle Bluetooth');
  return Boolean(enabled);
}

async function setHotspotEnabled(enabled) {
  const res = await psWorker.call('set_hotspot', { enabled: Boolean(enabled) }, 7000);
  if (!res?.ok) throw new Error(res?.error || 'Could not toggle Hotspot');
  return Boolean(enabled);
}

async function setAirplaneEnabled(enabled) {
  const res = await psWorker.call('set_airplane', { enabled: Boolean(enabled) }, 5000);
  if (!res?.ok) throw new Error(res?.error || 'Could not toggle Airplane Mode');
  return Boolean(enabled);
}

async function setNightLightEnabled(enabled) {
  const res = await psWorker.call('set_nightlight', { enabled: Boolean(enabled) }, 4000);
  if (!res?.ok) throw new Error(res?.error || 'Could not toggle Night Light');
  return Boolean(enabled);
}

async function openStartMenu() {
  try {
    await psWorker.call('start_menu', {}, 2500);
    return true;
  } catch {
    return false;
  }
}

async function getRunningWindows(excludePid = process.pid) {
  try {
    const res = await psWorker.call('get_running_windows', { pid: Number(excludePid) || 0 }, 2500);
    const list = Array.isArray(res && res.windows) ? res.windows : [];
    return list
      .filter((item) => item && item.hwnd && item.title)
      .slice(0, 14)
      .map((item) => ({
        pid: item.pid,
        hwnd: item.hwnd,
        name: item.name,
        title: item.title,
        exePath: item.exePath || null,
        iconDataUrl: item.iconDataUrl || null,
        active: Boolean(item.active),
      }));
  } catch {
    return [];
  }
}

async function focusWindow(hwnd) {
  const handle = Number(hwnd);
  if (!Number.isFinite(handle) || handle <= 0) return false;
  try {
    const res = await psWorker.call('focus_window', { hwnd: Math.trunc(handle) }, 1500);
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

function launchTarget(target, fallback, electronShell) {
  if (!target) return Promise.resolve(false);
  if (target.includes(':')) {
    return electronShell.openExternal(target).then(() => true).catch(() => false);
  }
  return new Promise((resolve) => {
    try {
      const child = spawn(target, [], { detached: true, stdio: 'ignore', shell: true, windowsHide: true });
      child.on('error', () => {
        if (fallback) {
          try {
            const fb = spawn(fallback, [], { detached: true, stdio: 'ignore', shell: true, windowsHide: true });
            fb.unref();
            resolve(true);
          } catch {
            resolve(false);
          }
        } else {
          resolve(false);
        }
      });
      child.unref();
      resolve(true);
    } catch {
      resolve(false);
    }
  });
}

async function isForegroundFullscreen(selfPid = process.pid) {
  try {
    const res = await psWorker.call('is_fullscreen', { pid: Number(selfPid) || 0 }, 1500);
    return Boolean(res && res.fullscreen);
  } catch {
    return false;
  }
}

async function getScreenState(selfPid = process.pid, settingsHwnd = 0, checkDesktop = true) {
  try {
    const res = await psWorker.call(
      'get_screen_state',
      { pid: Number(selfPid) || 0, settingsHwnd: Number(settingsHwnd) || 0, checkDesktop: Boolean(checkDesktop) },
      1500
    );
    return {
      fullscreen: Boolean(res && res.fullscreen),
      desktopActive: res && typeof res.desktopActive === 'boolean' ? res.desktopActive : true,
    };
  } catch {
    return { fullscreen: false, desktopActive: true };
  }
}

async function setNativeTaskbarVisible(visible) {
  try {
    const res = await psWorker.call('set_native_taskbar_visible', { visible: Boolean(visible) }, 1500);
    return Boolean(res && res.ok);
  } catch {
    return false;
  }
}

async function resolveAppPaths(apps) {
  try {
    const res = await psWorker.call('resolve_app_paths', { apps: apps || [] }, 3000);
    return (res && res.paths) || {};
  } catch {
    return {};
  }
}

async function getWindowsPinnedApps() {
  try {
    const res = await psWorker.call('get_windows_pinned_apps', {}, 3000);
    return Array.isArray(res && res.apps) ? res.apps : [];
  } catch {
    return [];
  }
}

async function getStartupTrayApps() {
  try {
    const res = await psWorker.call('get_startup_tray_apps', {}, 3000);
    return Array.isArray(res && res.apps) ? res.apps : [];
  } catch {
    return [];
  }
}

let hasNvidiaSmi = null;
function getGpuMode() {
  if (hasNvidiaSmi === false) return Promise.resolve({ discrete: false });
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      ['--query-gpu=utilization.gpu', '--format=csv,noheader,nounits'],
      { windowsHide: true, timeout: 1200 },
      (err, stdout) => {
        if (err) {
          if (err.code === 'ENOENT') hasNvidiaSmi = false;
          resolve({ discrete: false });
          return;
        }
        hasNvidiaSmi = true;
        const util = parseInt(String(stdout || '').trim(), 10);
        resolve({ discrete: Number.isFinite(util) && util >= 8 });
      }
    );
  });
}

function dispose() {
  psWorker.dispose();
}

module.exports = {
  WALLPAPER_STYLES,
  applyWallpaper,
  attachLiveWallpaper,
  detachLiveWallpaper,
  sendWindowToBottom,
  setNativeTaskbarVisible,
  resolveAppPaths,
  getWindowsPinnedApps,
  getStartupTrayApps,
  getGpuMode,
  getCurrentWallpaper,
  getSystemStats,
  invalidateBatteryCache,
  isForegroundFullscreen,
  getScreenState,
  getVitals,
  getNowPlayingMedia,
  getSystemControlState,
  setVolume,
  setVolumeMuted,
  setBrightness,
  setWifiEnabled,
  setBluetoothEnabled,
  setHotspotEnabled,
  setAirplaneEnabled,
  setNightLightEnabled,
  getRunningWindows,
  focusWindow,
  sendMediaKey,
  openStartMenu,
  launchTarget,
  dispose,
};
