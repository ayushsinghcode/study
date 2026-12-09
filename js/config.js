// Supabase project configuration.
window.STUDYHUB_CONFIG = {
  SUPABASE_URL: 'https://xcxbsprhtykbuldgjwwi.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_8J4EJpZyh-ezHyP8Ku1BOA_DAa5-T74',
  APP_NAME: 'StudyHub',
  // Optional: paste a direct hosted .apk download URL (e.g. from PWABuilder); leave empty to use built-in Android WebAPK/PWA install.
  APK_URL: ''
};

// Capture Android install prompt early before async ES modules load.
window.addEventListener('beforeinstallprompt', function (e) {
  e.preventDefault();
  window.__studyhubDeferredPrompt = e;
});
