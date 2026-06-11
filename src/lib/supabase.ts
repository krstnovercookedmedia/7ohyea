import { createClient, SupabaseClient } from '@supabase/supabase-js';

// Lazy singleton — only instantiate when URL is actually present
// (prevents build-time errors when env vars aren't set)
let _supabase: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-anon-key';
    _supabase = createClient(url, key);
  }
  return _supabase;
}

// Named export for convenience — matches existing usage pattern
export const supabase = {
  from: (table: string) => getSupabase().from(table),
  auth: {
    getUser: () => getSupabase().auth.getUser(),
    signOut: () => getSupabase().auth.signOut(),
  },
};

export function createServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-key';
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
