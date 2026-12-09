import { requireAuth } from '../auth.js';
import {
  fetchStudyData,
  computeModuleProgress,
  computeSubjectProgress,
  getOrderedSubjectLectures,
  setLectureWatched
} from '../data.js';
import { parseVideoUrl } from '../drive.js';
import { mountStudyVideoPlayer } from '../video-player.js';
import { renderShell, escapeHtml, getUnreadCount, resolveNotesUrl, resolveVideoUrl, toast } from '../ui.js';

async function init() {
  const auth = await requireAuth();
  if (!auth) return;
  const { profile } = auth;

  const params = new URLSearchParams(window.location.search);
  const isTestVideo = params.get('test') === '1';
  const lectureId = params.get('id');
  if (!lectureId && !isTestVideo) {
    window.location.href = 'dashboard.html';
    return;
  }

  renderShell({ profile, activeNav: 'lecture', subjects: [], unreadCount: 0 });

  try {
    const data = await fetchStudyData(profile.id);
    const { subjects, modules, lectures, watchedSet, announcements } = data;
    const unreadCount = getUnreadCount(announcements, profile.id);

    const lecture = isTestVideo
      ? {
          id: 'test-video-387491',
          module_id: 'test-module',
          title: 'Test Video',
          description: 'Local test video (387491_medium.mp4) for testing custom HTML5 player controls, speeds (0.25x–16x), hover timeline, start timestamp, and keyboard shortcuts.',
          drive_url: '387491_medium.mp4',
          notes_url: ''
        }
      : lectures.find((l) => l.id === lectureId);
    const currentModule = isTestVideo
      ? { id: 'test-module', subject_id: 'test-subject', title: 'Player Test' }
      : (lecture ? modules.find((m) => m.id === lecture.module_id) : null);
    const currentSubject = isTestVideo
      ? { id: 'test-subject', title: 'Home' }
      : (currentModule ? subjects.find((s) => s.id === currentModule.subject_id) : null);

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

    const moduleLectures = isTestVideo ? [lecture] : lectures.filter((l) => l.module_id === currentModule.id);
    const parsedVideo = isTestVideo
      ? { valid: true, kind: 'video', embedUrl: '387491_medium.mp4' }
      : parseVideoUrl(lecture.drive_url);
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
          <a href="${isTestVideo ? 'lecture.html?test=1' : `lecture.html?id=${encodeURIComponent(item.id)}`}" class="lecture-item ${isCurrent ? 'active' : ''}">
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

    async function markCompleted(nextState = true) {
      if (nextState && watchedSet.has(lecture.id)) return;
      if (nextState) watchedSet.add(lecture.id);
      else watchedSet.delete(lecture.id);
      updateWatchButton();
      renderProgressWidgets();
      renderModuleList();

      if (isTestVideo) return;
      try {
        await setLectureWatched(profile.id, lecture.id, nextState);
      } catch (err) {
        if (nextState) watchedSet.delete(lecture.id);
        else watchedSet.add(lecture.id);
        updateWatchButton();
        renderProgressWidgets();
        renderModuleList();
        throw err;
      }
    }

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
          <div id="playerShell" class="player-shell"></div>

          <div class="watch-body">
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

    const shellEl = document.getElementById('playerShell');
    let playerApi = null;

    if (isHtml5Video) {
      const sources = isDriveVideo
        ? [parsedVideo.streamUrl, parsedVideo.fallbackStreamUrl]
        : [resolvedVideoSrc];

      playerApi = mountStudyVideoPlayer({
        shellEl,
        userId: profile.id,
        lecture,
        sources,
        isDrive: isDriveVideo,
        embedUrl: parsedVideo.embedUrl,
        viewUrl: externalOpenUrl,
        prevLecture,
        nextLecture,
        onCompleted: () => {
          markCompleted(true)
            .then(() => toast('Lecture marked as completed!', 'success'))
            .catch(() => {});
        },
        onPlaylistClick: () => {
          document.querySelector('[data-watch-tab="playlist"]')?.click();
          document.getElementById('watchPlaylistPanel')?.scrollIntoView({ behavior: 'smooth' });
        }
      });

      document.getElementById('switchDriveEmbedBtn')?.addEventListener('click', () => {
        playerApi?.switchToFallbackEmbed();
      });
    } else {
      shellEl.innerHTML = `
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
    }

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

    document.getElementById('theaterBtn')?.addEventListener('click', () => {
      document.getElementById('lectureLayout')?.classList.toggle('theater-mode');
    });

    document.getElementById('pillFullscreen')?.addEventListener('click', () => {
      if (playerApi) {
        playerApi.toggleFullscreen();
      } else {
        shellEl.requestFullscreen?.() || shellEl.webkitRequestFullscreen?.();
      }
    });

    document.getElementById('toggleWatchBtn')?.addEventListener('click', async () => {
      const btn = document.getElementById('toggleWatchBtn');
      const nextState = !watchedSet.has(lecture.id);
      btn.disabled = true;
      try {
        await markCompleted(nextState);
        toast(nextState ? 'Marked as watched' : 'Marked as unwatched', 'success');
      } catch (err) {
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
