// The site-wide notice bar — one message, switched on and off here.
//
// Added 2026-09-13 for the repricing: every listed price came down so that the
// tax now added at checkout lands the customer near where they were before.
// The audience is the RETURNING Wix customer, who would otherwise see a lower
// sticker price, then tax on top, and read the second half as a bait-and-switch.
//
// ⚠️ Import-free, because `layout.tsx` interpolates `NOTICE_KEY` into a script
// that runs before first paint. Same rule as `shippingRates.ts` / `packStock.ts`.

/**
 * 🔴 WHAT THIS MAY AND MAY NOT SAY.
 *
 * `taxCopy.test.ts` is the authority and it fails the build on two things: any
 * claim that tax is INCLUDED (it is not — prices are pre-tax and checkout adds
 * it), and any NAMED RATE. The rate belongs to the province and spans 5% in
 * Alberta to 15% in New Brunswick, Newfoundland and PEI, so a figure here is
 * wrong for most of the country.
 *
 * ⚠️ It also states an OUTCOME ("about the same"), which is the one claim here
 * a customer can check against their own receipt. Whether it holds depends on
 * how far prices actually came down against the ten-point spread of provincial
 * rates: a 12% cut lands Alberta ~8% cheaper and New Brunswick ~1% dearer, so
 * "about the same" is honest across the range. A much smaller cut would make it
 * false for the Atlantic provinces — **if the reduction was under about 10%,
 * reword this to the mechanism alone and drop the outcome.**
 */
export const SITE_NOTICE = {
  /** The one switch. Set false and the bar is gone from every page next deploy. */
  enabled: true,

  /**
   * Deliberately two sentences in two elements. The first is the news and is
   * what a customer needs in the half-second they spend on a bar at the top of
   * a page; the second is the reassurance, and it is what stops "tax added at
   * checkout" reading as a price rise on its own. Neither is hidden on a phone
   * — ~99% of traffic is mobile, so hiding the reassurance there would remove
   * it from nearly everyone it is for. The cost is a second line at phone
   * width, measured and accepted.
   */
  lead: 'Prices are lower.',
  detail: 'Tax is added at checkout — your total lands about the same as before.',
} as const;

/*
 * 🔴 THE LENGTH WAS MEASURED, NOT JUDGED BY EYE, and it decided the wording.
 * `scratchpad/notice-candidates.js` swaps each candidate into the real element
 * — real font, real padding, real button width — and reports the rendered
 * height, so one page load compares them all.
 *
 *   320px   "…than they were / works out about the same"   73px, 3 lines
 *           "…lower than before. / …lands about the same"  73px, 3 lines
 *           "Tax is NOW added … about the same AS BEFORE"  73px, 3 lines
 *           THIS ONE                                       55px, 2 lines
 *   360px   the three-line candidates all drop to 2
 *   390px+  every candidate fits 2
 *   768px   44px, 1 line   ·   1280px   46px, 1 line
 *
 * This bar sits at the top of EVERY page, so its height comes straight off the
 * opening screen — and `/shop` spent real work getting the first product card
 * to 421px on a phone. The third line cost 18px of that for nothing a shorter
 * sentence does not say. **Re-measure before lengthening this**, which is the
 * lesson the dispatch countdown already recorded after "order and pay within"
 * cost it a line.
 *
 * 🔑 "AS BEFORE" REPLACED "NOW", AND THE TRADE WAS FORCED BY THAT THIRD LINE.
 * The owner asked for "…lands about the same **as before**" (2026-09-13). Added
 * on top of "Tax is **now** added", it is the 73px row above — so something had
 * to come out, and this file previously recorded "now" as load-bearing: the word
 * that says something CHANGED, which is what lets "Prices are lower" be read as
 * lower *than they were*.
 * That reasoning stands and is exactly why "now" is the right thing to drop:
 * **"as before" does the same job more directly**, on the half of the sentence
 * where the comparison actually matters — the total the customer pays, not the
 * mechanism. Two words for one, and it is the owner's own phrasing.
 * ⚠️ So do not "restore" `now` on the strength of the old note. Putting both
 * back is the 73px measurement above.
 */

/**
 * 🔴 THERE IS NO DISMISSAL, AND THEREFORE NO STORAGE KEY (owner, 2026-09-13:
 * "remove close button in banner").
 *
 * This file used to export `NOTICE_KEY = '7oh_notice_pricing_v1'`, read by a
 * pre-paint script in `layout.tsx` and by the × in `SiteNotice.tsx`. All three
 * are gone together: with no button, nothing writes the key, and a script still
 * reading it would be machinery the next reader has to disprove before touching
 * anything here.
 *
 * ⚠️ **`enabled` below is now the ONLY way this message ends.** A customer
 * cannot clear it, so leaving it on past its usefulness costs 63px of sticky
 * chrome on every page of a store whose traffic is ~99% phone. Switch it off
 * once the repricing has stopped being news.
 *
 * 🔑 If a × is ever wanted back, it needs **all four pieces in one change** —
 * key, pre-paint script, the `html[data-notice-done]` rule in `globals.css`,
 * and the button. A button alone renders nothing on the server and pops the bar
 * in after hydration, shoving every page down on load; reading storage in a
 * state initialiser is a hydration mismatch. Both failures are what that design
 * existed to avoid, and both look like a working dismiss while you build them.
 * The versioned key mattered for the same reason it always did: dismissal was
 * sticky, so a later message reusing the key would reach nobody who had cleared
 * the last one.
 */
