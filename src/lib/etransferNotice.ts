// 🔴 THE E-TRANSFER ADDRESS CHANGED, AND A RETURNING CUSTOMER WILL NOT READ IT.
//
// Owner, 2026-10-09, of the pay-by-e-Transfer panel: *"Put something in light
// yellow color maybe that says 'new' or existing customers are not going to
// notice. We can leave it like that for a couple weeks"*, and of the payment
// picker one screen earlier: *"Maybe could have this in bold too"* ·
// *"With a 'new' beside it for now"*.
//
// 🔑 The address moved to a new business account on 2026-10-09, and anyone who
// has paid by e-Transfer before has the OLD one saved as a payee in their
// banking app. They do not re-read a field they have used five times — they tap
// the saved payee. So the money lands in the account the owner has moved off,
// and nothing on any screen, in any log, or in the orders table says so: from
// the store's side it is simply an order that was never paid.
//
// ⚠️ **The badge is the whole mitigation, because there is no other one.**
// Deliberately NOT sent as an announcement email — the owner decided against it
// on 2026-10-09: *"I'm thinking it might actually be ok that some existing
// customers still send payments to my personal account to spread things out a
// bit. We'll see how many people switch over, if there's still too many people
// not getting the memo we'll have to send that email out."* So this is the only
// thing telling a repeat customer to look again.
//
// 🔴 **A BOOLEAN, never a date read at render.** `/cart` is a client component
// that is also server-rendered, so a `Date.now()` in the render path can be
// baked in at build time or differ between SSR and hydration — the `blogView.ts`
// trap. The *test* carries the clock instead (see `etransferNotice.test.ts`):
// it fails the build once `NEW_BADGE_DAYS` have passed, which forces somebody to
// decide rather than letting a stale "NEW" sit there for months. A badge that is
// permanently on is a badge nobody sees, the same rule this repo already records
// for a permanently-red pipeline.

/** Flip to `false` to retire the badge. That is the whole switch. */
// Retired 2026-11-14 (owner): the change has been live three weeks.
export const ETRANSFER_ADDRESS_IS_NEW = false;

/**
 * The day the e-Transfer details last changed — read only by the test, never
 * by a render.
 *
 * ⚠️ **Moved forward on 2026-10-25, and for a real change rather than to
 * silence the test.** It was `2026-10-09`, the day the address moved, and that
 * window was four days from expiring. On the 25th the account came off Interac
 * **autodeposit**, so there is now a security question the customer has to set
 * (`etransferPayment.ts`) — a second thing a returning customer has never had
 * to do, arriving before they had finished noticing the first. The chip points
 * at both.
 *
 * 🔴 This is the only legitimate reason to move this date: a NEW fact the
 * customer has to notice. Moving it because the build went red is the thing
 * the test exists to prevent.
 */
export const ETRANSFER_CHANGED_ON = '2026-10-25';

/** "A couple weeks", with a few days of slack. The test fails after this. */
export const NEW_BADGE_DAYS = 21;

/**
 * The chip's wording. Short on purpose: it sits inside a row that already
 * truncates a long value on a phone, so anything longer competes with the
 * address it is pointing at.
 */
export const ETRANSFER_NEW_LABEL = 'NEW';

/**
 * ⚠️ The chip carries its OWN ground, which is what lets one style serve every
 * surface it appears on — the dark red `--forest` panel on `/cart`, the cream
 * `--warn-bg` panel on the order page, and the white/sage payment picker. A
 * translucent or text-only badge would have to be re-tuned per background and
 * would be illegible on at least one of the three.
 *
 * Measured: `#3d2c00` on `#ffe9a8` is **11.2:1**, which the 10px size needs.
 * Pale yellow is the owner's own word for it and it is the one hue this
 * storefront does not already use for something else — red means stop, amber
 * means "expected, don't worry", green means fine.
 */
export const NEW_CHIP = {
  background: '#ffe9a8',
  color: '#3d2c00',
  border: '1px solid #e8c766',
} as const;
