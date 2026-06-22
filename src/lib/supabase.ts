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

// Full client export — use this everywhere
export const supabase = {
  from: (table: string) => getSupabase().from(table),
  auth: {
    getUser: () => getSupabase().auth.getUser(),
    getSession: () => getSupabase().auth.getSession(),
    signOut: () => getSupabase().auth.signOut(),
    signInWithPassword: (creds: { email: string; password: string }) =>
      getSupabase().auth.signInWithPassword(creds),
    signUp: (creds: { email: string; password: string; options?: object }) =>
      getSupabase().auth.signUp(creds),
    onAuthStateChange: (cb: (event: string, session: unknown) => void) =>
      getSupabase().auth.onAuthStateChange(cb as Parameters<SupabaseClient['auth']['onAuthStateChange']>[0]),
    resetPasswordForEmail: (email: string, options?: { redirectTo?: string }) =>
      getSupabase().auth.resetPasswordForEmail(email, options),
    updateUser: (attrs: { password?: string; email?: string; data?: object }) =>
      getSupabase().auth.updateUser(attrs),
  },
};

export function createServiceClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-key';
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
