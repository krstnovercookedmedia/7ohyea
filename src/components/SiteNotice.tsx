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

  /**
   * 🔴 DISMISSAL LASTS THE SESSION, NOT FOR EVER (Andrew, 2026-09-13: "one
   * thing I noticed is that the banner disappears after seeing it once").
   *
   * It shipped on `localStorage`, which meant one click retired the message
   * permanently in that browser — and the audience for it is the RETURNING
   * customer, who comes back days later to a store whose prices have moved and
   * no longer has any explanation on screen. Reading a notice once is not the
   * same as having understood it, and a permanent dismiss quietly assumed the
   * two were equal.
   *
   * `sessionStorage` is the fix and is the whole change: the bar stays gone
   * while they browse — clicking × still has to mean something, and on a phone
   * this is 55px of sticky chrome — and it is back on the next visit, for as
   * long as `SITE_NOTICE.enabled` is true. That switch is what ends the
   * message, not a click.
   *
   * ⚠️ It is per-TAB, which is a property rather than a compromise: a second
   * tab is a second arrival, and this is a notice about the shop rather than a
   * cookie banner. Nothing here needs to be remembered across them.
   *
   * ⚠️ The pre-paint script in `layout.tsx` must read the same storage area.
   * Split them and the symptom is the one that hides itself — dismissing looks
   * like it worked, and the bar is back on the very next page load, for ever.
   * Pinned by `siteNotice.test.ts`.
   */
  const dismiss = () => {
    // The attribute first, so the bar is gone on the next navigation even if
    // the write below throws — a browser with site data blocked should still
    // get a working dismiss for this session rather than a button that
    // visibly does nothing.
    document.documentElement.setAttribute('data-notice-done', '1');
    setGone(true);
    try {
      // 🔴 sessionStorage, NOT localStorage — see the note above `dismiss`.
      sessionStorage.setItem(NOTICE_KEY, '1');
    } catch {
      // Private mode, or site data blocked. The bar comes back on the next
      // page load, which is the right failure: showing it again is a minor
      // annoyance, and throwing here would take the page down with it.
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
