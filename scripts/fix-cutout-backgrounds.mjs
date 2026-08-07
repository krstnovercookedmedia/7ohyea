/**
 * Repair product cutouts whose removed background was flattened onto black.
 *
 * Six files in public/products were cut out to transparency and then written as
 * 3-channel WebP. With no alpha channel to keep, the transparent region became
 * pure black, so a tablet or a pile of powder that should sit on white sits in
 * black wedges instead — visible on the shop grid, on the product page, and
 * (via BLOG_IMAGES) on the storage article's card, which rendered as black
 * blocks around the powder.
 *
 * Three passes, each narrower than a blanket colour replacement would be:
 *
 *   1. Flood fill inward from the border over near-black pixels. Connectivity
 *      is what makes it safe — a dark speck inside a pile of powder is never
 *      reached, because the fill cannot cross the subject to get to it. A
 *      global "dark pixels become white" would punch holes in the product.
 *
 *   2. Keep only the largest connected non-white blob. The subject is one
 *      central mass; the yellow, green and cyan strips these files carry along
 *      their right and bottom edges are compression debris from whatever tool
 *      did the original cutout, and they are separate components. A bounding
 *      box would not do: the debris overlaps the subject's box.
 *
 *   3. Erode the remaining grey halo by a couple of pixels. The subject's
 *      anti-aliased edge was blended against black, so with the black gone it
 *      reads as a stair-stepped grey outline. Only pixels touching background
 *      are considered, and only if they are grey rather than coloured, so the
 *      pass cannot walk into the product.
 *
 * Idempotent: a clean file matches nothing in pass 1, and passes 2 and 3 then
 * have nothing to act on, so it is left untouched rather than re-encoded.
 *
 *   node scripts/fix-cutout-backgrounds.mjs
 */
import sharp from 'sharp';
import { readdir, rename } from 'node:fs/promises';
import path from 'node:path';

const DIR = path.join(process.cwd(), 'public', 'products');

/** Every channel below this is background black, not product. */
const BLACK = 55;
/** Above this on every channel counts as already-white background. */
const WHITE = 242;
/** Halo erosion depth, in pixels. Two is enough for these; more risks the edge. */
const ERODE = 2;

function repairPixels(data, w, h, ch) {
  const n = w * h;
  const white = (p) => { const i = p * ch; data[i] = 255; data[i + 1] = 255; data[i + 2] = 255; };
  const isBlack = (p) => { const i = p * ch; return data[i] < BLACK && data[i + 1] < BLACK && data[i + 2] < BLACK; };
  const isWhite = (p) => { const i = p * ch; return data[i] > WHITE && data[i + 1] > WHITE && data[i + 2] > WHITE; };
  const chroma = (p) => {
    const i = p * ch, r = data[i], g = data[i + 1], b = data[i + 2];
    return Math.max(r, g, b) - Math.min(r, g, b);
  };

  // ---- pass 1: flood the border black away -------------------------------
  // Iterative, not recursive: a border-to-border background would blow the
  // stack on an 800px image.
  const seen = new Uint8Array(n);
  let stack = [];
  const seedBlack = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const p = y * w + x;
    if (seen[p]) return;
    seen[p] = 1;
    if (isBlack(p)) stack.push(p);
  };
  for (let x = 0; x < w; x++) { seedBlack(x, 0); seedBlack(x, h - 1); }
  for (let y = 0; y < h; y++) { seedBlack(0, y); seedBlack(w - 1, y); }

  let blackFilled = 0;
  while (stack.length) {
    const p = stack.pop();
    white(p); blackFilled++;
    const x = p % w, y = (p / w) | 0;
    seedBlack(x - 1, y); seedBlack(x + 1, y); seedBlack(x, y - 1); seedBlack(x, y + 1);
  }
  if (!blackFilled) return { blackFilled: 0, debrisRemoved: 0, haloTrimmed: 0 };

  // ---- pass 2: keep only the largest non-white blob -----------------------
  const label = new Int32Array(n).fill(-1);
  let best = -1, bestSize = 0, next = 0;
  for (let s = 0; s < n; s++) {
    if (label[s] !== -1 || isWhite(s)) continue;
    const id = next++;
    let size = 0;
    stack = [s]; label[s] = id;
    while (stack.length) {
      const p = stack.pop(); size++;
      const x = p % w, y = (p / w) | 0;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (label[q] !== -1 || isWhite(q)) continue;
        label[q] = id; stack.push(q);
      }
    }
    if (size > bestSize) { bestSize = size; best = id; }
  }
  let debrisRemoved = 0;
  for (let p = 0; p < n; p++) {
    if (label[p] !== -1 && label[p] !== best) { white(p); debrisRemoved++; }
  }

  // ---- pass 2b: colour debris fused to the subject ------------------------
  // Some of the junk touches the powder, so component size can't separate it.
  // Colour can: these are neon yellow, pure green, cyan and flat black
  // rectangles — encoder garbage, not photography. Every real subject here is
  // warm and unsaturated by comparison (tan, gold, cream, lilac-grey), so the
  // tests below are written to be things no product pixel can satisfy rather
  // than to describe the junk precisely.
  for (let p = 0; p < n; p++) {
    const i = p * ch, r = data[i], g = data[i + 1], b = data[i + 2];
    if (r > WHITE && g > WHITE && b > WHITE) continue;
    const debris =
      // Blue- or green-dominant. The lilac tablet is the closest real pixel to
      // this and sits within a few points of neutral, hence the wide margin.
      b > r + 45 || g > r + 45 ||
      // Neon yellow: both channels pinned near maximum with blue almost gone.
      // The bar has to be this high. A looser `b < min(r,g) - 60` also matched
      // the bright highlights on the two pale-yellow powders and punched white
      // speckle through the piles — the debris runs b ≤ 92, a highlight runs
      // b ≈ 150–200, and 130 is the gap between them. The cost is that the
      // anti-aliased fringe of a bar can survive as a faint line, which is the
      // better failure of the two.
      (r > 230 && g > 230 && b < 130);
    if (debris) { white(p); debrisRemoved++; }
  }

  // Flat black rectangles sitting inside the white margin, cut off from the
  // border by it, so pass 1 never reached them. Size-gated: a genuinely dark
  // patch of product is part of the subject's own blob and far larger than
  // these, and anything under the floor is left alone rather than guessed at.
  const black = new Uint8Array(n);
  for (let p = 0; p < n; p++) black[p] = isBlack(p) ? 1 : 0;
  const bseen = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    if (!black[s] || bseen[s]) continue;
    const blob = [s]; bseen[s] = 1;
    for (let k = 0; k < blob.length; k++) {
      const p = blob[k], x = p % w, y = (p / w) | 0;
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const q = ny * w + nx;
        if (black[q] && !bseen[q]) { bseen[q] = 1; blob.push(q); }
      }
    }
    if (blob.length < 150) continue;
    for (const p of blob) { white(p); debrisRemoved++; }
  }

  // ---- pass 3: trim the edges the first two passes left behind ------------
  // Two different residues, with different stopping rules, so they run as two
  // separate erosions rather than one combined test.
  let haloTrimmed = 0;

  const erode = (qualifies, maxPasses) => {
    for (let pass = 0; pass < maxPasses; pass++) {
      const doomed = [];
      for (let p = 0; p < n; p++) {
        if (isWhite(p) || !qualifies(p)) continue;
        const x = p % w, y = (p / w) | 0;
        const touchesBg =
          (x > 0 && isWhite(p - 1)) || (x < w - 1 && isWhite(p + 1)) ||
          (y > 0 && isWhite(p - w)) || (y < h - 1 && isWhite(p + w));
        if (touchesBg) doomed.push(p);
      }
      if (!doomed.length) return;
      for (const p of doomed) white(p);
      haloTrimmed += doomed.length;
    }
  };

  // The grey halo: a black-to-subject blend, so it has no hue of its own. Depth
  // is CAPPED, because the lilac tablet is itself near-neutral and an unbounded
  // grey erosion would keep eating into it one ring at a time.
  erode((p) => chroma(p) <= 22, ERODE);

  // What is left of a debris bar's anti-aliased edge once the bar is white: the
  // bar's colour blended toward white, which pins red and green at the ceiling
  // while blue lags. That signature is what makes it safe to run to
  // convergence — the real powder never reaches 250 on both red and green at
  // once, so the erosion stops itself at the product rather than at a depth
  // limit. The cap is only a runaway guard.
  erode((p) => {
    const i = p * ch;
    return data[i] >= 250 && data[i + 1] >= 250 && data[i + 2] < 246;
  }, 64);

  return { blackFilled, debrisRemoved, haloTrimmed };
}

async function repair(file) {
  const full = path.join(DIR, file);
  // removeAlpha() rather than flatten: these files carry no alpha channel in
  // the first place — that is the bug — and it keeps any that do at 3 channels.
  const { data, info } = await sharp(full).removeAlpha().raw()
    .toBuffer({ resolveWithObject: true });
  const r = repairPixels(data, info.width, info.height, info.channels);
  if (!r.blackFilled) return `${file}: clean, left alone`;

  await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .webp({ quality: 82 }).toFile(full + '.tmp');
  await rename(full + '.tmp', full);
  return `${file}: black ${r.blackFilled}px · debris ${r.debrisRemoved}px · halo ${r.haloTrimmed}px`;
}

const files = (await readdir(DIR)).filter(f => f.endsWith('.webp')).sort();
for (const f of files) console.log(await repair(f));
