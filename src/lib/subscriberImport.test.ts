// Bulk-adding subscribers from a pasted blob.
//
// Jasmin, 2026-09-13: "can you make a way on the 7ohyea admin panel so that we
// can add subscribers in manually? we have a word doc from kyle for the 2000
// extra subscribers but i couldnt seem to find a way to add those".
//
// Every failure mode here is quiet. A dropped address is a customer who never
// hears from the store again; a case-variant duplicate is a customer who gets
// every campaign twice; a plain upsert rewrites the signup dates of everyone
// already on the list, unrecoverably. So each one gets a guard.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEmailList, chunk, IMPORT_CHUNK, EMAIL_SHAPE, MAX_EMAIL_LENGTH } from './subscriberImport';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const ROUTE = src('src/app/api/admin/subscribers/route.ts');
const DIGEST = src('src/lib/subscriberDigest.ts');
const LIB = src('src/lib/subscriberImport.ts');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('parsing a pasted blob', () => {
  it('takes one address per line', () => {
    expect(parseEmailList('a@b.com\nc@d.com\n').valid).toEqual(['a@b.com', 'c@d.com']);
  });

  it('🔴 a display NAME is not a rejected address', () => {
    // The shape a contacts export actually produces. Splitting on spaces at the
    // top level made every name in the document a "not an email" line —
    // hundreds of them beside a perfectly good import, which reads as the
    // feature being broken and makes the preview worth ignoring.
    const r = parseEmailList('Person 672 <p672@x.com>\nJane Doe jane@x.com');
    expect(r.valid).toEqual(['p672@x.com', 'jane@x.com']);
    expect(r.invalid).toEqual([]);
  });

  it('takes commas, semicolons, tabs and spaces', () => {
    // The blob comes from a Word document, a spreadsheet column, a To: line or
    // a CSV and which one is never known.
    expect(parseEmailList('a@b.com, c@d.com; e@f.com\tg@h.com i@j.com').valid)
      .toEqual(['a@b.com', 'c@d.com', 'e@f.com', 'g@h.com', 'i@j.com']);
  });

  it('🔴 LOWERCASES, because the column is unique and compared case-sensitively', () => {
    // This is the one that costs money quietly. `subscribers.email` is unique,
    // so importing `Bob@Example.com` beside an existing `bob@example.com`
    // creates a SECOND row for one person: they receive every campaign twice,
    // and unsubscribing removes only the copy they happened to click.
    expect(parseEmailList('Bob@Example.COM').valid).toEqual(['bob@example.com']);
    expect(parseEmailList('A@b.com\na@B.com').valid).toEqual(['a@b.com']);
    expect(parseEmailList('A@b.com\na@B.com').duplicates).toBe(1);
  });

  it('strips names, angle brackets, mailto: and trailing punctuation', () => {
    expect(parseEmailList('Jane Doe <jane@x.com>').valid).toEqual(['jane@x.com']);
    expect(parseEmailList('mailto:k@x.com').valid).toEqual(['k@x.com']);
    expect(parseEmailList('"Kyle" <kyle@x.com>,').valid).toEqual(['kyle@x.com']);
    expect(parseEmailList('a@b.com.').valid).toEqual(['a@b.com']);
  });

  it('keeps punctuation INSIDE an address', () => {
    // A dot, a dash, a plus and an apostrophe are all ordinary inside a local
    // part — trimming greedily would quietly deliver mail to the wrong address
    // or to none at all.
    for (const e of ['first.last@x.com', 'a+tag@x.co.uk', "o'brien@x.com", 'a-b@x-y.com']) {
      expect(parseEmailList(e).valid).toEqual([e]);
    }
  });

  it('🔴 reports what it rejected, VERBATIM, rather than dropping it', () => {
    // A swallowed line is a customer who quietly never hears from the store
    // again, and nobody would ever know to go looking for them. The original
    // text is what lets somebody find the line in their document.
    const r = parseEmailList('good@x.com\nNot An Address\nbroken@\n@nope.com');
    expect(r.valid).toEqual(['good@x.com']);
    expect(r.invalid).toContain('broken@');
    expect(r.invalid).toContain('@nope.com');
    // 🔴 ONE entry for the whole line, not one per word. A line with no `@` in
    // it is a line that is not an address, and reporting "Not" / "An" /
    // "Address" separately buries the real rejects in noise.
    expect(r.invalid).toContain('Not An Address');
    expect(r.invalid).not.toContain('Not');
  });

  it('de-duplicates in first-seen order', () => {
    const r = parseEmailList('b@x.com\na@x.com\nb@x.com\nb@x.com');
    expect(r.valid).toEqual(['b@x.com', 'a@x.com']);
    expect(r.duplicates).toBe(2);
  });

  it('refuses an over-long address', () => {
    const long = 'a'.repeat(MAX_EMAIL_LENGTH) + '@x.com';
    expect(parseEmailList(long).valid).toEqual([]);
    expect(parseEmailList(long).invalid.length).toBe(1);
  });

  it('handles an empty and a whitespace-only paste', () => {
    for (const t of ['', '   ', '\n\n\t']) {
      expect(parseEmailList(t)).toEqual({ valid: [], invalid: [], duplicates: 0 });
    }
  });

  it('caps the rejected list so one bad paste cannot hang the tab', () => {
    const r = parseEmailList(Array.from({ length: 5000 }, (_, i) => `bad${i}@`).join('\n'));
    expect(r.valid).toEqual([]);
    expect(r.invalid.length).toBeLessThanOrEqual(200);
  });

  it('survives the real shape of the document this was built for', () => {
    // 1,193 addresses — the size of the document this was built for — pasted
    // with the mixed separators a Word table produces, and with the display
    // names a contact export carries.
    const many = Array.from({ length: 1193 }, (_, i) => `person${i}@example.com`);
    const seps = ['\n', ', ', '; ', '\t', ' ', '\r\n'];
    const blob = many
      .map((e, i) => (i % 7 === 0 ? `Person ${i} <${e}>` : e))
      .reduce((acc, e, i) => (i ? acc + seps[i % seps.length] + e : e), '');
    const r = parseEmailList(blob);
    expect(r.valid.length).toBe(1193);
    expect(r.invalid).toEqual([]);
    expect(r.duplicates).toBe(0);
  });
});

describe('chunking', () => {
  it('splits at IMPORT_CHUNK and loses nothing', () => {
    const items = Array.from({ length: 1193 }, (_, i) => i);
    const parts = chunk(items);
    expect(parts.length).toBe(3);
    expect(parts.flat()).toEqual(items);
    expect(parts.every(p => p.length <= IMPORT_CHUNK)).toBe(true);
  });

  it('an empty list is no requests, not one empty one', () => {
    // A zero-length chunk would be a request the route answers 400 to, reported
    // on screen as a failure of an import that had nothing to do.
    expect(chunk([])).toEqual([]);
  });

  it('the cap is the same number in both directions', () => {
    // One answer to "how many subscriber rows may one request touch". The
    // DELETE route caps at 500 for the same reason and states it as a literal;
    // if that ever moves, these two should move together rather than one
    // silently becoming the tighter bound.
    expect(IMPORT_CHUNK).toBe(500);
    expect(noComments(ROUTE)).toMatch(/asSent\.length > 500/);
  });

  it('🔴 the client chunk size matches the route cap', () => {
    // Split them and the last chunk of every long import is rejected with
    // "too many at once" — a failure that appears only past the cap, i.e. only
    // on the big pastes this exists for.
    const cap = /asSent\.length > (\w+)\)/.exec(noComments(ROUTE))?.[1];
    expect(cap).toBe('IMPORT_CHUNK');
  });
});

describe('the route decides what goes on the list, not the client', () => {
  it('🔴 re-validates and re-normalises server-side', () => {
    // The admin page parses the paste to show a preview, but a preview is a
    // courtesy. This route is what writes to a list the store sends mail to,
    // and it is reachable with any body.
    const r = noComments(ROUTE);
    expect(r).toMatch(/\.trim\(\)\.toLowerCase\(\)/);
    expect(r).toMatch(/EMAIL_SHAPE\.test\(e\)/);
    expect(r).toMatch(/MAX_EMAIL_LENGTH/);
    // Deduped again, or one paste containing a repeat is two rows for one
    // person on a `unique` column — a failed insert for the whole chunk.
    expect(r).toMatch(/new Set\(/);
  });

  it('🔴 inserts with ignoreDuplicates — it must NOT rewrite subscribed_at', () => {
    // This is why the import cannot call the same code the signup form does.
    // `/api/subscribe` upserts `{ email, subscribed_at: now }`, which refreshes
    // the date — correct there, since a re-subscribe is a fresh act of consent.
    // Here it would rewrite the signup date of every address already on the
    // list to today, for every row the pasted document happens to overlap, and
    // the original dates would be gone.
    const put = ROUTE.slice(ROUTE.indexOf('export async function PUT'));
    expect(put).toMatch(/ignoreDuplicates:\s*true/);
    expect(put).toMatch(/onConflict:\s*'email'/);
  });

  it('🔴 reports what was ADDED by reading it back, not by counting the request', () => {
    // With ON CONFLICT DO NOTHING, `.select()` returns only the rows really
    // inserted. Reporting `emails.length` instead would tell the owner a
    // re-paste of the same document added 1,193 people.
    const put = ROUTE.slice(ROUTE.indexOf('export async function PUT'));
    expect(put).toMatch(/\.select\('email'\)/);
    expect(put).toMatch(/const added = \(data \|\| \[\]\)\.length/);
    expect(put).toMatch(/existing: emails\.length - added/);
  });

  it('🔴 it is PUT, so it cannot be confused with the digest on POST', () => {
    // POST on this route emails the team a CSV of the list. One verb serving
    // both, distinguished by a field in the body, is how a mis-shaped request
    // becomes the wrong operation.
    expect(ROUTE).toMatch(/export async function PUT\(/);
    const post = ROUTE.slice(ROUTE.indexOf('export async function POST'));
    expect(post).not.toMatch(/ignoreDuplicates/);
  });

  it('🔴 the source column is OPTIONAL — an unapplied migration must not break it', () => {
    // Every migration here is applied by hand, and a feature that is simply
    // broken until somebody remembers to run SQL gets reported as broken. The
    // write is retried without the column, and the screen says so. Same shape
    // as the loyalty manual-adjustments route.
    const put = ROUTE.slice(ROUTE.indexOf('export async function PUT'));
    expect(put).toMatch(/42703/);
    expect(put).toMatch(/insert\(false\)/);
    expect(put).toMatch(/needsMigration/);
  });

  it('🔴 the READ paths select * so the optional column cannot 400 them', () => {
    // Naming `source` before the migration is applied makes PostgREST reject
    // the whole query — which would blank the Subscribers tab and silently stop
    // the weekly digest on any deployment where the SQL had not been run.
    //
    // ⚠️ Rewritten 2026-09-26, in the change that made these reads PAGED. It
    // required the literal `from('subscribers').select('*')` chained on one
    // line, i.e. it pinned the SPELLING rather than the property, and went red
    // against correct code the moment the call was split across lines for
    // `.range()`. The property is unchanged and still checked: the read asks
    // for every column, never a named list that could include `source`.
    for (const [name, src] of [['route', ROUTE], ['digest', DIGEST]] as const) {
      const f = noComments(src);
      const reads = [...f.matchAll(/from\('subscribers'\)\s*\.select\(([^)]*)\)/g)]
        // Writes select their own returned rows; only reads are at risk.
        .filter(m => !f.slice(Math.max(0, m.index - 90), m.index).match(/upsert|delete/));
      expect(reads.length, `no subscribers read found in the ${name}`).toBeGreaterThan(0);
      for (const m of reads) {
        // `'*'` or `'*', { count: 'exact' }` — never `'email, source'`.
        expect(m[1].trim(), `${name} names columns instead of selecting *`)
          .toMatch(/^'(\*|id)'/);
      }
    }
  });

  it('🔴 an imported address is not counted as a NEW SIGNUP', () => {
    // A 1,193-address paste would otherwise read as "1,193 new this week" on
    // the dashboard, and arrive as a weekly digest email with that subject line
    // and a 1,193-row CSV — describing an event that never happened.
    //
    // ⚠️ `!== 'import'`, never `=== 'signup'`: before the migration no row
    // carries a source at all, and treating those as imports empties both
    // counters and the digest of the real signups the list already has.
    for (const f of [noComments(ROUTE), noComments(DIGEST)]) {
      expect(f).toMatch(/r\.source !== 'import'/);
      expect(f).not.toMatch(/r\.source === 'signup'/);
    }
  });

  it('the migration adds the column idempotently and defaults it to signup', () => {
    const m = src('supabase/migrations/2026_09_subscriber_source.sql');
    expect(m).toMatch(/add column if not exists source text not null default 'signup'/);
    // Existing rows are real signups, so the default backfills them correctly
    // and nothing has to be updated afterwards.
    expect(m).not.toMatch(/update public\.subscribers/i);
  });
});

describe('the shared rules', () => {
  it('🔴 the shape test is the SAME one the public subscribe route applies', () => {
    // An address this importer accepts but the signup route rejects is a row
    // that can never be re-subscribed or matched against a real signup.
    const sub = src('src/app/api/subscribe/route.ts');
    expect(sub).toContain(EMAIL_SHAPE.source);
  });

  it('the cap matches the shared zod email max', () => {
    const schemas = src('src/lib/schemas.ts');
    const max = Number(/const email = z\.string\(\)[^;]*?\.max\((\d+)\)/.exec(schemas)?.[1]);
    expect(max).toBe(MAX_EMAIL_LENGTH);
  });

  it('🔴 subscriberImport.ts stays import-free', () => {
    // `/admin` is a client component and renders the preview from it, so a
    // `node:` import here either fails the build or ships a polyfill to every
    // visitor. Same rule as upload.ts / loyaltyAdmin.ts / shippingRates.ts.
    expect(LIB).not.toMatch(/^\s*import\s/m);
    expect(LIB).not.toMatch(/from 'node:/);
  });
});
