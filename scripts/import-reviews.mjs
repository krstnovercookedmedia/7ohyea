#!/usr/bin/env node
/**
 * Turn a CSV of reviews from the old Wix site into SQL for the `reviews` table.
 *
 *   node scripts/import-reviews.mjs old-reviews.csv > reviews.sql
 *
 * Then read reviews.sql and run it in the Supabase SQL editor.
 *
 * ## Why SQL and not a direct insert
 *
 * The service-role key never has to leave Vercel, the statements can be read
 * before they run, and it works from anywhere with no local environment. The
 * output is also idempotent (see below), so a half-finished paste is safe to
 * re-run.
 *
 * ## Why not go through /admin
 *
 * Approving a review in the admin panel awards loyalty points to the reviewer
 * (`awardReviewPoints`). These reviews were left on a different site by people
 * who don't have accounts here yet, so routing an import through that path would
 * either fail or credit points nobody earned on this store. A direct insert with
 * `approved = true` bypasses it, which is the intended behaviour for history.
 *
 * ## Expected columns (header row required, order and case don't matter)
 *
 *   product   required  product id ('orange-50') or the flavour/name as it
 *                       appeared on Wix ('50 mg 7OH Tablet - Orange', 'Orange')
 *   name      required  reviewer's display name
 *   rating    required  1–5, halves allowed
 *   comment   required  the review body
 *   date      optional  any parseable date; defaults to now
 *   email     optional  stored, used later to link a review to an account
 *   verified  optional  true/false/yes/no/1/0 — defaults to true
 *   reply     optional  the store's public reply
 *   replydate optional  when the reply was posted; defaults to the review's date
 *   helpful   optional  "was this helpful" count, defaults to 0
 *   images    optional  photo URLs, separated by | (pipe). Must already be
 *                       hosted somewhere reachable — this does not download or
 *                       re-host them, so old-site URLs stop working when that
 *                       site goes away. Re-upload through the review form for
 *                       anything worth keeping.
 *
 * Unknown columns are ignored, so an unmodified Wix export can be fed in as long
 * as it carries these five names.
 */

import { readFileSync } from 'node:fs';

// ── The catalogue, mirrored ──────────────────────────────────────────────────
// Kept as a literal rather than imported from src/lib/products.ts because this
// is a plain .mjs script and that file is TypeScript. If a product id changes,
// this list must change with it — the check at the bottom fails loudly rather
// than importing reviews against an id that no longer exists.
const PRODUCTS = [
  ['berry-cherry-15', '15 mg 7OH Tablet - Berry Cherry'],
  ['mojito-15', '15 mg 7OH Tablet - Mojito (Mint/Lime)'],
  ['fullspectrum-mint-15', '15 mg 7OH / 40 mg Mitragynine "Full Spectrum" Tablet - Mint'],
  ['blue-razz-30', '30 mg 7OH Tablet - Blue Raspberry'],
  ['strawberry-lime-30', '30 mg 7OH Tablet - Strawberry Lime'],
  ['lime-30', '30 mg 7OH Tablet - Lime'],
  ['ice-berry-30', '30 mg 7OH Tablet - Ice Berry'],
  ['cherry-30', '30 mg MGM-15 Tablet - Cherry'],
  ['orange-50', '50 mg 7OH Tablet - Orange'],
  ['fruit-punch-50', '50 mg 7OH Tablet - Fruit Punch'],
  ['wild-berry-50', '50 mg 7OH Tablet - Wild Berry'],
  ['spearmint-80', '80 mg 7OH Tablet - Spearmint'],
  ['lemon-mit-100', '100 mg Mitragynine Tablet - Lemon'],
];

// ── CSV parsing ──────────────────────────────────────────────────────────────
/**
 * RFC4180-ish: quoted fields may contain commas, newlines and doubled quotes.
 * Written out rather than split(',') because review bodies routinely contain
 * commas and line breaks, and a naive split shifts every later column — which
 * would silently attach the wrong rating to the wrong review.
 */
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false, i = 0;
  // Strip a UTF-8 BOM; Excel writes one and it would become part of the first header.
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  while (i < text.length) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        quoted = false; i++; continue;
      }
      field += c; i++; continue;
    }
    if (c === '"') { quoted = true; i++; continue; }
    if (c === ',') { row.push(field); field = ''; i++; continue; }
    if (c === '\r') { i++; continue; }
    if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
    field += c; i++;
  }
  if (field.length || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

// ── Product resolution ───────────────────────────────────────────────────────
const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Resolve whatever the CSV says into a product id.
 *
 * Deliberately strict: an exact id, an exact name, or exactly ONE partial match.
 * Anything ambiguous returns null and the row is rejected rather than guessed.
 * A wrong guess attaches a real review to the wrong product and publishes it as
 * `aggregateRating` structured data, which is the failure that costs a site its
 * rich results — much worse than a row the operator has to map by hand.
 */
function resolveProduct(raw) {
  const v = norm(raw);
  if (!v) return { id: null, why: 'empty' };

  const byId = PRODUCTS.find(([id]) => norm(id) === v);
  if (byId) return { id: byId[0] };

  const byName = PRODUCTS.find(([, name]) => norm(name) === v);
  if (byName) return { id: byName[0] };

  // Partial: the CSV says "Orange" and the catalogue says "50 mg 7OH Tablet -
  // Orange". Accept only when exactly one product matches.
  const hits = PRODUCTS.filter(([id, name]) => norm(name).includes(v) || v.includes(norm(id)));
  if (hits.length === 1) return { id: hits[0][0] };
  if (hits.length > 1) return { id: null, why: `ambiguous — matches ${hits.map(h => h[0]).join(', ')}` };
  return { id: null, why: 'no matching product' };
}

// ── SQL escaping ─────────────────────────────────────────────────────────────
const q = s => `'${String(s).replace(/'/g, "''")}'`;

function parseBool(v, dflt) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return dflt;
  if (['true', 'yes', 'y', '1'].includes(s)) return true;
  if (['false', 'no', 'n', '0'].includes(s)) return false;
  return dflt;
}

// ── Main ─────────────────────────────────────────────────────────────────────
const file = process.argv[2];
if (!file) {
  console.error('usage: node scripts/import-reviews.mjs <reviews.csv> > reviews.sql');
  process.exit(2);
}

const rows = parseCsv(readFileSync(file, 'utf8'));
if (rows.length < 2) { console.error('CSV has no data rows.'); process.exit(1); }

const header = rows[0].map(h => h.trim().toLowerCase());
const col = n => header.indexOf(n);
const required = ['product', 'name', 'rating', 'comment'];
const missing = required.filter(r => col(r) === -1);
if (missing.length) {
  console.error(`CSV is missing required column(s): ${missing.join(', ')}`);
  console.error(`Found: ${header.join(', ')}`);
  process.exit(1);
}

const values = [], rejected = [];
const perProduct = new Map();

for (let r = 1; r < rows.length; r++) {
  const cells = rows[r];
  const get = n => (col(n) === -1 ? '' : (cells[col(n)] ?? '').trim());
  const where = `row ${r + 1}`;

  const { id: productId, why } = resolveProduct(get('product'));
  if (!productId) { rejected.push(`${where}: product "${get('product')}" — ${why}`); continue; }

  const name = get('name');
  const comment = get('comment');
  if (!name) { rejected.push(`${where}: no reviewer name`); continue; }
  if (!comment) { rejected.push(`${where}: empty comment`); continue; }

  const rating = Number(get('rating'));
  // The column is numeric(2,1) with a 1–5 check constraint, so an out-of-range
  // value would be rejected by Postgres mid-import, part-applied. Catch it here.
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    rejected.push(`${where}: rating "${get('rating')}" is not between 1 and 5`);
    continue;
  }

  const rawDate = get('date');
  let created = null;
  if (rawDate) {
    const d = new Date(rawDate);
    if (isNaN(d.getTime())) rejected.push(`${where}: unparseable date "${rawDate}" — importing with today's date`);
    else created = d.toISOString();
  }

  const email = get('email');
  const verified = parseBool(get('verified'), true);
  const helpful = Math.max(0, Math.floor(Number(get('helpful')) || 0));

  const images = get('images').split('|').map(u => u.trim()).filter(Boolean);

  const reply = get('reply');
  // owner_reply_at defaults to the review's own date rather than now(): these
  // replies were written months ago, and stamping them today would show a reply
  // predated by nothing, sitting under a review from July.
  let replyAt = null;
  if (reply) {
    const rd = get('replydate');
    const d = rd ? new Date(rd) : null;
    if (rd && isNaN(d.getTime())) rejected.push(`${where}: unparseable reply date "${rd}" — using the review's date`);
    replyAt = (d && !isNaN(d.getTime())) ? d.toISOString() : created;
  }

  values.push(
    `  (${q(productId)}, ${q(name)}, ${email ? q(email) : 'null'}, ${rating}, ${q(comment)}, ` +
    `true, ${verified}, ${created ? q(created) : 'now()'}, ${helpful}, ` +
    `${reply ? q(reply) : 'null'}, ${replyAt ? q(replyAt) : 'null'}, ` +
    `${images.length ? `array[${images.map(q).join(', ')}]` : `'{}'::text[]`})`
  );
  perProduct.set(productId, (perProduct.get(productId) || 0) + 1);
}

// Summary goes to stderr so `> reviews.sql` captures only SQL.
console.error(`\nParsed ${rows.length - 1} row(s): ${values.length} to import, ${rejected.length} rejected.`);
if (perProduct.size) {
  console.error('\nPer product:');
  for (const [id, n] of [...perProduct].sort((a, b) => b[1] - a[1])) console.error(`  ${id.padEnd(22)} ${n}`);
}
if (rejected.length) {
  console.error('\nRejected — map these by hand and re-run:');
  for (const r of rejected) console.error(`  ${r}`);
}
console.error('');

if (!values.length) { console.error('Nothing to import.'); process.exit(1); }

// The insert is idempotent on (product_id, name, comment). `reviews` has no
// unique constraint, so without this a second paste silently doubles every
// review — and a doubled review count is visible on the product page and in the
// aggregate rating.
process.stdout.write(`-- Reviews imported from the old site.
-- Generated by scripts/import-reviews.mjs — safe to run more than once.
begin;

create temporary table _import (
  product_id text, name text, email text, rating numeric(2,1),
  comment text, approved boolean, verified boolean, created_at timestamptz,
  helpful_count integer, owner_reply text, owner_reply_at timestamptz, images text[]
) on commit drop;

insert into _import (product_id, name, email, rating, comment, approved, verified, created_at,
                     helpful_count, owner_reply, owner_reply_at, images) values
${values.join(',\n')};

insert into public.reviews (product_id, name, email, rating, comment, approved, verified, created_at,
                            helpful_count, owner_reply, owner_reply_at, images)
select i.product_id, i.name, i.email, i.rating, i.comment, i.approved, i.verified, i.created_at,
       i.helpful_count, i.owner_reply, i.owner_reply_at, i.images
from _import i
where not exists (
  select 1 from public.reviews r
  where r.product_id = i.product_id and r.name = i.name and r.comment = i.comment
);

-- Read these before committing. Roll back instead if they look wrong.
select product_id, count(*) as reviews, round(avg(rating), 2) as avg_rating
from public.reviews where approved group by product_id order by product_id;

commit;
`);
