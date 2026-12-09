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
    const isHtml5Video = parsedVideo.valid && (parsedVideo.kind === 'video' || parsedVideo.kind === 'storage-video');
    const resolvedVideoSrc = isHtml5Video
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

    const playerHtml = isHtml5Video ? `
      <div class="video-frame">
        <video id="lectureVideo" playsinline preload="metadata" src="${escapeHtml(resolvedVideoSrc)}"></video>
        <div id="ytTapSurface" class="yt-tap-surface"></div>
        <div id="seekLeftToast" class="yt-seek-toast left">↺ 10s</div>
        <div id="seekRightToast" class="yt-seek-toast right">10s ↻</div>
        <div id="ytOverlay" class="yt-overlay visible">
          <div class="yt-overlay-top">
            <span class="yt-overlay-title">${escapeHtml(lecture.title)}</span>
            <div class="flex items-center gap-2">
              <button id="ytSpeedBtn" type="button" class="yt-chip-btn">1x</button>
              <button id="ytFsBtn" type="button" class="yt-chip-btn">⛶</button>
            </div>
          </div>
          <div class="yt-center-controls">
            <button id="ytPrevOverlay" type="button" class="yt-ctrl-btn" ${prevLecture ? '' : 'disabled'}>⏮</button>
            <button id="ytPlayBtn" type="button" class="yt-ctrl-btn play-main">▶</button>
            <button id="ytNextOverlay" type="button" class="yt-ctrl-btn" ${nextLecture ? '' : 'disabled'}>⏭</button>
          </div>
          <div class="yt-overlay-bottom">
            <div class="yt-time-row">
              <span id="ytTimeText">0:00 / 0:00</span>
            </div>
            <input id="ytScrubber" type="range" class="yt-scrubber" min="0" max="100" step="0.1" value="0" />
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
                ${!isHtml5Video ? `<a href="${escapeHtml(externalOpenUrl)}" target="_blank" rel="noopener noreferrer" class="yt-pill">↗ Open Video</a>` : ''}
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
      const overlay = document.getElementById('ytOverlay');
      const tapSurface = document.getElementById('ytTapSurface');
      const playBtn = document.getElementById('ytPlayBtn');
      const scrubber = document.getElementById('ytScrubber');
      const timeText = document.getElementById('ytTimeText');
      const speedBtn = document.getElementById('ytSpeedBtn');
      const leftToast = document.getElementById('seekLeftToast');
      const rightToast = document.getElementById('seekRightToast');

      const speeds = [1, 1.25, 1.5, 2, 0.75];
      let speedIdx = 0;
      let hideTimer = null;
      let lastTapTime = 0;

      function showOverlay(autoHide = true) {
        overlay.classList.add('visible');
        clearTimeout(hideTimer);
        if (autoHide && !video.paused) {
          hideTimer = setTimeout(() => {
            overlay.classList.remove('visible');
          }, 2600);
        }
      }

      function toggleOverlay() {
        if (overlay.classList.contains('visible')) {
          if (!video.paused) {
            clearTimeout(hideTimer);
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

      // Single tap anywhere on screen toggles controls; double tap left/right seeks -10s/+10s
      let singleTapTimer = null;
      function handleVideoScreenTap(e) {
        if (e.target.closest('button, input, a')) return;
        const now = Date.now();
        const rect = video.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / rect.width;

        if (now - lastTapTime < 280) {
          clearTimeout(singleTapTimer);
          lastTapTime = 0;
          if (relX < 0.45) {
            video.currentTime = Math.max(0, video.currentTime - 10);
            flashSeek(leftToast);
          } else {
            video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10);
            flashSeek(rightToast);
          }
          return;
        }
        lastTapTime = now;
        singleTapTimer = setTimeout(() => {
          toggleOverlay();
        }, 230);
      }

      tapSurface.addEventListener('click', handleVideoScreenTap);
      overlay.addEventListener('click', handleVideoScreenTap);

      playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        togglePlay();
      });
      document.getElementById('ytPrevOverlay')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (prevLecture) window.location.href = `lecture.html?id=${encodeURIComponent(prevLecture.id)}`;
      });
      document.getElementById('ytNextOverlay')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (nextLecture) window.location.href = `lecture.html?id=${encodeURIComponent(nextLecture.id)}`;
      });
      document.getElementById('ytFsBtn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        toggleFullscreen();
      });
      speedBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        speedIdx = (speedIdx + 1) % speeds.length;
        video.playbackRate = speeds[speedIdx];
        speedBtn.textContent = `${speeds[speedIdx]}x`;
        showOverlay(true);
      });

      video.addEventListener('play', () => {
        playBtn.textContent = '⏸';
        showOverlay(true);
      });
      video.addEventListener('pause', () => {
        playBtn.textContent = '▶';
        showOverlay(false);
      });
      video.addEventListener('timeupdate', () => {
        const dur = video.duration || 0;
        const cur = video.currentTime || 0;
        if (dur > 0) {
          scrubber.value = (cur / dur) * 100;
        }
        timeText.textContent = `${formatTime(cur)} / ${formatTime(dur)}`;
      });
      video.addEventListener('loadedmetadata', () => {
        timeText.textContent = `0:00 / ${formatTime(video.duration)}`;
      });

      scrubber.addEventListener('input', (e) => {
        e.stopPropagation();
        const dur = video.duration || 0;
        if (dur > 0) {
          video.currentTime = (Number(scrubber.value) / 100) * dur;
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
