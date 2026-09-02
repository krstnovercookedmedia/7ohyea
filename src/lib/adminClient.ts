/**
 * The admin session key, and the fetch wrapper every admin screen uses.
 *
 * Extracted from the panel because there are now TWO admin pages — `/admin` for
 * the shop and `/admin/dev` for the diagnostics — and both have to read the same
 * signed session. Two module-level copies of the key would mean signing in on
 * one page and being anonymous on the other.
 *
 * ⚠️ Must stay free of `node:` imports: both callers are client components.
 * Same rule as `uploadKey.ts` and `adminSections.ts`.
 */

const STORE_KEY = '7oh_admin_key';

// Mirrored in memory as well as sessionStorage. sessionStorage throws outright
// in some locked-down browsers, and a token that only lives there would make
// every request anonymous rather than degrading to "works until reload".
let key = '';

export function setAdminKey(value: string): void {
  key = value;
  try { sessionStorage.setItem(STORE_KEY, value); } catch { /* private mode */ }
}

export function getAdminKey(): string {
  if (key) return key;
  try { key = sessionStorage.getItem(STORE_KEY) || ''; } catch { /* ignore */ }
  return key;
}

export function clearAdminKey(): void {
  key = '';
  try {
    sessionStorage.removeItem(STORE_KEY);
    sessionStorage.removeItem('7oh_admin_perms');
    sessionStorage.removeItem('7oh_admin_owner');
    sessionStorage.removeItem('7oh_admin_name');
  } catch { /* ignore */ }
}

/**
 * `cache: 'no-store'` on every admin request.
 *
 * These are all live operational reads — order status, chat threads, unread
 * counts, the error log — and a browser or intermediary that decided to reuse a
 * GET response would show yesterday's state with no way to tell. It has to be
 * explicit: a bare `fetch()` in the browser is free to serve from cache, which
 * is why "reload the page" once appeared to be the only way to see a thread
 * update.
 */
export function aFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, {
    ...init,
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json', 'x-admin-key': getAdminKey(), ...(init.headers as object) },
  });
}

/** Session shape the auth route returns, as the pages read it. */
export interface AdminLogin {
  ok?: boolean;
  token?: string;
  perms?: string[];
  name?: string;
  owner?: boolean;
  error?: string;
}

/**
 * Sign in against /api/admin/auth.
 *
 * Shared so the two pages cannot drift on how a session is established — and in
 * particular so the developer page gets the same rate limiting, the same
 * identical-for-every-failure error message, and the same token handling as the
 * shop panel rather than a second implementation of all three.
 */
export async function adminLogin(password: string, email = '', scope?: 'dev'): Promise<AdminLogin> {
  try {
    const res = await fetch('/api/admin/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // `scope` only picks which rate-limit bucket a failure counts against.
      // Without it the developer login shares the owner's, so a few fumbled
      // developer passwords lock the shop owner out of the shop.
      body: JSON.stringify({ email: email.trim(), password, ...(scope ? { scope } : {}) }),
    });
    const body = (await res.json().catch(() => ({}))) as AdminLogin;
    if (res.ok && body.token) return body;
    return { error: body.error || (res.status === 429 ? 'Too many attempts. Try again later.' : 'Incorrect password.') };
  } catch {
    return { error: 'Could not connect. Try again.' };
  }
}
