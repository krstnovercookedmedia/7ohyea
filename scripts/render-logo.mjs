#!/usr/bin/env node
/**
 * Render every logo raster from the vector sources in `brand/`.
 *
 *   node scripts/render-logo.mjs          # write the files
 *   node scripts/render-logo.mjs --check  # verify only, write nothing
 *
 * The site's logo assets were previously rendered from a PDF brand sheet at
 * 900 dpi and cut to transparency by hand. That is why the two lockups were
 * **three pixels apart in width** (1093 vs 1096) and why the disc in every
 * raster measured `#de403f` — one step off the brand red on two channels.
 *
 * 🔴 `#de403f` was never a second red. `brand/Light.svg` declares
 * `.cls-2 { fill: #df413f }`, which is exactly `RED` in `src/config/brand.ts`,
 * so the old value was a rasterisation artifact and the owner's chosen figure
 * was the true one all along. CLAUDE.md carried that discrepancy as an
 * unexplained oddity for a month. This script is what stops it recurring: the
 * rasters are now derived, and `assertBrandRed()` below fails the run if a
 * future SVG ever drifts.
 *
 * ## The mark is extracted by viewBox, not by cropping
 *
 * The disc is `cx=50.15 cy=50.15 r=50.15`, so it occupies exactly the first
 * 100.3 × 100.3 of the 429.28 × 100.3 artboard, and every wordmark path starts
 * beyond x=115. Narrowing the viewBox to that square therefore isolates the
 * mark **exactly**, with no crop rectangle to measure, guess at, or re-derive
 * when the artwork changes. Cropping the rendered bitmap is the version of this
 * that goes subtly wrong.
 *
 * ## What is NOT regenerated
 *
 * `src/app/favicon.ico` is left alone, deliberately. It is a real multi-size
 * ICO (6 entries from 16×16 up) and sharp cannot write that format, so
 * regenerating it means another encoder for an asset whose only flaw — a red
 * one step off — is invisible at 16px. Browsers also cache favicons hard
 * enough that a malformed one is worse than a slightly-off one. The geometry
 * is unchanged, so it still matches.
 */
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK = process.argv.includes('--check');

/** Must match `RED` in src/config/brand.ts. */
const BRAND_RED = '#df413f';

const light = readFileSync(join(ROOT, 'brand', 'Light.svg'), 'utf8');
const dark = readFileSync(join(ROOT, 'brand', 'Dark.svg'), 'utf8');

/**
 * The disc + cross are byte-identical in both colourways — only the six
 * wordmark paths differ (they carry `class="cls-1"` in Dark). So the mark can
 * come from either file; Light is used for no reason beyond being first.
 */
const FULL_VIEWBOX = 'viewBox="0 0 429.28 100.3"';
const MARK_VIEWBOX = 'viewBox="0 0 100.3 100.3"';

function markSvg() {
  if (!light.includes(FULL_VIEWBOX)) {
    throw new Error(`brand/Light.svg no longer declares ${FULL_VIEWBOX} — the artboard changed, so re-derive the mark's square before trusting this script.`);
  }
  return Buffer.from(light.replace(FULL_VIEWBOX, MARK_VIEWBOX));
}

/** Lockup width is pinned so the two colourways cannot drift apart again. */
const LOCKUP = { w: 1093, h: 256 };

/** Transparent, which is what every target but the Apple icon wants. */
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/**
 * 🔴 The Apple touch icon is the ONE raster flattened onto white, and it is not
 * a style choice: **iOS does not honour alpha in a home-screen icon — it
 * composites transparent pixels onto BLACK.** The disc is inscribed in the
 * square (r = half the viewBox), so the only non-disc pixels are the four
 * corners; left transparent they come back as black wedges around the mark,
 * and iOS's squircle mask is wider than the circle so it does not hide them.
 * On white they read as the mark on paper, which is how it appears in the
 * email header and on the admin login.
 *
 * ⚠️ `assertBrandRed()` still works on it: that function skips every pixel
 * above 240 on all three channels so the white cross cannot outvote the disc,
 * and a white ground is skipped by the same clause. The modal non-white colour
 * is the disc either way.
 */
const APPLE_BG = { r: 255, g: 255, b: 255, alpha: 1 };

const TARGETS = [
  { out: 'public/logo-email-mark.png', svg: markSvg, w: 104, h: 104 },
  { out: 'public/logo-mark.png', svg: markSvg, w: 512, h: 512 },
  // Byte-identical copies of the mark, on purpose. `logo.png` is the
  // conventional path anything external already points at, and `icon.png` is
  // what Next serves as the favicon.
  { out: 'public/logo.png', svg: markSvg, w: 512, h: 512 },
  { out: 'src/app/icon.png', svg: markSvg, w: 512, h: 512 },
  // 180×180 is the size iOS asks for. Next's `apple-icon` file convention
  // reads the dimensions off the file and emits the `<link rel=
  // "apple-touch-icon">` itself, so there is no tag to keep in step with this.
  { out: 'src/app/apple-icon.png', svg: markSvg, w: 180, h: 180, bg: APPLE_BG },
  { out: 'public/logo-lockup-light.png', svg: () => Buffer.from(light), ...LOCKUP },
  { out: 'public/logo-lockup-dark.png', svg: () => Buffer.from(dark), ...LOCKUP },
];

/**
 * The disc's modal colour must be the brand red. Sampling rather than trusting
 * the SVG's text is the point: it catches a drifted source *and* a renderer
 * that shifts colour, which is exactly what produced `#de403f`.
 */
async function assertBrandRed(buf, label) {
  const { data } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const counts = new Map();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 250) continue;
    // Skip the white cross so the modal value is the disc itself.
    if (data[i] > 240 && data[i + 1] > 240 && data[i + 2] > 240) continue;
    const hex = '#' + [0, 1, 2].map(k => data[i + k].toString(16).padStart(2, '0')).join('');
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  const [hex] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [];
  if (hex !== BRAND_RED) {
    throw new Error(`${label}: disc renders ${hex}, expected ${BRAND_RED}. Either the source drifted or the renderer is shifting colour — do not ship it.`);
  }
}

const kb = n => (n / 1024).toFixed(1) + 'KB';

let changed = 0;
for (const t of TARGETS) {
  const abs = join(ROOT, t.out);
  const before = (() => { try { return statSync(abs).size; } catch { return 0; } })();

  // `flatten` and not just a resize background: the SVG's own transparent
  // interior has to go too, not only the letterboxing the resize adds. Without
  // it the corners stay alpha-0 and iOS paints them black.
  let pipe = sharp(t.svg()).resize(t.w, t.h, { fit: 'contain', background: t.bg ?? CLEAR });
  if (t.bg) pipe = pipe.flatten({ background: t.bg });
  const png = await pipe.png().toBuffer();

  await assertBrandRed(png, t.out);

  if (CHECK) {
    const same = before && Buffer.compare(png, readFileSync(abs)) === 0;
    console.log(`${same ? 'ok      ' : 'DIFFERS '} ${t.out}`);
    if (!same) changed++;
    continue;
  }
  writeFileSync(abs, png);
  console.log(`${t.out.padEnd(34)} ${t.w}x${t.h}  ${kb(before)} → ${kb(png.length)}`);
  changed++;
}

if (CHECK && changed) {
  console.error(`\n${changed} file(s) differ from the vector source. Run without --check to regenerate.`);
  process.exit(1);
}
console.log(CHECK ? '\nAll rasters match brand/.' : `\n${changed} file(s) written. src/app/favicon.ico is deliberately untouched — see the note at the top.`);
