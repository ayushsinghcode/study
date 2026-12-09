import { requireAuth } from '../auth.js';
import {
  fetchStudyData,
  computeModuleProgress,
  computeSubjectProgress,
  getOrderedSubjectLectures,
  setLectureWatched
} from '../data.js';
import { parseVideoUrl } from '../drive.js';
import { renderShell, escapeHtml, getUnreadCount, resolveNotesUrl, resolveVideoUrl, toast } from '../ui.js';

function formatTime(secs) {
  if (!Number.isFinite(secs) || secs < 0) return '0:00';
  const total = Math.floor(secs);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

async function init() {
  const auth = await requireAuth();
  if (!auth) return;
  const { profile } = auth;

  const lectureId = new URLSearchParams(window.location.search).get('id');
  if (!lectureId) {
    window.location.href = 'dashboard.html';
    return;
  }

  renderShell({ profile, activeNav: 'lecture', subjects: [], unreadCount: 0 });

  try {
    const data = await fetchStudyData(profile.id);
    const { subjects, modules, lectures, watchedSet, announcements } = data;
    const unreadCount = getUnreadCount(announcements, profile.id);

    const lecture = lectures.find((l) => l.id === lectureId);
    const currentModule = lecture ? modules.find((m) => m.id === lecture.module_id) : null;
    const currentSubject = currentModule ? subjects.find((s) => s.id === currentModule.subject_id) : null;

    renderShell({
      profile,
      activeNav: 'lecture',
      subjects,
      unreadCount,
      activeSubjectId: currentSubject?.id || null
    });

    const content = document.getElementById('pageContent');
    if (!lecture || !currentModule || !currentSubject) {
      content.innerHTML = `
        <div class="empty-state">
          <p class="font-semibold">Lecture not found</p>
          <a href="dashboard.html" class="btn btn-primary btn-sm mt-2">Back to Dashboard</a>
        </div>
      `;
      return;
    }

    document.title = `${lecture.title} — StudyHub`;

    const orderedSubjectLectures = getOrderedSubjectLectures(currentSubject.id, modules, lectures);
    const currentIdx = orderedSubjectLectures.findIndex((l) => l.id === lecture.id);
    const prevLecture = currentIdx > 0 ? orderedSubjectLectures[currentIdx - 1] : null;
    const nextLecture = currentIdx >= 0 && currentIdx < orderedSubjectLectures.length - 1
      ? orderedSubjectLectures[currentIdx + 1]
      : null;

    const moduleLectures = lectures.filter((l) => l.module_id === currentModule.id);
    const parsedVideo = parseVideoUrl(lecture.drive_url);
    const isDriveVideo = parsedVideo.valid && parsedVideo.kind === 'drive';
    const isHtml5Video = parsedVideo.valid && (isDriveVideo || parsedVideo.kind === 'video' || parsedVideo.kind === 'storage-video');
    const resolvedVideoSrc = (parsedVideo.valid && parsedVideo.kind === 'storage-video')
      ? await resolveVideoUrl(lecture.drive_url)
      : (parsedVideo.valid ? parsedVideo.embedUrl : lecture.drive_url);
    const externalOpenUrl = parsedVideo.viewUrl || lecture.drive_url;

    function renderProgressWidgets() {
      const modProg = computeModuleProgress(currentModule.id, lectures, watchedSet);
      const subProg = computeSubjectProgress(currentSubject.id, modules, lectures, watchedSet);

      const modBar = document.getElementById('moduleProgressBox');
      const subBar = document.getElementById('subjectProgressBox');

      if (modBar) {
        modBar.innerHTML = `
          <div class="flex justify-between text-xs text-subtle mb-1">
            <span>Module progress</span>
            <span>${modProg.watched}/${modProg.total} (${modProg.pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${modProg.pct === 100 && modProg.total > 0 ? 'complete' : ''}" style="width: ${modProg.pct}%;"></div>
          </div>
        `;
      }

      if (subBar) {
        subBar.innerHTML = `
          <div class="flex justify-between text-xs text-subtle mb-1">
            <span>Subject progress</span>
            <span>${subProg.watched}/${subProg.total} (${subProg.pct}%)</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${subProg.pct === 100 && subProg.total > 0 ? 'complete' : ''}" style="width: ${subProg.pct}%;"></div>
          </div>
        `;
      }
    }

    function renderModuleList() {
      const listEl = document.getElementById('moduleLecturesList');
      if (!listEl) return;
      listEl.innerHTML = moduleLectures.map((item, idx) => {
        const isCurrent = item.id === lecture.id;
        const isWatched = watchedSet.has(item.id);
        return `
          <a href="lecture.html?id=${encodeURIComponent(item.id)}" class="lecture-item ${isCurrent ? 'active' : ''}">
            <div class="flex items-center gap-2" style="min-width: 0;">
              <span class="badge ${isWatched ? 'badge-success' : ''}">${isWatched ? '✓' : idx + 1}</span>
              <span class="text-sm truncate">${escapeHtml(item.title)}</span>
            </div>
          </a>
        `;
      }).join('');
    }

    function updateWatchButton() {
      const btn = document.getElementById('toggleWatchBtn');
      if (!btn) return;
      const isWatched = watchedSet.has(lecture.id);
      btn.className = `yt-pill ${isWatched ? 'active' : ''}`;
      btn.textContent = isWatched ? '✓ Watched' : '○ Mark watched';
    }

    const ICONS = {
      play: '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>',
      pause: '<svg viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>',
      prev: '<svg viewBox="0 0 24 24"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z"/></svg>',
      next: '<svg viewBox="0 0 24 24"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z"/></svg>',
      vol: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>',
      mute: '<svg viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>',
      playlist: '<svg viewBox="0 0 24 24"><path d="M4 10h12v2H4zm0-4h12v2H4zm0 8h8v2H4zm10 0v6l5-3z"/></svg>',
      pip: '<svg viewBox="0 0 24 24"><path d="M19 7h-8v6h8V7zm2-4H3c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm0 16H3V5h18v14z"/></svg>',
      gear: '<svg viewBox="0 0 24 24"><path d="M19.14 12.94c.04-.31.06-.63.06-.94 0-.31-.02-.63-.06-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.31-.07.63-.07.94s.02.63.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/></svg>',
      fs: '<svg viewBox="0 0 24 24"><path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/></svg>'
    };

    const videoSourcesHtml = isDriveVideo
      ? `<source src="${escapeHtml(parsedVideo.streamUrl)}" type="video/mp4" />
         <source id="lastVideoSource" src="${escapeHtml(parsedVideo.fallbackStreamUrl)}" />`
      : `<source id="lastVideoSource" src="${escapeHtml(resolvedVideoSrc)}" />`;

    const playerHtml = isHtml5Video ? `
      <div class="video-frame">
        <video id="lectureVideo" playsinline preload="metadata">
          ${videoSourcesHtml}
        </video>
        <div id="ytTapSurface" class="yt-tap-surface"></div>
        <div id="seekLeftToast" class="yt-seek-toast left">↺ 10s</div>
        <div id="seekRightToast" class="yt-seek-toast right">10s ↻</div>
        <div id="ytOverlay" class="yt-overlay visible">
          <div class="yt-overlay-top">
            <span class="yt-overlay-title">${escapeHtml(lecture.title)}</span>
            <button id="ytPlaylistBtn" type="button" class="yt-icon-btn" title="Module playlist">${ICONS.playlist}</button>
          </div>
          <div class="yt-overlay-bottom">
            <div id="ytSpeedMenu" class="yt-speed-menu hidden">
              ${[0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3, 4, 5].map((r) => `
                <button type="button" class="yt-speed-opt ${r === 1 ? 'active' : ''}" data-rate="${r}">${r}x${r === 1 ? ' (Normal)' : ''}</button>
              `).join('')}
            </div>
            <div class="yt-scrubber-wrap">
              <input id="ytScrubber" type="range" class="yt-scrubber" min="0" max="100" step="0.1" value="0" />
            </div>
            <div class="yt-controls-row">
              <div class="yt-controls-left">
                <button id="ytPlayBtn" type="button" class="yt-icon-btn" aria-label="Play or pause">${ICONS.play}</button>
                <button id="ytPrevOverlay" type="button" class="yt-icon-btn" ${prevLecture ? '' : 'disabled'} aria-label="Previous">${ICONS.prev}</button>
                <button id="ytNextOverlay" type="button" class="yt-icon-btn" ${nextLecture ? '' : 'disabled'} aria-label="Next">${ICONS.next}</button>
                <button id="ytMuteBtn" type="button" class="yt-icon-btn" aria-label="Mute or unmute">${ICONS.vol}</button>
                <span id="ytTimeText" class="yt-time-text">0:00 / 0:00</span>
              </div>
              <div class="yt-controls-right">
                <button id="ytPipBtn" type="button" class="yt-icon-btn" title="Picture-in-Picture">${ICONS.pip}</button>
                <button id="ytSettingsBtn" type="button" class="yt-icon-btn" title="Playback speed">${ICONS.gear}<span id="ytSpeedBadge" class="yt-hd-tag">HD</span></button>
                <button id="ytFsBtn" type="button" class="yt-icon-btn" title="Fullscreen">${ICONS.fs}</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    ` : `
      <div class="video-frame">
        <iframe
          id="lectureIframe"
          src="${escapeHtml(resolvedVideoSrc)}"
          title="${escapeHtml(lecture.title)}"
          allow="autoplay; fullscreen; picture-in-picture"
          allowfullscreen>
        </iframe>
      </div>
    `;

    content.innerHTML = `
      <div class="mb-3 flex items-center gap-2 flex-wrap text-sm text-subtle desktop-only">
        <a href="dashboard.html">Dashboard</a>
        <span>/</span>
        <a href="subject.html?id=${encodeURIComponent(currentSubject.id)}">${escapeHtml(currentSubject.title)}</a>
        <span>/</span>
        <span>${escapeHtml(currentModule.title)}</span>
      </div>

      <div id="lectureLayout" class="lecture-layout">
        <div>
          <!-- Full-Width Mobile Video Player -->
          <div id="playerShell" class="player-shell">
            ${playerHtml}
          </div>

          <div class="watch-body">
            <!-- Title & Scrollable YouTube Action Pills -->
            <div class="yt-meta-section">
              <div style="min-width: 0;">
                <h1 style="margin: 0; font-size: 1.2rem; line-height: 1.3;">${escapeHtml(lecture.title)}</h1>
                <div class="text-xs text-subtle mt-1">
                  <a href="subject.html?id=${encodeURIComponent(currentSubject.id)}">${escapeHtml(currentSubject.title)}</a>
                  · ${escapeHtml(currentModule.title)}
                </div>
              </div>

              <div class="yt-actions-strip">
                <button id="toggleWatchBtn" type="button" class="yt-pill"></button>
                <button id="pillFullscreen" type="button" class="yt-pill">⛶ Fullscreen</button>
                <button id="theaterBtn" type="button" class="yt-pill desktop-only">◫ Theater</button>
                ${lecture.notes_url ? `<button id="pillDownloadNotes" type="button" class="yt-pill yt-pill-primary">⬇ Notes PDF</button>` : ''}
                ${prevLecture ? `<a href="lecture.html?id=${encodeURIComponent(prevLecture.id)}" class="yt-pill">⏮ Prev</a>` : ''}
                ${nextLecture ? `<a href="lecture.html?id=${encodeURIComponent(nextLecture.id)}" class="yt-pill">Next ⏭</a>` : ''}
                ${isDriveVideo ? `<button id="switchDriveEmbedBtn" type="button" class="yt-pill">⚙ Drive Player</button>` : ''}
                ${!isHtml5Video || isDriveVideo ? `<a href="${escapeHtml(externalOpenUrl)}" target="_blank" rel="noopener noreferrer" class="yt-pill">↗ Open Video</a>` : ''}
              </div>
            </div>

            <!-- Mobile Tabbed Watch Sheet (Up Next / Notes / Details) -->
            <div class="mobile-watch-tabs" role="tablist">
              <button type="button" class="mobile-watch-tab active" data-watch-tab="playlist">Up Next (${moduleLectures.length})</button>
              <button type="button" class="mobile-watch-tab" data-watch-tab="notes">Notes</button>
              <button type="button" class="mobile-watch-tab" data-watch-tab="details">Details</button>
            </div>

            <div id="watchNotesPanel" class="card mt-3 watch-panel-hidden-mobile">
              <div class="flex items-center justify-between flex-wrap gap-3">
                <div>
                  <h2 style="margin: 0; font-size: 1rem;">Lecture Notes</h2>
                  <p class="text-xs text-subtle mt-1" style="margin-bottom: 0;">
                    ${lecture.notes_url ? 'PDF / reference material attached to this lecture.' : 'No notes attached to this lecture.'}
                  </p>
                </div>
                ${lecture.notes_url ? `
                  <div class="flex gap-2">
                    <button id="viewNotesBtn" type="button" class="btn btn-outline btn-sm">View Notes</button>
                    <button id="downloadNotesBtn" type="button" class="btn btn-primary btn-sm">Download</button>
                  </div>
                ` : ''}
              </div>
            </div>

            <div id="watchDetailsPanel" class="card mt-3 watch-panel-hidden-mobile">
              <h2 style="margin: 0 0 0.5rem; font-size: 1rem;">About this lecture</h2>
              <p class="text-sm text-muted" style="margin: 0; white-space: pre-line;">
                ${escapeHtml(lecture.description || 'No description provided for this lecture.')}
              </p>
              <div class="mt-3 pt-3" style="border-top: 1px solid var(--border);">
                <div id="moduleProgressBox" class="mb-3"></div>
                <div id="subjectProgressBox"></div>
              </div>
            </div>
          </div>
        </div>

        <aside id="watchPlaylistPanel" class="watch-body flex flex-col gap-3">
          <div class="card">
            <div class="flex items-center justify-between mb-2">
              <h2 style="margin: 0; font-size: 0.98rem;">${escapeHtml(currentModule.title)}</h2>
              <span class="badge">${moduleLectures.length}</span>
            </div>
            <div id="moduleLecturesList" class="flex flex-col gap-1"></div>
          </div>
        </aside>
      </div>
    `;

    updateWatchButton();
    renderProgressWidgets();
    renderModuleList();

    // Mobile Tabbed Watch Sheet switcher
    const tabButtons = document.querySelectorAll('[data-watch-tab]');
    const playlistPanel = document.getElementById('watchPlaylistPanel');
    const notesPanel = document.getElementById('watchNotesPanel');
    const detailsPanel = document.getElementById('watchDetailsPanel');

    tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.watchTab;
        tabButtons.forEach((b) => b.classList.toggle('active', b === btn));
        playlistPanel.classList.toggle('watch-panel-hidden-mobile', target !== 'playlist');
        notesPanel.classList.toggle('watch-panel-hidden-mobile', target !== 'notes');
        detailsPanel.classList.toggle('watch-panel-hidden-mobile', target !== 'details');
      });
    });

    // Theater mode (desktop)
    document.getElementById('theaterBtn')?.addEventListener('click', () => {
      document.getElementById('lectureLayout')?.classList.toggle('theater-mode');
    });

    // Fullscreen + mobile landscape orientation lock
    async function toggleFullscreen() {
      const shell = document.getElementById('playerShell');
      if (!shell) return;
      try {
        if (!document.fullscreenElement) {
          await (shell.requestFullscreen?.() || shell.webkitRequestFullscreen?.());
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
        toast('Tap the fullscreen icon inside the video if blocked.', 'info');
      }
    }

    document.getElementById('pillFullscreen')?.addEventListener('click', toggleFullscreen);

    // Custom YouTube-style auto-hiding HTML5 video controls (when MP4/uploaded video is used)
    if (isHtml5Video) {
      const video = document.getElementById('lectureVideo');
      const lastSource = document.getElementById('lastVideoSource');
      const overlay = document.getElementById('ytOverlay');
      const tapSurface = document.getElementById('ytTapSurface');
      const playBtn = document.getElementById('ytPlayBtn');
      const muteBtn = document.getElementById('ytMuteBtn');
      const scrubber = document.getElementById('ytScrubber');
      const timeText = document.getElementById('ytTimeText');
      const speedMenu = document.getElementById('ytSpeedMenu');
      const leftToast = document.getElementById('seekLeftToast');
      const rightToast = document.getElementById('seekRightToast');

      let hideTimer = null;
      let lastTapTime = 0;
      let lastPointerType = 'touch';
      let switchedToEmbed = false;

      function switchToDriveIframe(autoTriggered = false) {
        if (switchedToEmbed || !isDriveVideo) return;
        switchedToEmbed = true;
        const shell = document.getElementById('playerShell');
        if (!shell) return;
        shell.innerHTML = `
          <div class="video-frame">
            <iframe
              id="lectureIframe"
              src="${escapeHtml(parsedVideo.embedUrl)}"
              title="${escapeHtml(lecture.title)}"
              allow="autoplay; fullscreen; picture-in-picture"
              allowfullscreen>
            </iframe>
          </div>
        `;
        if (autoTriggered) {
          toast('Drive blocked direct stream for this file; switched to Drive embed.', 'info');
        }
      }

      if (isDriveVideo) {
        lastSource?.addEventListener('error', () => switchToDriveIframe(true));
        video.addEventListener('error', () => switchToDriveIframe(true));
        document.getElementById('switchDriveEmbedBtn')?.addEventListener('click', () => switchToDriveIframe(false));
      }

      function showOverlay(autoHide = true) {
        overlay.classList.add('visible');
        clearTimeout(hideTimer);
        if (autoHide && !video.paused) {
          hideTimer = setTimeout(() => {
            speedMenu.classList.add('hidden');
            overlay.classList.remove('visible');
          }, 2600);
        }
      }

      function toggleOverlay() {
        if (overlay.classList.contains('visible')) {
          if (!video.paused) {
            clearTimeout(hideTimer);
            speedMenu.classList.add('hidden');
            overlay.classList.remove('visible');
          }
        } else {
          showOverlay(true);
        }
      }

      function flashSeek(el) {
        el.classList.add('show');
        setTimeout(() => el.classList.remove('show'), 550);
      }

      function togglePlay() {
        if (video.paused) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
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

      // Track touch vs mouse so phone taps toggle controls while laptop clicks play/pause
      const playerShellEl = document.getElementById('playerShell');
      playerShellEl?.addEventListener('pointerdown', (e) => {
        lastPointerType = e.pointerType || 'mouse';
      });
      playerShellEl?.addEventListener('mousemove', () => {
        if (lastPointerType === 'mouse') showOverlay(true);
      });

      // Single tap anywhere on touch toggles controls; double tap left/right seeks -10s/+10s
      let singleTapTimer = null;
      function handleVideoScreenTap(e) {
        if (e.target.closest('button, input, a, .yt-speed-menu')) return;
        const now = Date.now();
        const rect = video.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / rect.width;

        if (now - lastTapTime < 260) {
          clearTimeout(singleTapTimer);
          lastTapTime = 0;
          if (lastPointerType === 'mouse') {
            toggleFullscreen();
          } else {
            if (relX < 0.45) {
              video.currentTime = Math.max(0, video.currentTime - 10);
              flashSeek(leftToast);
            } else {
              video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10);
              flashSeek(rightToast);
            }
            updateScrubberVisuals();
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

      tapSurface.addEventListener('click', handleVideoScreenTap);
      overlay.addEventListener('click', handleVideoScreenTap);

      // Laptop keyboard shortcuts
      document.addEventListener('keydown', (e) => {
        if (switchedToEmbed || ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
        const k = e.key.toLowerCase();
        if (k === ' ' || k === 'k') {
          e.preventDefault();
          togglePlay();
        } else if (k === 'arrowleft' || k === 'j') {
          video.currentTime = Math.max(0, video.currentTime - 10);
          flashSeek(leftToast);
          showOverlay(true);
        } else if (k === 'arrowright' || k === 'l') {
          video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10);
          flashSeek(rightToast);
          showOverlay(true);
        } else if (k === 'm') {
          muteBtn.click();
        } else if (k === 'f') {
          toggleFullscreen();
        }
      });

      playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePlay();
      });
      muteBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        video.muted = !video.muted;
        muteBtn.innerHTML = video.muted ? ICONS.mute : ICONS.vol;
        showOverlay(true);
      });
      document.getElementById('ytPrevOverlay')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (prevLecture) window.location.href = `lecture.html?id=${encodeURIComponent(prevLecture.id)}`;
      });
      document.getElementById('ytNextOverlay')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (nextLecture) window.location.href = `lecture.html?id=${encodeURIComponent(nextLecture.id)}`;
      });
      document.getElementById('ytPlaylistBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        document.querySelector('[data-watch-tab="playlist"]')?.click();
        document.getElementById('watchPlaylistPanel')?.scrollIntoView({ behavior: 'smooth' });
      });
      document.getElementById('ytPipBtn')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        try {
          if (document.pictureInPictureElement) {
            await document.exitPictureInPicture();
          } else if (video.requestPictureInPicture) {
            await video.requestPictureInPicture();
          } else {
            toast('Picture-in-Picture is not supported in this browser.', 'info');
          }
        } catch {
          toast('Could not start Picture-in-Picture.', 'info');
        }
      });
      document.getElementById('ytSettingsBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        speedMenu.classList.toggle('hidden');
        showOverlay(true);
      });
      speedMenu.querySelectorAll('[data-rate]').forEach((opt) => {
        opt.addEventListener('click', (e) => {
          e.stopPropagation();
          const rate = Number(opt.dataset.rate) || 1;
          try {
            video.playbackRate = rate;
          } catch {
            toast(`Speed ${rate}x is not supported by this browser.`, 'info');
          }
          const badge = document.getElementById('ytSpeedBadge');
          if (badge) badge.textContent = rate === 1 ? 'HD' : `${rate}x`;
          speedMenu.querySelectorAll('[data-rate]').forEach((b) => b.classList.toggle('active', b === opt));
          speedMenu.classList.add('hidden');
          showOverlay(true);
        });
      });
      document.getElementById('ytFsBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFullscreen();
      });

      video.addEventListener('play', () => {
        playBtn.innerHTML = ICONS.pause;
        showOverlay(true);
      });
      video.addEventListener('pause', () => {
        playBtn.innerHTML = ICONS.play;
        showOverlay(false);
      });
      video.addEventListener('timeupdate', updateScrubberVisuals);
      video.addEventListener('progress', updateScrubberVisuals);
      video.addEventListener('loadedmetadata', updateScrubberVisuals);

      scrubber.addEventListener('input', (e) => {
        e.stopPropagation();
        const dur = video.duration || 0;
        if (dur > 0) {
          video.currentTime = (Number(scrubber.value) / 100) * dur;
          updateScrubberVisuals();
        }
        showOverlay(true);
      });
    }

    // Mark as watched toggle
    document.getElementById('toggleWatchBtn')?.addEventListener('click', async () => {
      const btn = document.getElementById('toggleWatchBtn');
      const nextState = !watchedSet.has(lecture.id);
      btn.disabled = true;

      if (nextState) watchedSet.add(lecture.id);
      else watchedSet.delete(lecture.id);
      updateWatchButton();
      renderProgressWidgets();
      renderModuleList();

      try {
        await setLectureWatched(profile.id, lecture.id, nextState);
        toast(nextState ? 'Marked as watched' : 'Marked as unwatched', 'success');
      } catch (err) {
        if (nextState) watchedSet.delete(lecture.id);
        else watchedSet.add(lecture.id);
        updateWatchButton();
        renderProgressWidgets();
        renderModuleList();
        toast(err.message || 'Could not update progress', 'error');
      } finally {
        btn.disabled = false;
      }
    });

    async function handleNotes(download) {
      try {
        const url = await resolveNotesUrl(lecture.notes_url, { download });
        if (!url) return;
        if (download) {
          const a = document.createElement('a');
          a.href = url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.download = '';
          document.body.appendChild(a);
          a.click();
          a.remove();
        } else {
          window.open(url, '_blank', 'noopener,noreferrer');
        }
      } catch (err) {
        toast(`Could not open notes: ${err.message}`, 'error');
      }
    }

    document.getElementById('viewNotesBtn')?.addEventListener('click', () => handleNotes(false));
    document.getElementById('downloadNotesBtn')?.addEventListener('click', () => handleNotes(true));
    document.getElementById('pillDownloadNotes')?.addEventListener('click', () => handleNotes(true));
  } catch (err) {
    document.getElementById('pageContent').innerHTML = `
      <div class="banner banner-error">
        <div><strong>Error loading lecture:</strong> ${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}

init();
