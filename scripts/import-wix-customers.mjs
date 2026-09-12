#!/usr/bin/env node
/**
 * Turn the old Wix contact/customer export into `subscribers` rows, plus the
 * invite list for pre-creating Supabase Auth accounts.
 *
 *   node scripts/import-wix-customers.mjs contacts.csv > subscribers.sql
 *   node scripts/import-wix-customers.mjs contacts.csv customers.csv > subscribers.sql
 *
 * The SQL goes to stdout; the report — who was kept, who was dropped and why —
 * goes to stderr, so it shows on screen while the SQL goes to the file. Read the
 * report, then run the SQL in the Supabase SQL editor.
 *
 * ## Getting the export
 *
 * Wix → **Contacts** → Export CSV, and Wix → **Stores → Customers** → Export.
 * Pass both: the contact list includes people who never bought (needed for the
 * opt-in status) while the customer list carries the order dates (needed for
 * CASL implied consent). Duplicates across the two files are collapsed, and the
 * row carrying the order data wins.
 *
 * ## Flags
 *
 *   --invites <file>     also write the invite list as JSON, for the Path B
 *                        account pre-creation in LAUNCH.md §1. Not written by
 *                        default: creating Auth users is not cleanly
 *                        reversible, so the list is meant to be read first.
 *   --months <n>         CASL implied-consent window. Default 24.
 *   --include-unknown    keep contacts whose consent cannot be established from
 *                        the file. ⚠️ Read the warning it prints first — this is
 *                        how you accidentally mail every contact the old site
 *                        ever collected. It never overrides an explicit opt-out.
 *   --list               print the kept addresses to stderr as well as the
 *                        counts, for spot-checking against the Wix screen.
 *
 * ## What this deliberately does NOT do
 *
 * It does not create Auth accounts and it does not send anything. Both need
 * Supabase custom SMTP configured first (LAUNCH.md §2), and a bulk invite
 * through Supabase's built-in sender silently drops most of the batch — so a
 * script that quietly did it would report success over emails that never left.
 *
 * Logic lives in `src/lib/wixCustomers.ts` with tests; this file is only the
 * command line around it. Imported through Node's type stripping, which prints
 * a MODULE_TYPELESS_PACKAGE_JSON warning on stderr — expected, same as
 * import-wix-blog.mjs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  parseCsv, readContacts, pickCustomers, toSubscribersSql, toInviteList,
} from '../src/lib/wixCustomers.ts';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const value = (name, fallback = null) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};
const files = argv.filter((a, i) => {
  if (a.startsWith('--')) return false;
  const prev = argv[i - 1];
  // Skip a value that belongs to a preceding flag.
  return !(prev === '--invites' || prev === '--months');
});

if (!files.length) {
  console.error('usage: node scripts/import-wix-customers.mjs <contacts.csv> [customers.csv] [--invites out.json] [--months 24] [--include-unknown] [--list]');
  process.exit(1);
}

const months = Number(value('months', '24'));
if (!Number.isFinite(months) || months <= 0) {
  console.error(`--months must be a positive number, got ${value('months')}`);
  process.exit(1);
}

// Read every file into one contact list. Each file's header is detected
// separately — the Contacts and Stores exports do not share a column layout,
// and assuming they did is how the order date gets read out of a phone column.
const contacts = [];
for (const f of files) {
  let text;
  try {
    text = readFileSync(f, 'utf8');
  } catch (e) {
    console.error(`cannot read ${f}: ${e.message}`);
    process.exit(1);
  }
  const { contacts: got, cols, skippedNoEmail } = readContacts(parseCsv(text));
  if (cols.email < 0) {
    console.error(`\n${f}: no email column found. Headers seen: ${parseCsv(text)[0]?.join(', ') || '(none)'}`);
    console.error('Nothing was imported from this file. Re-export including an email column.');
    process.exit(1);
  }
  console.error(`\n${f}`);
  console.error(`  ${got.length} contacts read${skippedNoEmail ? `, ${skippedNoEmail} row(s) skipped with no usable email` : ''}`);
  // `activity`/`activityDate` are listed because they are how the Contacts
  // export supplies an order date at all — it has no order-date column — so a
  // reader checking why purchasers were or weren't counted needs to see
  // whether that pair was found.
  console.error(`  columns: ${['email', 'optIn', 'lastOrder', 'orders', 'activity', 'activityDate'].filter(k => cols[k] >= 0).join(', ') || 'email only'}`);
  contacts.push(...got);
}

const r = pickCustomers(contacts, { consentMonths: months, includeUnknown: flag('include-unknown') });

console.error('\n── Consent ─────────────────────────────────────────────');
console.error(`  keep                ${r.keep.length}`);
console.error(`    from a purchase   ${r.byPurchase} (within ${months} months)`);
console.error(`    from an opt-in    ${r.byOptIn}`);
console.error(`  explicit opt-out    ${r.optedOut.length}  — never mail these`);
console.error(`  consent unknown     ${r.unknown.length}${flag('include-unknown') ? ' (included by --include-unknown)' : '  — excluded'}`);
console.error(`  duplicates merged   ${r.duplicates}`);

for (const w of r.warnings) console.error(`\n  ⚠️  ${w}`);

if (flag('list')) {
  console.error('\n── Kept ────────────────────────────────────────────────');
  for (const c of r.keep) console.error(`  ${c.email}${c.name ? `  (${c.name})` : ''}`);
}

if (!r.keep.length) {
  console.error('\nNothing to import. No SQL written.');
  process.exit(1);
}

const invites = value('invites');
if (invites) {
  writeFileSync(invites, JSON.stringify(toInviteList(r.keep), null, 2) + '\n');
  console.error(`\nInvite list written to ${invites} (${r.keep.length} people).`);
  console.error('It creates nothing on its own — see LAUNCH.md §1 Path B for the prerequisites.');
}

console.error('\nSQL on stdout. Read it, then run it in the Supabase SQL editor.');
console.error('It is idempotent: safe to re-run if a paste is interrupted.\n');

process.stdout.write(toSubscribersSql(r.keep.map(c => c.email)));
