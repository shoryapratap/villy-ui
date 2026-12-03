const videoEl = document.getElementById('wp-video');

function mapFitMode(fitMode) {
  switch (fitMode) {
    case 'fit':
      return 'contain';
    case 'stretch':
      return 'fill';
    case 'center':
      return 'none';
    default:
      return 'cover';
  }
}

function toFileUrl(filePath) {
  const norm = String(filePath || '').replace(/\\/g, '/');
  if (norm.startsWith('file://')) return norm;
  return encodeURI(`file:///${norm.replace(/^\/+/, '')}`).replace(/#/g, '%23');
}

function applyLiveState(state) {
  if (!state || !state.active || !state.path) {
    videoEl.pause();
    videoEl.removeAttribute('src');
    videoEl.dataset.currentPath = '';
    videoEl.dataset.pausedByWindow = '0';
    videoEl.load();
    return;
  }

  videoEl.style.objectFit = mapFitMode(state.fitMode);
  const pausedByWindow = Boolean(state.paused);
  videoEl.dataset.pausedByWindow = pausedByWindow ? '1' : '0';

  const isNewSource = videoEl.dataset.currentPath !== state.path;
  if (isNewSource) {
    videoEl.dataset.currentPath = state.path;
    videoEl.src = toFileUrl(state.path);
  }

  videoEl.loop = true;
  if (pausedByWindow) {
    videoEl.muted = true;
    videoEl.volume = 0;
    // If newly loaded while paused (e.g. Settings is open), decode frame 0 first so screen isn't black
    if (isNewSource && videoEl.readyState < 2) {
      videoEl.play().catch(() => {});
    } else if (!videoEl.paused) {
      videoEl.pause();
    }
    return;
  }

  const muted = Boolean(state.muted);
  videoEl.muted = muted;
  videoEl.volume = muted ? 0 : 1;
  if (videoEl.paused) {
    videoEl.play().catch(() => {});
  }
}

videoEl.addEventListener('loadeddata', () => {
  if (videoEl.dataset.pausedByWindow === '1') {
    videoEl.muted = true;
    videoEl.volume = 0;
    videoEl.pause();
  }
});

videoEl.addEventListener('play', () => {
  if (videoEl.dataset.pausedByWindow === '1') {
    videoEl.muted = true;
    videoEl.volume = 0;
    videoEl.pause();
  }
});

videoEl.addEventListener('ended', () => {
  if (!videoEl.dataset.currentPath || videoEl.dataset.pausedByWindow === '1') return;
  videoEl.currentTime = 0;
  videoEl.play().catch(() => {});
});

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && videoEl.dataset.currentPath && videoEl.dataset.pausedByWindow !== '1' && videoEl.paused) {
    videoEl.play().catch(() => {});
  }
});

window.luminaAPI.onLiveWallpaperState(applyLiveState);
