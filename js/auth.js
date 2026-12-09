import { supabase, isConfigured } from './supabase-client.js';

const DEVICE_TOKEN_KEY = 'studyhub_device_token';
let heartbeatStarted = false;

export function getDeviceToken() {
  return sessionStorage.getItem(DEVICE_TOKEN_KEY) || '';
}

export function createNewDeviceToken() {
  const token = (crypto?.randomUUID?.() || `${Date.now()}_${Math.random().toString(36).slice(2)}`);
  sessionStorage.setItem(DEVICE_TOKEN_KEY, token);
  return token;
}

export async function claimSingleDeviceSession(token) {
  try {
    const { data, error } = await supabase.rpc('claim_active_session', { p_token: token });
    if (error) {
      // If SQL Section 13 hasn't been executed yet, allow login without crashing
      return { allowed: true };
    }
    return data || { allowed: true };
  } catch {
    return { allowed: true };
  }
}

export async function getSessionAndProfile() {
  if (!isConfigured() || !supabase) {
    return { configured: false, session: null, profile: null };
  }

  const { data: { session }, error: sessionErr } = await supabase.auth.getSession();
  if (sessionErr || !session) {
    return { configured: true, session: null, profile: null };
  }

  const { data: profile, error: profileErr } = await supabase
    .from('profiles')
    .select('id, name, email, role, active_session_token, created_at')
    .eq('id', session.user.id)
    .maybeSingle();

  if (profileErr) {
    // Fallback if active_session_token column has not been added yet
    const { data: fallbackProfile, error: fbErr } = await supabase
      .from('profiles')
      .select('id, name, email, role, created_at')
      .eq('id', session.user.id)
      .maybeSingle();
    if (fbErr) throw new Error(fbErr.message);
    return { configured: true, session, profile: fallbackProfile };
  }

  return { configured: true, session, profile };
}

function startHeartbeat(token, userId, hasTokenCol) {
  if (heartbeatStarted) return;
  heartbeatStarted = true;

  const forceLogout = async () => {
    sessionStorage.removeItem(DEVICE_TOKEN_KEY);
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // Ignore signOut error
    }
    window.location.href = 'index.html?error=device_limit';
  };

  const verifyActiveDevice = async () => {
    try {
      if (hasTokenCol && token) {
        const { data: ok, error } = await supabase.rpc('touch_active_session', { p_token: token });
        if (!error && ok === false) {
          await forceLogout();
          return;
        }
      }
      const { error: userErr } = await supabase.auth.getUser();
      if (userErr && /session|jwt|invalid|not found|sub claim/i.test(userErr.message || '')) {
        await forceLogout();
      }
    } catch {
      // Ignore transient network errors
    }
  };

  setInterval(verifyActiveDevice, 5000);
  window.addEventListener('focus', verifyActiveDevice);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') verifyActiveDevice();
  });

  if (hasTokenCol && userId && token && supabase.channel) {
    supabase
      .channel(`session_guard_${userId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'profiles', filter: `id=eq.${userId}` },
        (payload) => {
          const nextToken = payload?.new?.active_session_token;
          if (nextToken && nextToken !== token) {
            forceLogout();
          }
        }
      )
      .subscribe();
  }
}

/**
 * Protects authenticated pages. Enforces approved role and single-device session.
 */
export async function requireAuth({ adminOnly = false } = {}) {
  try {
    const { configured, session, profile } = await getSessionAndProfile();

    if (!configured) {
      window.location.href = 'index.html?error=unconfigured';
      return null;
    }

    if (!session) {
      window.location.href = 'index.html';
      return null;
    }

    if (!profile || profile.role === 'pending') {
      window.location.href = 'index.html?status=pending';
      return null;
    }

    if (adminOnly && profile.role !== 'admin') {
      window.location.href = 'dashboard.html';
      return null;
    }

    // Single-device enforcement
    const localToken = getDeviceToken();
    const hasTokenCol = 'active_session_token' in profile;
    if (hasTokenCol) {
      if (!localToken || (profile.active_session_token && profile.active_session_token !== localToken)) {
        sessionStorage.removeItem(DEVICE_TOKEN_KEY);
        await supabase.auth.signOut({ scope: 'local' });
        window.location.href = 'index.html?error=device_limit';
        return null;
      }
      try {
        await supabase.rpc('touch_active_session', { p_token: localToken });
      } catch {
        // Ignore if RPC not installed
      }
    }
    startHeartbeat(localToken, profile.id, hasTokenCol);

    return { session, profile };
  } catch (err) {
    const shell = document.getElementById('appShell');
    if (shell) {
      const msg = String(err?.message || err || 'Authentication check failed');
      shell.innerHTML = `
        <div class="auth-page">
          <div class="card auth-card">
            <h2 style="margin: 0 0 0.5rem;">Could not load session</h2>
            <p class="text-sm text-muted" style="margin: 0 0 1rem;">${msg.replace(/[<>&]/g, '')}</p>
            <div class="flex gap-2">
              <button type="button" class="btn btn-primary btn-sm" onclick="location.reload()">Retry</button>
              <a href="index.html" class="btn btn-outline btn-sm">Back to Sign In</a>
            </div>
          </div>
        </div>
      `;
    }
    return null;
  }
}

export async function signOut() {
  const token = getDeviceToken();
  if (supabase) {
    try {
      await supabase.rpc('release_active_session', { p_token: token || null });
    } catch {
      // Ignore if RPC not installed
    }
    await supabase.auth.signOut({ scope: 'local' });
  }
  sessionStorage.removeItem(DEVICE_TOKEN_KEY);
  window.location.href = 'index.html';
}
