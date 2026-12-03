/**
 * Reusable HSVA Color Picker with:
 * - Interactive Hue/Saturation Color Wheel (Canvas)
 * - 3 HSV Bars (Hue, Saturation, Value/Brightness)
 * - Transparency (Alpha/Opacity) Bar
 * - Hex input, live checkerboard swatch, and preset swatches
 */
(function (root) {
  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function hexToRgb(hex) {
    const clean = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex : '#0b0f17';
    return {
      r: parseInt(clean.slice(1, 3), 16),
      g: parseInt(clean.slice(3, 5), 16),
      b: parseInt(clean.slice(5, 7), 16),
    };
  }

  function rgbToHex(r, g, b) {
    const toHex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  function rgbToHsv(r, g, b) {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;
    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const d = max - min;

    let h = 0;
    if (d !== 0) {
      if (max === rn) h = ((gn - bn) / d) % 6;
      else if (max === gn) h = (bn - rn) / d + 2;
      else h = (rn - gn) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    const s = max === 0 ? 0 : (d / max) * 100;
    const v = max * 100;
    return { h, s, v };
  }

  function hsvToRgb(h, s, v) {
    const hn = ((h % 360) + 360) % 360;
    const sn = clamp(s, 0, 100) / 100;
    const vn = clamp(v, 0, 100) / 100;

    const c = vn * sn;
    const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
    const m = vn - c;

    let r1 = 0;
    let g1 = 0;
    let b1 = 0;
    if (hn < 60) [r1, g1, b1] = [c, x, 0];
    else if (hn < 120) [r1, g1, b1] = [x, c, 0];
    else if (hn < 180) [r1, g1, b1] = [0, c, x];
    else if (hn < 240) [r1, g1, b1] = [0, x, c];
    else if (hn < 300) [r1, g1, b1] = [x, 0, c];
    else [r1, g1, b1] = [c, 0, x];

    return {
      r: Math.round((r1 + m) * 255),
      g: Math.round((g1 + m) * 255),
      b: Math.round((b1 + m) * 255),
    };
  }

  function hsvToHex(h, s, v) {
    const { r, g, b } = hsvToRgb(h, s, v);
    return rgbToHex(r, g, b);
  }

  function createHsvaPicker(container, options = {}) {
    const {
      swatches = ['#0b0f17', '#111827', '#1e1b4b', '#0f292e', '#3b0764', '#f8fafc'],
      showAlpha = true,
      alphaMin = 0,
      onChange = () => {},
    } = options;

    const state = {
      h: 220,
      s: 50,
      v: 15,
      a: 0.88,
    };

    container.classList.add('hsva-picker');
    container.innerHTML = `
      <div class="hsva-main">
        <div class="hsva-wheel-wrap">
          <canvas class="hsva-wheel" width="164" height="164"></canvas>
          <div class="hsva-reticle"></div>
        </div>
        <div class="hsva-bars">
          <div class="hsva-bar-row">
            <div class="hsva-bar-head"><span>Hue</span><span class="hsva-val" data-role="h-val">220°</span></div>
            <input type="range" class="hsva-slider hsva-hue-bar" data-role="h-bar" min="0" max="360" step="1" />
          </div>
          <div class="hsva-bar-row">
            <div class="hsva-bar-head"><span>Saturation</span><span class="hsva-val" data-role="s-val">50%</span></div>
            <input type="range" class="hsva-slider hsva-sat-bar" data-role="s-bar" min="0" max="100" step="1" />
          </div>
          <div class="hsva-bar-row">
            <div class="hsva-bar-head"><span>Brightness (V)</span><span class="hsva-val" data-role="v-val">15%</span></div>
            <input type="range" class="hsva-slider hsva-val-bar" data-role="v-bar" min="0" max="100" step="1" />
          </div>
          ${
            showAlpha
              ? `<div class="hsva-bar-row">
                  <div class="hsva-bar-head"><span>Transparency</span><span class="hsva-val" data-role="a-val">88%</span></div>
                  <div class="hsva-alpha-track">
                    <input type="range" class="hsva-slider hsva-alpha-bar" data-role="a-bar" min="${alphaMin}" max="100" step="1" />
                  </div>
                </div>`
              : ''
          }
        </div>
      </div>
      <div class="hsva-footer">
        <div class="hsva-preview-wrap">
          <div class="hsva-preview-swatch" data-role="preview"></div>
          <input type="text" class="hex-input hsva-hex" data-role="hex" maxlength="7" />
        </div>
        <div class="swatches" data-role="swatches"></div>
      </div>
    `;

    const canvas = container.querySelector('.hsva-wheel');
    const reticle = container.querySelector('.hsva-reticle');
    const hBar = container.querySelector('[data-role="h-bar"]');
    const sBar = container.querySelector('[data-role="s-bar"]');
    const vBar = container.querySelector('[data-role="v-bar"]');
    const aBar = container.querySelector('[data-role="a-bar"]');
    const hVal = container.querySelector('[data-role="h-val"]');
    const sVal = container.querySelector('[data-role="s-val"]');
    const vVal = container.querySelector('[data-role="v-val"]');
    const aVal = container.querySelector('[data-role="a-val"]');
    const preview = container.querySelector('[data-role="preview"]');
    const hexInput = container.querySelector('[data-role="hex"]');
    const swatchesEl = container.querySelector('[data-role="swatches"]');

    const wheelSize = 164;
    const radius = wheelSize / 2 - 4;
    const cx = wheelSize / 2;
    const cy = wheelSize / 2;

    function drawWheel() {
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(wheelSize, wheelSize);
      const data = img.data;
      const visualV = Math.max(25, state.v);

      for (let y = 0; y < wheelSize; y++) {
        for (let x = 0; x < wheelSize; x++) {
          const dx = x - cx;
          const dy = y - cy;
          const dist = Math.sqrt(dx * dx + dy * dy);
          const idx = (y * wheelSize + x) * 4;

          if (dist <= radius + 1) {
            let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
            if (angle < 0) angle += 360;
            const sat = clamp((dist / radius) * 100, 0, 100);
            const { r, g, b } = hsvToRgb(angle, sat, visualV);
            const alpha = dist > radius - 0.5 ? Math.max(0, Math.min(255, Math.round((radius + 1 - dist) * 170))) : 255;
            data[idx] = r;
            data[idx + 1] = g;
            data[idx + 2] = b;
            data[idx + 3] = alpha;
          } else {
            data[idx + 3] = 0;
          }
        }
      }
      ctx.putImageData(img, 0, 0);
    }

    function renderUI() {
      drawWheel();
      const rad = (state.h * Math.PI) / 180;
      const dist = (clamp(state.s, 0, 100) / 100) * radius;
      const rx = cx + Math.cos(rad) * dist;
      const ry = cy + Math.sin(rad) * dist;
      reticle.style.left = `${rx}px`;
      reticle.style.top = `${ry}px`;

      const { r, g, b } = hsvToRgb(state.h, state.s, state.v);
      const hex = rgbToHex(r, g, b);

      hBar.value = Math.round(state.h);
      sBar.value = Math.round(state.s);
      vBar.value = Math.round(state.v);
      hVal.textContent = `${Math.round(state.h)}°`;
      sVal.textContent = `${Math.round(state.s)}%`;
      vVal.textContent = `${Math.round(state.v)}%`;

      const sZero = hsvToHex(state.h, 0, state.v);
      const sFull = hsvToHex(state.h, 100, state.v);
      sBar.style.background = `linear-gradient(to right, ${sZero}, ${sFull})`;

      const vFull = hsvToHex(state.h, state.s, 100);
      vBar.style.background = `linear-gradient(to right, #000000, ${vFull})`;

      if (showAlpha && aBar) {
        const pct = Math.round(state.a * 100);
        aBar.value = pct;
        aVal.textContent = `${pct}%`;
        aBar.style.background = `linear-gradient(to right, rgba(${r},${g},${b},0), rgba(${r},${g},${b},1))`;
        preview.style.background = `rgba(${r}, ${g}, ${b}, ${state.a})`;
      } else {
        preview.style.background = hex;
      }

      if (document.activeElement !== hexInput) {
        hexInput.value = hex;
      }
    }

    function emit(immediate = false) {
      renderUI();
      const hex = hsvToHex(state.h, state.s, state.v);
      onChange({ hex, alpha: state.a, hsv: { ...state } }, immediate);
    }

    function updateFromWheelPointer(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const px = ((clientX - rect.left) / rect.width) * wheelSize;
      const py = ((clientY - rect.top) / rect.height) * wheelSize;
      const dx = px - cx;
      const dy = py - cy;
      let angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < 0) angle += 360;
      const dist = Math.min(radius, Math.sqrt(dx * dx + dy * dy));
      state.h = Math.round(angle);
      state.s = Math.round((dist / radius) * 100);
      emit(false);
    }

    let wheelDragging = false;
    canvas.addEventListener('pointerdown', (e) => {
      wheelDragging = true;
      canvas.setPointerCapture(e.pointerId);
      updateFromWheelPointer(e.clientX, e.clientY);
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!wheelDragging) return;
      updateFromWheelPointer(e.clientX, e.clientY);
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!wheelDragging) return;
      wheelDragging = false;
      canvas.releasePointerCapture(e.pointerId);
      emit(true);
    });

    hBar.addEventListener('input', () => {
      state.h = Number(hBar.value);
      emit(false);
    });
    sBar.addEventListener('input', () => {
      state.s = Number(sBar.value);
      emit(false);
    });
    vBar.addEventListener('input', () => {
      state.v = Number(vBar.value);
      emit(false);
    });
    if (aBar) {
      aBar.addEventListener('input', () => {
        state.a = clamp(Number(aBar.value) / 100, 0, 1);
        emit(false);
      });
    }

    hexInput.addEventListener('change', () => {
      const v = hexInput.value.trim();
      if (/^#[0-9a-fA-F]{6}$/.test(v)) {
        const rgb = hexToRgb(v);
        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        state.h = hsv.h;
        state.s = hsv.s;
        state.v = hsv.v;
        emit(true);
      } else {
        hexInput.value = hsvToHex(state.h, state.s, state.v);
      }
    });

    for (const sw of swatches) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.style.background = sw;
      btn.title = sw;
      btn.addEventListener('click', () => {
        const rgb = hexToRgb(sw);
        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        state.h = hsv.h;
        state.s = hsv.s;
        state.v = hsv.v;
        emit(true);
      });
      swatchesEl.appendChild(btn);
    }

    function setValue(hex, alpha = state.a) {
      const currentHex = hsvToHex(state.h, state.s, state.v);
      const normIncoming = /^#[0-9a-fA-F]{6}$/.test(hex || '') ? hex.toLowerCase() : '#0b0f17';
      // Preserve Hue/Saturation when incoming hex matches current RGB (e.g., when V=0 or S=0)
      if (normIncoming !== currentHex) {
        const rgb = hexToRgb(normIncoming);
        const hsv = rgbToHsv(rgb.r, rgb.g, rgb.b);
        if (hsv.v > 0) {
          if (hsv.s > 0) state.h = hsv.h;
          state.s = hsv.s;
        }
        state.v = hsv.v;
      }
      state.a = clamp(Number(alpha), 0, 1);
      renderUI();
    }

    renderUI();
    return { setValue };
  }

  const api = {
    hexToRgb,
    rgbToHex,
    rgbToHsv,
    hsvToRgb,
    hsvToHex,
    createHsvaPicker,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.LuminaColorPicker = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : window);
