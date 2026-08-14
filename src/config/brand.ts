/**
 * The brand red, in one place.
 *
 * Sampled from the logo artwork itself: `#de403f` is 95% of the red pixels in
 * `public/logo-mark.png` and both lockups. Everything below is that colour or a
 * derivative of it.
 *
 * ## Why there are two reds and not one
 *
 * No single red is legible on both grounds. The logo red measures **4.28:1**
 * against white — under the 4.5:1 WCAG AA minimum for normal text — but
 * **4.54:1** against the near-black surfaces, where a darker red would
 * disappear. Darkening it far enough for white flips the other way. So:
 *
 *   RED         light grounds (white/paper cards): the logo red, 9% darker
 *   RED_ON_DARK dark grounds (footer, admin nav, dark heroes): the logo red
 *
 * Use `RED_ON_DARK` **only** where the surface behind it is one of the
 * `--forest-deep` / `--forest-darker` family. On white it fails AA.
 *
 * ## Why this file exists at all
 *
 * The red used to be written out by hand in 48 places across 16 files, and had
 * drifted into four different values — the site ran on `#8f1320` while every
 * transactional email used `#a4122b`, a visibly different red, because email
 * clients strip CSS custom properties and the emails could not read the token.
 * Nothing detected that; the two are never seen side by side.
 *
 * CSS should use the `--forest` custom property, which is set from RED.
 * Anything that cannot (email HTML, inline styles) imports from here.
 * `brand.test.ts` fails the build if a raw brand hex reappears elsewhere.
 */

/** Brand red for light grounds. The logo red, darkened 9% to clear AA on white. */
export const RED = '#da2a29';

/** The logo red exactly. For near-black grounds only — 4.28:1 on white. */
export const RED_ON_DARK = '#de403f';

/** Deeper red for gradient ends and pressed states. */
export const RED_DEEP = '#ac1f1e';

/** RED as an `r, g, b` triplet, for building translucent glows and tints. */
export const RED_RGB = '218, 42, 41';

/** A translucent brand red, e.g. `redAlpha(0.18)` for a glow. */
export function redAlpha(alpha: number): string {
  return `rgba(${RED_RGB}, ${alpha})`;
}
