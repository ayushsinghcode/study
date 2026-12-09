import { supabase, isConfigured } from './supabase-client.js';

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
    .select('id, name, email, role, created_at')
    .eq('id', session.user.id)
    .maybeSingle();

  if (profileErr) {
    throw new Error(profileErr.message);
  }

  return { configured: true, session, profile };
}

/**
 * Protects authenticated pages. Multiple devices may sign in with the same account.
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
  if (supabase) {
    await supabase.auth.signOut({ scope: 'local' });
  }
  window.location.href = 'index.html';
}
