// Tiles or list, for the blog index.
//
// Thirty-nine articles is past the point where a three-across photo grid is the
// only sensible shape: scanning for one specific title means reading 39 cards
// two per row on a phone. The list view trades the picture size for density so
// the titles are the thing you read.
//
// Both views render the SAME `rest` array into the same links, so the choice is
// presentation only — it cannot change which articles are on the page, and the
// server-rendered HTML carries every link either way. That matters here: the
// index is the main internal path to all 39 imported posts.

export type BlogView = 'tiles' | 'list';

export const BLOG_VIEWS: { value: BlogView; label: string }[] = [
  { value: 'tiles', label: 'Tiles' },
  { value: 'list', label: 'List' },
];

/** Where the reader's choice is remembered. */
export const BLOG_VIEW_KEY = '7oh_blog_view';

/**
 * The view a stored value names, or null if it names nothing we render.
 *
 * Null rather than a default on purpose. The component starts at 'tiles' — the
 * server-rendered layout — and only calls setState when this returns a view, so
 * a reader who has never touched the toggle causes no extra render and no
 * hydration mismatch. Returning 'tiles' for an absent key would make "no
 * preference" and "chose tiles" indistinguishable to the caller.
 */
export function parseBlogView(raw: string | null | undefined): BlogView | null {
  const v = String(raw ?? '').trim();
  return BLOG_VIEWS.some(o => o.value === v) ? (v as BlogView) : null;
}

/**
 * Read the stored view. Never throws.
 *
 * localStorage is unavailable in more places than it looks: Safari private
 * browsing historically threw on write, and any browser set to block site data
 * throws on *read*. An exception here would take the whole blog index down,
 * which is a much worse outcome than showing tiles.
 */
export function readBlogView(): BlogView | null {
  try {
    return parseBlogView(localStorage.getItem(BLOG_VIEW_KEY));
  } catch {
    return null;
  }
}

/** Remember the view. Never throws, for the same reason as above. */
export function writeBlogView(view: BlogView): void {
  try {
    localStorage.setItem(BLOG_VIEW_KEY, view);
  } catch {}
}
