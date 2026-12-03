let cfg = null;
const rootEl = document.getElementById('widget-root');
const timeEl = document.getElementById('widget-time');
const dayEl = document.getElementById('widget-day');
const dateEl = document.getElementById('widget-date');

function applyConfig(fullCfg) {
  cfg = fullCfg;
  const w = cfg.widget;

  rootEl.style.color = w.color || '#ffffff';
  rootEl.style.opacity = String(w.opacity ?? 0.96);
  rootEl.style.textShadow = `0 4px 18px rgba(0, 0, 0, ${w.shadowOpacity ?? 0.45})`;

  const scale = Number(w.scale) || 1;
  timeEl.style.fontSize = `${Math.round(16 * scale)}px`;
  dayEl.style.fontSize = `${Math.round(52 * scale)}px`;
  dateEl.style.fontSize = `${Math.round(16 * scale)}px`;

  const ls = Math.round((Number(w.letterSpacing) || 14) * scale);
  dayEl.style.letterSpacing = `${ls}px`;
  dayEl.style.paddingLeft = `${ls}px`;

  rootEl.classList.toggle('draggable', !w.locked && !w.clickThrough);
  document.body.classList.toggle('draggable', !w.locked && !w.clickThrough);
  renderDateTime();
}

function renderDateTime() {
  if (!cfg) return;
  const w = cfg.widget;
  const formatted = window.LuminaKana.formatWidgetDateTime(Date.now(), {
    use24Hour: Boolean(w.use24Hour),
    style: w.style || 'kana',
  });
  timeEl.textContent = formatted.timeText;
  dayEl.textContent = formatted.dayText;
  dateEl.textContent = formatted.dateText;
}

let dragging = false;
let dragPointerId = null;

function finishDrag() {
  if (!dragging) return;
  dragging = false;
  if (dragPointerId != null) {
    try {
      document.body.releasePointerCapture(dragPointerId);
    } catch {
      // ignore
    }
    dragPointerId = null;
  }
  window.luminaAPI.dragOverlayEnd('widget');
}

document.body.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !cfg || cfg.widget.locked || cfg.widget.clickThrough) return;
  e.preventDefault();
  dragging = true;
  dragPointerId = e.pointerId;
  try {
    document.body.setPointerCapture(e.pointerId);
  } catch {
    // ignore
  }
  window.luminaAPI.dragOverlayStart('widget', e.screenX, e.screenY);
});

document.body.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  window.luminaAPI.dragOverlayMove('widget', e.screenX, e.screenY);
});

document.body.addEventListener('pointerup', finishDrag);
document.body.addEventListener('pointercancel', finishDrag);
document.body.addEventListener('lostpointercapture', finishDrag);

rootEl.addEventListener('dblclick', () => {
  window.luminaAPI.openSettings('widget');
});

async function init() {
  const initial = await window.luminaAPI.getConfig();
  applyConfig(initial);
  window.luminaAPI.onConfigChange(applyConfig);
  setInterval(renderDateTime, 10000);
}

init();
