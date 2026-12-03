# Villy UI — Windows Desktop Enhancer

A lightweight Electron desktop customization suite for Windows 10 & Windows 11 featuring:

1. **Dynamic Notch**: Floating pill or seamless edge-attached notch with HSVA color wheel, transparency, glowing border light, smooth fade transitions, and screen-sharing protection (`WDA_EXCLUDEFROMCAPTURE`).
   - **Live Plugins:** Now Playing music disc & equalizer, System Controls (Wi-Fi, Bluetooth, Brightness, Volume, Night Light), Live System Vitals (CPU, GPU, RAM, Temperature), and **Villy AI Chat** (`Alt + J` global shortcut + arrow-key scrolling).
   - **Smart Popups:** Animated charging/unplug indicators, GPU alerts, and Villy's typewriter startup greeting with your name.
2. **Transparent Day & Time Widget**: Minimal desktop clock/day/date widget in Kana or Clean Modern style, pinned to the desktop layer behind open windows with drag positioning, scale, color, opacity, and click-through.
3. **Wallpaper & Live Video Manager**: Drag-and-drop or browse images and live looping videos behind desktop icons, with smart 8×8 coverage auto-pause when windows cover your desktop.
4. **Silent Windows Boot**: Starts your Notch, Widget, and Live Wallpaper quietly at Windows login (`--autostart`) without opening the settings window.

## Run in Development

```bash
npm install
npm start
```

## Build Windows Installer (`.exe`)

```bash
npm run dist
```

## Run Tests

```bash
npm test
```
