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
 * 🔴 SUPABASE SENDS THIS MAIL, NOT RESEND-VIA-OUR-CODE. It renders the
 * **Invite** template from Authentication → Emails → Templates (the branded one
 * in `supabase/email-templates/invite.html`), through whatever SMTP the project
 * is configured with. Two consequences:
 *   1. Custom SMTP must be configured. Supabase's built-in sender is documented
 *      as testing-only and drops most of a batch silently.
 *   2. ⚠️ The **auth email rate limit** applies — Authentication → Rate Limits,
 *      "Rate limit for sending emails". It is low by default (tens per hour)
 *      even on Pro with custom SMTP, and over it Supabase refuses rather than
 *      queues. Raise it before a run of any size, or most of the list fails and
 *      you find out from this script's own error count.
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
  for (const p of queue.slice(0, 20)) console.error(`  would invite  ${p.email}${p.name ? `  (${p.name})` : ''}`);
  if (queue.length > 20) console.error(`  … and ${queue.length - 20} more`);
  console.error('\nBefore --send, confirm all four:');
  console.error('  1. Supabase → Auth → SMTP Settings points at Resend (not the built-in sender)');
  console.error(`  2. Supabase → Auth → URL Configuration allows ${REDIRECT}`);
  console.error('  3. Supabase → Auth → Rate Limits: raise "Rate limit for sending emails" above this batch');
  console.error('  4. The Invite template in Auth → Emails is the branded one');
  console.error('\nThen: --only <your own address> --send, read the email, and only then the list.');
  process.exit(0);
}

const sb = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

let sent = 0, exists = 0, failed = 0;
for (const [i, p] of queue.entries()) {
  const email = p.email.trim().toLowerCase();
  const { error } = await sb.auth.admin.inviteUserByEmail(email, {
    // Carried onto the Auth user so the account has a name from the start.
    data: p.name ? { name: p.name } : undefined,
    redirectTo: REDIRECT,
  });

  if (!error) {
    record(email, 'sent');
    sent++;
    console.error(`  ${i + 1}/${queue.length}  sent     ${email}`);
  } else if (/already (been )?registered|already exists|duplicate/i.test(error.message)) {
    // ⚠️ Recorded as its own outcome, NOT as a failure. An address that already
    // has an account is the expected result for anyone who registered on the
    // new store between the export and this run, and counting it as an error
    // would bury the real ones. It is recorded so a retry skips it.
    record(email, 'exists', error.message);
    exists++;
    console.error(`  ${i + 1}/${queue.length}  exists   ${email}`);
  } else {
    // 🔴 NOT recorded as done. A failed send must stay in the queue for a
    // retry — the usual cause is the auth email rate limit, which is
    // temporary, and writing it off would silently drop a real customer from
    // the migration with nothing left to say so.
    failed++;
    console.error(`  ${i + 1}/${queue.length}  FAILED   ${email}  ${error.message}`);
  }
  if (i < queue.length - 1) await sleep(GAP);
}

console.error(`\nsent ${sent} · already had an account ${exists} · failed ${failed}`);
console.error(`progress: ${progressPath}`);
if (failed) {
  console.error('\nFailures were NOT recorded, so re-running this same command retries exactly those.');
  console.error('If they are rate-limit errors, raise Auth → Rate Limits first or the retry fails the same way.');
  process.exit(1);
}
