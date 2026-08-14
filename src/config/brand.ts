/**
 * The brand red, in one place.
 *
 * `#df413f` is the logo red, chosen by the owner 2026-08-14. Sampling
 * `public/logo-mark.png` returns `#de403f` as the modal value across 95% of its
 * red pixels; `#df413f` is one step off that on two channels — a difference of
 * 1/255, below the threshold of vision — and is the value the owner picked, so
 * it is the one recorded here rather than the sampled average.
 *
 * ## One shade on both grounds, and the trade-off that buys
 *
 * This colour works on white *and* on the near-black surfaces, which the
 * previous `#8f1320` did not (2.11:1 on near-black — effectively invisible), so
 * `RED` and `RED_ON_DARK` are currently the same value. The names are kept
 * because the two roles are still distinct: if either ground's contrast ever
 * forces a change, only one of them should move.
 *
 *   on white      4.23:1
 *   on #0d0d0f    4.59:1
 *
 * ⚠️ **4.23:1 is under the 4.5:1 WCAG AA floor for normal-size text.** It clears
 * the 3:1 threshold that applies to large text, buttons, badges, icons and
 * borders, which is the overwhelming majority of the red on this site. What it
 * does not clear is *small* red text on a white ground — the `19+` badge label,
 * the eyebrow labels, inline links. This was raised and the shade was chosen
 * anyway, deliberately, in favour of matching the logo exactly.
 *
 * If that is ever revisited, the fix is a slightly darker red for small text
 * only (`#db3130` measures 4.67:1) — not a change to this value, which is the
 * brand.
 *
 * ## Why this file exists at all
 *
 * The red used to be written out by hand in 48 places across 16 files, and had
 * drifted into four different values — the site ran `#8f1320` while every
 * transactional email used `#a4122b`, a visibly different red, because email
 * clients strip CSS custom properties and the emails could not read the token.
 * Nothing detected that; a page and an email are never seen side by side.
 *
 * CSS should use the `--forest` custom property, which is set from RED.
 * Anything that cannot (email HTML, inline styles) imports from here.
 * `brand.test.ts` fails the build if a raw brand hex reappears elsewhere.
 */

/** Brand red. The logo red. */
export const RED = '#df413f';

/**
 * Brand red on near-black grounds (footer, admin nav, dark heroes).
 *
 * Identical to RED today — see the note above. Call sites keep using this name
 * so that a future contrast fix to one ground doesn't have to hunt through the
 * other's usages.
 */
export const RED_ON_DARK = '#df413f';

/** Deeper red for gradient ends and pressed states. RED at 78% lightness. */
export const RED_DEEP = '#bf2220';

/** RED as an `r, g, b` triplet, for building translucent glows and tints. */
export const RED_RGB = '223, 65, 63';

/** A translucent brand red, e.g. `redAlpha(0.18)` for a glow. */
export function redAlpha(alpha: number): string {
  return `rgba(${RED_RGB}, ${alpha})`;
}
