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
  detail: 'Tax is now added at checkout — your total lands about the same.',
} as const;

/*
 * 🔴 THE LENGTH WAS MEASURED, NOT JUDGED BY EYE, and it decided the wording.
 * `scratchpad/notice-candidates.js` swaps each candidate into the real element
 * — real font, real padding, real button width — and reports the rendered
 * height, so one page load compares them all.
 *
 *   320px   "…than they were / works out about the same"   73px, 3 lines
 *           "…lower than before. / …lands about the same"  73px, 3 lines
 *           THIS ONE                                       55px, 2 lines
 *   360px   the first is still 3 lines; this one is 2
 *   390px+  every candidate fits 2
 *
 * This bar sits at the top of EVERY page, so its height comes straight off the
 * opening screen — and `/shop` spent real work getting the first product card
 * to 421px on a phone. The third line cost 18px of that for nothing a shorter
 * sentence does not say. **Re-measure before lengthening this**, which is the
 * lesson the dispatch countdown already recorded after "order and pay within"
 * cost it a line.
 *
 * "now" is load-bearing in the second sentence: it is the word that says
 * something CHANGED, which is what lets "Prices are lower" be understood as
 * lower *than they were* without spending the characters to say so.
 */

/**
 * 🔴 THE KEY CARRIES A VERSION, AND THAT IS NOT DECORATION.
 *
 * Dismissal is permanent per browser. Reuse this key for a different message
 * later and every customer who dismissed the pricing notice never sees the next
 * one — a bar that silently reaches nobody, with nothing on any screen saying
 * so. **Changing the message means changing this key in the same edit.**
 * Pinned by `siteNotice.test.ts`, which fails if the copy moves and the key
 * does not.
 */
export const NOTICE_KEY = '7oh_notice_pricing_v1';
