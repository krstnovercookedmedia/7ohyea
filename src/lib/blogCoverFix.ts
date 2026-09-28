// Which articles are showing a brand photo because their cover lives on
// somebody else's website.
//
// 🔑 **This is the BACKLOG only.** `/api/blog/ingest` copies a hero image onto
// our storage before it writes the row, so every article the publishing tool
// sends from now on is correct without anybody doing anything. What this finds
// is the ones stored BEFORE that shipped, which still point at the tool's own
// CDN — `next/image` refuses a host outside `remotePatterns` with a 400, so
// `blogImage()` falls through to a brand photo rather than a broken icon.
//
// 🔴 **The original address is what makes them recoverable**, which is why the
// repair that stopped the broken icons deliberately changed only what is
// *drawn*. Nothing has overwritten `blog_posts.img`, so the real picture is
// still one fetch away.
//
// ⚠️ Import-free apart from `canRenderImage`, which is itself import-free: the
// admin panel is a client component and renders the count. Same rule as
// `shippingRates.ts` / `fx.ts`.
import { canRenderImage } from './upload';

/** Only the fields this decision reads. */
export interface CoverPost {
  id: string;
  title?: string | null;
  img?: string | null;
}

/**
 * The posts whose stored cover cannot be served, newest question first.
 *
 * 🔴 **An EMPTY `img` is not broken and must never be in this list.** Null or
 * `''` means "no cover chosen" — the field's own Remove button writes `''` —
 * and `blogImage()` answers with the id-keyed map or the default photo, which
 * is the designed behaviour for the six shipped articles and for anything the
 * owner deliberately blanked. Treating it as a fault would make this button
 * invent a cover for a post that is meant not to have one.
 *
 * ⚠️ A LOCAL path (`/photos/…`) is fine too — `canRenderImage` allows it, and
 * `2026_08_blog_cover_images.sql` gave four of the imported articles exactly
 * that.
 */
export function postsNeedingCover<T extends CoverPost>(posts: T[]): T[] {
  return posts.filter(p => {
    const img = (p.img || '').trim();
    return img !== '' && !canRenderImage(img);
  });
}

/** What happened to one article. `url` is set only when it was really stored. */
export interface CoverResult {
  id: string;
  title: string;
  ok: boolean;
  url?: string;
  /** Why it did not work, in words the owner can act on. */
  reason?: string;
}

/**
 * One sentence for the panel.
 *
 * 🔴 **"Nothing to do" and "nothing was wrong" read the same and are not**, so
 * the count of what was CHECKED is always stated. A button that answers
 * "Fixed 0" after a failed read would look identical to one answering it on a
 * healthy blog — the empty-vs-broken rule, which the route enforces by
 * refusing to answer at all when it cannot read the table.
 */
export function describeCoverRun(checked: number, results: CoverResult[]): string {
  const fixed = results.filter(r => r.ok).length;
  const failed = results.length - fixed;
  if (results.length === 0) {
    return `Checked ${checked} article${checked === 1 ? '' : 's'} — every cover is already on our storage.`;
  }
  const parts = [`Copied ${fixed} cover${fixed === 1 ? '' : 's'} onto our storage`];
  if (failed) parts.push(`${failed} could not be copied`);
  return `${parts.join(' · ')}. Checked ${checked}.`;
}
