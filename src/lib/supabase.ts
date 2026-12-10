import { createClient, SupabaseClient } from '@supabase/supabase-js';

const rawUrlInput = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
const rawPublishableKey =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

/**
 * Normalizes either a base Supabase project URL (https://<ref>.supabase.co)
 * or a Data API REST endpoint URL (https://<ref>.supabase.co/rest/v1/)
 * into the base origin expected by @supabase/supabase-js.
 */
function normalizeSupabaseUrl(value: string): string {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

const supabaseBaseUrl = normalizeSupabaseUrl(rawUrlInput);

// Reject secret keys in browser bundles so private credentials are never exposed client-side
const isSafeBrowserKey =
  rawPublishableKey.length > 20 && !rawPublishableKey.startsWith('sb_secret_');

export const isSupabaseConfigured = Boolean(supabaseBaseUrl) && isSafeBrowserKey;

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
