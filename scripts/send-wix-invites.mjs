#!/usr/bin/env node
/**
 * Invite the old Wix site members to set a password on the new store.
 *
 *   node scripts/send-wix-invites.mjs invites.json                 # DRY RUN
 *   node scripts/send-wix-invites.mjs invites.json --only me@x.com --send
 *   node scripts/send-wix-invites.mjs invites.json --limit 5 --send
 *   node scripts/send-wix-invites.mjs invites.json --send
 *
 * `invites.json` is what `import-wix-customers.mjs --invites out.json` writes:
 * `[{ email, name }]`, already CASL-filtered. Read it before running this — the
 * import script keeps the two steps apart precisely so a human sees the list
 * before any account exists.
 *
 * 🔴 THIS IS AN INVITE, NOT A PASSWORD RESET, and the difference is the whole
 * reason this script exists (LAUNCH.md §2). A bulk "reset your password" send
 * fails twice over: these people have no account, so there is nothing to reset
 * — and Supabase answers success for an unknown address by design, so the run
 * would look like it worked and deliver nothing at all. It also reads as
 * phishing, from a store the recipient has not seen since it was rebuilt.
 * `inviteUserByEmail` creates the account AND sends a link that sets a
 * password, which is the thing that was actually wanted.
 *
 * 🔴 **WE SEND THIS MAIL, THROUGH RESEND — not Supabase.** It used to call
 * `inviteUserByEmail`, which asks Supabase to send it, and that is the same
 * pipeline the customer password reset used until 2026-09-14. It was reported
 * that week as *"not working for anyone, no one is getting the email"*:
 * Supabase's sender is documented as testing-only and rate limited to a handful
 * an hour, so a 345-person run would have delivered to the first few and
 * silently dropped the rest.
 *
 * 🔑 **LAUNCH.md recorded that prerequisite as ✅ DONE and it was not.** The
 * note said custom SMTP had been configured and a real reset had arrived; two
 * days later no reset was arriving for anybody. A claim that a dashboard
 * setting is in place is not evidence that it is, and this run is the worst
 * possible place to find that out — Auth users are not cleanly reversible, so a
 * half-delivered batch leaves hundreds of people holding an account they cannot
 * get into and never heard about.
 *
 * So the account and the mail are now separate steps we own:
 *   1. `admin.createUser` makes the account (email pre-confirmed, no password).
 *   2. `admin.generateLink({ type: 'recovery' })` mints the set-password link
 *      WITHOUT sending anything.
 *   3. We mail it through Resend, which is the path every other email in this
 *      store uses and the one that is demonstrably delivering.
 *
 * ⚠️ **`recovery`, not `invite`.** An invite link fires `SIGNED_IN` on the
 * landing page while a recovery link fires `PASSWORD_RECOVERY`; the page now
 * accepts either, but recovery is the path the ordinary reset already exercises
 * every day, so it is the one under test.
 *
 * ✅ **This removes two prerequisites.** `generateLink` sends no mail, so the
 * Supabase **auth email rate limit** no longer applies to this run at all, and
 * custom SMTP is not needed. What still matters is the redirect allow-list.
 *
 * 🔴 EVERY SEND IS RECORDED BEFORE THE NEXT ONE STARTS, in `<list>.sent.json`.
 * Creating an Auth user is not cleanly reversible — a pre-created account
 * blocks the ordinary "Create account" route until its password is set — so a
 * crash halfway through must not lead to a second run re-inviting the first
 * half. The progress file is the guard, and it is the artefact to keep: it plus
 * the Auth user list says who still needs one.
 *
 * ⚠️ DRY RUN IS THE DEFAULT. `--send` is required to send anything. This
 * reaches every past customer at once and cannot be recalled, so an accidental
 * invocation does nothing.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

const args = process.argv.slice(2);
const has = (f) => args.includes(f);
const val = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const listPath = args.find((a, i) => !a.startsWith('--') && !['--only', '--limit', '--gap', '--redirect'].includes(args[i - 1]));

if (!listPath) {
  console.error('usage: node scripts/send-wix-invites.mjs <invites.json> [--only <email>] [--limit N] [--gap ms] [--redirect URL] [--send]');
  process.exit(1);
}

const SEND = has('--send');
const ONLY = val('--only');
const LIMIT = Number(val('--limit', '0')) || 0;
// Resend's default is 2 requests a second and Supabase's auth limit is the
// tighter one anyway. A shade over a second is comfortably inside both and
// costs six minutes over 345 people, which is not worth optimising.
const GAP = Number(val('--gap', '1100'));
const REDIRECT = val('--redirect', 'https://7ohyea.ca/account/reset-password');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error('Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  console.error('The service-role key is a full-access credential: pass it on the command line for one run,');
  console.error('do not put it in a file in this repo, and do not paste it into a chat.');
  process.exit(1);
}

const people = JSON.parse(readFileSync(listPath, 'utf8'));
if (!Array.isArray(people) || !people.length) {
  console.error(`${listPath} is not a non-empty array. Expected what --invites writes: [{ email, name }].`);
  process.exit(1);
}

// The progress file. Keyed by address, so re-running after a crash resumes
// rather than restarting — and so a second run cannot send a second invite to
// somebody who already has one.
const progressPath = listPath.replace(/\.json$/, '') + '.sent.json';
const done = existsSync(progressPath) ? JSON.parse(readFileSync(progressPath, 'utf8')) : {};
const record = (email, status, detail) => {
  done[email] = { status, detail, at: new Date().toISOString() };
  writeFileSync(progressPath, JSON.stringify(done, null, 2) + '\n');
};

let queue = people.filter(p => p?.email && !done[p.email.toLowerCase()]);
if (ONLY) queue = queue.filter(p => p.email.toLowerCase() === ONLY.toLowerCase());
if (LIMIT) queue = queue.slice(0, LIMIT);

const already = people.length - people.filter(p => !done[p?.email?.toLowerCase()]).length;
console.error(`${people.length} on the list · ${already} already done · ${queue.length} to send now`);
console.error(`redirect: ${REDIRECT}`);
if (!SEND) {
  console.error('\nDRY RUN — nothing will be sent. Add --send to send for real.\n');
  for (const p of queue.slice(0, 20)) console.error(`  would create + mail  ${p.email}${p.name ? `  (${p.name})` : ''}`);
  if (queue.length > 20) console.error(`  … and ${queue.length - 20} more`);
  console.error('\nBefore --send, confirm all four:');
  console.error('  1. RESEND_API_KEY and RESEND_FROM_EMAIL are set in THIS shell (we send the mail, not Supabase)');
  console.error(`  2. Supabase → Auth → URL Configuration allows ${REDIRECT}`);
  console.error('  3. Resend can take the volume — this sends one per --gap ms (default below)');
  console.error('  4. You have read the list above and it is who you meant to reach');
  console.error('\nThen: --only <your own address> --send, read the email, and only then the list.');
  process.exit(0);
}

const sb = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// 🔑 The brand red is READ OUT OF ITS SOURCE OF TRUTH rather than pasted here.
// `brand.test.ts` scans .ts/.tsx/.css for stray reds and cannot see a .mjs, so
// a literal in this file would be exactly the unguarded drift that test exists
// to prevent — the site once ran four different reds because an email template
// hand-matched one it could not import.
const RED = (readFileSync(new URL('../src/config/brand.ts', import.meta.url), 'utf8')
  .match(/export const RED\s*=\s*'(#[0-9a-fA-F]{6})'/) || [])[1];
if (!RED) { console.error('Could not read RED from src/config/brand.ts — aborting rather than guessing a colour.'); process.exit(1); }

const FROM = process.env.RESEND_FROM_EMAIL;
const RESEND_KEY = process.env.RESEND_API_KEY;
if (!FROM || !RESEND_KEY) {
  console.error('RESEND_API_KEY and RESEND_FROM_EMAIL must both be set — this script sends the mail itself.');
  process.exit(1);
}

function inviteHtml(link, name) {
  const hi = name ? `Hi ${String(name).split(/\s+/)[0]},` : 'Hi,';
  return `
  <div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:496px;margin:0 auto;padding:28px 24px;color:#111">
    <div style="padding-bottom:18px;border-bottom:1px solid #e5e7eb;margin-bottom:24px">
      <img src="https://7ohyea.ca/logo-lockup-light.png" alt="7OHYEA" height="40"
           style="color:${RED};font-weight:700;font-size:20px;border:0;display:block">
    </div>
    <p style="margin:0 0 16px;font-size:15px">${hi}</p>
    <p style="margin:0 0 18px;font-size:15px;color:#374151;line-height:1.6">
      We have rebuilt the 7OHYEA store, and your account has moved across with it.
      Your order history and details are here — the one thing that could not come
      with them is your password, so you will need to set a new one.
    </p>
    <p style="margin:0 0 22px">
      <a href="${link}" style="display:inline-block;background:${RED};color:#fff;text-decoration:none;font-weight:700;padding:13px 26px;border-radius:8px;font-size:15px">Set your password</a>
    </p>
    <p style="margin:0 0 8px;font-size:13px;color:#6b7280">If the button does not work, copy this address into your browser:</p>
    <p style="margin:0 0 22px;font-size:12px;color:#374151;word-break:break-all;font-family:ui-monospace,Menlo,Consolas,monospace">${link}</p>
    <p style="margin:0 0 18px;font-size:13px;color:#6b7280;line-height:1.6">
      <strong style="color:#374151">This link expires after an hour.</strong> If it has,
      use <a href="https://7ohyea.ca/account/forgot-password" style="color:${RED}">Forgot password</a>
      on the site and we will send you a fresh one — your account is already there waiting.
    </p>
    <p style="margin:0;font-size:12px;color:#9ca3af;line-height:1.6">
      You are getting this because you had an account on the previous 7ohyea.ca.
      ${(process.env.BUSINESS_ADDRESS || '').trim()}
    </p>
  </div>`;
}

let sent = 0, exists = 0, failed = 0;
for (const [i, p] of queue.entries()) {
  const email = p.email.trim().toLowerCase();
  const label = `${i + 1}/${queue.length}`;

  // 1 · The account. `email_confirm: true` because these people proved the
  //     address by ordering on the old store — leaving it unconfirmed would put
  //     a second "confirm your email" step in front of the password they came
  //     to set.
  const { error: createErr } = await sb.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: p.name ? { name: p.name } : undefined,
  });

  const already = createErr && /already (been )?registered|already exists|duplicate/i.test(createErr.message);
  if (createErr && !already) {
    // 🔴 NOT recorded as done, so re-running retries exactly these.
    failed++;
    console.error(`  ${label}  FAILED   ${email}  create: ${createErr.message}`);
    if (i < queue.length - 1) await sleep(GAP);
    continue;
  }

  // ⚠️ An address that already has an account still gets its link. Someone who
  // registered on the new store between the export and this run does not need
  // one — but someone left half-migrated by an earlier failed run does, and
  // from here the two are indistinguishable. A link they do not need is a
  // wasted email; a missing one strands a customer.
  const { data, error: linkErr } = await sb.auth.admin.generateLink({
    type: 'recovery',
    email,
    options: { redirectTo: REDIRECT },
  });
  const link = data?.properties?.action_link;
  if (linkErr || !link) {
    failed++;
    console.error(`  ${label}  FAILED   ${email}  link: ${linkErr?.message || 'no action_link'}`);
    if (i < queue.length - 1) await sleep(GAP);
    continue;
  }

  // 3 · Send it ourselves.
  let ok = false, why = '';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${RESEND_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from: FROM,
        to: email,
        subject: 'Your 7OHYEA account has moved — set a password',
        html: inviteHtml(link, p.name),
      }),
    });
    ok = res.ok;
    if (!ok) why = `resend HTTP ${res.status} ${(await res.text()).slice(0, 160)}`;
  } catch (e) {
    why = `resend ${e.message}`;
  }

  if (ok) {
    // Recorded only once the mail is actually away. The account exists either
    // way, but the progress file answers "who has been told", which is the
    // question a resumed run needs.
    record(email, already ? 'exists-sent' : 'sent');
    if (already) exists++; else sent++;
    console.error(`  ${label}  ${already ? 'existed, sent' : 'sent'}  ${email}`);
  } else {
    failed++;
    console.error(`  ${label}  FAILED   ${email}  ${why}`);
  }
  if (i < queue.length - 1) await sleep(GAP);
}

console.error(`\nsent ${sent} · already had an account ${exists} · failed ${failed}`);
console.error(`progress: ${progressPath}`);
if (failed) {
  console.error('\nFailures were NOT recorded, so re-running this same command retries exactly those.');
  process.exit(1);
}
