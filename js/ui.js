import { supabase } from './supabase-client.js';
import { signOut } from './auth.js';
import { initPwa, triggerAppInstall, isStandaloneApp, getApkUrl } from './pwa.js';

const THEME_KEY = 'studyhub_theme';

export function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved || (prefersDark ? 'dark' : 'light');
  document.documentElement.setAttribute('data-theme', theme);
  return theme;
}

export function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme') || 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  localStorage.setItem(THEME_KEY, next);
  updateThemeIcons(next);
  return next;
}

function updateThemeIcons(theme) {
  document.querySelectorAll('[data-theme-icon]').forEach((el) => {
    el.textContent = theme === 'dark' ? '☀️' : '🌙';
  });
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatDate(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
}

export function bindPasswordEyeToggles(root = document) {
  root.querySelectorAll('[data-toggle-password]').forEach((btn) => {
    if (btn.dataset.eyeBound) return;
    btn.dataset.eyeBound = '1';
    btn.addEventListener('click', () => {
      const targetId = btn.dataset.togglePassword;
      const input = document.getElementById(targetId);
      if (!input) return;
      const showing = input.type === 'text';
      input.type = showing ? 'password' : 'text';
      btn.textContent = showing ? '👁' : '🙈';
      btn.setAttribute('aria-label', showing ? 'Show password' : 'Hide password');
      btn.title = showing ? 'Show password' : 'Hide password';
    });
  });
}

export function toast(message, type = 'info') {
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
  setTimeout(() => {
    el.remove();
  }, 3400);
}

// Unread announcements tracking per user in localStorage
function seenKey(userId) {
  return `studyhub_ann_seen_${userId}`;
}

export function getUnreadCount(announcements, userId) {
  if (!announcements?.length || !userId) return 0;
  const lastSeen = localStorage.getItem(seenKey(userId));
  if (!lastSeen) return announcements.length;
  const lastMs = new Date(lastSeen).getTime();
  return announcements.filter((a) => new Date(a.created_at).getTime() > lastMs).length;
}

export function markAnnouncementsSeen(userId) {
  if (!userId) return;
  localStorage.setItem(seenKey(userId), new Date().toISOString());
}

/**
 * Resolves a stored notes_url into an accessible URL.
 * Uploaded PDFs are stored as "storage://<object_path>" in the private "notes" bucket.
 */
export async function resolveNotesUrl(notesUrl, { download = false } = {}) {
  if (!notesUrl) return null;
  if (!notesUrl.startsWith('storage://')) {
    return notesUrl;
  }
  const objectPath = notesUrl.slice('storage://'.length);
  const fileName = objectPath.split('/').pop() || 'notes.pdf';
  const options = download ? { download: fileName } : undefined;
  const { data, error } = await supabase.storage
    .from('notes')
    .createSignedUrl(objectPath, 3600, options);

  if (error) {
    throw new Error(error.message);
  }
  return data.signedUrl;
}

export async function resolveVideoUrl(videoUrl) {
  if (!videoUrl) return null;
  if (!videoUrl.startsWith('storage-video://')) {
    return videoUrl;
  }
  const objectPath = videoUrl.slice('storage-video://'.length);
  const { data, error } = await supabase.storage
    .from('videos')
    .createSignedUrl(objectPath, 14400);

  if (error) {
    throw new Error(error.message);
  }
  return data.signedUrl;
}

/**
 * Renders the shared responsive app shell (Topbar, Collapsible Sidebar, Mobile Bottom Nav)
 * around the provided main HTML container (#pageContent).
 */
export function renderShell({
  profile,
  activeNav = 'dashboard',
  subjects = [],
  unreadCount = 0,
  activeSubjectId = null
}) {
  const theme = initTheme();
  initPwa();
  document.body.classList.toggle('page-lecture', activeNav === 'lecture');
  const appName = window.STUDYHUB_CONFIG?.APP_NAME || 'StudyHub';
  const isAdmin = profile?.role === 'admin';
  const badgeHtml = unreadCount > 0 ? `<span class="unread-dot">${unreadCount > 9 ? '9+' : unreadCount}</span>` : '';
  const showInstallBtn = !isStandaloneApp();
  const installLabel = getApkUrl() ? 'Download APK' : 'Download App';

  const subjectLinks = subjects.map((s) => `
    <a href="subject.html?id=${encodeURIComponent(s.id)}"
       class="nav-link ${activeSubjectId === s.id ? 'active' : ''}">
      <span class="nav-link-inner">
        <span>📘</span>
        <span class="truncate">${escapeHtml(s.title)}</span>
      </span>
    </a>
  `).join('');

  const shell = document.getElementById('appShell');
  shell.innerHTML = `
    <header class="topbar">
      <div class="topbar-left">
        <button id="mobileMenuBtn" class="btn btn-ghost btn-icon" aria-label="Open menu">☰</button>
        <a href="dashboard.html" class="brand">
          <img src="image.png" alt="${escapeHtml(appName)}" class="brand-mark" />
          <span>${escapeHtml(appName)}</span>
        </a>
      </div>
      <div class="topbar-right">
        ${showInstallBtn ? `
          <button id="topbarInstallBtn" class="btn btn-primary btn-sm mobile-only" type="button" title="${installLabel}">
            📲 ${getApkUrl() ? 'APK' : 'App'}
          </button>
        ` : ''}
        <span class="badge ${isAdmin ? 'badge-primary' : ''} desktop-only" title="${escapeHtml(profile.email)}">
          ${escapeHtml(profile.name)} · ${isAdmin ? 'Admin' : 'Student'}
        </span>
        <button id="themeToggleBtn" class="btn btn-ghost btn-icon" title="Toggle dark mode" aria-label="Toggle theme">
          <span data-theme-icon>${theme === 'dark' ? '☀️' : '🌙'}</span>
        </button>
        <button id="logoutBtn" class="btn btn-outline btn-sm desktop-only">Sign out</button>
      </div>
    </header>

    <div class="shell-body">
      <div id="sidebarBackdrop" class="sidebar-backdrop"></div>
      <aside id="appSidebar" class="sidebar" aria-label="Navigation">
        <div class="sidebar-header">
          <span class="font-bold">${escapeHtml(appName)}</span>
          <button id="closeSidebarBtn" class="btn btn-ghost btn-icon" aria-label="Close menu">✕</button>
        </div>

        <nav class="nav-list">
          <a href="dashboard.html" class="nav-link ${activeNav === 'dashboard' ? 'active' : ''}">
            <span class="nav-link-inner"><span>🏠</span><span>Dashboard</span></span>
          </a>
          <a href="announcements.html" class="nav-link ${activeNav === 'announcements' ? 'active' : ''}">
            <span class="nav-link-inner"><span>📢</span><span>Announcements</span></span>
            ${badgeHtml}
          </a>
          ${isAdmin ? `
            <a href="admin.html" class="nav-link ${activeNav === 'admin' ? 'active' : ''}">
              <span class="nav-link-inner"><span>⚙️</span><span>Admin Panel</span></span>
            </a>
          ` : ''}
        </nav>

        ${subjects.length > 0 ? `
          <div class="nav-section-label">Subjects</div>
          <nav class="nav-list">${subjectLinks}</nav>
        ` : ''}

        <div class="sidebar-footer text-xs text-subtle">
          ${showInstallBtn ? `
            <button id="sidebarInstallBtn" type="button" class="btn btn-primary btn-sm mb-2" style="width: 100%;">
              📲 ${installLabel}
            </button>
          ` : ''}
          <div>Signed in as <strong>${escapeHtml(profile.name)}</strong></div>
          <div class="truncate mb-2">${escapeHtml(profile.email)}</div>
          <button id="sidebarLogoutBtn" type="button" class="btn btn-outline btn-sm mobile-only" style="width: 100%;">
            Sign out
          </button>
        </div>
      </aside>

      <main id="pageContent" class="main-content">
        <div class="skeleton" style="height: 120px; margin-bottom: 1rem;"></div>
        <div class="skeleton" style="height: 220px;"></div>
      </main>
    </div>

    ${activeNav === 'lecture' ? '' : `
      <nav class="bottom-nav" aria-label="Mobile navigation">
        <a href="dashboard.html" class="bottom-nav-item ${activeNav === 'dashboard' ? 'active' : ''}">
          <span>🏠</span><span>Home</span>
        </a>
        <a href="announcements.html" class="bottom-nav-item ${activeNav === 'announcements' ? 'active' : ''}">
          <span>📢</span><span>Updates</span>
          ${badgeHtml}
        </a>
        ${isAdmin ? `
          <a href="admin.html" class="bottom-nav-item ${activeNav === 'admin' ? 'active' : ''}">
            <span>⚙️</span><span>Admin</span>
          </a>
        ` : ''}
        <button id="bottomMenuBtn" class="bottom-nav-item" type="button">
          <span>📚</span><span>Subjects</span>
        </button>
      </nav>
    `}
  `;

  const sidebar = document.getElementById('appSidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const openSidebar = () => {
    sidebar.classList.add('open');
    backdrop.classList.add('open');
  };
  const closeSidebar = () => {
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
  };

  document.getElementById('mobileMenuBtn')?.addEventListener('click', openSidebar);
  document.getElementById('bottomMenuBtn')?.addEventListener('click', openSidebar);
  document.getElementById('closeSidebarBtn')?.addEventListener('click', closeSidebar);
  backdrop?.addEventListener('click', closeSidebar);
  document.getElementById('themeToggleBtn')?.addEventListener('click', toggleTheme);
  document.getElementById('logoutBtn')?.addEventListener('click', signOut);
  document.getElementById('sidebarLogoutBtn')?.addEventListener('click', signOut);
  document.getElementById('topbarInstallBtn')?.addEventListener('click', triggerAppInstall);
  document.getElementById('sidebarInstallBtn')?.addEventListener('click', triggerAppInstall);
}
