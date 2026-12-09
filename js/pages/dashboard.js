import { requireAuth } from '../auth.js';
import { fetchStudyData, computeSubjectProgress } from '../data.js';
import { renderShell, escapeHtml, formatDate, getUnreadCount } from '../ui.js';
import { getAllStoredVideoProgress, formatTime } from '../video-player.js';

function pickContinueLecture(userId, subjects, modules, lectures, progressRows, watchedSet) {
  if (!lectures.length) return null;

  const lectureMap = new Map(lectures.map((l) => [l.id, l]));
  const moduleMap = new Map(modules.map((m) => [m.id, m]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  // Check localStorage for the most recently paused in-progress video
  const localProgress = getAllStoredVideoProgress(userId);
  const inProgressEntries = Object.entries(localProgress)
    .filter(([id, item]) => lectureMap.has(id) && item?.currentTime > 4 && !item?.completed && !watchedSet.has(id))
    .sort((a, b) => new Date(b[1].updatedAt || 0).getTime() - new Date(a[1].updatedAt || 0).getTime());

  if (inProgressEntries.length > 0) {
    const [lecId, item] = inProgressEntries[0];
    const lec = lectureMap.get(lecId);
    const mod = moduleMap.get(lec.module_id);
    const sub = mod ? subjectMap.get(mod.subject_id) : null;
    return {
      lecture: lec,
      module: mod,
      subject: sub,
      reason: `Resume at ${formatTime(item.currentTime)}`
    };
  }

  // Find the first unwatched lecture in curriculum order
  for (const subject of subjects) {
    const subMods = modules.filter((m) => m.subject_id === subject.id);
    for (const mod of subMods) {
      const modLecs = lectures.filter((l) => l.module_id === mod.id);
      const nextUnwatched = modLecs.find((l) => !watchedSet.has(l.id));
      if (nextUnwatched) {
        return {
          lecture: nextUnwatched,
          module: mod,
          subject,
          reason: watchedSet.size > 0 ? 'Up next' : 'Start learning'
        };
      }
    }
  }

  // All watched — return the most recently updated lecture
  const sortedProgress = [...progressRows].sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
  const latest = sortedProgress[0] ? lectureMap.get(sortedProgress[0].lecture_id) : lectures[0];
  if (!latest) return null;
  const mod = moduleMap.get(latest.module_id);
  const sub = mod ? subjectMap.get(mod.subject_id) : null;
  return { lecture: latest, module: mod, subject: sub, reason: 'Rewatch' };
}

async function init() {
  const auth = await requireAuth();
  if (!auth) return;
  const { profile } = auth;

  // Render shell immediately with skeleton main content
  renderShell({ profile, activeNav: 'dashboard', subjects: [], unreadCount: 0 });
  const main = document.getElementById('pageContent');

  try {
    const { subjects, modules, lectures, progressRows, watchedSet, announcements } = await fetchStudyData(profile.id);
    const unreadCount = getUnreadCount(announcements, profile.id);

    renderShell({
      profile,
      activeNav: 'dashboard',
      subjects,
      unreadCount
    });

    const content = document.getElementById('pageContent');
    const latestAnnouncement = announcements[0] || null;
    const continueItem = pickContinueLecture(profile.id, subjects, modules, lectures, progressRows, watchedSet);

    const totalLectures = lectures.length;
    const totalWatched = lectures.filter((l) => watchedSet.has(l.id)).length;
    const overallPct = totalLectures ? Math.round((totalWatched / totalLectures) * 100) : 0;
    const testProg = getAllStoredVideoProgress(profile.id)['test-video-387491'];
    const testResumeText = testProg?.currentTime > 2 ? ` · Resume at ${formatTime(testProg.currentTime)}` : '';

    content.innerHTML = `
      <div class="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div>
          <h1 style="margin: 0; font-size: 1.45rem;">Welcome back, ${escapeHtml(profile.name)}</h1>
          <p class="text-sm text-subtle" style="margin: 0.15rem 0 0;">
            ${totalWatched} of ${totalLectures} lectures watched (${overallPct}%)
          </p>
        </div>
        ${profile.role === 'admin' ? `
          <a href="admin.html" class="btn btn-primary btn-sm">+ Manage Content</a>
        ` : ''}
      </div>

      ${latestAnnouncement ? `
        <div class="banner banner-info mb-4">
          <div style="min-width: 0;">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="badge badge-primary">${latestAnnouncement.pinned ? '📌 Pinned' : '📢 Latest Update'}</span>
              <span class="text-xs text-subtle">${formatDate(latestAnnouncement.created_at)}</span>
            </div>
            <div class="font-semibold mt-1">${escapeHtml(latestAnnouncement.title)}</div>
            <p class="text-sm text-muted" style="margin: 0.2rem 0 0;">${escapeHtml(latestAnnouncement.message)}</p>
          </div>
          <a href="announcements.html" class="btn btn-outline btn-sm">All updates</a>
        </div>
      ` : ''}

      ${continueItem ? `
        <section class="card mb-4" style="border-left: 4px solid var(--primary);">
          <div class="flex items-center justify-between flex-wrap gap-3">
            <div style="min-width: 0;">
              <div class="badge badge-primary mb-2">${escapeHtml(continueItem.reason)}</div>
              <h2 style="margin: 0; font-size: 1.12rem;">${escapeHtml(continueItem.lecture.title)}</h2>
              <div class="text-sm text-subtle mt-1">
                ${escapeHtml(continueItem.subject?.title || '')}
                ${continueItem.module ? ` · ${escapeHtml(continueItem.module.title)}` : ''}
              </div>
            </div>
            <a href="lecture.html?id=${encodeURIComponent(continueItem.lecture.id)}" class="btn btn-primary">
              ▶ Continue Watching
            </a>
          </div>
        </section>
      ` : ''}

      <section class="card mb-4" style="border-left: 4px solid var(--primary-2);">
        <div class="flex items-center justify-between flex-wrap gap-3">
          <div style="min-width: 0;">
            <div class="badge badge-primary mb-2">Player Test</div>
            <h2 style="margin: 0; font-size: 1.1rem;">Test Video</h2>
            <div class="text-sm text-subtle mt-1">
              387491_medium.mp4${escapeHtml(testResumeText)}
            </div>
          </div>
          <a href="lecture.html?test=1" class="btn btn-primary">▶ Watch Test Video</a>
        </div>
      </section>

      <section>
        <div class="flex items-center justify-between mb-2">
          <h2 style="margin: 0; font-size: 1.1rem;">Your Subjects</h2>
          <span class="text-xs text-subtle">${subjects.length} subject${subjects.length === 1 ? '' : 's'}</span>
        </div>

        ${subjects.length === 0 ? `
          <div class="empty-state">
            <p class="font-medium" style="margin: 0 0 0.35rem;">No subjects published yet</p>
            <p class="text-sm" style="margin: 0;">
              ${profile.role === 'admin' ? 'Head to the Admin Panel to add your first subject, module, and lecture.' : 'Your admin has not added any subjects yet.'}
            </p>
          </div>
        ` : `
          <div class="grid-cards">
            ${subjects.map((sub) => {
              const prog = computeSubjectProgress(sub.id, modules, lectures, watchedSet);
              return `
                <a href="subject.html?id=${encodeURIComponent(sub.id)}" class="card card-hover flex flex-col justify-between gap-3">
                  <div>
                    <div class="flex items-center justify-between gap-2 mb-2">
                      <span class="badge">${prog.moduleCount} module${prog.moduleCount === 1 ? '' : 's'}</span>
                      <span class="badge ${prog.pct === 100 && prog.total > 0 ? 'badge-success' : 'badge-primary'}">
                        ${prog.pct}%
                      </span>
                    </div>
                    <h3 style="margin: 0; font-size: 1.05rem;">${escapeHtml(sub.title)}</h3>
                    <p class="text-sm text-muted mt-1" style="margin-bottom: 0;">
                      ${escapeHtml(sub.description || 'Explore modules and lectures.')}
                    </p>
                  </div>

                  <div>
                    <div class="progress-track">
                      <div class="progress-fill ${prog.pct === 100 && prog.total > 0 ? 'complete' : ''}" style="width: ${prog.pct}%;"></div>
                    </div>
                    <div class="flex justify-between text-xs text-subtle mt-1">
                      <span>${prog.watched} / ${prog.total} lectures</span>
                      <span>Open →</span>
                    </div>
                  </div>
                </a>
              `;
            }).join('')}
          </div>
        `}
      </section>
    `;
  } catch (err) {
    main.innerHTML = `
      <div class="banner banner-error">
        <div>
          <strong>Could not load dashboard</strong>
          <div class="text-sm mt-1">${escapeHtml(err.message)}</div>
        </div>
        <button class="btn btn-outline btn-sm" onclick="location.reload()">Retry</button>
      </div>
    `;
  }
}

init();
