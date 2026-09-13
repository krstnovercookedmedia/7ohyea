import { SITE_NOTICE } from '@/lib/siteNotice';

/**
 * The site-wide notice bar.
 *
 * 🔴 A BAR, NOT A POPUP, and that was a decision rather than a default. The
 * storefront already overlays the age gate on a first visit, so a modal here
 * would mean two things to dismiss before a customer ever sees a product — and
 * the second one carries less weight than the first, so it is the one that gets
 * clicked away unread. A bar is read in passing and costs nobody a click.
 *
 * 🔴 IT CANNOT BE DISMISSED (owner, 2026-09-13: "remove close button in
 * banner"), and that is the third and final position on a question this bar has
 * now been through twice:
 *   1. shipped with × writing `localStorage` — one click retired the message
 *      permanently in that browser;
 *   2. Andrew: "the banner disappears after seeing it once" → `sessionStorage`,
 *      so it came back on the next visit;
 *   3. no × at all.
 * Each step made the message harder to lose, which is the direction every
 * report pushed. **`SITE_NOTICE.enabled` is now the only thing that ends it.**
 *
 * ⚠️ **The whole dismissal mechanism went with the button** — `NOTICE_KEY`, the
 * pre-paint script in `layout.tsx`, and the `html[data-notice-done]` rule in
 * `globals.css`. Nothing writes that key any more, so a script still reading it
 * would be machinery the next reader has to disprove. Putting × back means
 * putting all four back **together**: a button without the pre-paint hide pops
 * the bar in after hydration and shoves every page down, which is the failure
 * that design existed to prevent.
 *
 * ⚠️ **The cost, stated rather than discovered:** the bar is now permanent
 * chrome on every page — 63px on a phone, pinned, above a 56px header, with the
 * 58px bottom nav below. **Switching `SITE_NOTICE.enabled` off once the message
 * has done its job matters more than it ever did**, because nothing else can.
 *
 * 🔑 It renders on the server with no state and no effect, so there is nothing
 * left that can hydrate mismatched — the `'use client'` directive came off with
 * the button.
 */
export default function SiteNotice() {
  if (!SITE_NOTICE.enabled) return null;

  return (
    // `role="status"` rather than `alert`: this is information, not a problem,
    // and `alert` interrupts a screen reader mid-sentence for something that
    // does not need interrupting.
    <div className="site-notice" role="status">
      <p className="site-notice-text">
        <strong>{SITE_NOTICE.lead}</strong> {SITE_NOTICE.detail}
      </p>
    </div>
  );
}
