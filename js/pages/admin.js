import { requireAuth } from '../auth.js';
import { supabase, createSecondaryClient } from '../supabase-client.js';
import { parseVideoUrl } from '../drive.js';
import { renderShell, escapeHtml, formatDate, getUnreadCount, toast, bindPasswordEyeToggles } from '../ui.js';

let state = {
  profile: null,
  subjects: [],
  modules: [],
  lectures: [],
  announcements: [],
  profiles: [],
  allProgress: [],
  activeTab: 'content',
  filterSubjectId: '',
  filterModuleId: '',
  lastModSubjectId: ''
};

function openModal(title, bodyHtml) {
  const root = document.getElementById('modalRoot');
  root.innerHTML = `
    <div id="modalOverlay" class="modal-overlay">
      <div class="card modal-card">
        <div class="flex items-center justify-between mb-3">
          <h3 style="margin: 0; font-size: 1.1rem;">${escapeHtml(title)}</h3>
          <button id="closeModalBtn" type="button" class="btn btn-ghost btn-icon" aria-label="Close">✕</button>
        </div>
        <div id="modalBody">${bodyHtml}</div>
      </div>
    </div>
  `;
  document.getElementById('closeModalBtn')?.addEventListener('click', closeModal);
  document.getElementById('modalOverlay')?.addEventListener('click', (e) => {
    if (e.target.id === 'modalOverlay') closeModal();
  });
}

function closeModal() {
  document.getElementById('modalRoot').innerHTML = '';
}

async function loadAllAdminData() {
  const [subRes, modRes, lecRes, annRes, profRes, progRes] = await Promise.all([
    supabase.from('subjects').select('*').order('order', { ascending: true }).order('created_at', { ascending: true }),
    supabase.from('modules').select('*').order('order', { ascending: true }).order('created_at', { ascending: true }),
    supabase.from('lectures').select('*').order('order', { ascending: true }).order('created_at', { ascending: true }),
    supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }),
    supabase.from('profiles').select('*').order('created_at', { ascending: false }),
    supabase.from('lecture_progress').select('user_id, lecture_id, watched, updated_at')
  ]);

  const err = subRes.error || modRes.error || lecRes.error || annRes.error || profRes.error || progRes.error;
  if (err) throw new Error(err.message);

  state.subjects = subRes.data || [];
  state.modules = modRes.data || [];
  state.lectures = lecRes.data || [];
  state.announcements = annRes.data || [];
  state.profiles = profRes.data || [];
  state.allProgress = progRes.data || [];
}

/**
 * Reorders an item up (-1) or down (+1) within its sibling list and persists normalized order numbers.
 */
async function reorderItems(table, list, index, delta) {
  const target = index + delta;
  if (target < 0 || target >= list.length) return;
  const reordered = [...list];
  const [moved] = reordered.splice(index, 1);
  reordered.splice(target, 0, moved);

  await Promise.all(
    reordered.map((item, idx) =>
      supabase.from(table).update({ order: idx + 1 }).eq('id', item.id)
    )
  );
  await refreshAndRender();
  toast('Order updated', 'success');
}

function renderStats() {
  const pendingCount = state.profiles.filter((p) => p.role === 'pending').length;
  const studentCount = state.profiles.filter((p) => p.role === 'student').length;
  return `
    <div class="stats-row mb-4">
      <div class="card">
        <div class="text-xs text-subtle">Subjects</div>
        <div class="font-bold" style="font-size: 1.35rem;">${state.subjects.length}</div>
      </div>
      <div class="card">
        <div class="text-xs text-subtle">Modules</div>
        <div class="font-bold" style="font-size: 1.35rem;">${state.modules.length}</div>
      </div>
      <div class="card">
        <div class="text-xs text-subtle">Lectures</div>
        <div class="font-bold" style="font-size: 1.35rem;">${state.lectures.length}</div>
      </div>
      <div class="card">
        <div class="text-xs text-subtle">Students</div>
        <div class="font-bold" style="font-size: 1.35rem;">
          ${studentCount} ${pendingCount ? `<span class="badge badge-warning">${pendingCount} pending</span>` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderContentTab() {
  const modList = state.filterSubjectId
    ? state.modules.filter((m) => m.subject_id === state.filterSubjectId)
    : state.modules;

  const lecList = state.lectures.filter((l) => {
    if (state.filterModuleId) return l.module_id === state.filterModuleId;
    if (state.filterSubjectId) {
      const mod = state.modules.find((m) => m.id === l.module_id);
      return mod?.subject_id === state.filterSubjectId;
    }
    return true;
  });

  const subMap = new Map(state.subjects.map((s) => [s.id, s]));
  const modMap = new Map(state.modules.map((m) => [m.id, m]));

  return `
    <div class="flex flex-col gap-4">
      <!-- Add Lecture Card -->
      <section class="card">
        <h2 style="margin: 0 0 0.75rem; font-size: 1.1rem;">Add Lecture</h2>
        ${state.modules.length === 0 ? `
          <p class="text-sm text-subtle" style="margin: 0;">Create a subject and at least one module below before adding lectures.</p>
        ` : `
          <form id="addLectureForm">
            <div class="form-row form-row-3">
              <div class="form-group">
                <label class="form-label" for="lecSubject">Subject</label>
                <select id="lecSubject" class="select" required>
                  <option value="">Select subject...</option>
                  ${state.subjects.map((s) => `<option value="${escapeHtml(s.id)}">${escapeHtml(s.title)}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <div class="flex items-center justify-between">
                  <label class="form-label" for="lecModule">Module</label>
                  <button id="quickAddModBtn" type="button" class="btn btn-ghost btn-sm" style="padding: 0 0.35rem; font-size: 0.75rem;">+ New Module</button>
                </div>
                <select id="lecModule" class="select" required disabled>
                  <option value="">Select subject first</option>
                </select>
              </div>
              <div class="form-group">
                <label class="form-label" for="lecOrder">Order #</label>
                <input id="lecOrder" class="input" type="number" min="1" value="1" required />
              </div>
            </div>

            <div class="form-row form-row-2">
              <div class="form-group">
                <label class="form-label" for="lecTitle">Lecture Title</label>
                <input id="lecTitle" class="input" type="text" required placeholder="e.g. Binary Search Trees" />
              </div>
              <div class="form-group">
                <label class="form-label" for="lecDrive">Video Link (Drive, YouTube, or .mp4)</label>
                <input id="lecDrive" class="input" type="text" placeholder="https://drive.google.com/... or YouTube / .mp4" />
                <div id="drivePreviewHint" class="text-xs text-subtle"></div>
              </div>
            </div>

            <div class="form-group">
              <label class="form-label" for="lecVideoFile">Or Upload Video File (.mp4 / .webm — enables custom YouTube mobile controls)</label>
              <input id="lecVideoFile" class="input" type="file" accept="video/mp4,video/webm,video/*" />
            </div>

            <div class="form-group">
              <label class="form-label" for="lecDesc">Description (optional)</label>
              <textarea id="lecDesc" class="textarea" style="min-height: 64px;" placeholder="Topics covered in this lecture..."></textarea>
            </div>

            <div class="form-row form-row-2">
              <div class="form-group">
                <label class="form-label" for="lecNotesFile">Upload PDF Notes (optional)</label>
                <input id="lecNotesFile" class="input" type="file" accept="application/pdf,.pdf" />
              </div>
              <div class="form-group">
                <label class="form-label" for="lecNotesUrl">Or Notes Link (optional)</label>
                <input id="lecNotesUrl" class="input" type="url" placeholder="https://..." />
              </div>
            </div>

            <button id="addLecBtn" type="submit" class="btn btn-primary">Save Lecture</button>
          </form>
        `}
      </section>

      <!-- Subjects + Modules creation -->
      <div class="form-row form-row-2">
        <section class="card">
          <h2 style="margin: 0 0 0.75rem; font-size: 1.05rem;">Subjects</h2>
          <form id="addSubjectForm" class="mb-3">
            <div class="form-row form-row-2">
              <div class="form-group">
                <label class="form-label" for="subTitle">Subject Title</label>
                <input id="subTitle" class="input" type="text" required placeholder="e.g. Data Structures" />
              </div>
              <div class="form-group">
                <label class="form-label" for="subOrder">Order #</label>
                <input id="subOrder" class="input" type="number" min="1" value="${state.subjects.length + 1}" required />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label" for="subDesc">Description (optional)</label>
              <input id="subDesc" class="input" type="text" placeholder="Short overview" />
            </div>
            <button type="submit" class="btn btn-primary btn-sm">+ Add Subject</button>
          </form>

          <div class="flex flex-col gap-2">
            ${state.subjects.length === 0 ? '<p class="text-sm text-subtle">No subjects yet.</p>' : state.subjects.map((s, idx) => `
              <div class="flex items-center justify-between gap-2 admin-row-item" style="padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm);">
                <div style="min-width: 0;">
                  <div class="font-medium truncate">${s.order}. ${escapeHtml(s.title)}</div>
                </div>
                <div class="flex items-center gap-1 admin-row-actions">
                  <button type="button" class="btn btn-ghost btn-sm" data-reorder-sub="${idx}" data-dir="-1" ${idx === 0 ? 'disabled' : ''}>↑</button>
                  <button type="button" class="btn btn-ghost btn-sm" data-reorder-sub="${idx}" data-dir="1" ${idx === state.subjects.length - 1 ? 'disabled' : ''}>↓</button>
                  <button type="button" class="btn btn-outline btn-sm" data-edit-sub="${s.id}">Edit</button>
                  <button type="button" class="btn btn-danger btn-sm" data-del-sub="${s.id}">Delete</button>
                </div>
              </div>
            `).join('')}
          </div>
        </section>

        <section class="card">
          <h2 style="margin: 0 0 0.75rem; font-size: 1.05rem;">Modules</h2>
          ${state.subjects.length === 0 ? '<p class="text-sm text-subtle">Create a subject first.</p>' : `
            <form id="addModuleForm" class="mb-3">
              <div class="form-row form-row-2">
                <div class="form-group">
                  <label class="form-label" for="modSubject">Subject</label>
                  <select id="modSubject" class="select" required>
                    ${state.subjects.map((s) => `<option value="${escapeHtml(s.id)}" ${state.lastModSubjectId === s.id ? 'selected' : ''}>${escapeHtml(s.title)}</option>`).join('')}
                  </select>
                </div>
                <div class="form-group">
                  <label class="form-label" for="modOrder">Order #</label>
                  <input id="modOrder" class="input" type="number" min="1" value="${state.modules.filter((m) => m.subject_id === (state.lastModSubjectId || state.subjects[0]?.id)).length + 1}" required />
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="modTitle">Module Title</label>
                <input id="modTitle" class="input" type="text" required placeholder="e.g. Week 1: Arrays" />
              </div>
              <button type="submit" class="btn btn-primary btn-sm">+ Add Module</button>
            </form>
          `}

          <div class="form-group">
            <select id="filterSubjectSelect" class="select">
              <option value="">All subjects</option>
              ${state.subjects.map((s) => `<option value="${escapeHtml(s.id)}" ${state.filterSubjectId === s.id ? 'selected' : ''}>${escapeHtml(s.title)}</option>`).join('')}
            </select>
          </div>

          <div class="flex flex-col gap-2">
            ${modList.length === 0 ? '<p class="text-sm text-subtle">No modules match filter.</p>' : modList.map((m) => {
              const siblings = state.modules.filter((x) => x.subject_id === m.subject_id);
              const sibIdx = siblings.findIndex((x) => x.id === m.id);
              return `
                <div class="flex items-center justify-between gap-2 admin-row-item" style="padding: 0.55rem; border: 1px solid var(--border); border-radius: var(--radius-sm);">
                  <div style="min-width: 0;">
                    <div class="font-medium truncate">${m.order}. ${escapeHtml(m.title)}</div>
                    <div class="text-xs text-subtle truncate">${escapeHtml(subMap.get(m.subject_id)?.title || '')}</div>
                  </div>
                  <div class="flex items-center gap-1 admin-row-actions">
                    <button type="button" class="btn btn-ghost btn-sm" data-reorder-mod="${m.id}" data-dir="-1" ${sibIdx === 0 ? 'disabled' : ''}>↑</button>
                    <button type="button" class="btn btn-ghost btn-sm" data-reorder-mod="${m.id}" data-dir="1" ${sibIdx === siblings.length - 1 ? 'disabled' : ''}>↓</button>
                    <button type="button" class="btn btn-outline btn-sm" data-edit-mod="${m.id}">Edit</button>
                    <button type="button" class="btn btn-danger btn-sm" data-del-mod="${m.id}">Delete</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>

      <!-- Lectures Table -->
      <section class="card">
        <div class="flex items-center justify-between flex-wrap gap-2 mb-3">
          <h2 style="margin: 0; font-size: 1.05rem;">Lectures (${lecList.length})</h2>
          <select id="filterModuleSelect" class="select" style="width: auto; min-width: 200px;">
            <option value="">All modules</option>
            ${modList.map((m) => `
              <option value="${escapeHtml(m.id)}" ${state.filterModuleId === m.id ? 'selected' : ''}>
                ${escapeHtml(subMap.get(m.subject_id)?.title || '')} → ${escapeHtml(m.title)}
              </option>
            `).join('')}
          </select>
        </div>

        ${lecList.length === 0 ? '<p class="text-sm text-subtle">No lectures found.</p>' : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Lecture</th>
                  <th>Module</th>
                  <th>Notes</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${lecList.map((l) => {
                  const mod = modMap.get(l.module_id);
                  const sub = mod ? subMap.get(mod.subject_id) : null;
                  const siblings = state.lectures.filter((x) => x.module_id === l.module_id);
                  const sibIdx = siblings.findIndex((x) => x.id === l.id);
                  return `
                    <tr>
                      <td>${l.order}</td>
                      <td>
                        <a href="lecture.html?id=${encodeURIComponent(l.id)}" class="font-medium" style="color: var(--primary);">
                          ${escapeHtml(l.title)}
                        </a>
                      </td>
                      <td class="text-xs text-subtle">${escapeHtml(sub?.title || '')} / ${escapeHtml(mod?.title || '')}</td>
                      <td>${l.notes_url ? '<span class="badge badge-success">Attached</span>' : '<span class="text-xs text-subtle">—</span>'}</td>
                      <td>
                        <div class="flex items-center gap-1">
                          <button type="button" class="btn btn-ghost btn-sm" data-reorder-lec="${l.id}" data-dir="-1" ${sibIdx === 0 ? 'disabled' : ''}>↑</button>
                          <button type="button" class="btn btn-ghost btn-sm" data-reorder-lec="${l.id}" data-dir="1" ${sibIdx === siblings.length - 1 ? 'disabled' : ''}>↓</button>
                          <button type="button" class="btn btn-outline btn-sm" data-edit-lec="${l.id}">Edit</button>
                          <button type="button" class="btn btn-danger btn-sm" data-del-lec="${l.id}">Delete</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      </section>
    </div>
  `;
}

function renderAnnouncementsTab() {
  return `
    <div class="flex flex-col gap-4">
      <section class="card">
        <h2 style="margin: 0 0 0.75rem; font-size: 1.1rem;">Post Announcement</h2>
        <form id="addAnnouncementForm">
          <div class="form-row form-row-2">
            <div class="form-group">
              <label class="form-label" for="annTitle">Title</label>
              <input id="annTitle" class="input" type="text" required placeholder="e.g. Midterm Revision Session" />
            </div>
            <div class="form-group">
              <label class="form-label" for="annAttachment">Attachment Link (optional)</label>
              <input id="annAttachment" class="input" type="url" placeholder="https://..." />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label" for="annMessage">Message</label>
            <textarea id="annMessage" class="textarea" required placeholder="Write your update for students..."></textarea>
          </div>
          <div class="flex items-center justify-between flex-wrap gap-3">
            <label class="checkbox-row">
              <input id="annPinned" type="checkbox" />
              <span>Pin to top</span>
            </label>
            <button type="submit" class="btn btn-primary">Publish Announcement</button>
          </div>
        </form>
      </section>

      <section class="card">
        <h2 style="margin: 0 0 0.75rem; font-size: 1.05rem;">Published Announcements (${state.announcements.length})</h2>
        ${state.announcements.length === 0 ? '<p class="text-sm text-subtle">No announcements published.</p>' : `
          <div class="flex flex-col gap-2">
            ${state.announcements.map((a) => `
              <div class="flex items-start justify-between flex-wrap gap-3" style="padding: 0.75rem; border: 1px solid var(--border); border-radius: var(--radius-sm);">
                <div style="min-width: 0; flex: 1;">
                  <div class="flex items-center gap-2 flex-wrap">
                    ${a.pinned ? '<span class="badge badge-primary">📌 Pinned</span>' : ''}
                    <strong>${escapeHtml(a.title)}</strong>
                    <span class="text-xs text-subtle">${formatDate(a.created_at)}</span>
                  </div>
                  <p class="text-sm text-muted mt-1" style="margin-bottom: 0; white-space: pre-line;">${escapeHtml(a.message)}</p>
                  ${a.attachment_url ? `<div class="text-xs mt-1"><a href="${escapeHtml(a.attachment_url)}" target="_blank" rel="noopener noreferrer" style="color: var(--primary);">📎 ${escapeHtml(a.attachment_url)}</a></div>` : ''}
                </div>
                <div class="flex items-center gap-1">
                  <button type="button" class="btn btn-outline btn-sm" data-toggle-pin="${a.id}">${a.pinned ? 'Unpin' : 'Pin'}</button>
                  <button type="button" class="btn btn-danger btn-sm" data-del-ann="${a.id}">Delete</button>
                </div>
              </div>
            `).join('')}
          </div>
        `}
      </section>
    </div>
  `;
}

function renderStudentsTab() {
  const pending = state.profiles.filter((p) => p.role === 'pending');
  const members = state.profiles.filter((p) => p.role !== 'pending');
  const totalLectures = state.lectures.length;

  const watchedByUser = new Map();
  for (const row of state.allProgress) {
    if (!row.watched) continue;
    if (!watchedByUser.has(row.user_id)) watchedByUser.set(row.user_id, new Set());
    watchedByUser.get(row.user_id).add(row.lecture_id);
  }

  return `
    <div class="flex flex-col gap-4">
      ${pending.length > 0 ? `
        <section class="card" style="border-left: 4px solid var(--warning);">
          <h2 style="margin: 0 0 0.75rem; font-size: 1.05rem;">Pending Approvals (${pending.length})</h2>
          <div class="flex flex-col gap-2">
            ${pending.map((u) => `
              <div class="flex items-center justify-between flex-wrap gap-2" style="padding: 0.6rem; border: 1px solid var(--border); border-radius: var(--radius-sm);">
                <div>
                  <div class="font-medium">${escapeHtml(u.name)}</div>
                  <div class="text-xs text-subtle">${escapeHtml(u.email)} · Requested ${formatDate(u.created_at)}</div>
                </div>
                <div class="flex gap-2">
                  <button type="button" class="btn btn-success btn-sm" data-approve-user="${u.id}">Approve</button>
                  <button type="button" class="btn btn-danger btn-sm" data-remove-user="${u.id}">Reject</button>
                </div>
              </div>
            `).join('')}
          </div>
        </section>
      ` : ''}

      <section class="card">
        <h2 style="margin: 0 0 0.75rem; font-size: 1.05rem;">Add Student Directly</h2>
        <form id="createStudentForm">
          <div class="form-row form-row-3">
            <div class="form-group">
              <label class="form-label" for="stuName">Name</label>
              <input id="stuName" class="input" type="text" required placeholder="Student Name" />
            </div>
            <div class="form-group">
              <label class="form-label" for="stuEmail">Email</label>
              <input id="stuEmail" class="input" type="email" required placeholder="student@example.com" />
            </div>
            <div class="form-group">
              <label class="form-label" for="stuPass">Temporary Password</label>
              <div class="password-wrap">
                <input id="stuPass" class="input" type="password" required minlength="6" placeholder="Min 6 chars" />
                <button type="button" class="password-eye-btn" data-toggle-password="stuPass" aria-label="Show password" title="Show password">👁</button>
              </div>
            </div>
          </div>
          <button id="createStudentBtn" type="submit" class="btn btn-primary btn-sm">+ Create Student Account</button>
          <p class="text-xs text-subtle mt-2" style="margin-bottom: 0;">
            Note: Disable "Confirm email" in Supabase Auth Settings if you want newly created students to sign in immediately without email verification.
          </p>
        </form>
      </section>

      <section class="card">
        <h2 style="margin: 0 0 0.75rem; font-size: 1.05rem;">Approved Members & Progress (${members.length})</h2>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Watched</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${members.map((u) => {
                const count = watchedByUser.get(u.id)?.size || 0;
                const pct = totalLectures ? Math.round((count / totalLectures) * 100) : 0;
                const isSelf = u.id === state.profile.id;
                return `
                  <tr>
                    <td class="font-medium">${escapeHtml(u.name)}</td>
                    <td class="text-xs text-subtle">${escapeHtml(u.email)}</td>
                    <td><span class="badge ${u.role === 'admin' ? 'badge-primary' : ''}">${escapeHtml(u.role)}</span></td>
                    <td>
                      <div class="flex items-center gap-2">
                        <div class="progress-track" style="width: 90px;">
                          <div class="progress-fill ${pct === 100 && totalLectures > 0 ? 'complete' : ''}" style="width: ${pct}%;"></div>
                        </div>
                        <span class="text-xs">${count}/${totalLectures} (${pct}%)</span>
                      </div>
                    </td>
                    <td>
                      <div class="flex gap-1">
                        <button type="button" class="btn btn-outline btn-sm" data-view-progress="${u.id}">Details</button>
                        ${!isSelf ? `<button type="button" class="btn btn-danger btn-sm" data-remove-user="${u.id}">Remove</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

function renderAdminPage() {
  const unreadCount = getUnreadCount(state.announcements, state.profile.id);
  renderShell({
    profile: state.profile,
    activeNav: 'admin',
    subjects: state.subjects,
    unreadCount
  });

  const content = document.getElementById('pageContent');
  content.innerHTML = `
    <div class="flex items-center justify-between flex-wrap gap-3 mb-4">
      <div>
        <h1 style="margin: 0; font-size: 1.45rem;">Admin Panel</h1>
        <p class="text-sm text-subtle" style="margin: 0.15rem 0 0;">Manage curriculum, announcements, students, and progress.</p>
      </div>
      <a href="dashboard.html" class="btn btn-outline btn-sm">Student View →</a>
    </div>

    ${renderStats()}

    <div class="tabs" role="tablist">
      <button type="button" class="tab-btn ${state.activeTab === 'content' ? 'active' : ''}" data-admin-tab="content">Content</button>
      <button type="button" class="tab-btn ${state.activeTab === 'announcements' ? 'active' : ''}" data-admin-tab="announcements">Announcements</button>
      <button type="button" class="tab-btn ${state.activeTab === 'students' ? 'active' : ''}" data-admin-tab="students">Students & Progress</button>
    </div>

    <div id="adminTabBody">
      ${state.activeTab === 'content' ? renderContentTab() : ''}
      ${state.activeTab === 'announcements' ? renderAnnouncementsTab() : ''}
      ${state.activeTab === 'students' ? renderStudentsTab() : ''}
    </div>
  `;

  bindAdminEvents();
}

async function uploadStorageFile(fileInput, bucket, prefix, moduleId) {
  const file = fileInput?.files?.[0];
  if (!file) return null;
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${moduleId}/${Date.now()}_${safeName}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw new Error(`${bucket} upload failed: ${error.message}`);
  return `${prefix}${path}`;
}

function bindAdminEvents() {
  bindPasswordEyeToggles(document);

  // Tabs
  document.querySelectorAll('[data-admin-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.adminTab;
      window.location.hash = state.activeTab;
      renderAdminPage();
    });
  });

  // Content Tab Events
  const lecSubject = document.getElementById('lecSubject');
  const lecModule = document.getElementById('lecModule');
  const lecOrder = document.getElementById('lecOrder');
  lecSubject?.addEventListener('change', () => {
    const subId = lecSubject.value;
    const mods = state.modules.filter((m) => m.subject_id === subId);
    lecModule.disabled = mods.length === 0;
    lecModule.innerHTML = mods.length
      ? mods.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.title)}</option>`).join('')
      : '<option value="">No modules in this subject</option>';
    if (mods[0]) {
      const existingCount = state.lectures.filter((l) => l.module_id === mods[0].id).length;
      lecOrder.value = existingCount + 1;
    }
  });

  lecModule?.addEventListener('change', () => {
    const existingCount = state.lectures.filter((l) => l.module_id === lecModule.value).length;
    lecOrder.value = existingCount + 1;
  });

  document.getElementById('quickAddModBtn')?.addEventListener('click', async () => {
    const subId = lecSubject?.value;
    if (!subId) return toast('Pick a subject first.', 'info');
    const title = prompt('New module title in this subject:');
    if (!title || !title.trim()) return;
    const nextOrder = state.modules.filter((m) => m.subject_id === subId).length + 1;
    const { data, error } = await supabase
      .from('modules')
      .insert({ subject_id: subId, title: title.trim(), order: nextOrder })
      .select('*')
      .single();
    if (error) return toast(error.message, 'error');
    state.modules.push(data);
    lecSubject.dispatchEvent(new Event('change'));
    lecModule.value = data.id;
    lecModule.dispatchEvent(new Event('change'));
    toast(`Module "${data.title}" added`, 'success');
  });

  const lecDrive = document.getElementById('lecDrive');
  const driveHint = document.getElementById('drivePreviewHint');
  lecDrive?.addEventListener('input', () => {
    const val = lecDrive.value.trim();
    if (!val) {
      driveHint.textContent = '';
      return;
    }
    const res = parseVideoUrl(val);
    if (res.valid) {
      driveHint.style.color = 'var(--success)';
      driveHint.textContent = `Valid (${res.kind}) → ${res.embedUrl}`;
    } else {
      driveHint.style.color = 'var(--danger)';
      driveHint.textContent = res.error;
    }
  });

  document.getElementById('addLectureForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('addLecBtn');
    const videoFileInput = document.getElementById('lecVideoFile');
    const hasVideoFile = Boolean(videoFileInput?.files?.[0]);
    const videoCheck = hasVideoFile ? { valid: true } : parseVideoUrl(lecDrive.value);
    if (!videoCheck.valid) {
      toast(videoCheck.error, 'error');
      return;
    }
    btn.disabled = true;
    btn.textContent = hasVideoFile ? 'Uploading video...' : 'Saving...';

    try {
      const moduleId = lecModule.value;
      const uploadedVideo = await uploadStorageFile(videoFileInput, 'videos', 'storage-video://', moduleId);
      const uploadedNotes = await uploadStorageFile(document.getElementById('lecNotesFile'), 'notes', 'storage://', moduleId);
      const linkUrl = document.getElementById('lecNotesUrl').value.trim();
      const notesUrl = uploadedNotes || linkUrl;

      const { error } = await supabase.from('lectures').insert({
        module_id: moduleId,
        title: document.getElementById('lecTitle').value.trim(),
        description: document.getElementById('lecDesc').value.trim(),
        drive_url: uploadedVideo || videoCheck.embedUrl,
        notes_url: notesUrl,
        order: Number(lecOrder.value) || 1
      });
      if (error) throw error;
      toast('Lecture added', 'success');
      await refreshAndRender();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save Lecture';
    }
  });

  // Add Subject
  document.getElementById('addSubjectForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.from('subjects').insert({
        title: document.getElementById('subTitle').value.trim(),
        description: document.getElementById('subDesc').value.trim(),
        order: Number(document.getElementById('subOrder').value) || 1
      });
      if (error) throw error;
      toast('Subject created', 'success');
      await refreshAndRender();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Add Module
  const modSubjectSel = document.getElementById('modSubject');
  const modOrderInput = document.getElementById('modOrder');
  modSubjectSel?.addEventListener('change', () => {
    state.lastModSubjectId = modSubjectSel.value;
    if (modOrderInput) {
      modOrderInput.value = state.modules.filter((m) => m.subject_id === modSubjectSel.value).length + 1;
    }
  });

  document.getElementById('addModuleForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const subjectId = document.getElementById('modSubject').value;
      state.lastModSubjectId = subjectId;
      const { error } = await supabase.from('modules').insert({
        subject_id: subjectId,
        title: document.getElementById('modTitle').value.trim(),
        order: Number(document.getElementById('modOrder').value) || 1
      });
      if (error) throw error;
      toast('Module created', 'success');
      await refreshAndRender();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  // Filters
  document.getElementById('filterSubjectSelect')?.addEventListener('change', (e) => {
    state.filterSubjectId = e.target.value;
    state.filterModuleId = '';
    renderAdminPage();
  });
  document.getElementById('filterModuleSelect')?.addEventListener('change', (e) => {
    state.filterModuleId = e.target.value;
    renderAdminPage();
  });

  // Reorder Subjects, Modules, Lectures
  document.querySelectorAll('[data-reorder-sub]').forEach((btn) => {
    btn.addEventListener('click', () =>
      reorderItems('subjects', state.subjects, Number(btn.dataset.reorderSub), Number(btn.dataset.dir))
    );
  });

  document.querySelectorAll('[data-reorder-mod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mod = state.modules.find((m) => m.id === btn.dataset.reorderMod);
      const siblings = state.modules.filter((m) => m.subject_id === mod.subject_id);
      const idx = siblings.findIndex((m) => m.id === mod.id);
      reorderItems('modules', siblings, idx, Number(btn.dataset.dir));
    });
  });

  document.querySelectorAll('[data-reorder-lec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lec = state.lectures.find((l) => l.id === btn.dataset.reorderLec);
      const siblings = state.lectures.filter((l) => l.module_id === lec.module_id);
      const idx = siblings.findIndex((l) => l.id === lec.id);
      reorderItems('lectures', siblings, idx, Number(btn.dataset.dir));
    });
  });

  // Edit / Delete Subject
  document.querySelectorAll('[data-edit-sub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sub = state.subjects.find((s) => s.id === btn.dataset.editSub);
      if (!sub) return;
      openModal('Edit Subject', `
        <form id="editSubForm">
          <div class="form-group">
            <label class="form-label">Title</label>
            <input id="editSubTitle" class="input" required value="${escapeHtml(sub.title)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Description</label>
            <input id="editSubDesc" class="input" value="${escapeHtml(sub.description || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Order #</label>
            <input id="editSubOrder" class="input" type="number" min="1" required value="${sub.order}" />
          </div>
          <button type="submit" class="btn btn-primary">Update Subject</button>
        </form>
      `);
      document.getElementById('editSubForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const { error } = await supabase.from('subjects').update({
          title: document.getElementById('editSubTitle').value.trim(),
          description: document.getElementById('editSubDesc').value.trim(),
          order: Number(document.getElementById('editSubOrder').value) || 1
        }).eq('id', sub.id);
        if (error) return toast(error.message, 'error');
        closeModal();
        toast('Subject updated', 'success');
        await refreshAndRender();
      });
    });
  });

  document.querySelectorAll('[data-del-sub]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this subject and all of its modules and lectures?')) return;
      const { error } = await supabase.from('subjects').delete().eq('id', btn.dataset.delSub);
      if (error) return toast(error.message, 'error');
      toast('Subject deleted', 'success');
      await refreshAndRender();
    });
  });

  // Edit / Delete Module
  document.querySelectorAll('[data-edit-mod]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mod = state.modules.find((m) => m.id === btn.dataset.editMod);
      if (!mod) return;
      openModal('Edit Module', `
        <form id="editModForm">
          <div class="form-group">
            <label class="form-label">Title</label>
            <input id="editModTitle" class="input" required value="${escapeHtml(mod.title)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Description</label>
            <input id="editModDesc" class="input" value="${escapeHtml(mod.description || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Order #</label>
            <input id="editModOrder" class="input" type="number" min="1" required value="${mod.order}" />
          </div>
          <button type="submit" class="btn btn-primary">Update Module</button>
        </form>
      `);
      document.getElementById('editModForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const { error } = await supabase.from('modules').update({
          title: document.getElementById('editModTitle').value.trim(),
          description: document.getElementById('editModDesc').value.trim(),
          order: Number(document.getElementById('editModOrder').value) || 1
        }).eq('id', mod.id);
        if (error) return toast(error.message, 'error');
        closeModal();
        toast('Module updated', 'success');
        await refreshAndRender();
      });
    });
  });

  document.querySelectorAll('[data-del-mod]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this module and its lectures?')) return;
      const { error } = await supabase.from('modules').delete().eq('id', btn.dataset.delMod);
      if (error) return toast(error.message, 'error');
      toast('Module deleted', 'success');
      await refreshAndRender();
    });
  });

  // Edit / Delete Lecture
  document.querySelectorAll('[data-edit-lec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const lec = state.lectures.find((l) => l.id === btn.dataset.editLec);
      if (!lec) return;
      const currentMod = state.modules.find((m) => m.id === lec.module_id);
      const currentSubId = currentMod?.subject_id || state.subjects[0]?.id || '';
      const initialMods = state.modules.filter((m) => m.subject_id === currentSubId);

      openModal('Edit Lecture', `
        <form id="editLecForm">
          <div class="form-row form-row-2">
            <div class="form-group">
              <label class="form-label" for="editLecSubject">Subject</label>
              <select id="editLecSubject" class="select" required>
                ${state.subjects.map((s) => `<option value="${escapeHtml(s.id)}" ${s.id === currentSubId ? 'selected' : ''}>${escapeHtml(s.title)}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <div class="flex items-center justify-between">
                <label class="form-label" for="editLecModule">Module</label>
                <button id="editQuickModBtn" type="button" class="btn btn-ghost btn-sm" style="padding: 0 0.35rem; font-size: 0.75rem;">+ New Module</button>
              </div>
              <select id="editLecModule" class="select" required>
                ${initialMods.map((m) => `<option value="${escapeHtml(m.id)}" ${m.id === lec.module_id ? 'selected' : ''}>${escapeHtml(m.title)}</option>`).join('')}
              </select>
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">Title</label>
            <input id="editLecTitle" class="input" required value="${escapeHtml(lec.title)}" />
          </div>
          <div class="form-group">
            <label class="form-label">Video Link (Drive, YouTube, or .mp4)</label>
            <input id="editLecDrive" class="input" type="text" value="${escapeHtml(lec.drive_url)}" />
            <div id="editDriveHint" class="text-xs text-subtle"></div>
          </div>
          <div class="form-group">
            <label class="form-label">Or Replace Video File (.mp4 / .webm)</label>
            <input id="editLecVideoFile" class="input" type="file" accept="video/mp4,video/webm,video/*" />
          </div>
          <div class="form-group">
            <label class="form-label">Description</label>
            <textarea id="editLecDesc" class="textarea">${escapeHtml(lec.description || '')}</textarea>
          </div>
          <div class="form-group">
            <label class="form-label">Replace PDF Notes (optional)</label>
            <input id="editLecFile" class="input" type="file" accept="application/pdf,.pdf" />
          </div>
          <div class="form-group">
            <div class="flex items-center justify-between">
              <label class="form-label" for="editLecNotes">Notes URL</label>
              <button id="clearEditNotesBtn" type="button" class="btn btn-ghost btn-sm" style="padding: 0 0.35rem; font-size: 0.75rem;">Clear notes</button>
            </div>
            <input id="editLecNotes" class="input" value="${escapeHtml(lec.notes_url || '')}" />
          </div>
          <div class="form-group">
            <label class="form-label">Order #</label>
            <input id="editLecOrder" class="input" type="number" min="1" required value="${lec.order}" />
          </div>
          <button type="submit" class="btn btn-primary">Update Lecture</button>
        </form>
      `);

      const editSubSel = document.getElementById('editLecSubject');
      const editModSel = document.getElementById('editLecModule');
      editSubSel?.addEventListener('change', () => {
        const mods = state.modules.filter((m) => m.subject_id === editSubSel.value);
        editModSel.innerHTML = mods.length
          ? mods.map((m) => `<option value="${escapeHtml(m.id)}">${escapeHtml(m.title)}</option>`).join('')
          : '<option value="">No modules in this subject</option>';
      });

      document.getElementById('editQuickModBtn')?.addEventListener('click', async () => {
        const subId = editSubSel.value;
        const title = prompt('New module title in this subject:');
        if (!title || !title.trim()) return;
        const nextOrder = state.modules.filter((m) => m.subject_id === subId).length + 1;
        const { data, error } = await supabase
          .from('modules')
          .insert({ subject_id: subId, title: title.trim(), order: nextOrder })
          .select('*')
          .single();
        if (error) return toast(error.message, 'error');
        state.modules.push(data);
        editSubSel.dispatchEvent(new Event('change'));
        editModSel.value = data.id;
        toast(`Module "${data.title}" added`, 'success');
      });

      const editDriveInput = document.getElementById('editLecDrive');
      const editDriveHint = document.getElementById('editDriveHint');
      editDriveInput?.addEventListener('input', () => {
        const res = parseVideoUrl(editDriveInput.value.trim());
        editDriveHint.style.color = res.valid ? 'var(--success)' : 'var(--danger)';
        editDriveHint.textContent = res.valid ? `Valid (${res.kind}) → ${res.embedUrl}` : res.error;
      });

      document.getElementById('clearEditNotesBtn')?.addEventListener('click', () => {
        document.getElementById('editLecNotes').value = '';
        const fileIn = document.getElementById('editLecFile');
        if (fileIn) fileIn.value = '';
      });

      document.getElementById('editLecForm').addEventListener('submit', async (e) => {
        e.preventDefault();
        const targetModuleId = editModSel.value;
        if (!targetModuleId) return toast('Please select or create a module.', 'error');
        const editVidFile = document.getElementById('editLecVideoFile');
        const hasNewVid = Boolean(editVidFile?.files?.[0]);
        const videoCheck = hasNewVid ? { valid: true } : parseVideoUrl(editDriveInput.value);
        if (!videoCheck.valid) return toast(videoCheck.error, 'error');

        try {
          const uploadedVideo = await uploadStorageFile(editVidFile, 'videos', 'storage-video://', targetModuleId);
          const uploadedNotes = await uploadStorageFile(document.getElementById('editLecFile'), 'notes', 'storage://', targetModuleId);
          const notesUrl = uploadedNotes || document.getElementById('editLecNotes').value.trim();

          const { error } = await supabase.from('lectures').update({
            module_id: targetModuleId,
            title: document.getElementById('editLecTitle').value.trim(),
            description: document.getElementById('editLecDesc').value.trim(),
            drive_url: uploadedVideo || videoCheck.embedUrl,
            notes_url: notesUrl,
            order: Number(document.getElementById('editLecOrder').value) || 1
          }).eq('id', lec.id);
          if (error) throw error;
          closeModal();
          toast('Lecture updated', 'success');
          await refreshAndRender();
        } catch (err) {
          toast(err.message, 'error');
        }
      });
    });
  });

  document.querySelectorAll('[data-del-lec]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this lecture?')) return;
      const { error } = await supabase.from('lectures').delete().eq('id', btn.dataset.delLec);
      if (error) return toast(error.message, 'error');
      toast('Lecture deleted', 'success');
      await refreshAndRender();
    });
  });

  // Announcements Tab Events
  document.getElementById('addAnnouncementForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const { error } = await supabase.from('announcements').insert({
        title: document.getElementById('annTitle').value.trim(),
        message: document.getElementById('annMessage').value.trim(),
        attachment_url: document.getElementById('annAttachment').value.trim(),
        pinned: document.getElementById('annPinned').checked,
        created_by: state.profile.id
      });
      if (error) throw error;
      toast('Announcement published', 'success');
      await refreshAndRender();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.querySelectorAll('[data-toggle-pin]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const ann = state.announcements.find((a) => a.id === btn.dataset.togglePin);
      if (!ann) return;
      const { error } = await supabase.from('announcements').update({ pinned: !ann.pinned }).eq('id', ann.id);
      if (error) return toast(error.message, 'error');
      await refreshAndRender();
    });
  });

  document.querySelectorAll('[data-del-ann]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Delete this announcement?')) return;
      const { error } = await supabase.from('announcements').delete().eq('id', btn.dataset.delAnn);
      if (error) return toast(error.message, 'error');
      toast('Announcement deleted', 'success');
      await refreshAndRender();
    });
  });

  // Students Tab Events
  document.querySelectorAll('[data-approve-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const { error } = await supabase.from('profiles').update({ role: 'student' }).eq('id', btn.dataset.approveUser);
      if (error) return toast(error.message, 'error');
      toast('Student approved', 'success');
      await refreshAndRender();
    });
  });

  document.querySelectorAll('[data-remove-user]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Remove this user from the study group?')) return;
      const { error } = await supabase.from('profiles').delete().eq('id', btn.dataset.removeUser);
      if (error) return toast(error.message, 'error');
      toast('User access removed', 'success');
      await refreshAndRender();
    });
  });

  document.getElementById('createStudentForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('createStudentBtn');
    btn.disabled = true;
    btn.textContent = 'Creating...';

    try {
      const name = document.getElementById('stuName').value.trim();
      const email = document.getElementById('stuEmail').value.trim();
      const password = document.getElementById('stuPass').value;

      const secondary = createSecondaryClient();
      const { data, error } = await secondary.auth.signUp({
        email,
        password,
        options: { data: { name } }
      });
      if (error) throw error;

      if (data.user?.id) {
        const { error: upsertErr } = await supabase
          .from('profiles')
          .upsert({ id: data.user.id, name, email, role: 'student' });
        if (upsertErr) throw upsertErr;
      }

      toast('Student account created and approved', 'success');
      await refreshAndRender();
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = '+ Create Student Account';
    }
  });

  document.querySelectorAll('[data-view-progress]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const user = state.profiles.find((p) => p.id === btn.dataset.viewProgress);
      if (!user) return;
      const watchedIds = new Set(
        state.allProgress.filter((p) => p.user_id === user.id && p.watched).map((p) => p.lecture_id)
      );

      const breakdown = state.subjects.map((sub) => {
        const subMods = state.modules.filter((m) => m.subject_id === sub.id);
        const modIds = new Set(subMods.map((m) => m.id));
        const subLecs = state.lectures.filter((l) => modIds.has(l.module_id));
        const watchedCount = subLecs.filter((l) => watchedIds.has(l.id)).length;
        const pct = subLecs.length ? Math.round((watchedCount / subLecs.length) * 100) : 0;

        return `
          <div class="mb-3" style="padding-bottom: 0.75rem; border-bottom: 1px solid var(--border);">
            <div class="flex justify-between font-medium text-sm mb-1">
              <span>${escapeHtml(sub.title)}</span>
              <span>${watchedCount} / ${subLecs.length} (${pct}%)</span>
            </div>
            <div class="flex flex-col gap-1 mt-2">
              ${subLecs.map((l) => `
                <div class="text-xs flex justify-between">
                  <span>${escapeHtml(l.title)}</span>
                  <span class="${watchedIds.has(l.id) ? 'badge badge-success' : 'text-subtle'}">
                    ${watchedIds.has(l.id) ? 'Watched' : 'Not watched'}
                  </span>
                </div>
              `).join('') || '<span class="text-xs text-subtle">No lectures</span>'}
            </div>
          </div>
        `;
      }).join('');

      openModal(`Progress: ${user.name}`, breakdown || '<p class="text-sm text-subtle">No subjects yet.</p>');
    });
  });
}

async function refreshAndRender() {
  await loadAllAdminData();
  renderAdminPage();
}

async function init() {
  const auth = await requireAuth({ adminOnly: true });
  if (!auth) return;
  state.profile = auth.profile;

  const hash = window.location.hash.replace('#', '');
  if (['content', 'announcements', 'students'].includes(hash)) {
    state.activeTab = hash;
  }

  renderShell({ profile: state.profile, activeNav: 'admin', subjects: [], unreadCount: 0 });
  try {
    await refreshAndRender();
  } catch (err) {
    document.getElementById('pageContent').innerHTML = `
      <div class="banner banner-error">
        <div><strong>Failed to load Admin Panel:</strong> ${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}

init();
