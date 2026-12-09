import { toast } from './ui.js';

let deferredPrompt = null;
let initialized = false;
const installListeners = new Set();

export function isStandaloneApp() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

export function getApkUrl() {
  return (window.STUDYHUB_CONFIG?.APK_URL || '').trim();
}

export function initPwa() {
  if (initialized) return;
  initialized = true;
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    installListeners.forEach((cb) => cb(true));
  });

  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    installListeners.forEach((cb) => cb(false));
    toast('StudyHub installed on your device!', 'success');
  });
}

export function onInstallAvailabilityChange(cb) {
  installListeners.add(cb);
  cb(Boolean(deferredPrompt));
}

function showManualInstallModal() {
  const existing = document.getElementById('pwaInstallModal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'pwaInstallModal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="card modal-card">
      <div class="flex items-center justify-between mb-3">
        <h3 style="margin: 0; font-size: 1.1rem;">Install StudyHub on Your Phone</h3>
        <button id="closePwaModal" type="button" class="btn btn-ghost btn-icon" aria-label="Close">✕</button>
      </div>
      <p class="text-sm text-muted" style="margin-top: 0;">
        Install StudyHub as a standalone app on your phone — it opens full-screen and connects live to your classes over the internet.
      </p>
      <div class="flex flex-col gap-3 text-sm">
        <div class="card" style="padding: 0.8rem;">
          <strong>Android (Chrome / Edge):</strong>
          <div class="text-muted mt-1">1. Open this site via your live HTTPS link (e.g. Vercel).<br/>2. Tap the browser menu <strong>⋮</strong> → <strong>Install app</strong> (or <strong>Add to Home screen</strong>).</div>
        </div>
        <div class="card" style="padding: 0.8rem;">
          <strong>iPhone / iPad (Safari):</strong>
          <div class="text-muted mt-1">1. Tap the <strong>Share</strong> icon.<br/>2. Scroll down and tap <strong>Add to Home Screen</strong>.</div>
        </div>
      </div>
      <div class="mt-4 flex justify-between items-center gap-2">
        <span class="text-xs text-subtle">Works offline for shell + live Supabase sync.</span>
        <button id="okPwaModal" type="button" class="btn btn-primary btn-sm">Got it</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const close = () => modal.remove();
  modal.querySelector('#closePwaModal')?.addEventListener('click', close);
  modal.querySelector('#okPwaModal')?.addEventListener('click', close);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) close();
  });
}

export async function triggerAppInstall() {
  const apkUrl = getApkUrl();
  if (apkUrl) {
    const a = document.createElement('a');
    a.href = apkUrl;
    a.download = 'StudyHub.apk';
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    toast('Downloading StudyHub APK...', 'info');
    return;
  }

  if (deferredPrompt) {
    deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice?.outcome === 'accepted') {
      deferredPrompt = null;
      installListeners.forEach((cb) => cb(false));
    }
    return;
  }

  showManualInstallModal();
}
