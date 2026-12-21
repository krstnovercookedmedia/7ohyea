// The shop is told when a review is waiting to be approved.
//
// Owner, 2026-10-30: *"Add an email notification to 7ohyea@gmail.com when
// someone leaves a review that needs to be approved"*.
//
// 🔑 **Nothing else announces one.** `/api/reviews` inserts `approved: false`
// — always; `reviewPending.test.ts` pins that, and it is what makes the
// subject line's claim true rather than a guess — so a review sat invisible
// until somebody happened to open `/admin` → Reviews. The customer had
// meanwhile been told it is "waiting to be approved", so the delay was a
// promise the shop made and had no way of hearing about.
//
// These assert the PROPERTIES that make the notice safe and useful, not the
// wording: it goes out after a successful insert, it can never fail the
// submission, the address comes from `adminEmails()`, every customer-supplied
// value is escaped, the link is absolute, and a refused send is reported.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Comments stripped first. This file's own prose and the route's both quote
// the things these checks look for — `escapeHtml`, `adminEmails`, the scopes —
// so a raw-source check passes against a mutant that deleted the call and left
// the paragraph explaining it. `noComments()`, for the umpteenth time here.
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const ROUTE = 'src/app/api/reviews/route.ts';
const route = () => read(ROUTE);

/**
 * The body of `notifyAdminOfReview`.
 *
 * ⚠️ Anchored on the declaration and stopped at the end of the file, with a
 * size assertion — it is the last function in the route today, and if anything
 * is ever added below it this window must be re-cut rather than silently
 * growing to cover somebody else's code. *Slice to the boundary you mean, and
 * check you found it.*
 */
function notifyFn(): string {
  const src = route();
  const at = src.indexOf('async function notifyAdminOfReview');
  expect(at, 'notifyAdminOfReview moved or was renamed — re-anchor this').toBeGreaterThan(-1);
  const body = src.slice(at);
  expect(body.length, `the notify window is ${body.length} chars — re-anchor it`).toBeLessThan(4000);
  return body;
}

/** The POST handler, from its declaration to the function after it. */
function postFn(): string {
  const src = route();
  const at = src.indexOf('export async function POST');
  expect(at, 'POST moved — re-anchor this').toBeGreaterThan(-1);
  const after = src.slice(at + 1);
  const rel = after.search(/\nexport |\nasync function |\nfunction /);
  expect(rel, 'nothing follows POST — re-anchor this').toBeGreaterThan(-1);
  return after.slice(0, rel);
}

describe('a submitted review reaches the shop', () => {
  it('🔴 notifies after a review is submitted', () => {
    expect(postFn()).toMatch(/notifyAdminOfReview\s*\(/);
  });

  it('🔴 notifies only AFTER the insert succeeded', () => {
    // A notice sent before the row is stored can announce a review that was
    // never saved — the owner opens /admin and finds nothing, which reads as
    // the panel being broken rather than the insert having failed.
    const post = postFn();
    // ⚠️ Anchored on the GUARD, not on the shape of what it returns. This read
    // `if (error) return NextResponse.json` and went red the day that branch
    // grew a body — it pinned the spelling, where the property is only that
    // the notification comes after the row is known to be stored. Rewritten in
    // the change that made it false, per the standing rule.
    const err = post.search(/if\s*\(error\)/);
    const notify = post.indexOf('notifyAdminOfReview');
    expect(err, 'the insert error check moved — re-anchor this').toBeGreaterThan(-1);
    expect(notify).toBeGreaterThan(err);
  });

  it('🔴 the route has a duration budget that covers the send', () => {
    // It ran on the platform's 10s default until the notification was added.
    // `sendEmail` retries a 429 three times with up to 2s of backoff — a real
    // state for this store — and an overrun kills the function AFTER the row is
    // stored: the customer sees a failure for a review that saved, writes it
    // again, and the shop gets a duplicate. Same value as /api/orders.
    const m = route().match(/export const maxDuration = (\d+)/);
    expect(m, 'the reviews route declares no maxDuration').not.toBeNull();
    expect(Number(m![1])).toBeGreaterThanOrEqual(30);
  });

  it('🔴 can never fail the submission', () => {
    // The row is stored and the customer's screen is about to say so. A throw
    // here would tell somebody their review did not send when it did — and
    // they would write it again. Its own try, its own report.
    const fn = notifyFn();
    expect(fn).toMatch(/try\s*\{/);
    expect(fn).toMatch(/catch\s*\(\s*\w+\s*\)/);
    // The catch must actually swallow: a rethrow would defeat the try.
    expect(fn).not.toMatch(/catch\s*\(\s*\w+\s*\)\s*\{[^}]*\bthrow\b/);
  });

  it('🔴 sends to adminEmails(), never a hardcoded address', () => {
    // One address to change, shared with the new-order alert and the form
    // inquiries. A literal would fail `contactEmail.test.ts` anyway — and more
    // to the point it would follow the codebase to a future owner.
    const fn = notifyFn();
    expect(fn).toMatch(/adminEmails\s*\(\s*\)/);
    expect(fn).not.toMatch(/[\w.+-]+@[\w.-]+\.\w+/);
  });

  it('⚠️ does nothing when no admin address is configured', () => {
    // `adminEmails()` has no fallback address by design and reports
    // `config.adminEmail` when unset. Sending to an empty list is a Resend
    // rejection on every single review.
    expect(notifyFn()).toMatch(/if\s*\(\s*!to\.length\s*\)\s*return/);
  });
});

describe('what it says is safe to read', () => {
  it('🔴 escapes every customer-supplied value', () => {
    // Name, role, address and comment are attacker-controlled text going into
    // an HTML mail. That this one is read only by the shop is not a
    // mitigation — it is the reason it matters, because the reader trusts it.
    const fn = notifyFn();
    for (const f of ['r.name', 'r.role', 'r.email', 'r.comment']) {
      expect(fn, `${f} reaches the mail unescaped`).toMatch(
        new RegExp(`escapeHtml\\(\\s*${f.replace('.', '\\.')}\\s*\\)`),
      );
    }
  });

  it('🔴 escapes the product name too', () => {
    // It comes from `products.name`, which is admin-editable — the same rule
    // `orderItemsHtml` follows, and for the same reason: an unescaped `<` in
    // one breaks the markup of every mail that names it.
    expect(notifyFn()).toMatch(/escapeHtml\(\s*productName\s*\)/);
  });

  it('🔴 builds the admin link absolutely', () => {
    // A relative path in an email resolves against nothing and is dead on
    // arrival — `emailLinks.test.ts` exists because the order email's own Pay
    // button once fell back to the preview origin, which carries Vercel
    // Authentication, and sent a paying customer to a login page.
    const fn = notifyFn();
    expect(fn).toMatch(/absoluteUrl\(/);
    expect(fn).not.toMatch(/href="\//);
    expect(fn).not.toMatch(/NEXT_PUBLIC_SITE_URL/);
  });

  it('⚠️ falls back to the product id rather than failing', () => {
    // `getProducts()` falls back to the bundled catalogue rather than
    // throwing, but it reads a database — this must not be the thing that
    // stops the mail going out, and the id is a readable slug on its own.
    const fn = notifyFn();
    const at = fn.indexOf('let productName');
    expect(at, 'the product-name lookup moved — re-anchor this').toBeGreaterThan(-1);
    const block = fn.slice(at, fn.indexOf('const stars'));
    expect(block.length, `the lookup window is ${block.length} chars`).toBeLessThan(500);
    expect(block).toMatch(/productName\s*=\s*r\.product_id/);
    expect(block).toMatch(/catch\s*\{/);
  });
});

describe('a notice that did not send is visible', () => {
  it('🔴 reads the send result rather than assuming it worked', () => {
    // `sendEmail` RETURNS false rather than throwing — the rule this repo
    // keeps relearning. Unread, the one failure that matters here (the shop
    // never hearing about a review) looks exactly like nobody having written
    // one.
    const fn = notifyFn();
    expect(fn).toMatch(/const sent = await sendEmail\(/);
    expect(fn).toMatch(/if\s*\(\s*!sent\s*\)/);
  });

  it('🔴 reports a refused send', () => {
    const fn = notifyFn();
    const at = fn.indexOf('if (!sent)');
    expect(at, 'the send-result check moved — re-anchor this').toBeGreaterThan(-1);
    const block = fn.slice(at, at + 400);
    expect(block).toMatch(/reportError\(\s*'review\.notify_unsent'/);
  });

  it('🔴 reports a thrown failure under its own scope', () => {
    // `record_error` fingerprints on the scope + message, so sharing one with
    // the refused-send row would merge "the provider said no" into "something
    // threw" under a single count.
    const fn = notifyFn();
    const at = fn.lastIndexOf('catch');
    const block = fn.slice(at);
    expect(block).toMatch(/reportError\(\s*'review\.notify'/);
  });

  it('⚠️ neither row alerts', () => {
    // These are developer-facing counts on /admin/dev → Errors, not mail. A
    // row that emails on every occurrence is how a log stops being read — the
    // trap `shipping.clickship.labelshape` cost 125 occurrences to learn.
    const fn = notifyFn();
    const calls = fn.match(/reportError\([\s\S]*?\}\s*\)/g) ?? [];
    expect(calls.length).toBe(2);
    for (const c of calls) expect(c).toMatch(/alert:\s*false/);
  });
});

describe('the mail is logged like every other', () => {
  it('🔴 declares its kind', () => {
    // `emailLog.test.ts` sweeps every call site for one, because a row landing
    // under a default kind answers nothing on the Emails screen.
    expect(notifyFn()).toMatch(/kind:\s*'admin_review'/);
  });

  it('🔴 the kind is registered in both places', () => {
    // The union is what typechecks; the label is what the screen renders. A
    // kind in the union alone prints a raw token at the owner.
    const log = read('src/lib/emailLog.ts');
    expect(log).toMatch(/\|\s*'admin_review'/);
    expect(log).toMatch(/admin_review:\s*'[^']+'/);
  });

  it("⚠️ is NOT resendable from an order's row", () => {
    // `ORDER_EMAIL_KINDS` is the three rebuilt from the order as it stands
    // now. A review has no order behind it to rebuild from.
    const log = read('src/lib/emailLog.ts');
    const at = log.indexOf('export const ORDER_EMAIL_KINDS');
    const line = log.slice(at, log.indexOf('\n', at));
    expect(line).not.toContain('admin_review');
  });
});
