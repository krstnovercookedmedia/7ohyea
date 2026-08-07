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

/** Falls back to a real photo so a new post is never a grey box. */
export function blogImage(id: string): string {
  return BLOG_IMAGES[id] ?? '/photos/grass-blue-raspberry.webp';
}
