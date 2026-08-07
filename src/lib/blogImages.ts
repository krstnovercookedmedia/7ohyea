// Which image heads each article.
//
// One map, imported by both the listing and the article page, so a post can't
// show one picture in the grid and a different one when opened.
//
// These are brand photographs and product shots already in the repo — nothing
// stock, nothing generated. Six posts and only four landscape banners, so two
// articles use product photography instead, which suits their subject better
// anyway (a pile of tablets for tolerance, powder for storage).
export const BLOG_IMAGES: Record<string, string> = {
  'what-is-7oh':  '/banner-2.jpg',
  'start-low':    '/banner-3.jpg',
  'read-coa':     '/banner-4.jpg',
  'kratom-sleep': '/banner.jpg',
  'tolerance':    '/products/strawberry-lime-30-pile.webp',
  'storage':      '/products/powder-7oh-93.webp',
};

/** Falls back to the main banner so a new post is never a grey box. */
export function blogImage(id: string): string {
  return BLOG_IMAGES[id] ?? '/banner.jpg';
}
