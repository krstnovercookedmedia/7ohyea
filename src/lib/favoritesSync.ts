/**
 * Reconciling the device's saved list with the account's.
 *
 * The rules live here, as pure functions, because they are the part that can be
 * wrong in a way nobody notices: a bad merge doesn't throw, it quietly
 * resurrects something the customer removed, or drops something they saved.
 */

/** Ids are catalogue slugs — `fullspectrum-mint-15`, `orange-50`. */
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/**
 * A saved list is capped. Nothing stops a script POSTing a million ids at an
 * authenticated endpoint, and the cap is what turns that into a no-op rather
 * than an unbounded write. Far above any real customer's list.
 */
export const MAX_SAVED = 200;

/**
 * Coerce untrusted input into a list of plausible product ids.
 *
 * The client sends these, so they are attacker-controlled even though the caller
 * is signed in. Ids are never interpolated into SQL, but they ARE rendered and
 * used to build `/product/<id>` links, so anything that isn't slug-shaped is
 * dropped rather than stored.
 */
export function sanitizeIds(input: unknown, max = MAX_SAVED): string[] {
  if (!Array.isArray(input)) return [];
  const out: string[] = [];
  for (const raw of input) {
    if (typeof raw !== 'string') continue;
    const id = raw.trim().toLowerCase();
    if (!ID_RE.test(id)) continue;
    if (out.includes(id)) continue;      // the table's primary key dedups anyway
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

/**
 * Merge a device list into an account list. Union, device first.
 *
 * Union — never intersection — and it runs EXACTLY ONCE per account per device,
 * on the first sync. That timing is the whole design:
 *
 * • On first sign-in, whatever the customer saved while browsing as a guest is
 *   theirs and has to survive. Replacing with the server's list would throw it
 *   away at the moment the account is created, which is precisely when someone
 *   has been browsing and saving.
 * • Every sync after that REPLACES the device list with the account's, because
 *   union-forever can't express a removal: unsave something on the laptop, and
 *   the phone — which still has it locally — would push it straight back on its
 *   next load. The list would only ever grow, and no bug would be visible
 *   except items returning from the dead.
 *
 * Device order first because the store keeps newest-save-first, and the thing
 * someone saved a minute ago belongs above what they saved last month.
 */
export function mergeIds(deviceIds: string[], accountIds: string[], max = MAX_SAVED): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of [...deviceIds, ...accountIds]) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
    if (out.length >= max) break;
  }
  return out;
}

/** True when the two lists hold the same ids in the same order. */
export function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, i) => id === b[i]);
}
