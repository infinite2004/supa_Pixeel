import { createClient, SupabaseClient } from '@supabase/supabase-js';

const rawUrlInput = (import.meta.env?.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawPublishableKey =
  (import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

/**
 * Normalizes either a base Supabase project URL (https://<ref>.supabase.co)
 * or a Data API REST endpoint URL (https://<ref>.supabase.co/rest/v1/)
 * into the base origin expected by @supabase/supabase-js.
 */
export function normalizeSupabaseUrl(value: string): string {
  try {
    const parsed = new URL(value);
    const local = import.meta.env?.DEV === true && ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if (!(parsed.protocol === 'https:' || (local && parsed.protocol === 'http:')) ||
        (!local && !/^[a-z0-9]+\.supabase\.co$/.test(parsed.hostname)) ||
        parsed.username || parsed.password || parsed.search || parsed.hash ||
        (!local && parsed.port) || !['/', '/rest/v1', '/rest/v1/'].includes(parsed.pathname)) return '';
    return parsed.origin;
  } catch { return ''; }
}
export function isSafeBrowserKey(key: string, origin: string): boolean {
  if (/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)) return true;
  const match = /^[A-Za-z0-9_-]+\.([A-Za-z0-9_-]+)\.[A-Za-z0-9_-]+$/.exec(key);
  if (!match || key.length > 4096) return false;
  try {
    const payload = match[1].replace(/-/g, '+').replace(/_/g, '/');
    const claims = JSON.parse(atob(payload));
    const host = new URL(origin).hostname;
    return claims.role === 'anon' && claims.iss === 'supabase' &&
      (claims.ref === host.split('.')[0] ||
        (import.meta.env?.DEV === true && ['localhost', '127.0.0.1'].includes(host)));
  } catch { return false; }
}
const supabaseBaseUrl = normalizeSupabaseUrl(rawUrlInput);
export const isSupabaseConfigured = Boolean(supabaseBaseUrl) && isSafeBrowserKey(rawPublishableKey, supabaseBaseUrl);

// In-memory auth storage avoids writing raw JWTs into localStorage or sessionStorage
const inMemoryStorageMap = new Map<string, string>();
const memoryAuthStorage = {
  getItem: (key: string): string | null => inMemoryStorageMap.get(key) ?? null,
  setItem: (key: string, value: string): void => {
    inMemoryStorageMap.set(key, value);
  },
  removeItem: (key: string): void => {
    inMemoryStorageMap.delete(key);
  },
};

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(supabaseBaseUrl, rawPublishableKey, {
      auth: {
        storage: memoryAuthStorage,
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
