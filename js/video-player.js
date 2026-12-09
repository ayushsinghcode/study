const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 8, 16];
const VOLUME_KEY = 'studyhub_player_volume';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toast(message, type = 'info') {
  let container = document.getElementById('toastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container';
    document.body.appendChild(container);
  }
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3400);
}

function progressStorageKey(userId) {
  return `studyhub_video_progress_${userId || 'anon'}`;
}

export function formatTime(secs) {
  if (!Number.isFinite(secs) || secs < 0) return '0:00';
  const total = Math.floor(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function parseTimestampInput(raw) {
  if (raw == null) return null;
  const text = String(raw).trim();
  if (!text) return null;
  if (/^\d+(\.\d+)?$/.test(text)) return Math.max(0, Number(text));
  const parts = text.split(':').map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

export function getAllStoredVideoProgress(userId) {
  try {
    const raw = JSON.parse(localStorage.getItem(progressStorageKey(userId)) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function getStoredVideoProgress(userId, lectureId) {
  return getAllStoredVideoProgress(userId)[lectureId] || null;
}

export function saveStoredVideoProgress(userId, lectureId, patch) {
  if (!lectureId) return;
  const all = getAllStoredVideoProgress(userId);
  all[lectureId] = {
    ...(all[lectureId] || {}),
    ...patch,
    updatedAt: new Date().toISOString()
  };
  try {
    localStorage.setItem(progressStorageKey(userId), JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

const ICONS = {
  play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
  rw5: '<svg viewBox="0 0 24 24"><path d="M11 18V6l-8.5 6 8.5 6zm.5-6l8.5 6V6l-8.5 6z"/></svg>',
  ff5: '<svg viewBox="0 0 24 24"><path d="M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>',
  vol: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>',
  playlist: '<svg viewBox="0 0 24 24"><path d="M4 10h12v2H4zm0-4h12v2H4zm0 8h8v2H4zm10 0v6l5-3z"/></svg>',
  pip: '<svg viewBox="0 0 24 24"><path d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14z"/></svg>',
  gear: '<svg viewBox="0 0 24 24"><path d="M19.14 12.94c.04-.31.06-.63.06-.94 0-.31-.02-.63-.06-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.31-.07.63-.07.94s.02.63.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>',
  fs: '<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>'
};

/**
 * Mounts the custom HTML5 Study Video Player inside `shellEl`.
 * Supports direct Drive/MP4 playback with a clear error state and Drive iframe fallback.
 */
export function mountStudyVideoPlayer({
  shellEl,
  userId,
  lecture,
  sources,
  isDrive = false,
  embedUrl = '',
  viewUrl = '',
  prevLecture = null,
  nextLecture = null,
  onCompleted = null,
  onPlaylistClick = null
}) {
  if (!shellEl) return null;

  const saved = getStoredVideoProgress(userId, lecture.id);
  const urlStartParam = parseTimestampInput(new URLSearchParams(window.location.search).get('t'));
  const savedVol = Number(localStorage.getItem(VOLUME_KEY));
  const initialVolume = Number.isFinite(savedVol) ? Math.min(1, Math.max(0, savedVol)) : 1;

  let activeMode = 'html5';
  let hideTimer = null;
  let lastTapTime = 0;
  let lastPointerType = 'touch';
  let didInitialSeek = false;
  let autoCompletedFired = Boolean(saved?.completed);
  let lastPersistAt = 0;
  let keyListener = null;

  function renderHtml5Markup() {
    const sourceTags = sources
      .map((src, i) => `<source ${i === sources.length - 1 ? 'id="lastVideoSource"' : ''} src="${escapeHtml(src)}" />`)
      .join('');

    const startVal = saved?.startTimestamp != null ? formatTime(saved.startTimestamp) : '';

    shellEl.innerHTML = `
      <div class="video-frame">
        <video id="lectureVideo" playsinline preload="metadata">${sourceTags}</video>
        <div id="ytTapSurface" class="yt-tap-surface"></div>
        <div id="ytBufferSpinner" class="yt-spinner hidden" aria-label="Buffering"></div>
        <div id="seekLeftToast" class="yt-seek-toast left">−5s</div>
        <div id="seekRightToast" class="yt-seek-toast right">+5s</div>
        <div id="ytCenterToast" class="yt-center-toast"></div>

        <div id="ytErrorBox" class="yt-error-overlay hidden">
          <div class="yt-error-card">
            <div class="font-bold mb-1">Direct HTML5 Playback Unavailable</div>
            <p class="text-xs" style="color: #cbd5e1; margin: 0 0 0.85rem;">
              Google Drive blocked direct streaming for this file (common if the file exceeds Google's virus-scan size limit, requires Drive login, or uses an unsupported format).
            </p>
            <div class="flex gap-2 flex-wrap justify-between">
              ${embedUrl ? '<button id="errUseFallbackBtn" type="button" class="btn btn-primary btn-sm">Use Drive Embed Fallback</button>' : ''}
              <button id="errRetryBtn" type="button" class="btn btn-outline btn-sm" style="color:#fff;border-color:rgba(255,255,255,0.3);">Retry</button>
              ${viewUrl ? `<a href="${escapeHtml(viewUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" style="color:#fff;border-color:rgba(255,255,255,0.3);">Open in Drive ↗</a>` : ''}
            </div>
          </div>
        </div>

        <div id="ytOverlay" class="yt-overlay visible">
          <div class="yt-overlay-top">
            <span class="yt-overlay-title">${escapeHtml(lecture.title)}</span>
            <button id="ytPlaylistBtn" type="button" class="yt-icon-btn" title="Module playlist">${ICONS.playlist}</button>
          </div>

          <div class="yt-overlay-bottom">
            <div id="ytSettingsMenu" class="yt-settings-menu hidden">
              <div class="yt-settings-section">
                <div class="yt-settings-label">Playback Speed</div>
                <div class="yt-speed-grid">
                  ${SPEEDS.map((r) => `
                    <button type="button" class="yt-speed-opt ${r === 1 ? 'active' : ''}" data-rate="${r}">${r}x</button>
                  `).join('')}
                </div>
                <div class="yt-custom-row">
                  <input id="ytCustomSpeedInput" type="number" min="0.1" max="16" step="0.1" placeholder="Custom (e.g. 2.5)" />
                  <button id="ytCustomSpeedBtn" type="button">Set</button>
                </div>
              </div>
              <div class="yt-settings-section" style="border-top: 1px solid rgba(255,255,255,0.12); padding-top: 0.45rem;">
                <div class="yt-settings-label">Start Timestamp</div>
                <div class="yt-custom-row">
                  <input id="ytStartTsInput" type="text" value="${escapeHtml(startVal)}" placeholder="mm:ss or sec" />
                  <button id="ytSetStartBtn" type="button">Save</button>
                </div>
                <div class="flex gap-1 mt-1">
                  <button id="ytUseCurStartBtn" type="button" class="yt-mini-link">Use current</button>
                  <button id="ytJumpStartBtn" type="button" class="yt-mini-link">Jump to start</button>
                  <button id="ytClearStartBtn" type="button" class="yt-mini-link">Clear</button>
                </div>
              </div>
            </div>

            <div class="yt-scrubber-wrap" id="ytScrubberWrap">
              <div id="ytHoverTime" class="yt-hover-time hidden">0:00</div>
              <input id="ytScrubber" type="range" class="yt-scrubber" min="0" max="100" step="0.05" value="0" aria-label="Seek timeline" />
            </div>

            <div class="yt-controls-row">
              <div class="yt-controls-left">
                <button id="ytPlayBtn" type="button" class="yt-icon-btn" title="Play / Pause (Space)" aria-label="Play or pause">${ICONS.play}</button>
                <button id="ytRw5Btn" type="button" class="yt-icon-btn" title="Rewind 5s (Left Arrow)" aria-label="Rewind 5 seconds">${ICONS.rw5}</button>
                <button id="ytFf5Btn" type="button" class="yt-icon-btn" title="Forward 5s (Right Arrow)" aria-label="Forward 5 seconds">${ICONS.ff5}</button>
                ${prevLecture ? `<button id="ytPrevOverlay" type="button" class="yt-icon-btn desktop-only" title="Previous lecture">${ICONS.prev}</button>` : ''}
                ${nextLecture ? `<button id="ytNextOverlay" type="button" class="yt-icon-btn desktop-only" title="Next lecture">${ICONS.next}</button>` : ''}
                <div class="yt-vol-group">
                  <button id="ytMuteBtn" type="button" class="yt-icon-btn" title="Mute / Unmute (M)" aria-label="Mute or unmute">${ICONS.vol}</button>
                  <input id="ytVolumeSlider" type="range" class="yt-vol-slider" min="0" max="1" step="0.05" value="${initialVolume}" aria-label="Volume" />
                </div>
                <span id="ytTimeText" class="yt-time-text">0:00 / 0:00</span>
              </div>

              <div class="yt-controls-right">
                <button id="ytSpeedChipBtn" type="button" class="yt-speed-pill" title="Playback speed">1x</button>
                <button id="ytPipBtn" type="button" class="yt-icon-btn desktop-only" title="Picture-in-Picture">${ICONS.pip}</button>
                <button id="ytSettingsBtn" type="button" class="yt-icon-btn" title="Settings">${ICONS.gear}</button>
                <button id="ytFsBtn" type="button" class="yt-icon-btn" title="Fullscreen (F)">${ICONS.fs}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function switchToFallbackEmbed() {
    if (!embedUrl) return;
    activeMode = 'embed';
    clearTimeout(hideTimer);
    shellEl.innerHTML = `
      <div class="video-frame">
        <iframe
          id="lectureIframe"
          src="${escapeHtml(embedUrl)}"
          title="${escapeHtml(lecture.title)}"
          allow="autoplay; fullscreen; picture-in-picture"
          allowfullscreen>
        </iframe>
      </div>
    `;
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await (shellEl.requestFullscreen?.() || shellEl.webkitRequestFullscreen?.());
        if (screen.orientation?.lock) {
          screen.orientation.lock('landscape').catch(() => {});
        }
      } else {
        await document.exitFullscreen?.();
        if (screen.orientation?.unlock) {
          screen.orientation.unlock();
        }
      }
    } catch {
      toast('Fullscreen was blocked by your browser.', 'info');
    }
  }

  function mountHtml5Controls() {
    renderHtml5Markup();

    const video = document.getElementById('lectureVideo');
    const lastSource = document.getElementById('lastVideoSource');
    const overlay = document.getElementById('ytOverlay');
    const tapSurface = document.getElementById('ytTapSurface');
    const spinner = document.getElementById('ytBufferSpinner');
    const errorBox = document.getElementById('ytErrorBox');
    const playBtn = document.getElementById('ytPlayBtn');
    const muteBtn = document.getElementById('ytMuteBtn');
    const volSlider = document.getElementById('ytVolumeSlider');
    const scrubber = document.getElementById('ytScrubber');
    const scrubberWrap = document.getElementById('ytScrubberWrap');
    const hoverTime = document.getElementById('ytHoverTime');
    const timeText = document.getElementById('ytTimeText');
    const settingsMenu = document.getElementById('ytSettingsMenu');
    const speedChipBtn = document.getElementById('ytSpeedChipBtn');
    const leftToast = document.getElementById('seekLeftToast');
    const rightToast = document.getElementById('seekRightToast');
    const centerToast = document.getElementById('ytCenterToast');

    video.volume = initialVolume;

    function showToastBadge(el, text) {
      if (text) el.textContent = text;
      el.classList.add('show');
      clearTimeout(el._t);
      el._t = setTimeout(() => el.classList.remove('show'), 650);
    }

    function showOverlay(autoHide = true) {
      overlay.classList.add('visible');
      clearTimeout(hideTimer);
      if (autoHide && !video.paused && settingsMenu.classList.contains('hidden')) {
        hideTimer = setTimeout(() => {
          overlay.classList.remove('visible');
        }, 2600);
      }
    }

    function toggleOverlay() {
      if (overlay.classList.contains('visible')) {
        if (!video.paused) {
          clearTimeout(hideTimer);
          settingsMenu.classList.add('hidden');
          overlay.classList.remove('visible');
        }
      } else {
        showOverlay(true);
      }
    }

    function togglePlay() {
      if (video.paused) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    }

    function seekBy(delta) {
      const dur = video.duration || Infinity;
      video.currentTime = Math.min(dur, Math.max(0, (video.currentTime || 0) + delta));
      updateScrubberVisuals();
      persistProgress(true);
      showToastBadge(delta < 0 ? leftToast : rightToast, delta < 0 ? `${delta}s` : `+${delta}s`);
    }

    function applyPlaybackRate(rate) {
      const clamped = Math.min(16, Math.max(0.1, Number(rate) || 1));
      try {
        video.playbackRate = clamped;
      } catch {
        toast(`Browser rejected ${clamped}x speed.`, 'info');
        return;
      }
      const actual = Number(video.playbackRate.toFixed(2));
      speedChipBtn.textContent = `${actual}x`;
      settingsMenu.querySelectorAll('[data-rate]').forEach((b) => {
        b.classList.toggle('active', Number(b.dataset.rate) === actual);
      });
      showToastBadge(centerToast, `Speed ${actual}x`);
      showOverlay(true);
    }

    function stepSpeed(direction) {
      const cur = Number(video.playbackRate.toFixed(2));
      const next = direction > 0
        ? (SPEEDS.find((s) => s > cur + 0.001) ?? SPEEDS[SPEEDS.length - 1])
        : ([...SPEEDS].reverse().find((s) => s < cur - 0.001) ?? SPEEDS[0]);
      applyPlaybackRate(next);
    }

    function syncVolumeUI() {
      const muted = video.muted || video.volume === 0;
      muteBtn.innerHTML = muted ? ICONS.mute : ICONS.vol;
      volSlider.value = video.muted ? 0 : video.volume;
    }

    function updateScrubberVisuals() {
      const dur = video.duration || 0;
      const cur = video.currentTime || 0;
      const pct = dur > 0 ? (cur / dur) * 100 : 0;
      let bufPct = 0;
      if (dur > 0 && video.buffered.length > 0) {
        bufPct = (video.buffered.end(video.buffered.length - 1) / dur) * 100;
      }
      scrubber.value = pct;
      scrubber.style.setProperty('--yt-pct', `${pct}%`);
      scrubber.style.setProperty('--yt-buf', `${Math.max(pct, bufPct)}%`);
      timeText.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
    }

    function persistProgress(force = false) {
      const now = Date.now();
      if (!force && now - lastPersistAt < 2000) return;
      lastPersistAt = now;
      const dur = video.duration || 0;
      const cur = video.currentTime || 0;
      const completed = autoCompletedFired || (dur > 10 && cur / dur >= 0.9);
      saveStoredVideoProgress(userId, lecture.id, {
        currentTime: cur,
        duration: dur,
        completed
      });
      if (completed && !autoCompletedFired) {
        autoCompletedFired = true;
        onCompleted?.();
      }
    }

    // Loading / Buffering / Error states
    video.addEventListener('loadstart', () => spinner.classList.remove('hidden'));
    video.addEventListener('waiting', () => spinner.classList.remove('hidden'));
    video.addEventListener('canplay', () => spinner.classList.add('hidden'));
    video.addEventListener('playing', () => {
      spinner.classList.add('hidden');
      errorBox.classList.add('hidden');
    });

    const handleMediaError = () => {
      spinner.classList.add('hidden');
      errorBox.classList.remove('hidden');
      overlay.classList.remove('visible');
    };
    lastSource?.addEventListener('error', handleMediaError);
    video.addEventListener('error', handleMediaError);

    document.getElementById('errUseFallbackBtn')?.addEventListener('click', switchToFallbackEmbed);
    document.getElementById('errRetryBtn')?.addEventListener('click', () => {
      errorBox.classList.add('hidden');
      mountHtml5Controls();
    });

    // Resume from ?t=, saved currentTime, or saved startTimestamp
    video.addEventListener('loadedmetadata', () => {
      updateScrubberVisuals();
      if (didInitialSeek) return;
      didInitialSeek = true;

      const dur = video.duration || 0;
      let target = null;
      if (urlStartParam != null && urlStartParam > 0 && urlStartParam < dur) {
        target = urlStartParam;
      } else if (saved?.currentTime > 4 && (!dur || saved.currentTime < dur - 5) && !saved.completed) {
        target = saved.currentTime;
      } else if (saved?.startTimestamp > 0 && (!dur || saved.startTimestamp < dur - 3)) {
        target = saved.startTimestamp;
      }

      if (target != null && target > 0) {
        video.currentTime = target;
        updateScrubberVisuals();
        toast(`Resumed at ${formatTime(target)}`, 'info');
      }
    });

    video.addEventListener('play', () => {
      playBtn.innerHTML = ICONS.pause;
      showOverlay(true);
    });
    video.addEventListener('pause', () => {
      playBtn.innerHTML = ICONS.play;
      persistProgress(true);
      showOverlay(false);
    });
    video.addEventListener('timeupdate', () => {
      updateScrubberVisuals();
      persistProgress(false);
    });
    video.addEventListener('progress', updateScrubberVisuals);
    video.addEventListener('ended', () => {
      autoCompletedFired = true;
      saveStoredVideoProgress(userId, lecture.id, {
        currentTime: video.duration || 0,
        duration: video.duration || 0,
        completed: true
      });
      onCompleted?.();
      showOverlay(false);
    });

    // Hover preview timestamp along timeline
    scrubberWrap.addEventListener('mousemove', (e) => {
      const dur = video.duration || 0;
      if (!dur) return;
      const rect = scrubberWrap.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      hoverTime.textContent = formatTime(ratio * dur);
      hoverTime.style.left = `${ratio * 100}%`;
      hoverTime.classList.remove('hidden');
    });
    scrubberWrap.addEventListener('mouseleave', () => {
      hoverTime.classList.add('hidden');
    });

    scrubber.addEventListener('input', (e) => {
      e.stopPropagation();
      const dur = video.duration || 0;
      if (dur > 0) {
        video.currentTime = (Number(scrubber.value) / 100) * dur;
        updateScrubberVisuals();
        persistProgress(true);
      }
      showOverlay(true);
    });

    // Pointer / Touch / Mouse interaction
    shellEl.addEventListener('pointerdown', (e) => {
      lastPointerType = e.pointerType || 'mouse';
    });
    shellEl.addEventListener('mousemove', () => {
      if (lastPointerType === 'mouse') showOverlay(true);
    });
    shellEl.addEventListener('mouseleave', () => {
      if (lastPointerType === 'mouse' && !video.paused && settingsMenu.classList.contains('hidden')) {
        overlay.classList.remove('visible');
      }
    });

    let singleTapTimer = null;
    function handleScreenTap(e) {
      if (e.target.closest('button, input, a, .yt-settings-menu')) return;
      if (!settingsMenu.classList.contains('hidden')) {
        settingsMenu.classList.add('hidden');
        showOverlay(true);
        return;
      }
      const now = Date.now();
      const rect = video.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;

      if (now - lastTapTime < 260) {
        clearTimeout(singleTapTimer);
        lastTapTime = 0;
        if (lastPointerType === 'mouse') {
          toggleFullscreen();
        } else {
          seekBy(relX < 0.45 ? -5 : 5);
        }
        return;
      }
      lastTapTime = now;
      singleTapTimer = setTimeout(() => {
        if (lastPointerType === 'mouse') {
          togglePlay();
        } else {
          toggleOverlay();
        }
      }, 220);
    }

    tapSurface.addEventListener('click', handleScreenTap);
    overlay.addEventListener('click', handleScreenTap);

    // Button listeners
    playBtn.addEventListener('click', (e) => { e.stopPropagation(); togglePlay(); });
    document.getElementById('ytRw5Btn')?.addEventListener('click', (e) => { e.stopPropagation(); seekBy(-5); showOverlay(true); });
    document.getElementById('ytFf5Btn')?.addEventListener('click', (e) => { e.stopPropagation(); seekBy(5); showOverlay(true); });
    document.getElementById('ytPrevOverlay')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (prevLecture) window.location.href = `lecture.html?id=${encodeURIComponent(prevLecture.id)}`;
    });
    document.getElementById('ytNextOverlay')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (nextLecture) window.location.href = `lecture.html?id=${encodeURIComponent(nextLecture.id)}`;
    });

    muteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      video.muted = !video.muted;
      syncVolumeUI();
      showOverlay(true);
    });
    volSlider.addEventListener('input', (e) => {
      e.stopPropagation();
      const v = Number(volSlider.value);
      video.volume = v;
      video.muted = v === 0;
      localStorage.setItem(VOLUME_KEY, String(v));
      syncVolumeUI();
      showOverlay(true);
    });

    document.getElementById('ytPlaylistBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      onPlaylistClick?.();
    });
    document.getElementById('ytPipBtn')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (video.requestPictureInPicture) {
          await video.requestPictureInPicture();
        } else {
          toast('Picture-in-Picture not supported in this browser.', 'info');
        }
      } catch {
        toast('Could not open Picture-in-Picture.', 'info');
      }
    });
    document.getElementById('ytFsBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFullscreen();
    });

    // Settings menu (Speed + Start Timestamp)
    function toggleSettings(e) {
      e.stopPropagation();
      settingsMenu.classList.toggle('hidden');
      showOverlay(true);
    }
    document.getElementById('ytSettingsBtn')?.addEventListener('click', toggleSettings);
    speedChipBtn.addEventListener('click', toggleSettings);

    settingsMenu.querySelectorAll('[data-rate]').forEach((opt) => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        applyPlaybackRate(Number(opt.dataset.rate));
        settingsMenu.classList.add('hidden');
      });
    });

    const customSpeedIn = document.getElementById('ytCustomSpeedInput');
    document.getElementById('ytCustomSpeedBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const val = Number(customSpeedIn.value);
      if (!Number.isFinite(val) || val < 0.1 || val > 16) {
        return toast('Enter a speed between 0.1x and 16x.', 'error');
      }
      applyPlaybackRate(val);
      settingsMenu.classList.add('hidden');
    });

    const startInput = document.getElementById('ytStartTsInput');
    document.getElementById('ytSetStartBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const secs = parseTimestampInput(startInput.value);
      if (secs == null) return toast('Use seconds (e.g. 90) or mm:ss (e.g. 1:30).', 'error');
      saveStoredVideoProgress(userId, lecture.id, { startTimestamp: secs });
      startInput.value = formatTime(secs);
      toast(`Start timestamp saved (${formatTime(secs)})`, 'success');
    });
    document.getElementById('ytUseCurStartBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const cur = Math.floor(video.currentTime || 0);
      saveStoredVideoProgress(userId, lecture.id, { startTimestamp: cur });
      startInput.value = formatTime(cur);
      toast(`Start timestamp set to ${formatTime(cur)}`, 'success');
    });
    document.getElementById('ytJumpStartBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      const secs = parseTimestampInput(startInput.value) ?? getStoredVideoProgress(userId, lecture.id)?.startTimestamp ?? 0;
      video.currentTime = secs;
      updateScrubberVisuals();
      settingsMenu.classList.add('hidden');
      showOverlay(true);
    });
    document.getElementById('ytClearStartBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      saveStoredVideoProgress(userId, lecture.id, { startTimestamp: 0 });
      startInput.value = '';
      toast('Start timestamp cleared', 'info');
    });

    // Keyboard shortcuts (ignored when typing in inputs/textareas/selects)
    if (keyListener) document.removeEventListener('keydown', keyListener);
    keyListener = (e) => {
      if (activeMode !== 'html5') return;
      const active = document.activeElement;
      if (active && (['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) || active.isContentEditable)) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        seekBy(-5);
        showOverlay(true);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        seekBy(5);
        showOverlay(true);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        video.muted = false;
        video.volume = Math.min(1, Number((video.volume + 0.1).toFixed(2)));
        localStorage.setItem(VOLUME_KEY, String(video.volume));
        syncVolumeUI();
        showToastBadge(centerToast, `Volume ${Math.round(video.volume * 100)}%`);
        showOverlay(true);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        video.volume = Math.max(0, Number((video.volume - 0.1).toFixed(2)));
        video.muted = video.volume === 0;
        localStorage.setItem(VOLUME_KEY, String(video.volume));
        syncVolumeUI();
        showToastBadge(centerToast, `Volume ${Math.round(video.volume * 100)}%`);
        showOverlay(true);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleFullscreen();
      } else if (e.key.toLowerCase() === 'm') {
        e.preventDefault();
        video.muted = !video.muted;
        syncVolumeUI();
        showToastBadge(centerToast, video.muted ? 'Muted' : `Volume ${Math.round(video.volume * 100)}%`);
        showOverlay(true);
      } else if (e.key === '>' || (e.shiftKey && e.code === 'Period')) {
        e.preventDefault();
        stepSpeed(1);
      } else if (e.key === '<' || (e.shiftKey && e.code === 'Comma')) {
        e.preventDefault();
        stepSpeed(-1);
      }
    };
    document.addEventListener('keydown', keyListener);
    window.addEventListener('beforeunload', () => persistProgress(true));
  }

  mountHtml5Controls();

  return {
    switchToFallbackEmbed,
    toggleFullscreen
  };
}
