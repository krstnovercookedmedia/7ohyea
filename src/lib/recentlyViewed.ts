// The "Recently viewed" rail on a product page.
//
// 🔴 This exists because the inline version crashed the whole product page.
//
// It was three unguarded calls in an effect:
//
//     const stored = JSON.parse(localStorage.getItem(key) || '[]') as string[];
//     const updated = [id, ...stored.filter(...)].slice(0, 6);
//     localStorage.setItem(key, JSON.stringify(updated));
//
// Every one of them can throw:
//
//   • `localStorage` **itself** throws on access in Safari private browsing and
//     in any browser set to block site data — not "returns null", throws. That
//     is the reported failure: `SecurityError: Failed to read the 'localStorage'
//     property from 'Window'`.
//   • `JSON.parse` throws on anything that isn't JSON.
//   • The parsed value need not be an array — `"5"` parses fine and then
//     `.filter` is not a function.
//   • `setItem` throws on quota, and in private mode on older Safari.
//
// A throw in an effect in a client component takes the page down to the error
// screen. So a shopper browsing privately on their phone got "This page didn't
// load" on **every product**, which is the one page that matters most, while the
// home and shop pages worked fine — because they don't write here.
//
// Everything below therefore degrades to "no recently-viewed rail" instead.
// Same rule as blogView.ts: a nice-to-have must never be able to break the page
// it decorates.

export const RECENTLY_VIEWED_KEY = '7oh_recently_viewed';

/** How many ids are kept. The rail shows fewer; this is the stored history. */
export const RECENTLY_VIEWED_MAX = 6;

/**
 * Ids from an unknown stored value.
 *
 * Returns `[]` for anything that isn't an array of non-empty strings. These are
 * read back out of the browser, so they are attacker-controllable in the same
 * sense as the favourites list — they end up in `/product/<id>` links — and a
 * caller resolves them against the catalogue anyway, so a junk id renders
 * nothing rather than a broken card.
 */
export function parseRecentlyViewed(raw: unknown): string[] {
  if (typeof raw !== 'string' || !raw) return [];
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map(v => v.trim())
    .slice(0, RECENTLY_VIEWED_MAX);
}

/**
 * The list with `id` moved to the front and no duplicates.
 *
 * Pure, so the ordering is testable without a browser.
 */
export function withVisit(stored: string[], id: string, max = RECENTLY_VIEWED_MAX): string[] {
  return [id, ...stored.filter(i => i !== id)].slice(0, max);
}

/**
 * Record a visit and return the OTHER products to show, most recent first.
 *
 * Never throws. On any storage failure it returns `[]`, which renders no rail —
 * the correct degradation, since the rail is a convenience and the page is the
 * product.
 */
export function recordVisit(id: string, show = 4): string[] {
  let stored: string[] = [];
  try {
    stored = parseRecentlyViewed(localStorage.getItem(RECENTLY_VIEWED_KEY));
  } catch {
    // Reading is enough to throw. Nothing else here can work either, so stop.
    return [];
  }

  // The write is its own try: a browser that reads but refuses to write should
  // still get the rail for the ids it already has.
  try {
    localStorage.setItem(RECENTLY_VIEWED_KEY, JSON.stringify(withVisit(stored, id)));
  } catch {}

  // The current product is excluded — a "recently viewed" rail on the page
  // you're looking at should not lead with the page you're looking at.
  return stored.filter(i => i !== id).slice(0, show);
}
