// Leaked-password screening via the HaveIBeenPwned range API.
//
// Supabase ships this (Authentication → Attack Protection) but it's Pro-plan
// only and this project is on the Free tier, so we run the same check ourselves.
// It uses k-anonymity: only the first five hex characters of the password's
// SHA-1 are sent, and the response is matched locally — so neither the password
// nor a full hash of it ever leaves the browser.

const HIBP_RANGE = 'https://api.pwnedpasswords.com/range/';
const TIMEOUT_MS = 4000;

async function sha1Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(input));
  return Array.from(new Uint8Array(digest))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

/**
 * Number of known breach records this password appears in; 0 means "not found".
 *
 * Every failure path also returns 0 — this deliberately fails OPEN. A third
 * party being slow or down is not a reason to stop someone creating an account
 * or recovering one, and the cost of occasionally missing a weak password is far
 * lower than locking real customers out of signup.
 */
export async function pwnedCount(password: string): Promise<number> {
  if (!password) return 0;
  try {
    const hash = await sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);

    const res = await fetch(`${HIBP_RANGE}${prefix}`, {
      // Padding pads every response to a random length so its size leaks nothing
      // about whether the prefix matched. Padded filler rows carry a count of 0,
      // which the loop below ignores.
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) return 0;

    for (const line of (await res.text()).split('\n')) {
      const [suf, count] = line.trim().split(':');
      if (suf === suffix) return Number(count) || 0;
    }
    return 0;
  } catch {
    // Offline, timed out, or no crypto.subtle (non-secure context) — allow it.
    return 0;
  }
}

/**
 * User-facing message if the password is known to be breached, else null.
 * Call this right before handing the password to Supabase.
 */
export async function leakedPasswordError(password: string): Promise<string | null> {
  const count = await pwnedCount(password);
  if (count <= 0) return null;
  return count === 1
    ? 'This password has turned up in a known data breach. Please choose a different one.'
    : `This password has turned up in ${count.toLocaleString()} known data breaches. Please choose a different one.`;
}

// One minimum for every form that sets a password. It was 6 on register and
// reset but 8 on the account form — arbitrary rather than intentional, and the
// looser value is the one that mattered since that's where new accounts start.
// 8 is the floor NIST recommends; length beats composition rules, which is why
// there are none.
export const MIN_PASSWORD = 8;
