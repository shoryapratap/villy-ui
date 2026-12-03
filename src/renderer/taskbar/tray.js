const pillEl = document.getElementById('tray-pill');

function hexToRgba(hex, alpha) {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#0f141e';
  const r = parseInt(clean.slice(1, 3), 16);
  const g = parseInt(clean.slice(3, 5), 16);
  const b = parseInt(clean.slice(5, 7), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function applyConfig(cfg) {
  const t = (cfg && cfg.taskbar) || {};
  pillEl.style.background = hexToRgba(t.color || '#0f141e', Math.min(0.95, (t.opacity ?? 0.84) + 0.08));
  pillEl.style.border = `1px solid ${hexToRgba(t.borderColor || '#ffffff', Math.max(0.14, t.borderOpacity ?? 0.14))}`;
  pillEl.style.backdropFilter = t.blur === false ? 'none' : 'blur(20px)';
}

async function refreshTray() {
  try {
    const apps = await window.luminaAPI.getStartupTrayApps();
    pillEl.innerHTML = '';
    if (!apps || !apps.length) {
      const empty = document.createElement('span');
      empty.className = 'tray-empty';
      empty.textContent = 'No tray apps';
      pillEl.appendChild(empty);
      return;
    }
    for (const app of apps) {
      const btn = document.createElement('button');
      btn.className = 'tray-icon-btn';
      if (app.iconDataUrl) {
        const img = document.createElement('img');
        img.src = app.iconDataUrl;
        img.alt = '';
        btn.appendChild(img);
      }
      btn.addEventListener('click', () => {
        if (app.isLumina) {
          window.luminaAPI.openSettings();
        } else if (app.exePath) {
          window.luminaAPI.launchApp(app.exePath);
        }
      });
      pillEl.appendChild(btn);
    }
  } catch {
    // ignore transient poll error
  }
}

window.luminaAPI.getConfig().then(applyConfig);
window.luminaAPI.onConfigChange(applyConfig);
window.addEventListener('focus', refreshTray);
refreshTray();
