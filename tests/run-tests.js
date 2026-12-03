const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { formatWidgetDateTime, toKanaStyle } = require('../src/shared/kanaFont');
const {
  ConfigStore,
  computeOverlayBounds,
  computeWidgetBounds,
  hexToRgba,
  normalizeHexColor,
} = require('../src/services/configStore');
const winIntegration = require('../src/services/windowsIntegration');
const colorPicker = require('../src/renderer/shared/hsvColorPicker');
const { chatWithGemini } = require('../src/services/geminiService');

async function run() {
  console.log('1. Testing Kana Widget formatter (matching reference screenshot)...');
  const refDate = new Date(2026, 10, 30, 17, 59, 0); // 30 Nov 2026, 5:59 PM (Monday)
  const kanaOut = formatWidgetDateTime(refDate, { use24Hour: false, style: 'kana' });
  assert.strictEqual(kanaOut.timeText, '5:59 ア巾');
  assert.strictEqual(kanaOut.dayText, '巾ロウワムソ');
  assert.strictEqual(kanaOut.dateText, '30 November 2026');

  const cleanOut = formatWidgetDateTime(refDate, { use24Hour: true, style: 'clean' });
  assert.strictEqual(cleanOut.timeText, '17:59');
  assert.strictEqual(cleanOut.dayText, 'MONDAY');
  assert.strictEqual(toKanaStyle('PM'), 'ア巾');

  console.log('2. Testing ConfigStore persistence, normalization, and bounds math...');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lumina-test-'));
  try {
    const store = new ConfigStore(tmpDir);
    const initial = store.get();
    assert.strictEqual(initial.notch.design, 'pill');
    assert.strictEqual(initial.notch.width, 220);
    assert.strictEqual(initial.notch.height, 36);
    assert.strictEqual(initial.notch.display.left, 'villy');
    assert.strictEqual(initial.notch.display.mid, undefined);
    assert.strictEqual(initial.notch.display.right, 'time');
    assert.strictEqual(initial.taskbar.design, 'pill');
    assert.strictEqual(initial.widget.style, 'kana');

    const clampedNotch = store.update({ notch: { width: 420, height: 95 } });
    assert.strictEqual(clampedNotch.notch.width, 250);
    assert.strictEqual(clampedNotch.notch.height, 70);

    const updated = store.update({
      notch: { design: 'attached', color: '#abc', opacity: 0.4, width: 240, height: 42 },
      taskbar: { design: 'attached', fullWidthAttached: true, color: '#112233', opacity: 1.5 },
    });
    assert.strictEqual(updated.notch.color, '#aabbcc');
    assert.strictEqual(updated.notch.opacity, 0.4);
    assert.strictEqual(updated.taskbar.opacity, 1); // clamped

    const display = { x: 0, y: 0, width: 1920, height: 1080 };
    const notchBounds = computeOverlayBounds(updated.notch, display, { earPadding: 22 });
    assert.strictEqual(notchBounds.y, 0); // attached -> edge gap 0
    assert.strictEqual(notchBounds.width, 284); // 240 + 22*2
    assert.strictEqual(notchBounds.height, 42);

    const tbBounds = computeOverlayBounds(updated.taskbar, display, { earPadding: 22, isTaskbar: true });
    assert.strictEqual(tbBounds.width, 824); // 780 + 22*2
    assert.strictEqual(tbBounds.y, 1080 - updated.taskbar.height);

    const pillTaskbar = store.update({
      taskbar: { design: 'pill', width: 800, height: 56, positionPreset: 'bottom-center', offsetY: 16 },
    }).taskbar;
    const pillBounds = computeOverlayBounds(pillTaskbar, display, { isTaskbar: true });
    assert.strictEqual(pillBounds.width, 800);
    assert.strictEqual(pillBounds.x, (1920 - 800) / 2);
    assert.strictEqual(pillBounds.y, 1080 - 56 - 16);

    const widgetBounds = computeWidgetBounds(updated.widget, display);
    assert.ok(widgetBounds.x > 0 && widgetBounds.width > 0);
    assert.strictEqual(hexToRgba('#ffffff', 0.5), 'rgba(255, 255, 255, 0.500)');
    assert.strictEqual(normalizeHexColor('invalid', '#123456'), '#123456');

    const reset = store.resetSection('notch');
    assert.strictEqual(reset.notch.design, 'pill');
    assert.strictEqual(reset.wallpaper.liveMuted, false);
    const wpLiveReset = store.update({ wallpaper: { livePath: 'C:\\nonexistent\\missing.mp4', liveMuted: true } });
    assert.strictEqual(wpLiveReset.wallpaper.livePath, '');
    assert.strictEqual(wpLiveReset.wallpaper.liveMuted, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('3. Testing HSVA color conversions...');
  const rgb = colorPicker.hsvToRgb(240, 100, 100);
  assert.deepStrictEqual(rgb, { r: 0, g: 0, b: 255 });
  assert.strictEqual(colorPicker.hsvToHex(120, 100, 100), '#00ff00');
  const hsvBack = colorPicker.rgbToHsv(255, 0, 0);
  assert.strictEqual(Math.round(hsvBack.h), 0);
  assert.strictEqual(Math.round(hsvBack.s), 100);
  assert.strictEqual(Math.round(hsvBack.v), 100);

  console.log('4. Testing Windows integration queries & Gemini guard (read-only)...');
  const vitals = await winIntegration.getVitals();
  assert.ok(typeof vitals.cpuPercent === 'number');
  assert.ok(typeof vitals.ramPercent === 'number');
  assert.ok(vitals.disk && typeof vitals.disk.usedPercent === 'number');
  const media = await winIntegration.getNowPlayingMedia();
  assert.strictEqual(typeof media.isPlaying, 'boolean');
  const sysControls = await winIntegration.getSystemControlState();
  assert.ok(sysControls && typeof sysControls.volume.level === 'number');
  assert.ok('hotspot' in sysControls && 'airplane' in sysControls && 'nightlight' in sysControls);
  const curWp = await winIntegration.getCurrentWallpaper();
  assert.ok(typeof curWp === 'string');
  const fsState = await winIntegration.isForegroundFullscreen(process.pid);
  assert.strictEqual(typeof fsState, 'boolean');
  const screenState = await winIntegration.getScreenState(process.pid);
  assert.strictEqual(typeof screenState.fullscreen, 'boolean');
  assert.strictEqual(typeof screenState.desktopActive, 'boolean');
  const detachedOk = await winIntegration.detachLiveWallpaper(0);
  assert.strictEqual(detachedOk, true);

  await assert.rejects(
    () => chatWithGemini({ apiKey: '', messages: [{ role: 'user', text: 'hi' }] }),
    /Gemini API key/i
  );

  winIntegration.dispose();
  console.log('All Lumina UI tests passed!');
}

run().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
