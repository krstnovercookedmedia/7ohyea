import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { emailWrapper, emailLogoUrl } from './email';

/**
 * 🔴 Buying a label never told the customer their parcel had shipped.
 *
 * `/api/admin/shipping` writes `fulfillment_status: 'fulfilled'` STRAIGHT to
 * Supabase, and a direct table write runs no application code — so the shipped
 * email, which lived only in the orders PATCH, never fired for the path a real
 * parcel takes. The manual "enter tracking by hand" route went through the
 * PATCH and worked perfectly, which is why every check of this looked fine.
 * Found 2026-09-12 by a real end-to-end test order.
 */

const read = (...p: string[]) => readFileSync(join(__dirname, '..', ...p), 'utf8');
/** Comments first: prose describing the old bug must not read as the bug. */
const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

const BUY = strip(read('app', 'api', 'admin', 'shipping', 'route.ts'));
const PATCH = strip(read('app', 'api', 'orders', 'route.ts'));
const LIB = strip(read('lib', 'shippedEmail.ts'));

/**
 * The `sendShippedEmail({ … })` argument list, on its own.
 *
 * 🔑 Scoped, because the fulfilment write a few lines above carries
 * `carrier: label.carrier || null` too — so a check against the whole file
 * passes on THAT occurrence while the email is handed something else entirely.
 * Mutation testing is what showed it: replacing the email's arguments with
 * nulls left every assertion green.
 */
const sendArgs = (() => {
  const at = BUY.indexOf('sendShippedEmail({');
  return at < 0 ? '' : BUY.slice(at, BUY.indexOf('});', at));
})();

describe('buying a label emails the customer', () => {
  it('🔴 the buy action actually SENDS, not merely imports', () => {
    // Anchored on the ASSIGNMENT, not just on the call appearing somewhere:
    // `const emailed = false && await sendShippedEmail(...)` keeps the call
    // text and sends nothing, and it survived the looser pattern.
    expect(BUY).toMatch(/const emailed = await sendShippedEmail\(\{/);
  });

  it('sends AFTER the fulfilment write, so a failed write cannot be announced', () => {
    // ⚠️ Anchored on `sendShippedEmail({` — the BUY path's object-literal call —
    // not on the first occurrence in the file. The resend action added
    // 2026-09-16 calls `sendShippedEmail(o)` higher up, so the loose pattern
    // started measuring the wrong one and failed. It found a real ordering
    // (the resend does sit above the write) and drew the wrong conclusion from
    // it; narrowed to the path this test is about, not relaxed.
    const write = BUY.indexOf("fulfillment_status: 'fulfilled'");
    const send = BUY.indexOf('sendShippedEmail({');
    expect(write).toBeGreaterThan(-1);
    expect(send).toBeGreaterThan(write);
  });

  it('passes the label\'s OWN carrier and tracking, not the order\'s stale row', () => {
    // The order row in hand was read before the purchase, so its carrier and
    // tracking are null — reading them back would email "tracking to follow"
    // on a parcel that has a number.
    expect(sendArgs).toMatch(/carrier: label\.carrier/);
    expect(sendArgs).toMatch(/tracking_number: label\.tracking/);
    // And the customer's own address, not the store's.
    expect(sendArgs).toMatch(/email: \(order as OrderRow\)\.email/);
  });

  it('⚠️ checks the result — sendEmail returns false, it does not throw', () => {
    // Unchecked, a refused send leaves the customer in exactly the state this
    // fixes: no email, no record, nothing to find.
    expect(BUY).toMatch(/if \(!emailed\)/);
    expect(BUY).toContain('shipping.label.email_unsent');
  });

  it('awaits it rather than firing and forgetting', () => {
    // A floating promise in a serverless function can be killed the moment the
    // response returns — the same silent loss, one layer down.
    expect(BUY).not.toMatch(/void sendShippedEmail\(/);
  });

  it('an email failure does not fail the purchase', () => {
    // The postage is already bought. The admin must still be told that.
    expect(BUY).toMatch(/return NextResponse\.json\(\{ ok: true, \.\.\.label/);
  });
});

describe('the orders PATCH', () => {
  it('uses the same shared implementation', () => {
    // Two copies would drift on what the email says about the same parcel —
    // the failure `trackingUrl()` already taught this codebase once.
    expect(PATCH).toContain('sendShippedEmail(o)');
    expect(PATCH).not.toContain("renderEmail('shipped'");
  });

  it('🔴 never sends the same shipment twice', () => {
    // Buying a label fulfils the order and emails from there, so a later PATCH
    // restating `fulfilled` must not send a second copy.
    //
    // ⚠️ **Rewritten 2026-09-22, in the change that made the old wording
    // false** — the standing rule, since a test asserting removed behaviour
    // goes red and then goes unread. It used to require the literal
    // `prev...fulfillment_status !== 'fulfilled'`, i.e. it pinned the
    // TRANSITION as the mechanism — and that mechanism is exactly what dropped
    // the tracking number when it arrived after fulfilment.
    //
    // 🔑 The property never moved: one shipment, one email. It is now decided
    // by `shouldSendShipped`, whose own suite pins the no-re-send case
    // directly, so this asserts the route delegates rather than re-deriving it.
    expect(PATCH).toMatch(/shouldSendShipped\(\s*prev/);
    // The `prev` row is still what it reads, which is what makes a repeat
    // detectable at all.
    expect(PATCH).toMatch(/shouldSendShipped\([\s\S]{0,200}fulfillment_status/);
  });
});

describe('the shared sender', () => {
  it('refuses an order with no address instead of sending into the void', () => {
    expect(LIB).toMatch(/if \(!to\) return false/);
  });

  it('names the carrier from the order, never a literal', () => {
    // Three carriers ship from this store; a hardcoded one is wrong on most
    // parcels. The `via Canada Post` in the template editor is sample data.
    expect(LIB).not.toMatch(/via (Canada Post|UPS|Purolator)/);
    expect(LIB).toContain('carrierText');
  });

  it('links the tracking number through trackingUrl()', () => {
    expect(LIB).toContain('trackingUrl(');
  });

  it('says so when there is no tracking number yet', () => {
    // "Mark as shipped" by hand may have none; an empty box reads as broken.
    expect(LIB).toContain('tracking number will follow');
  });

  it('never throws — the postage is already bought', () => {
    expect(LIB).toMatch(/catch \{\s*return false;\s*\}/);
  });
});

describe('the email header carries the logo LOCKUP', () => {
  const html = emailWrapper('<p>hi</p>');
  const img = html.slice(html.indexOf('<img'), html.indexOf('>', html.indexOf('<img')));

  it('renders an <img> with an absolute src', () => {
    expect(img).toMatch(/^<img src="https?:\/\/[^"]+" alt="7OHYEA"/);
  });

  it('🔴 sits on a LIGHT ground, never the brand red', () => {
    // The disc's own red and the brand red of the band this replaced are one
    // step apart on two channels — below the threshold of vision. On that band
    // the disc vanishes into it and leaves a white cross floating in a
    // rectangle, which reads as a broken image rather than a logo.
    const header = html.slice(html.indexOf('<div style="background:#ffffff'), html.indexOf('<img'));
    expect(header).toContain('background:#ffffff');
    expect(header).toContain('border-bottom:1px solid #e5e7eb');
    expect(header).not.toContain('background:#df413f');
  });

  it('🔴 degrades to legible text when images are blocked', () => {
    // Most clients block remote images and style the ALT text with the img's
    // own inline styles. Bold 20px brand red on white is over the 3:1 that
    // covers large type — an empty box would be the alternative.
    expect(img).toContain('alt="7OHYEA"');
    expect(img).toContain('color:#df413f');
    expect(img).toContain('font-weight:700');
    expect(img).toContain('font-size:20px');
  });

  it('⚠️ points at the LIGHT lockup, and the ground is why', () => {
    // Owner's instruction 2026-09-12: the full lockup in the email, the mark
    // alone as the sender avatar. The light colourway has a BLACK wordmark, so
    // it is the one that belongs on the white header — `logo-lockup-dark.png`
    // there would be white-on-white and invisible.
    expect(html).toContain('/logo-lockup-light.png');
    expect(html).not.toContain('logo-lockup-dark');
    // Not the 512px mark either: 29 KB on every order email.
    expect(html).not.toMatch(/["/]logo-mark\.png/);
  });

  it('🔴 is sized by HEIGHT alone, so the alt text is not boxed', () => {
    // This test has been rewritten twice in one day, and both rewrites matter.
    //
    // It first asserted `width="52" height="52"` — and that assertion WAS the
    // bug. A blocked image renders its alt text inside the box the WIDTH
    // declares, so 52px clipped "7OHYEA" to **"7OHY"** in every order
    // confirmation, for every reader whose client blocks images.
    //
    // It then asserted squareness, which was true of the mark and is NOT true
    // of the lockup (4.27:1). Height alone is the invariant that survived both
    // changes: it sizes the picture by its own aspect whatever the artwork is,
    // and leaves the alt text free. 40px, not 52 — see `email.ts` for why.
    expect(img).toContain('height="40"');
    expect(img).toContain('height:40px');
    expect(img, 'a declared width clips the alt text').not.toMatch(/\swidth\s*=/);
    expect(img, 'a declared width clips the alt text').not.toMatch(/[;"]\s*width\s*:/);
  });

  it('the asset it names actually ships', () => {
    // A path with no file is a broken image in every email, and nothing in the
    // build would say so.
    expect(existsSync(join(__dirname, '..', '..', 'public', 'logo-lockup-light.png'))).toBe(true);
  });

  it('EMAIL_LOGO_URL overrides the site origin', () => {
    // During a DNS cutover the storefront domain still answers from the OLD
    // host, so the logo 404s in every email while the deployment is healthy.
    const before = process.env.EMAIL_LOGO_URL;
    try {
      process.env.EMAIL_LOGO_URL = 'https://example.test/x.png';
      expect(emailLogoUrl()).toBe('https://example.test/x.png');
      process.env.EMAIL_LOGO_URL = '';
      expect(emailLogoUrl()).toMatch(/\/logo-lockup-light\.png$/);
    } finally {
      if (before === undefined) delete process.env.EMAIL_LOGO_URL;
      else process.env.EMAIL_LOGO_URL = before;
    }
  });

  it('never emits a double slash between origin and path', () => {
    const before = process.env.NEXT_PUBLIC_SITE_URL;
    try {
      process.env.NEXT_PUBLIC_SITE_URL = 'https://7ohyea.ca/';
      expect(emailLogoUrl()).toBe('https://7ohyea.ca/logo-lockup-light.png');
    } finally {
      if (before === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
      else process.env.NEXT_PUBLIC_SITE_URL = before;
    }
  });
});

// ── The email fires when the LABEL exists, not when the parcel moves ────────
//
// A real customer replied to one asking *"Was order shipped? Don't see any
// confirmation from purolator"* (ORD-MTYVW26V, 2026-09-14). Kyle, relaying it:
// *"don't want people thinking the order has been shipped just because the
// label has been printed"*.
//
// 🔴 **Both send paths run at label time**, and that is not a bug to fix in the
// trigger: buying the label is the moment the admin is at the screen, and
// waiting for a carrier scan would mean a second job and a customer told
// nothing for a day. What has to change is the PROMISE. "Your order has
// shipped" is a claim about the carrier; the carrier has not seen it yet, so
// the customer checks the tracking link, finds nothing, and emails.
describe('the shipped email promises only what has happened', () => {
  // 🔑 Comments stripped FIRST. The template now carries a note explaining that
  // "has shipped" and "on its way" are the wordings being banned — and an
  // absence check reads that note as the bug. This repo has tripped over its
  // own prose five times (`cron.test.ts`, `dbFallback.test.ts`,
  // `shippingCopy.test.ts`, `siteNotice.test.ts`, and here); assume it applies
  // to any new absence assertion.
  const templates = strip(read('lib', 'emailTemplates.ts'));
  const tpl = templates.slice(templates.indexOf('shipped: {'));
  const shipped = tpl.slice(0, tpl.indexOf('abandoned_cart:'));

  // ⚠️ Rewritten 2026-09-15 in the same change that made it false, per the
  // standing rule. The first pass at this said "packed and on its way", and
  // Kyle asked again — marked URGENT — for *"your order has been processed and
  // will ship soon"*. He was right and the first wording was half a fix: "on
  // its way" still says the parcel is MOVING, which is the exact claim he
  // objected to. The property being pinned has not moved, only the sentence
  // that satisfies it.
  it('🔴 does not claim the parcel has shipped or is moving', () => {
    expect(shipped).not.toMatch(/has shipped/i);
    expect(shipped).not.toMatch(/on its way/i);
    expect(shipped).not.toMatch(/\bdispatched\b/i);
  });

  it('🔴 says processed and will ship soon, which is what is true at label time', () => {
    expect(shipped).toMatch(/has been processed and will ship soon/i);
    expect(shipped).toMatch(/subject: 'Your order has been processed/);
  });

  // 🔴 A saved row in `email_templates` BEATS the code (renderEmail reads it and
  // falls back to the default only when there is none), so a template that was
  // ever opened and saved in /admin → Emails would keep sending the old wording
  // no matter what this file says — the change would deploy and nothing would
  // happen, with nothing anywhere reporting it. The migration clears it.
  it('🔴 ships a migration that clears any saved override of this template', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/2026_09_shipped_email_template_reset.sql'), 'utf8');
    expect(sql).toMatch(/from public\.email_templates/);
    expect(sql).toMatch(/key = 'shipped'/);
    // Scoped to this one key: the other six templates may have been customised
    // on purpose and are none of this migration's business.
    expect(sql).not.toMatch(/delete from public\.email_templates\s*;/i);
    // Guarded, so replaying onto a fresh project where the table does not exist
    // yet does not abort the run.
    expect(sql).toMatch(/to_regclass\('public\.email_templates'\)/);
  });

  // 🔑 The half that actually answers the customer's question. Kyle asked only
  // for the headline, but the headline is not what made him write in — he
  // clicked a tracking link that showed nothing. A `pre_transit` parcel is
  // normal (`trackingStatus.ts` treats a Shippo 404 as exactly that), and
  // saying so in the email is the difference between a support reply and none.
  it('🔴 sets the expectation that tracking lags the label', () => {
    const src = readFileSync(join(process.cwd(), 'src/lib/shippedEmail.ts'), 'utf8');
    const block = src.slice(src.indexOf('const trackingBlock'));
    const body = block.slice(0, block.indexOf('try {'));
    expect(body).toMatch(/scans the parcel/i);
    expect(body).toMatch(/normal for the link to show nothing/i);
    // Named from the order, never a literal — the store ships three carriers.
    // ⚠️ This required the exact text `${carrier || 'the carrier'}` and went
    // red when the value began being escaped on the way in. It pinned the
    // SPELLING; the property is that the name is interpolated from the order
    // and falls back when the order has none. Rewritten in the change that
    // made it false, per the standing rule — and still checked, because the
    // `not.toMatch` below is what actually forbids a hardcoded carrier.
    expect(body).toMatch(/\$\{carrier(Html)? \|\| 'the carrier'\}/);
    expect(body).not.toMatch(/Purolator|Canada Post|UPS/);
  });
});

// ── Re-sending it ──────────────────────────────────────────────────────────
//
// 🔴 A failed send could not be retried AT ALL. Both paths treat email as
// best-effort — `sendEmail` returns false rather than throwing, so a rejection
// never fails a label purchase — and the order is left `fulfilled` either way.
// The orders PATCH then refuses to re-send, because it gates on the TRANSITION
// to fulfilled and that has already happened. So the customer never got it,
// permanently, with only an `error_log` row to say so. Reported 2026-09-16:
// about four customers in one day.
describe('resending an order email', () => {
  // 🔴 **Moved 2026-09-18 from `/api/admin/shipping` to `/api/admin/order-email`,
  // and this block moved with it** — the standing rule, since a test asserting
  // removed behaviour goes red and then goes unread.
  //
  // The reason for the move: the admin gained a panel that re-sends any of an
  // order's three emails and shows what was actually sent, and two routes for
  // one user-visible action is the plumbing half of the duplication this
  // codebase keeps paying for. **The properties being pinned did not change.**
  const ROUTE = strip(read('app', 'api', 'admin', 'order-email', 'route.ts'));
  const PANEL = strip(read('app', 'admin', 'page.tsx'));

  it('exists, and goes through the one shared sender', () => {
    // A second copy of the email would drift on what it says about the same
    // parcel — the failure `trackingUrl()` already taught this codebase.
    expect(ROUTE).toContain('sendShippedEmail(');
    expect(ROUTE).not.toMatch(/renderEmail\('shipped'/);
  });

  it('🔴 changes nothing about the order', () => {
    // It is a recovery, not a state change: no status, no stock, no points. A
    // re-send that re-ran the fulfilment side effects would hand back stock or
    // re-award points on an order that never moved.
    expect(ROUTE).not.toMatch(/\.update\(/);
    expect(ROUTE).not.toMatch(/releaseStock|awardOrderPoints|statusEffects/);
  });

  it('🔴 refuses to assert a state the order is not in', () => {
    // "Your order has been processed" for a parcel nobody has packed is worse
    // than no email, and it is the mistake a button beside a row invites. The
    // payment half is the same error in the other direction: told the money
    // arrived, a customer stops paying.
    expect(ROUTE).toMatch(/fulfillment_status !== 'fulfilled'/);
    expect(ROUTE).toMatch(/payment_status !== 'paid'/);
    const at = ROUTE.indexOf('const refuse = refuseReason');
    expect(at).toBeGreaterThan(-1);
    // Before anything is sent, or the guard is decoration.
    expect(at).toBeLessThan(ROUTE.indexOf('sendOne('));
  });

  it('🔴 only an ORDER email may be re-sent this way', () => {
    // TemplateKey also covers password_reset, which mints a credential-bearing
    // link. An order permission must not buy the ability to fire one at a
    // customer.
    expect(ROUTE).toMatch(/isOrderEmailKind\(kind\)/);
  });

  it('🔴 the content comes from the order row, never the request', () => {
    // Otherwise an admin session becomes a way to send arbitrary HTML from the
    // store's own DKIM-signed domain. Same property as the campaign test-send.
    const body = ROUTE.slice(ROUTE.indexOf('let body:'), ROUTE.indexOf('const sb = createServiceClient'));
    expect(body).not.toMatch(/body\.(html|subject|to|email|recipient)/);
    expect(ROUTE).toMatch(/from\('orders'\)\.select\(COLUMNS\)/);
  });

  it('reports a refusal instead of claiming it sent', () => {
    // sendEmail returns false; treating that as success is the exact bug this
    // button exists to undo.
    expect(ROUTE).toMatch(/if \(!sent\)/);
    expect(ROUTE).toMatch(/status: 502/);
  });

  it('is gated on the orders permission', () => {
    // Whoever fulfils orders has to be able to press it.
    expect(ROUTE).toMatch(/requirePerm\(req, 'orders'\)/);
  });

  it('🔴 the panel checks the response rather than assuming it worked', () => {
    const fn = PANEL.slice(PANEL.indexOf('const resend = async (kind: OrderEmailKind)'));
    expect(fn.slice(0, 900)).toContain('res.ok');
    expect(fn.slice(0, 900)).toContain("'/api/admin/order-email'");
  });

  it('⚠️ offers all three emails, not just the shipped one', () => {
    // The panel it replaced could re-send SHIPPED only. The other two had no
    // recovery at all: a customer who never got their receipt was told to
    // place the order again.
    expect(PANEL).toMatch(/ORDER_EMAIL_KINDS\.map\(kind =>/);
  });

  it('⚠️ the old route no longer carries a second copy', () => {
    expect(strip(read('app', 'api', 'admin', 'shipping', 'route.ts')))
      .not.toMatch(/action === 'resend-shipped-email'/);
  });
});
