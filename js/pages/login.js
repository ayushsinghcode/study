import { supabase, isConfigured } from '../supabase-client.js';
import { getSessionAndProfile, signOut, createNewDeviceToken, claimSingleDeviceSession } from '../auth.js';
import { initTheme, toggleTheme, bindPasswordEyeToggles } from '../ui.js';
import { initPwa, triggerAppInstall, isStandaloneApp, getApkUrl } from '../pwa.js';

const RATE_LIMIT_KEY = 'studyhub_login_failures';
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 60 * 60 * 1000; // 1 hour

const theme = initTheme();
const icon = document.querySelector('#authThemeBtn [data-theme-icon]');
if (icon) icon.textContent = theme === 'dark' ? '☀️' : '🌙';
document.getElementById('authThemeBtn')?.addEventListener('click', toggleTheme);
bindPasswordEyeToggles(document);

const brandNameEl = document.getElementById('brandName');
if (brandNameEl && window.STUDYHUB_CONFIG?.APP_NAME) {
  brandNameEl.textContent = window.STUDYHUB_CONFIG.APP_NAME;
}

const configWarning = document.getElementById('configWarning');
const pendingBox = document.getElementById('pendingBox');
const authForms = document.getElementById('authForms');
const authError = document.getElementById('authError');
const authSuccess = document.getElementById('authSuccess');

function showError(msg) {
  authError.textContent = msg;
  authError.classList.remove('hidden');
  authSuccess.classList.add('hidden');
}

function showSuccess(msg) {
  authSuccess.textContent = msg;
  authSuccess.classList.remove('hidden');
  authError.classList.add('hidden');
}

function clearAlerts() {
  authError.classList.add('hidden');
  authSuccess.classList.add('hidden');
}

// --- Math CAPTCHA ---
function createMathChallenge(questionEl, inputEl) {
  const isAdd = Math.random() < 0.6;
  const a = isAdd ? Math.floor(Math.random() * 14) + 2 : Math.floor(Math.random() * 11) + 8;
  const b = isAdd ? Math.floor(Math.random() * 9) + 1 : Math.floor(Math.random() * 7) + 1;
  const answer = isAdd ? a + b : a - b;
  if (questionEl) questionEl.textContent = `${a} ${isAdd ? '+' : '−'} ${b} = ?`;
  if (inputEl) inputEl.value = '';
  return answer;
}

const signinCaptchaQ = document.getElementById('signinCaptchaQ');
const signinCaptchaInput = document.getElementById('signinCaptchaInput');
const signupCaptchaQ = document.getElementById('signupCaptchaQ');
const signupCaptchaInput = document.getElementById('signupCaptchaInput');

let signinExpected = createMathChallenge(signinCaptchaQ, signinCaptchaInput);
let signupExpected = createMathChallenge(signupCaptchaQ, signupCaptchaInput);

document.getElementById('signinCaptchaRefresh')?.addEventListener('click', () => {
  signinExpected = createMathChallenge(signinCaptchaQ, signinCaptchaInput);
});
document.getElementById('signupCaptchaRefresh')?.addEventListener('click', () => {
  signupExpected = createMathChallenge(signupCaptchaQ, signupCaptchaInput);
});

// --- Rate Limit (Server IP RPC + Local Browser Fallback: 5 failures / 1 hour) ---
function getLocalFailures() {
  try {
    const raw = JSON.parse(localStorage.getItem(RATE_LIMIT_KEY) || '[]');
    const cutoff = Date.now() - WINDOW_MS;
    const active = Array.isArray(raw) ? raw.filter((ts) => Number(ts) > cutoff) : [];
    localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(active));
    return active;
  } catch {
    return [];
  }
}

function addLocalFailure() {
  const active = getLocalFailures();
  active.push(Date.now());
  localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify(active));
  return active;
}

function clearLocalFailures() {
  localStorage.removeItem(RATE_LIMIT_KEY);
}

function formatRetryMinutes(seconds) {
  const mins = Math.max(1, Math.ceil(seconds / 60));
  return `${mins} minute${mins === 1 ? '' : 's'}`;
}

async function checkRateLimit() {
  const local = getLocalFailures();
  if (local.length >= MAX_ATTEMPTS) {
    const retrySecs = Math.ceil((local[0] + WINDOW_MS - Date.now()) / 1000);
    return { allowed: false, attempts: local.length, retry_after_seconds: retrySecs };
  }

  try {
    const { data, error } = await supabase.rpc('check_login_rate_limit');
    if (!error && data && typeof data.allowed === 'boolean') {
      return data;
    }
  } catch {
    // RPC optional if SQL Section 12 hasn't been run yet; local fallback still applies
  }
  return { allowed: true, attempts: local.length, retry_after_seconds: 0 };
}

async function recordFailure(email) {
  const local = addLocalFailure();
  try {
    const { data, error } = await supabase.rpc('record_login_failure', { p_email: email });
    if (!error && data && typeof data.attempts === 'number') {
      return data;
    }
  } catch {
    // Fallback to local count
  }
  const retrySecs = local.length >= MAX_ATTEMPTS
    ? Math.ceil((local[0] + WINDOW_MS - Date.now()) / 1000)
    : 0;
  return {
    allowed: local.length < MAX_ATTEMPTS,
    attempts: local.length,
    retry_after_seconds: retrySecs
  };
}

async function clearFailures() {
  clearLocalFailures();
  try {
    await supabase.rpc('clear_login_failures');
  } catch {
    // Ignore if RPC not yet installed
  }
}

// Tab switching
const tabBtns = document.querySelectorAll('[data-auth-tab]');
const signinForm = document.getElementById('signinForm');
const signupForm = document.getElementById('signupForm');

tabBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    clearAlerts();
    const tab = btn.dataset.authTab;
    tabBtns.forEach((b) => b.classList.toggle('active', b === btn));
    signinForm.classList.toggle('hidden', tab !== 'signin');
    signupForm.classList.toggle('hidden', tab !== 'signup');
  });
});

async function checkInitialState() {
  if (!isConfigured()) {
    configWarning.classList.remove('hidden');
    return;
  }

  const params = new URLSearchParams(window.location.search);
  if (params.get('error') === 'device_limit') {
    showError('You were signed out because your account was logged in on another device.');
  }

  try {
    const { session, profile } = await getSessionAndProfile();
    if (session && (!profile || profile.role === 'pending')) {
      authForms.classList.add('hidden');
      pendingBox.classList.remove('hidden');
    }
  } catch (err) {
    showError(err.message);
  }
}

document.getElementById('refreshStatusBtn')?.addEventListener('click', () => {
  window.location.reload();
});
document.getElementById('pendingSignOutBtn')?.addEventListener('click', signOut);

signinForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlerts();
  if (!isConfigured() || !supabase) {
    return showError('Configure js/config.js before signing in.');
  }

  const userAns = Number(signinCaptchaInput.value);
  if (Number.isNaN(userAns) || userAns !== signinExpected) {
    signinExpected = createMathChallenge(signinCaptchaQ, signinCaptchaInput);
    return showError('Incorrect math answer. Please solve the new challenge.');
  }

  const btn = document.getElementById('signinSubmit');
  btn.disabled = true;
  btn.textContent = 'Signing in...';

  try {
    const limit = await checkRateLimit();
    if (!limit.allowed) {
      signinExpected = createMathChallenge(signinCaptchaQ, signinCaptchaInput);
      throw new Error(`Too many wrong password attempts from your IP. Try again in ${formatRetryMinutes(limit.retry_after_seconds)}.`);
    }

    const email = document.getElementById('signinEmail').value.trim();
    const password = document.getElementById('signinPassword').value;
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      const updatedLimit = await recordFailure(email);
      signinExpected = createMathChallenge(signinCaptchaQ, signinCaptchaInput);
      if (!updatedLimit.allowed) {
        throw new Error(`Too many wrong password attempts (5/5). Locked for ${formatRetryMinutes(updatedLimit.retry_after_seconds)}.`);
      }
      const left = Math.max(0, MAX_ATTEMPTS - updatedLimit.attempts);
      throw new Error(`${error.message} (${left} attempt${left === 1 ? '' : 's'} left before 1-hour lockout)`);
    }

    await clearFailures();

    const { profile } = await getSessionAndProfile();
    if (!profile || profile.role === 'pending') {
      authForms.classList.add('hidden');
      pendingBox.classList.remove('hidden');
      return;
    }

    const deviceToken = createNewDeviceToken();
    try {
      await supabase.auth.signOut({ scope: 'others' });
    } catch {
      // Ignore if server scope logout is unavailable
    }
    await claimSingleDeviceSession(deviceToken);

    window.location.href = 'dashboard.html';
  } catch (err) {
    showError(err.message || 'Sign in failed.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign In';
  }
});

signupForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearAlerts();
  if (!isConfigured() || !supabase) {
    return showError('Configure js/config.js before signing up.');
  }

  const userAns = Number(signupCaptchaInput.value);
  if (Number.isNaN(userAns) || userAns !== signupExpected) {
    signupExpected = createMathChallenge(signupCaptchaQ, signupCaptchaInput);
    return showError('Incorrect math answer. Please solve the new challenge.');
  }

  const btn = document.getElementById('signupSubmit');
  btn.disabled = true;
  btn.textContent = 'Submitting...';

  try {
    const name = document.getElementById('signupName').value.trim();
    const email = document.getElementById('signupEmail').value.trim();
    const password = document.getElementById('signupPassword').value;

    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { name } }
    });
    if (error) throw error;

    if (data.session) {
      authForms.classList.add('hidden');
      pendingBox.classList.remove('hidden');
    } else {
      showSuccess('Account created! Confirm your email if required, then wait for admin approval.');
      signupForm.reset();
      signupExpected = createMathChallenge(signupCaptchaQ, signupCaptchaInput);
    }
  } catch (err) {
    signupExpected = createMathChallenge(signupCaptchaQ, signupCaptchaInput);
    showError(err.message || 'Sign up failed.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Request Access';
  }
});

initPwa();
const loginInstallRow = document.getElementById('loginInstallRow');
const loginInstallBtn = document.getElementById('loginInstallBtn');
if (loginInstallRow && loginInstallBtn && !isStandaloneApp()) {
  loginInstallRow.classList.remove('hidden');
  if (getApkUrl()) loginInstallBtn.textContent = '📲 Download Android APK';
  loginInstallBtn.addEventListener('click', triggerAppInstall);
}

checkInitialState();
