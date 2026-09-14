// Migrating the old Wix site's members onto the new store.
//
// ~345 people had accounts on the old 7ohyea.ca. Passwords cannot come across —
// no platform exports hashes — so each of them gets an account here plus a link
// on which they set a new one.
//
// 🔴 The whole batch is ONE irreversible action. An Auth user cannot be cleanly
// un-created, and a pre-created account blocks the ordinary "Create account"
// route until its password is set — so a customer who is created but never
// successfully mailed is stranded: told the address is taken, holding no link,
// and with no reason to suspect either. Everything below is about that.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIGRATE_CHUNK, MIGRATE_SEND_GAP_MS } from './memberInvite';
import { DEFAULT_TEMPLATES } from './emailTemplates';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const SCRIPT = src('scripts/send-wix-invites.mjs');
const RESET = src('src/app/account/reset-password/page.tsx');
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the invite is sent by US, not by Supabase', () => {
  it('🔴 inviteUserByEmail is gone', () => {
    // It asks Supabase to send the mail, and that is the same pipeline the
    // customer password reset used until 2026-09-14, when it was reported as
    // "not working for anyone, no one is getting the email". Supabase's sender
    // is testing-only and rate limited to a handful an hour, so a 345-person
    // run delivers to the first few and silently drops the rest — while
    // creating all 345 accounts.
    expect(noComments(SCRIPT)).not.toMatch(/inviteUserByEmail/);
  });

  it('🔴 creates the account, mints the link, and mails it itself', () => {
    const s = noComments(SCRIPT);
    expect(s).toMatch(/admin\.createUser\(/);
    expect(s).toMatch(/admin\.generateLink\(/);
    expect(s).toMatch(/api\.resend\.com\/emails/);
  });

  it('🔴 refuses to start without the keys it needs to send', () => {
    // Otherwise it creates every account and then fails on the first send —
    // the exact half-migrated state that strands people.
    const s = noComments(SCRIPT);
    expect(s).toMatch(/if \(!FROM \|\| !RESEND_KEY\)/);
    expect(s.indexOf('RESEND_KEY)')).toBeLessThan(s.indexOf('admin.createUser('));
  });

  it('⚠️ uses a RECOVERY link, and the landing page accepts it', () => {
    // An invite link fires SIGNED_IN and a recovery link fires
    // PASSWORD_RECOVERY. Recovery is the path the ordinary reset exercises
    // every day, so it is the one under test.
    expect(noComments(SCRIPT)).toMatch(/type: 'recovery'/);
    expect(noComments(SCRIPT)).toMatch(/redirectTo: REDIRECT/);
  });
});

describe('the landing page takes a session however it arrives', () => {
  it('🔴 not PASSWORD_RECOVERY alone', () => {
    // `updateUser({ password })` needs a session and does not care how it was
    // obtained. Listening for one event meant an invited customer waited out
    // the 6s timeout and was told the link was invalid — on the single click
    // the whole migration depends on.
    const r = noComments(RESET);
    expect(r).toMatch(/event === 'PASSWORD_RECOVERY' \|\| event === 'SIGNED_IN'/);
    expect(r).toMatch(/session &&/);
  });

  it('🔴 asks for an existing session too, since that fires no event', () => {
    const r = noComments(RESET);
    expect(r).toMatch(/supabase\.auth\.getSession\(\)/);
  });

  it('still fails closed on a link that yields nothing', () => {
    // A malformed or expired token must still say so rather than spin.
    const r = noComments(RESET);
    expect(r).toMatch(/if \(!recovered\) setInvalid\(true\)/);
    expect(r).toMatch(/hash\.get\('error'\)/);
  });
});

describe('the run cannot half-migrate somebody quietly', () => {
  it('🔴 dry run is the DEFAULT', () => {
    // It reaches every past customer at once and cannot be recalled.
    const s = noComments(SCRIPT);
    expect(s).toMatch(/const SEND = has\('--send'\)/);
    expect(s).toMatch(/if \(!SEND\)/);
  });

  it('🔴 a failure is NOT recorded, so a re-run retries exactly those', () => {
    // Writing a failure off drops a real customer from the migration with
    // nothing left to say so.
    const s = noComments(SCRIPT);
    const loop = s.slice(s.indexOf('for (const [i, p] of queue.entries())'));
    // Three failure paths — create, link, send.
    expect([...loop.matchAll(/failed\+\+;/g)]).toHaveLength(3);
    // And exactly ONE place records anything, which is the success branch.
    // Counting is the precise form: a window around each `failed++` picks up
    // the adjacent success branch and proves nothing either way.
    const records = [...loop.matchAll(/record\(email/g)];
    expect(records).toHaveLength(1);
    expect(loop.slice(loop.indexOf('if (ok) {'), records[0].index!)).not.toMatch(/failed\+\+/);
  });

  it('🔴 the send is recorded only once the mail is actually away', () => {
    // The account exists either way; the progress file answers "who has been
    // told", which is the question a resumed run needs.
    const s = noComments(SCRIPT);
    expect(s).toMatch(/if \(ok\) \{[\s\S]{0,400}?record\(email/);
  });

  it('⚠️ an existing account still gets its link', () => {
    // Someone who registered on the new store since the export does not need
    // one, but someone left half-migrated by an earlier failed run does — and
    // from here the two are indistinguishable. A wasted email beats a stranded
    // customer.
    const s = noComments(SCRIPT);
    expect(s).toMatch(/const already = createErr && \/already/);
    expect(s).toMatch(/if \(createErr && !already\)/);
  });
});

describe('the email itself', () => {
  it('🔴 the brand red is READ from its source, never pasted', () => {
    // brand.test.ts scans .ts/.tsx/.css and cannot see a .mjs, so a literal
    // here is precisely the unguarded drift it exists to prevent — the site
    // once ran four different reds because an email hand-matched one.
    const s = noComments(SCRIPT);
    expect(s).toMatch(/src\/config\/brand\.ts/);
    expect(s).toMatch(/export const RED/);
    // Greys and near-blacks are fine and the email is full of them — what must
    // not appear is a RED, which is the shade that drifts. Same hue window
    // brand.test.ts uses: red dominant, and not far enough toward orange to be
    // the warning amber.
    for (const [, hex] of s.matchAll(/#([0-9a-fA-F]{6})/g)) {
      const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
      const reddish = r > 150 && r - g > 40 && r - b > 40 && Math.abs(g - b) < 30;
      expect(reddish, `#${hex} is a red literal — read it from brand.ts`).toBe(false);
    }
    // And it stops rather than guessing if the read ever fails.
    expect(s).toMatch(/if \(!RED\)/);
  });

  it('says it is a migration, not a password reset out of nowhere', () => {
    // An unexpected "reset your password" from a site someone has not seen
    // since it was rebuilt reads as phishing.
    expect(SCRIPT).toMatch(/account has moved/i);
    expect(SCRIPT).not.toMatch(/subject: '[^']*[Rr]eset your password/);
  });

  it('🔑 renders the link twice and names the way out when it expires', () => {
    // The link lasts an hour; this email will be opened over days. Some clients
    // also strip the href off a styled anchor, leaving no address to retype.
    const body = SCRIPT.slice(SCRIPT.indexOf('function inviteHtml'));
    expect((body.match(/\$\{link\}/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(body).toMatch(/forgot-password/);
    expect(body).toMatch(/expires/i);
    expect(body).toMatch(/word-break:break-all/);
  });

  it('carries the CASL mailing address', () => {
    // emailWrapper() normally supplies it; this script builds its own shell
    // because src/lib/email.ts cannot be imported from a plain node script.
    expect(SCRIPT).toMatch(/BUSINESS_ADDRESS/);
  });
});

describe('a recovery link that lands on the wrong page', () => {
  const RR = src('src/components/RecoveryRedirect.tsx');
  const LAYOUT = src('src/app/layout.tsx');
  const clean = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

  it('🔴 is forwarded to the page that can spend it', () => {
    // Supabase substitutes its Site URL when a redirect does not match the
    // allow list, and does not error — so the customer lands on the homepage,
    // silently signed in, with a valid token and no password form. Observed
    // live across three dashboard changes on 2026-09-14.
    const r = clean(RR);
    expect(r).toMatch(/window\.location\.replace\(`\/account\/reset-password\$\{hash\}`\)/);
    expect(r).toMatch(/type === 'recovery' \|\| type === 'invite'/);
  });

  it('🔴 runs on EVERY page, not just one', () => {
    // The whole point is that we do not control where the link lands.
    expect(clean(LAYOUT)).toMatch(/<RecoveryRedirect \/>/);
  });

  it('🔴 cannot loop', () => {
    // Forwarding from the destination to itself would spin for ever.
    expect(clean(RR)).toMatch(/pathname === '\/account\/reset-password'\) return/);
    // `replace`, so Back does not return to a URL that forwards again.
    expect(clean(RR)).not.toMatch(/location\.href\s*=|router\.push/);
  });

  it('forwards an expired link too, rather than dropping it on the homepage', () => {
    // The reset page explains it and offers a fresh one; the homepage looks
    // like the link did nothing.
    expect(clean(RR)).toMatch(/error_code/);
  });

  it('⚠️ reads the HASH, which never reaches the server', () => {
    // A fragment is client-only by design — that is what keeps the token out of
    // access logs — so this cannot be middleware or a server redirect.
    const r = clean(RR);
    expect(r).toMatch(/window\.location\.hash/);
    expect(r).toMatch(/useEffect\(/);
    expect(RR).toMatch(/^'use client';/);
  });

  it('ignores an ordinary anchor', () => {
    // Every other #fragment on the site must be left alone.
    expect(clean(RR)).toMatch(/if \(!isAuthLink && !isAuthError\) return/);
  });
});

describe('the admin panel that actually runs the migration', () => {
  const ROUTE = src('src/app/api/admin/migrate-members/route.ts');
  const ADMIN = src('src/app/admin/page.tsx');
  const PANEL = ADMIN.slice(ADMIN.indexOf('function MigrateMembersPanel'), ADMIN.indexOf('function CustomersSection'));

  it('🔴 checks email is configured BEFORE creating any account', () => {
    // Otherwise it creates every account and fails on the first send, leaving
    // people unable to register and told their address is taken.
    const r = noComments(ROUTE);
    expect(r).toMatch(/RESEND_API_KEY \|\| !process\.env\.RESEND_FROM_EMAIL/);
    expect(r.indexOf('RESEND_FROM_EMAIL')).toBeLessThan(r.indexOf('admin.createUser('));
  });

  it('🔴 is guarded before it reaches the service client', () => {
    const r = noComments(ROUTE);
    expect(r).toMatch(/requirePerm\(req, 'customers'\)/);
    expect(r.indexOf('requirePerm')).toBeLessThan(r.indexOf('createServiceClient()'));
  });

  it('🔴 refuses a batch it cannot finish in its own time budget', () => {
    // Accepting 344 in one request is how it dies halfway with 200 accounts
    // created and no record of which were mailed.
    const r = noComments(ROUTE);
    expect(r).toMatch(/raw\.length > 25/);
    expect(r).toMatch(/export const maxDuration = 60/);
  });

  it('🔴 returns the failed ADDRESSES, not just a count', () => {
    // Nobody can pick three failures out of 344 from a number.
    expect(noComments(ROUTE)).toMatch(/failed: results\.filter\(r => r\.outcome === 'failed'\),/);
    expect(noComments(PANEL)).toMatch(/done\.failed\.map\(f => f\.email\)/);
  });

  it('🔴 an existing account is not counted as a failure', () => {
    const r = noComments(ROUTE);
    expect(r).toMatch(/const already = createErr && \/already/);
    expect(r).toMatch(/outcome: already \? 'existed' : 'created'/);
  });

  it('paces the sends, or the failure count stops meaning anything', () => {
    // Resend's default is 2/s; over it sends are refused, and a refusal is
    // indistinguishable from a bad address.
    expect(noComments(ROUTE)).toMatch(/await sleep\(MIGRATE_SEND_GAP_MS\)/);
    expect(MIGRATE_SEND_GAP_MS).toBeGreaterThanOrEqual(500);
  });

  it('🔴 the panel checks res.ok on every chunk', () => {
    // aFetch does not throw on a 4xx — the campaign-sender rule.
    expect(noComments(PANEL)).toMatch(/if \(!res\.ok\)/);
  });

  it('🔴 the confirm names what cannot be undone', () => {
    const p = noComments(PANEL);
    expect(p).toMatch(/CANNOT be undone/);
    expect(p).toMatch(/address is taken/);
  });

  it('chunks smaller than the route will accept', () => {
    expect(MIGRATE_CHUNK).toBeLessThanOrEqual(25);
    expect(noComments(PANEL)).toMatch(/MIGRATE_CHUNK/);
  });

  it('the email says MOVED, not reset, and links twice', () => {
    // 🔴 The LIVE copy — the admin-editable template, not a second copy in a
    // lib file. `memberInvite.ts` briefly held one; the assertions here passed
    // against text nothing sent for as long as it did.
    const tpl = DEFAULT_TEMPLATES.member_invite;
    const html = tpl.body.replace(/\{\{link\}\}/g, 'https://x.supabase.co/auth/v1/verify?token=t');
    expect((html.match(/https:\/\/x\.supabase\.co/g) || []).length).toBe(2);
    expect(tpl.subject).toMatch(/moved/i);
    expect(html).toMatch(/forgot-password/);
    // An unexpected "reset your password" from a store somebody has not seen
    // since it was rebuilt reads as phishing, and would also be false.
    expect(tpl.subject).not.toMatch(/reset your password/i);
  });
});

describe('re-sending one person their link', () => {
  const ADMIN2 = src('src/app/admin/page.tsx');
  // 🔑 Sliced to the FUNCTION, not to "CustomersSection onwards" — that ran to
  // the end of the file and matched `if (!res.ok)` in a later section, so two
  // of these assertions passed against code they were not about. Caught by
  // mutation testing: deleting the real guard changed nothing.
  const CUST = ADMIN2.slice(
    ADMIN2.indexOf('const resendLinks = async'),
    ADMIN2.indexOf('const exportCsv = () => {', ADMIN2.indexOf('const resendLinks = async')),
  );
  const clean = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

  it('🔴 goes through the SAME route as the migration', () => {
    // A second implementation would drift on what it says about the same link,
    // and would need its own copy of the create-then-mail ordering that keeps
    // an account from existing unmailed.
    expect(clean(CUST)).toMatch(/aFetch\('\/api\/admin\/migrate-members'/);
  });

  it('🔴 says an account will be CREATED for anyone without one', () => {
    // The same route, so for a guest who only ever checked out this is not a
    // resend at all — it creates an account, and that cannot be undone. Calling
    // it "resend" and leaving the rest implied is how somebody presses it
    // expecting nothing to change.
    const c = clean(CUST);
    expect(c).toMatch(/const noAccount = chosen\(\)\.filter\(c => !c\.hasAccount\)\.length/);
    expect(c).toMatch(/cannot be undone/);
  });

  it('⚠️ warns that the old link stops working', () => {
    // Minting a new recovery link invalidates the previous one. Someone who
    // then finds the first email and clicks it gets an error.
    expect(clean(CUST)).toMatch(/old link stops working/);
  });

  it('🔴 checks res.ok, and chunks like the migration', () => {
    const c = clean(CUST);
    expect(c).toMatch(/if \(!res\.ok\)/);
    expect(c).toMatch(/i \+= MIGRATE_CHUNK/);
  });

  it('names the addresses that failed', () => {
    // "3 failed" with no names leaves nobody able to act on it.
    expect(clean(CUST)).toMatch(/failed\.slice\(0, 3\)\.join/);
  });
});
