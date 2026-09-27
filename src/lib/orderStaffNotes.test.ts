// Private staff notes on an order — "a place for me to add notes to orders that
// only I can see" (owner via the client, 2026-09-27).
//
// 🔴 THE WHOLE FEATURE IS ONE PROPERTY: the customer cannot read them. Every
// assertion here exists to keep that true, because the failure is silent in the
// worst possible way — the note goes on working perfectly, nothing errors,
// nothing logs, and the only symptom is a customer reading what staff wrote
// about them.
//
// 🔑 A column on `orders` could not have been private, and this is the fact
// that decided the design. `orders_select_own`
// (2026_08_rls_initplan_perf.sql) grants a signed-in customer SELECT on their
// own order rows:
//
//     user_id = auth.uid() or lower(email) = lower(auth.jwt() ->> 'email')
//
// RLS is ROW-level. It hands over the whole row, and `src/app/account/page.tsx`
// reads `.from('orders').select('*')` through the browser's own client — so
// `orders.staff_notes` would arrive in the customer's network tab whether or not
// anything rendered it. Narrowing that select fixes nothing: the customer holds
// a real token and can ask PostgREST for the column directly.
//
// Hence `order_notes`, RLS on and no policy, reachable only through
// /api/admin/order-notes behind the `orders` permission.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const strip = (s: string) => s
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
// Comments stripped everywhere. This repo's own prose names the table, the
// column that must not exist and the policy that must not be added — a
// raw-source sweep reads the explanation as the bug. `noComments()` for the
// ninth time here.
const read = (f: string) => strip(readFileSync(join(root, f), 'utf8'));
const raw = (f: string) => readFileSync(join(root, f), 'utf8');

/**
 * The TABLE, not the older migration filename.
 *
 * ⚠️ A bare /order_notes/ also matches `2026_09_order_notes.sql`, which is the
 * CUSTOMER's checkout note — a different field with the opposite audience —
 * and that filename appears as a real string in `/api/orders`' error hint. The
 * word boundary is what separates them: there is none before `order_notes`
 * inside `2026_09_order_notes`, because `_` is a word character. Caught by
 * this test failing against correct code on its first run.
 */
const TABLE = /\border_notes\b/;

const ROUTE = 'src/app/api/admin/order-notes/route.ts';
const PANEL = 'src/app/admin/page.tsx';
const MIGRATION = 'supabase/migrations/2026_09_order_staff_notes.sql';

/** Every .ts/.tsx under src/, comments stripped. */
function sources(): { file: string; src: string }[] {
  const out: { file: string; src: string }[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push({ file: p, src: read(p) });
    }
  };
  walk('src');
  return out;
}

describe('🔴 the note is unreachable by the customer', () => {
  it('lives in its own table, never as a column on `orders`', () => {
    // Any of these spellings on the orders table would be readable by the
    // customer it is about. Matched against a select/update/insert naming the
    // orders table, not just the word anywhere.
    const offenders: string[] = [];
    for (const { file, src } of sources()) {
      for (const m of src.matchAll(/from\(\s*['"]orders['"]\s*\)([\s\S]{0,400})/g)) {
        if (/staff_note|admin_note|internal_note|private_note/.test(m[1])) offenders.push(file);
      }
    }
    expect(offenders, 'a staff note on the orders table is readable by the customer').toEqual([]);
  });

  it('is read and written in exactly ONE place', () => {
    // A second reader is how this leaks: the orders GET, the confirmation
    // email, the customer's account page and the CSV export all hand their
    // output to somebody who must not have it. One call site is the guard.
    const touching = sources().filter(s => TABLE.test(s.src)).map(s => s.file);
    expect(touching.sort()).toEqual([ROUTE]);
  });

  it('nothing customer-facing mentions it', () => {
    // Belt and braces against the above being narrowed later: the account
    // pages and the order emails are the four surfaces a customer actually
    // reads, so they are named rather than inferred.
    for (const f of [
      'src/app/account/page.tsx',
      'src/app/account/orders/[id]/page.tsx',
      'src/app/api/orders/route.ts',
      'src/lib/orderEmails.ts',
    ]) {
      const src = read(f);
      expect(src, `${f} must not touch the staff note`).not.toMatch(TABLE);
      expect(src, `${f} must not touch the staff note`).not.toMatch(/staffNote|staff_note/);
    }
  });
});

describe('the migration', () => {
  it('creates the table with RLS on', () => {
    const sql = read(MIGRATION);
    expect(sql).toMatch(/create table if not exists public\.order_notes/);
    expect(sql).toMatch(/alter table public\.order_notes enable row level security/i);
  });

  it('🔴 creates NO policy, and asserts there is none', () => {
    // RLS with no policy is what denies anon and authenticated. A policy added
    // later — by a well-meaning "the customer should see their own row" pass —
    // hands these notes to the person they are about, so the migration refuses
    // to commit if one exists rather than leaving it to be noticed.
    const sql = read(MIGRATION);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).toMatch(/pg_policies/);
    expect(sql).toMatch(/raise exception[\s\S]{0,120}policy/i);
  });

  it('⚠️ is safe to replay', () => {
    const sql = read(MIGRATION);
    expect(sql).toMatch(/if not exists/);
    expect(sql).toMatch(/^begin;/m);
    expect(sql).toMatch(/^commit;/m);
  });

  it('drops the note when its order is deleted', () => {
    // Orders have been emptied twice in this project's history. An orphaned
    // private note is a row nothing can ever display and nobody can find.
    expect(read(MIGRATION)).toMatch(/references public\.orders\(id\) on delete cascade/);
  });
});

describe('the route', () => {
  it('🔴 refuses before it reaches the service client', () => {
    // The service key bypasses RLS entirely, so an unguarded read here hands
    // out every private note. (`inquiries.test.ts` sweeps this across all admin
    // routes; asserted here too because this one's payload is the point.)
    const src = read(ROUTE);
    for (const fn of ['export async function GET', 'export async function PUT']) {
      const i = src.indexOf(fn);
      expect(i, `${fn} is missing`).toBeGreaterThan(-1);
      const body = src.slice(i, src.indexOf('createServiceClient()', i));
      expect(body, `${fn} must check the permission first`).toMatch(/requirePerm\(req, 'orders'\)/);
    }
  });

  it('🔴 pages the read', () => {
    // A plain select is silently capped at 1000 rows, and the notes that
    // vanish are the ones on the OLDEST orders — where an empty box reads as
    // "I never wrote one here" rather than "this did not load".
    const src = read(ROUTE);
    expect(src).toMatch(/fetchAllRows</);
    const i = src.indexOf('fetchAllRows<');
    const call = src.slice(i, src.indexOf('.range(', i));
    expect(call, 'the paged read must be the one on order_notes').toMatch(/from\('order_notes'\)/);
    expect(call).toMatch(/count: 'exact'/);
  });

  it('🔴 answers 500 on a failed read, never an empty set', () => {
    // "You have written no notes" is the wrong answer to "I could not read
    // your notes" — and it is the one that gets acted on, by re-typing a note
    // that is already there. Same empty-vs-broken rule as dbFallback.ts.
    const src = read(ROUTE);
    const i = src.indexOf('export async function GET');
    const body = src.slice(i, src.indexOf('export async function PUT'));
    expect(body).toMatch(/all\.error/);
    expect(body).toMatch(/status: 500/);
  });

  it('⚠️ a truncated read says so', () => {
    expect(read(ROUTE)).toMatch(/truncated: all\.truncated/);
  });

  it('⚠️ a blank note DELETES the row rather than storing an empty string', () => {
    // Two spellings of "no note" is how the marker on the orders table starts
    // pointing at orders with nothing in them.
    const src = read(ROUTE);
    const i = src.indexOf('export async function PUT');
    const body = src.slice(i);
    expect(body).toMatch(/if \(!note\)[\s\S]{0,200}\.delete\(\)/);
  });

  it('⚠️ an unapplied migration is reported, not thrown', () => {
    // Every migration here is applied by hand. A note box that silently
    // refuses to save is reported as the admin being broken.
    const src = read(ROUTE);
    expect(src).toMatch(/42P01/);
    expect(src).toMatch(/needsMigration/);
  });

  it('⚠️ caps the stored note', () => {
    const src = read(ROUTE);
    expect(src).toMatch(/slice\(0, MAX_NOTE\)/);
  });
});

describe('the admin panel', () => {
  /** `StaffNoteEditor`'s own body, stopping at the next top-level function. */
  function editor(): string {
    const src = read(PANEL);
    const i = src.indexOf('function StaffNoteEditor(');
    expect(i, 'StaffNoteEditor moved — re-anchor this').toBeGreaterThan(-1);
    const j = src.indexOf('\nfunction ', i + 1);
    expect(j, 'no following top-level function — re-anchor this').toBeGreaterThan(i);
    return src.slice(i, j);
  }

  it('🔴 says on screen that the customer cannot see it', () => {
    // The box sits inches below the customer's OWN checkout note, in the same
    // panel. Somebody who is not certain which is which writes nothing, or
    // writes it somewhere worse — so the label carries the answer rather than
    // relying on the colour.
    expect(editor()).toMatch(/not shown to the customer/i);
  });

  it('🔴 checks res.ok on the save', () => {
    // `aFetch` does not throw on a 4xx — the rule this panel keeps relearning.
    // Unchecked, an expired session leaves the typed note on screen looking
    // saved and the owner closes the row believing it was written down.
    const src = read(PANEL);
    const i = src.indexOf('const saveNote = async');
    expect(i, 'saveNote moved — re-anchor this').toBeGreaterThan(-1);
    const body = src.slice(i, src.indexOf('\n  };', i));
    expect(body).toMatch(/if \(!res\.ok\)/);
    expect(body).toMatch(/order-notes/);
  });

  it('⚠️ updates state from the SAVED row, not from what was typed', () => {
    const src = read(PANEL);
    const i = src.indexOf('const saveNote = async');
    const body = src.slice(i, src.indexOf('\n  };', i));
    expect(body).toMatch(/d\.note/);
    // And it removes the key when the note was cleared, so the table's marker
    // can never point at an order with nothing on it.
    expect(body).toMatch(/delete next\[orderId\]/);
  });

  it('🔴 renders it separately from the customer note', () => {
    // Merging the two blocks is the one edit that would put a staff note where
    // the customer's own words are expected back.
    const src = read(PANEL);
    expect(src).toMatch(/<StaffNoteEditor/);
    const i = src.indexOf('<StaffNoteEditor');
    const around = src.slice(Math.max(0, i - 400), i);
    expect(around, 'the staff note must not be inside the customer-note block').not.toMatch(/\{o\.notes &&[^}]*$/);
  });

  it('⚠️ the marker adds no column to the orders table', () => {
    // That grid is 1314px and already scrolls sideways; a thirteenth column
    // pushes Actions further off screen. The marker lives inside the existing
    // order-number disclosure, which already truncates.
    const src = read(PANEL);
    const i = src.indexOf('{staffNotes[o.id] && (');
    expect(i, 'the row marker is missing').toBeGreaterThan(-1);
    const btnOpen = src.lastIndexOf('<button', i);
    const btnClose = src.indexOf('</button>', i);
    expect(btnClose, 'the marker must sit inside the disclosure button').toBeGreaterThan(i);
    expect(src.slice(btnOpen, i)).toMatch(/toggleOrder\(o\.id\)/);
  });

  it('⚠️ the marker is announced, not decoration', () => {
    // It is the only thing saying this order carries a note; `aria-hidden`
    // would make it invisible to exactly the reader who cannot see the glyph.
    const src = read(PANEL);
    const i = src.indexOf('{staffNotes[o.id] && (');
    const block = src.slice(i, src.indexOf(')}', i));
    expect(block).toMatch(/aria-label=/);
    expect(block).not.toMatch(/aria-hidden/);
  });
});

describe('the note never reaches an email or an export', () => {
  it('is not in the orders CSV', () => {
    // The export is opened and forwarded; a private note travelling in it is
    // the same leak one step removed.
    expect(read('src/lib/csv.ts')).not.toMatch(TABLE);
    expect(read('src/lib/csv.ts')).not.toMatch(/staffNote/);
    const panel = read(PANEL);
    const i = panel.indexOf('ORDER_CSV_COLUMNS');
    if (i > -1) expect(panel.slice(i, i + 2000)).not.toMatch(/staffNote/);
    if (i > -1) expect(panel.slice(i, i + 2000)).not.toMatch(TABLE);
  });

  it('⚠️ the migration does not seed one', () => {
    expect(raw(MIGRATION)).not.toMatch(/^\s*insert into public\.order_notes/mi);
  });
});
