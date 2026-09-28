import { canRenderImage } from './upload';

// Which image heads each article.
//
// One map, imported by both the listing and the article page, so a post can't
// show one picture in the grid and a different one when opened.
//
// These point at `/photos/*`, NOT at the `/banner-*.jpg` files the hero
// carousel uses, and that distinction is the whole point of this directory.
//
// The banners are 2400×1200 hero plates with a black gradient panel filling the
// left 40–70% — that panel is the bed the hero headline sits on, and the subject
// is deliberately pushed to the right edge. Drop one into a blog card, which is
// roughly 3:2 and centre-cropped, and `object-fit: cover` keeps the middle: the
// text bed. The cards rendered as near-black rectangles with a sliver of a
// shoulder at one edge, which is exactly how they shipped.
//
// `object-position` can't rescue it either. A 1.5:1 window on a 2:1 source keeps
// 75% of the width, so even pinned hard right the crop still reaches back into
// the gradient. The fix has to happen in the file: /photos/* are crops of those
// same photographs taken around the subject, so a plain centre crop works at any
// aspect — card, article hero, the 4:5 portrait on /about, all of it.
//
// Still brand photography, nothing stock and nothing generated. Two posts use
// product shots instead, which suits their subject better anyway (a pile of
// tablets for tolerance, powder for storage).
export const BLOG_IMAGES: Record<string, string> = {
  'what-is-7oh':  '/photos/car-red-pouch.webp',
  'start-low':    '/photos/resting-blue-raspberry.webp',
  'read-coa':     '/photos/grass-blue-raspberry.webp',
  'kratom-sleep': '/photos/car-green-pouch.webp',
  'tolerance':    '/products/strawberry-lime-30-pile.webp',
  'storage':      '/products/powder-7oh-93.webp',
};

/** Last resort, so a post is never a grey box. */
export const DEFAULT_BLOG_IMAGE = '/photos/grass-blue-raspberry.webp';


/**
 * The image for a post, in priority order: what the admin chose, then the map
 * above, then the default.
 *
 * `img` comes from `blog_posts.img` and is what /admin → Blog now writes. The
 * map stays as the fallback rather than being backfilled into the database,
 * because those six posts ship in the codebase — a post whose picture lives in
 * the repo alongside its body is one fewer row that has to exist for the site
 * to look right on a fresh database.
 *
 * A blank string counts as unset. That matters: the admin field's Remove button
 * writes '' rather than deleting the key, and `??` alone would happily return
 * the empty string and render a broken image.
 */
export function blogImage(id: string, img?: string | null): string {
  const chosen = img?.trim();
  // 🔴 Renderable, not merely present. A stored URL the optimizer will refuse
  // renders a BROKEN ICON, which is worse than the brand photo below it —
  // worse for the reader, and worse in the JSON-LD, where `image` is supposed
  // to be a picture Google can actually fetch.
  if (chosen && canRenderImage(chosen)) return chosen;
  return BLOG_IMAGES[id] ?? DEFAULT_BLOG_IMAGE;
}
