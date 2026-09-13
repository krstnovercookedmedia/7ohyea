'use client';

import { useState } from 'react';
import { SITE_NOTICE, NOTICE_KEY } from '@/lib/siteNotice';

/**
 * The site-wide notice bar.
 *
 * 🔴 A BAR, NOT A POPUP, and that was a decision rather than a default. The
 * storefront already overlays the age gate on a first visit, so a modal here
 * would mean two things to dismiss before a customer ever sees a product — and
 * the second one carries less weight than the first, so it is the one that gets
 * clicked away unread. A bar is read in passing and costs nobody a click.
 *
 * 🔴 IT IS SERVER-RENDERED AND HIDDEN BEFORE PAINT, the same mechanism as the
 * age gate. The alternatives are both visibly wrong:
 *   - render nothing until an effect reads localStorage → the bar pops in after
 *     hydration and shoves the whole page down, on every first load;
 *   - read localStorage in the state initialiser → the server renders one thing
 *     and the client another, which React 19 reports as a hydration error (the
 *     trap `blogView.ts` already records).
 * So the markup is always there, and the inline script in `layout.tsx` stamps
 * `data-notice-done="1"` on <html> before first paint for anyone who has
 * dismissed it. CSS hides it on that attribute. React agrees a moment later.
 */
export default function SiteNotice() {
  const [gone, setGone] = useState(false);

  if (!SITE_NOTICE.enabled || gone) return null;

  const dismiss = () => {
    // The attribute first, so the bar is gone on the next navigation even if
    // the write below throws — a browser with site data blocked should still
    // get a working dismiss for this session rather than a button that
    // visibly does nothing.
    document.documentElement.setAttribute('data-notice-done', '1');
    setGone(true);
    try {
      localStorage.setItem(NOTICE_KEY, '1');
    } catch {
      // Private mode, or site data blocked. The bar comes back next visit,
      // which is the right failure: showing it again is a minor annoyance,
      // and throwing here would take the page down with it.
    }
  };

  return (
    // `role="status"` rather than `alert`: this is information, not a problem,
    // and `alert` interrupts a screen reader mid-sentence for something that
    // does not need interrupting.
    <div className="site-notice" role="status">
      <p className="site-notice-text">
        <strong>{SITE_NOTICE.lead}</strong> {SITE_NOTICE.detail}
      </p>
      <button
        type="button"
        className="site-notice-x"
        onClick={dismiss}
        // The icon is a glyph, so the button needs its own name — "×" is
        // announced as "times" or skipped entirely.
        aria-label="Dismiss this notice"
      >
        {/* aria-hidden so the glyph is not read out on top of the label. */}
        <span aria-hidden="true">×</span>
      </button>
    </div>
  );
}
