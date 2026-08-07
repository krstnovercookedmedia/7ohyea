/**
 * fetch() with a deadline.
 *
 * Ten components fetch /api/products on mount and every one of them relied on
 * the request eventually settling. It usually does. When it doesn't — Supabase
 * slow, a dropped connection, a cold start — the browser waits on its own
 * default, which is minutes, and the shop and cart sit on skeletons the whole
 * time. Measured at ~16s in a sandbox with the database unreachable; there is no
 * upper bound on a real network.
 *
 * Every one of those callers already has a fallback (the bundled PRODUCTS
 * catalogue), so the correct behaviour is to give up quickly and use it. A
 * slightly stale price list renders instantly and is re-validated server-side at
 * checkout anyway; an empty page does not.
 *
 * Client-safe: no `node:` imports, uses AbortSignal only.
 */
export const DEFAULT_FETCH_TIMEOUT_MS = 4000;

export async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  ms: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  // AbortSignal.timeout isn't in every browser we might see, so fall back to a
  // controller rather than throwing on the feature check itself.
  if (typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
    return fetch(input, { ...init, signal: (AbortSignal as { timeout(ms: number): AbortSignal }).timeout(ms) });
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(input, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}
