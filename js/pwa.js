import { toast } from './ui.js';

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
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    window.__studyhubDeferredPrompt = e;
    installListeners.forEach((cb) => cb(true));
  });

  window.addEventListener('appinstalled', () => {
    window.__studyhubDeferredPrompt = null;
    installListeners.forEach((cb) => cb(false));
    toast('StudyHub installed on your phone!', 'success');
  });
}

export function onInstallAvailabilityChange(cb) {
  installListeners.add(cb);
  cb(Boolean(window.__studyhubDeferredPrompt));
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
        <div class="flex items-center gap-2">
          <img src="image.png" alt="StudyHub" class="brand-mark" />
          <h3 style="margin: 0; font-size: 1.08rem;">Install StudyHub App</h3>
        </div>
        <button id="closePwaModal" type="button" class="btn btn-ghost btn-icon" aria-label="Close">✕</button>
      </div>
      <p class="text-sm text-muted" style="margin-top: 0;">
        Install StudyHub to your phone's home screen with the app icon — it opens full-screen and connects live to this website.
      </p>
      <div class="flex flex-col gap-3 text-sm">
        <div class="card" style="padding: 0.85rem;">
          <strong>Android (Chrome / Samsung Internet / Edge):</strong>
          <div class="text-muted mt-1">
            1. If you opened this inside WhatsApp/Telegram, tap <strong>⋮ → Open in Chrome</strong>.<br/>
            2. Tap browser menu <strong>⋮</strong> (or <strong>☰</strong>) → <strong>Install app</strong> / <strong>Add to Home screen</strong>.
          </div>
        </div>
        <div class="card" style="padding: 0.85rem;">
          <strong>iPhone / iPad (Safari):</strong>
          <div class="text-muted mt-1">1. Tap the <strong>Share</strong> icon.<br/>2. Tap <strong>Add to Home Screen</strong>.</div>
        </div>
      </div>
      <div class="mt-4 flex justify-between items-center gap-2 flex-wrap">
        <button id="copySiteLinkBtn" type="button" class="btn btn-outline btn-sm">Copy Site Link</button>
        <button id="okPwaModal" type="button" class="btn btn-primary btn-sm">Got it</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);

  const close = () => modal.remove();
  modal.querySelector('#closePwaModal')?.addEventListener('click', close);
  modal.querySelector('#okPwaModal')?.addEventListener('click', close);
  modal.querySelector('#copySiteLinkBtn')?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      toast('Link copied! Paste in Chrome to install.', 'success');
    } catch {
      toast(window.location.origin, 'info');
    }
  });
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

  const promptEvent = window.__studyhubDeferredPrompt;
  if (promptEvent) {
    promptEvent.prompt();
    const choice = await promptEvent.userChoice;
    if (choice?.outcome === 'accepted') {
      window.__studyhubDeferredPrompt = null;
      installListeners.forEach((cb) => cb(false));
    }
    return;
  }

  showManualInstallModal();
}
