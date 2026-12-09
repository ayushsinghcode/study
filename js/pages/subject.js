import { requireAuth } from '../auth.js';
import { fetchStudyData, computeSubjectProgress, computeModuleProgress } from '../data.js';
import { renderShell, escapeHtml, getUnreadCount } from '../ui.js';

async function init() {
  const auth = await requireAuth();
  if (!auth) return;
  const { profile } = auth;

  const subjectId = new URLSearchParams(window.location.search).get('id');
  if (!subjectId) {
    window.location.href = 'dashboard.html';
    return;
  }

  renderShell({ profile, activeNav: 'subject', subjects: [], unreadCount: 0, activeSubjectId: subjectId });

  try {
    const { subjects, modules, lectures, watchedSet, announcements } = await fetchStudyData(profile.id);
    const unreadCount = getUnreadCount(announcements, profile.id);

    renderShell({
      profile,
      activeNav: 'subject',
      subjects,
      unreadCount,
      activeSubjectId: subjectId
    });

    const content = document.getElementById('pageContent');
    const subject = subjects.find((s) => s.id === subjectId);

    if (!subject) {
      content.innerHTML = `
        <div class="empty-state">
          <p class="font-semibold">Subject not found</p>
          <a href="dashboard.html" class="btn btn-primary btn-sm mt-2">Back to Dashboard</a>
        </div>
      `;
      return;
    }

    document.title = `${subject.title} — StudyHub`;
    const subProg = computeSubjectProgress(subject.id, modules, lectures, watchedSet);
    const subModules = modules.filter((m) => m.subject_id === subject.id);

    content.innerHTML = `
      <div class="mb-4">
        <a href="dashboard.html" class="text-sm text-subtle">← Back to Dashboard</a>
        <div class="flex items-center justify-between flex-wrap gap-3 mt-2">
          <div>
            <h1 style="margin: 0; font-size: 1.5rem;">${escapeHtml(subject.title)}</h1>
            ${subject.description ? `<p class="text-sm text-muted mt-1" style="margin-bottom: 0;">${escapeHtml(subject.description)}</p>` : ''}
          </div>
          <span class="badge ${subProg.pct === 100 && subProg.total > 0 ? 'badge-success' : 'badge-primary'}">
            ${subProg.watched} / ${subProg.total} watched (${subProg.pct}%)
          </span>
        </div>
        <div class="progress-track mt-3">
          <div class="progress-fill ${subProg.pct === 100 && subProg.total > 0 ? 'complete' : ''}" style="width: ${subProg.pct}%;"></div>
        </div>
      </div>

      ${subModules.length === 0 ? `
        <div class="empty-state">
          <p class="font-medium">No modules in this subject yet.</p>
        </div>
      ` : `
        <div class="flex flex-col gap-4">
          ${subModules.map((mod, idx) => {
            const modLectures = lectures.filter((l) => l.module_id === mod.id);
            const modProg = computeModuleProgress(mod.id, lectures, watchedSet);
            return `
              <section class="card">
                <div class="flex items-center justify-between flex-wrap gap-2 mb-2">
                  <div>
                    <div class="text-xs text-subtle font-semibold">MODULE ${idx + 1}</div>
                    <h2 style="margin: 0.1rem 0 0; font-size: 1.1rem;">${escapeHtml(mod.title)}</h2>
                    ${mod.description ? `<p class="text-sm text-muted mt-1" style="margin-bottom: 0;">${escapeHtml(mod.description)}</p>` : ''}
                  </div>
                  <span class="badge ${modProg.pct === 100 && modProg.total > 0 ? 'badge-success' : ''}">
                    ${modProg.watched} / ${modProg.total} (${modProg.pct}%)
                  </span>
                </div>

                <div class="progress-track mb-3">
                  <div class="progress-fill ${modProg.pct === 100 && modProg.total > 0 ? 'complete' : ''}" style="width: ${modProg.pct}%;"></div>
                </div>

                ${modLectures.length === 0 ? `
                  <p class="text-sm text-subtle" style="margin: 0;">No lectures in this module yet.</p>
                ` : `
                  <div class="flex flex-col gap-1">
                    ${modLectures.map((lec, lIdx) => {
                      const isWatched = watchedSet.has(lec.id);
                      return `
                        <a href="lecture.html?id=${encodeURIComponent(lec.id)}" class="lecture-item">
                          <div class="flex items-center gap-3" style="min-width: 0;">
                            <span class="badge ${isWatched ? 'badge-success' : ''}">
                              ${isWatched ? '✓' : lIdx + 1}
                            </span>
                            <div style="min-width: 0;">
                              <div class="font-medium truncate">${escapeHtml(lec.title)}</div>
                              ${lec.notes_url ? `<div class="text-xs text-subtle">📄 Includes notes</div>` : ''}
                            </div>
                          </div>
                          <span class="text-xs text-primary font-medium">Watch →</span>
                        </a>
                      `;
                    }).join('')}
                  </div>
                `}
              </section>
            `;
          }).join('')}
        </div>
      `}
    `;
  } catch (err) {
    document.getElementById('pageContent').innerHTML = `
      <div class="banner banner-error">
        <div><strong>Error loading subject:</strong> ${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}

init();
