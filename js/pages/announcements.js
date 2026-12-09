import { requireAuth } from '../auth.js';
import { supabase } from '../supabase-client.js';
import { renderShell, escapeHtml, formatDate, markAnnouncementsSeen } from '../ui.js';

async function init() {
  const auth = await requireAuth();
  if (!auth) return;
  const { profile } = auth;

  renderShell({ profile, activeNav: 'announcements', subjects: [], unreadCount: 0 });

  try {
    const [subjectsRes, annRes] = await Promise.all([
      supabase.from('subjects').select('*').order('order', { ascending: true }),
      supabase.from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false })
    ]);

    const err = subjectsRes.error || annRes.error;
    if (err) throw new Error(err.message);

    // Clear unread badge on visit
    markAnnouncementsSeen(profile.id);

    renderShell({
      profile,
      activeNav: 'announcements',
      subjects: subjectsRes.data || [],
      unreadCount: 0
    });

    const announcements = annRes.data || [];
    const content = document.getElementById('pageContent');

    content.innerHTML = `
      <div class="flex items-center justify-between flex-wrap gap-3 mb-4">
        <div>
          <h1 style="margin: 0; font-size: 1.45rem;">Announcements</h1>
          <p class="text-sm text-subtle" style="margin: 0.15rem 0 0;">Important updates and shared links from your admin.</p>
        </div>
        ${profile.role === 'admin' ? `
          <a href="admin.html#announcements" class="btn btn-primary btn-sm">+ Post Announcement</a>
        ` : ''}
      </div>

      ${announcements.length === 0 ? `
        <div class="empty-state">
          <p class="font-medium">No announcements yet</p>
          <p class="text-sm" style="margin: 0;">Check back later for class schedules and updates.</p>
        </div>
      ` : `
        <div class="flex flex-col gap-3">
          ${announcements.map((a) => `
            <article class="card" style="${a.pinned ? 'border-left: 4px solid var(--primary);' : ''}">
              <div class="flex items-center justify-between flex-wrap gap-2 mb-2">
                <div class="flex items-center gap-2">
                  ${a.pinned ? '<span class="badge badge-primary">📌 Pinned</span>' : ''}
                  <h2 style="margin: 0; font-size: 1.05rem;">${escapeHtml(a.title)}</h2>
                </div>
                <span class="text-xs text-subtle">${formatDate(a.created_at)}</span>
              </div>
              <p class="text-sm text-muted" style="margin: 0; white-space: pre-line;">${escapeHtml(a.message)}</p>
              ${a.attachment_url ? `
                <div class="mt-3">
                  <a href="${escapeHtml(a.attachment_url)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">
                    📎 Open Attachment
                  </a>
                </div>
              ` : ''}
            </article>
          `).join('')}
        </div>
      `}
    `;
  } catch (err) {
    document.getElementById('pageContent').innerHTML = `
      <div class="banner banner-error">
        <div><strong>Error loading announcements:</strong> ${escapeHtml(err.message)}</div>
      </div>
    `;
  }
}

init();
