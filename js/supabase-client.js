import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

const cfg = window.STUDYHUB_CONFIG || {};
const url = (cfg.SUPABASE_URL || '').trim();
const anonKey = (cfg.SUPABASE_ANON_KEY || '').trim();

export function isConfigured() {
  return (
    Boolean(url && anonKey) &&
    !url.includes('YOUR_PROJECT_REF') &&
    !anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
}

// Use sessionStorage so closing the browser/app clears login (no auto-login on next launch).
export const supabase = isConfigured()
  ? createClient(url, anonKey, {
      auth: {
        storage: window.sessionStorage,
        persistSession: true,
        autoRefreshToken: true
      }
    })
  : null;

/**
 * Non-persisting client used when an admin creates a student account
 * without overwriting the admin's own active browser session.
 */
export function createSecondaryClient() {
  if (!isConfigured()) return null;
  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false
    }
  });
}
