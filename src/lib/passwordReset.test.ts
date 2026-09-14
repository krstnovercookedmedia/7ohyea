// Customer password reset.
//
// Reported 2026-09-14 by the client: *"doesn't look like the password reset is
// working for anyone, no one is getting the email, can we please try to sort
// this asap"*.
//
// 🔑 The cause was never in this repo's email code. `resetPasswordForEmail()`
// asks SUPABASE to send the mail, and Supabase's built-in SMTP is documented as
// development-only and rate limited to a couple of messages an hour — so it
// delivers to the first person who asks and to nobody after. Every other email
// the store sends goes through Resend; this one alone did not, which is exactly
// why verifying the sending domain at the cutover fixed everything except this.
//
// The tests below are mostly about the two ways the replacement could be worse
// than the bug: a recovery token mailed to an attacker's page, and a failure
// that goes unreported all over again.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resetRedirectTo, RESET_EXPIRY_TEXT } from './passwordReset';
import { DEFAULT_TEMPLATES } from './emailTemplates';
import { LIMITS } from './rateLimitPublic';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const ROUTE = src('src/app/api/account/forgot-password/route.ts');
const PAGE = src('src/app/account/forgot-password/page.tsx');
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

describe('where the reset link is allowed to land', () => {
  it('🔴 the redirect is built from CONFIG, never from the request', () => {
    // This value receives a WORKING recovery token in its URL fragment. Taking
    // it from the request body — or from the Origin header, equally
    // attacker-controlled on a public endpoint — mails a live token for
    // somebody else's account to a page the attacker chose. Account takeover
    // with no credential at all.
    const r = noComments(ROUTE);
    expect(r).toMatch(/redirectTo: resetRedirectTo\(\)/);
    // Nothing may read a destination off the caller.
    expect(r).not.toMatch(/redirectTo:\s*(body|req|origin|headers)/i);
    expect(r).not.toMatch(/headers\.get\(['"]origin/i);
    // And the helper itself reads only the environment.
    const lib = noComments(src('src/lib/passwordReset.ts'));
    expect(lib).toMatch(/process\.env\.NEXT_PUBLIC_SITE_URL/);
    expect(lib).not.toMatch(/function resetRedirectTo\([^)]+\)/);
  });

  it('lands on the page that can actually set a password', () => {
    // A link that lands anywhere else signs the customer in and never shows
    // them the form, which reads as the reset silently not working.
    expect(resetRedirectTo()).toMatch(/\/account\/reset-password$/);
  });

  it('does not double the slash when SITE_URL carries a trailing one', () => {
    const prev = process.env.NEXT_PUBLIC_SITE_URL;
    process.env.NEXT_PUBLIC_SITE_URL = 'https://7ohyea.ca/';
    expect(resetRedirectTo()).toBe('https://7ohyea.ca/account/reset-password');
    process.env.NEXT_PUBLIC_SITE_URL = prev;
  });
});

describe('the route cannot be used to enumerate customers', () => {
  it('🔴 answers the same on every path', () => {
    // "No account with that address" turns this form into a way to test which
    // of your customers shop here, and for this store that discloses a drug
    // purchase. The page already promises the same thing in words.
    const r = noComments(ROUTE);
    expect(r).toMatch(/const ok = \(\) => NextResponse\.json\(\{ ok: true \}\)/);
    // Every early return goes through it — no bare error responses.
    expect(r).not.toMatch(/status:\s*(400|404|500)/);
    expect(r).not.toMatch(/NextResponse\.json\(\{\s*error/);
  });

  it('🔑 a missing account is not reported as a fault', () => {
    // Otherwise error_log fills with other people's typos and buries the
    // configuration failure the reporting exists to surface.
    expect(noComments(ROUTE)).toMatch(/not found\|no user\|does not exist/);
  });
});

describe('the failure is visible this time', () => {
  it('🔴 both halves report to error_log', () => {
    // The whole reason this bug survived so long: Supabase sent the mail, so
    // nothing on our server ever saw it fail and the only symptom was a
    // customer who could not get in and did not tell anyone.
    const r = noComments(ROUTE);
    expect(r).toMatch(/reportError\('auth\.reset\.generate'/);
    expect(r).toMatch(/reportError\('auth\.reset\.send'/);
  });

  it('🔴 sendEmail’s RETURN is checked, not just awaited', () => {
    // It returns false rather than throwing — the shape this repo keeps
    // getting wrong. Unchecked, the customer is told to check their inbox and
    // nothing was ever sent: the original bug, in a new place.
    const r = noComments(ROUTE);
    expect(r).toMatch(/const sent = await sendEmail\(/);
    expect(r).toMatch(/if \(!sent\)/);
  });

  it('⚠️ neither report names the customer’s address', () => {
    // It records that reset mail is failing — a fact about the store's
    // configuration — and putting a customer's email in error_log to describe
    // a fault that is not about them is not a trade worth making.
    const r = noComments(ROUTE);
    // `[\s\S]` rather than the `s` flag — this project's tsc target predates it.
    const reports = [...r.matchAll(/reportError\([^;]*?\);/g)].map(m => m[0]);
    expect(reports.length).toBeGreaterThanOrEqual(3);
    for (const call of reports) {
      // String literals are stripped first: the human-readable message is
      // allowed to contain the WORD "email" ("Resend refused the password reset
      // email"). What must not appear is the VARIABLE holding the address.
      const code = call.replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""').replace(/`[^`]*`/g, '``');
      expect(code, call).not.toMatch(/\bemail\b/);
    }
  });
});

describe('the page no longer asks Supabase to send it', () => {
  it('🔴 resetPasswordForEmail is gone', () => {
    // Leaving it in place beside the new call would send two resets, and the
    // Supabase one would keep failing.
    const p = noComments(PAGE);
    expect(p).not.toMatch(/resetPasswordForEmail/);
    expect(p).toMatch(/fetch\('\/api\/account\/forgot-password'/);
  });

  it('still confirms unconditionally', () => {
    // A network failure must not turn into "that address has no account",
    // which is the enumeration leak arriving by the back door.
    const p = noComments(PAGE);
    expect(p).toMatch(/\.catch\(\(\) => \{[\s\S]*?\}\);\s*\n[\s\S]*?setSent\(true\)/);
  });
});

describe('the email itself', () => {
  // 🔴 The LIVE copy, which is the admin-editable template — not a second copy
  // in a lib file. This suite pinned one of those for a few hours after the
  // template existed, which is the worst kind of green: the assertions passed
  // against text nothing sent.
  //
  // ⚠️ It checks the DEFAULT. An admin can edit this in /admin → Emails, and
  // the only thing that survives their editing is the `{{link}}` guard on the
  // save route, which is tested separately.
  const tpl = DEFAULT_TEMPLATES.password_reset;
  const html = tpl.body.replace(/\{\{link\}\}/g, 'https://x.supabase.co/auth/v1/verify?token=abc&type=recovery')
                       .replace(/\{\{expiry\}\}/g, RESET_EXPIRY_TEXT);

  it('🔑 renders the link TWICE — button and plain text', () => {
    // Some clients strip the href off a styled anchor, and a reset email whose
    // only link is dead leaves no way back into the account at all; the
    // customer cannot even read the address out to type it. Same reasoning as
    // the five Supabase Auth templates in supabase/email-templates/.
    const hrefs = (html.match(/https:\/\/x\.supabase\.co/g) || []).length;
    expect(hrefs).toBe(2);
    expect(html).toMatch(/<a href="https:\/\/x\.supabase\.co/);
    expect(html).toMatch(/copy this address into your browser/i);
  });

  it('says it expires, and what to do if it was not you', () => {
    // Asserted against the CONSTANT, not a literal duration. This test read
    // `expires in 1 hour` until 2026-09-14, when the owner raised Supabase's
    // expiry to 24 — at which point the test was pinning a promise the email
    // should no longer have been making.
    expect(html).toContain(`expires in ${RESET_EXPIRY_TEXT}`);
    expect(html).toMatch(/didn't ask for this/i);
  });

  it('⚠️ the plain-text copy can wrap — a long token must not overflow', () => {
    // Without this the address runs off the side of the card in most clients
    // and the half that is visible cannot be retyped.
    expect(html).toMatch(/word-break:break-all/);
  });

  it('names the brand in the subject, so it is findable in a full inbox', () => {
    expect(tpl.subject).toMatch(/7OHYEA/);
  });
});

describe('rate limiting', () => {
  it('🔴 the route is limited BEFORE it does anything', () => {
    // Each call mints a working recovery token for whatever address is named
    // and mails it, so an unthrottled endpoint floods a customer's inbox with
    // live tokens and spends the store's sending reputation doing it.
    // Sliced to the handler BODY — `createServiceClient` also appears in the
    // import list at the top of the file, which would make this pass or fail on
    // where the imports happen to sit.
    const r = noComments(ROUTE);
    const body = r.slice(r.indexOf('export async function POST'));
    expect(body).toMatch(/const limited = await enforce\(req, LIMITS\.passwordReset\)/);
    expect(body.indexOf('enforce(req')).toBeLessThan(body.indexOf('createServiceClient('));
    expect(body.indexOf('enforce(req')).toBeLessThan(body.indexOf('req.json'));
  });

  it('is tight, but still allows a few tries at the right address', () => {
    // The customer who reported this tried each of their addresses in turn
    // because they could not remember which one the account used.
    expect(LIMITS.passwordReset.max).toBeGreaterThanOrEqual(3);
    expect(LIMITS.passwordReset.max).toBeLessThanOrEqual(10);
    expect(LIMITS.passwordReset.windowMs).toBeGreaterThanOrEqual(30 * 60_000);
  });

  it('has its OWN bucket', () => {
    // Sharing one with another form would let a fumbled contact submission
    // consume the allowance somebody needs to get back into their account.
    const keys = Object.values(LIMITS).map(l => l.key);
    expect(keys.filter(k => k === LIMITS.passwordReset.key)).toHaveLength(1);
  });
});

describe('how long the link lasts is stated in ONE place', () => {

  it('🔴 both emails read the same constant', () => {
    // The reset and the Wix member invite send the same kind of link and had
    // the duration written out separately. They had already drifted by the time
    // anyone looked: the owner raised Supabase's expiry to 24 hours on
    // 2026-09-14 and the invite went out that day still promising an hour.
    // Both templates take it as a placeholder the sender fills from the one
    // constant, rather than spelling a duration out in their own prose.
    expect(DEFAULT_TEMPLATES.password_reset.body).toContain('{{expiry}}');
    expect(DEFAULT_TEMPLATES.member_invite.body).toContain('{{expiry}}');
    for (const r of [src('src/app/api/account/forgot-password/route.ts'),
                     src('src/app/api/admin/migrate-members/route.ts')]) {
      expect(r).toMatch(/expiry: RESET_EXPIRY_TEXT/);
    }
  });

  it('🔴 neither writes a duration out by hand', () => {
    // This is the whole failure: a figure that mirrors a Supabase dashboard
    // setting nothing here can read, spelled out in prose that nothing updates.
    for (const k of ['password_reset', 'member_invite'] as const) {
      expect(DEFAULT_TEMPLATES[k].body, k).not.toMatch(/\b(an?|\d+)\s+(hour|day|minute)s?\b/i);
    }
  });

  it('🔴 neither can be saved without the link', () => {
    // The one thing an admin editing these in /admin must not be able to remove:
    // without {{link}} the customer has no way to set a password, the send still
    // succeeds, and nothing reports it.
    const route = src('src/app/api/admin/email-templates/route.ts');
    expect(route).toMatch(/key === 'password_reset' \|\| key === 'member_invite'/);
    expect(route).toMatch(/!String\(body\)\.includes\('\{\{link\}\}'\)/);
  });
});

describe('a test send of the auth emails is not a broken-looking email', () => {
  const TROUTE = src('src/app/api/admin/email-templates/route.ts');

  it('🔴 every placeholder in these two templates has a sample', () => {
    // `fill()` substitutes '' for anything missing from SAMPLE, so a template
    // placeholder with no sample renders the button with an EMPTY href and a
    // blank line where the address should be. The person testing then
    // reasonably concludes the template is faulty — the opposite of what a
    // preview is for.
    const sample = TROUTE.slice(TROUTE.indexOf('const SAMPLE'), TROUTE.indexOf('export async function GET'));
    for (const k of ['password_reset', 'member_invite'] as const) {
      for (const p of DEFAULT_TEMPLATES[k].placeholders) {
        expect(sample, `${k} → {{${p.key}}}`).toMatch(new RegExp(`\\b${p.key}:`));
      }
    }
  });

  it('the sample link is the real landing page, with no token', () => {
    // A plausible-looking fake token would fail in a way that looks like the
    // real thing failing. No token says "this link is invalid", which is true
    // of a sample and explains itself.
    expect(TROUTE).toMatch(/link: absoluteUrl\('\/account\/reset-password'\)/);
  });

  it('a test is labelled as one, so it cannot be mistaken for a real send', () => {
    expect(TROUTE).toMatch(/\[TEST\] \$\{outSubject\}/);
  });
});
