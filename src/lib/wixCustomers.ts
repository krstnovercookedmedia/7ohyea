// Turning a Wix contacts/customers CSV export into (a) rows for `subscribers`
// and (b) an invite list for pre-creating Supabase Auth accounts.
//
// Logic lives here rather than in the script so it can be tested: every way this
// can be wrong is silent and expensive. Mailing someone CASL does not cover is a
// legal problem; dropping a real customer is a lost sale nobody will ever report;
// and a mis-parsed CSV shifts every column, which looks like a working import
// until you read the rows.
//
// Browser-safe (no `node:` imports) for the same reason as `wixImport.ts` — the
// script imports it through Node's type stripping, and nothing here needs a
// runtime.

/** One contact as read out of the export, with only the fields we act on. */
export interface WixContact {
  email: string;
  /** Display name, joined from whatever name columns the export carried. */
  name: string;
  /** `true` only when a column positively says they opted in. */
  optedIn: boolean | null;
  /** Parsed last-order date, or null when no such column existed. */
  lastOrderAt: Date | null;
  /** Order count, or null when no such column existed. */
  orders: number | null;
  /** 1-based row number in the file, so a report can name it. */
  row: number;
}

/**
 * RFC4180-ish CSV parser: quoted fields may contain commas, newlines and
 * doubled quotes.
 *
 * Written out rather than `split(',')` because contact exports carry addresses
 * and company names full of commas, and a naive split shifts every later column
 * — which here would attach one person's consent status to another person's
 * email. Ported from `scripts/import-reviews.mjs`, where it was proven against
 * the real review export, and moved into the library so it is tested once
 * instead of copied a third time.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let i = 0;
  let src = text;
  // Strip a UTF-8 BOM; Excel writes one and it would become part of the first
  // header, so `Email` would arrive as `﻿Email` and match nothing.
  if (src.charCodeAt(0) === 0xfeff) src = src.slice(1);
  while (i < src.length) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i += 2; continue; }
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

/** Which column index holds which thing we care about. */
export interface ColumnMap {
  email: number;
  first: number;
  last: number;
  full: number;
  optIn: number;
  lastOrder: number;
  orders: number;
  /**
   * Wix's Contacts export has NO order-date column. What it has is a pair —
   * "Last Activity" (free text naming what happened) and "Last Activity Date".
   * When that text says the last thing the contact did was place an order, the
   * date beside it IS the order date, which is the only way this file can
   * establish CASL implied consent.
   */
  activity: number;
  activityDate: number;
  /**
   * Wix's **Orders** export is one row per ORDER, so its date column is the
   * order's own date — far better evidence than the Contacts file's activity
   * pair, which only survives while the order is still the contact's most
   * recent action. `mergeContacts` keeps the latest per address.
   */
  paymentStatus: number;
}

const norm = (s: string) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * Locate the columns we need, by header name, forgivingly.
 *
 * ⚠️ **Deliberately tolerant, and for the same reason as
 * `extractPaymentMethods` in `shipping.ts`: nothing here has ever seen the real
 * file.** Wix's export headers differ by account, by which screen you export
 * from (Contacts vs Stores → Customers) and by locale. Matching one exact
 * spelling and failing on the rest turns "here is your list" into "something
 * went wrong" for the one person who needs it. Every candidate below is
 * normalised to letters and digits, so `Email 1`, `email_1` and `E-mail 1` are
 * one name.
 *
 * Returns -1 for anything absent. Callers must treat -1 as "unknown", never as
 * "false" — see `pickCustomers`, where an absent consent column changes the
 * outcome rather than being assumed away.
 */
export function detectColumns(header: string[]): ColumnMap {
  const cells = header.map(norm);
  const find = (cands: string[], contains = false): number => {
    for (const c of cands) {
      const i = cells.indexOf(norm(c));
      if (i >= 0) return i;
    }
    if (contains) {
      for (const c of cands) {
        const n = norm(c);
        const i = cells.findIndex(h => h.includes(n));
        if (i >= 0) return i;
      }
    }
    return -1;
  };

  return {
    // 'email' last among the exact candidates so a more specific column wins,
    // then a contains-match for anything like 'Email Address 1'.
    email: find(['email', 'email1', 'primary email', 'email address', 'contact email'], true),
    first: find(['first name', 'firstname', 'given name']),
    last: find(['last name', 'lastname', 'surname', 'family name']),
    full: find(['name', 'full name', 'contact name', 'display name']),
    optIn: find([
      'subscriber status', 'email subscriber status', 'marketing status',
      'subscription status', 'email subscriptions', 'subscribed',
      'accepts marketing', 'opted in',
    ], true),
    lastOrder: find([
      'last order date', 'last purchase date', 'last order', 'last purchase',
      'most recent order',
      // Wix's Orders export names it 'Date created', and each row IS an order.
      // ⚠️ Do NOT add a bare 'date' or 'created at' here. The Contacts export
      // carries 'Created At (UTC+0)' — the date the CONTACT was created, not a
      // purchase — and a contains-match on either would turn all 1,263 contacts
      // into recent buyers and mail the entire list.
      'date created', 'order date', 'order created',
    ], true),
    orders: find(['total orders', 'orders', 'number of orders', 'order count'], true),
    activityDate: find(['last activity date', 'last activity date (utc+0)', 'activity date'], true),
    // ⚠️ EXACT matching only — no `contains` — and that is the whole guard.
    // 'last activity date (utc+0)' *contains* 'last activity', so a forgiving
    // match would point `activity` at the DATE column on any export that has
    // the date and not the label. `activityIsOrder('2026-04-24 14:59')` is
    // false, so the damage is silent: every purchaser reads as consent-unknown
    // and is dropped. Every other column here is deliberately forgiving; this
    // one cannot be.
    activity: find(['last activity', 'latest activity', 'activity']),
    paymentStatus: find(['payment status', 'paymentstatus', 'payment state'], true),
  };
}

/**
 * Did money actually change hands on this order row?
 *
 * 🔴 CASL implied consent comes from a **transaction**, not from a basket. The
 * owner's export carries 115 unpaid orders and 111 cancelled ones, and counting
 * those would mail people who never bought anything — on the same reasoning as
 * `activityIsOrder` refusing "Abandoned an order".
 *
 * A refunded order still means a purchase happened, so it counts. Unknown or
 * unrecognised wording does NOT: this gate only ever runs when the file has a
 * payment-status column, and the safe reading of a status nobody anticipated is
 * "not proven".
 */
export function orderIsPaid(cell: string | undefined): boolean {
  const s = String(cell ?? '').trim().toLowerCase();
  if (!s) return false;
  if (/\b(unpaid|not paid|pending|declined|failed|cancell?ed|voided|expired)\b/.test(s)) return false;
  return /\b(paid|refunded|partially refunded|captured|complete|completed)\b/.test(s);
}

/**
 * Does this "Last Activity" cell say the contact's last action was a purchase?
 *
 * 🔴 The gate matters more than it looks. "Last Activity Date" is the date of
 * whatever happened LAST, not of an order — so someone who bought in 2023 and
 * logged in yesterday carries yesterday's date against "Logged in to your site".
 * Reading that as an order date would manufacture recency and mail a person
 * whose implied consent expired a year ago.
 *
 * So the date is only trusted when the activity IS the order. That is
 * deliberately conservative: a recent buyer who has since done anything else is
 * missed, and missing a legitimate contact costs nothing while inventing one is
 * a CASL breach and a spam complaint against the domain every order email
 * depends on.
 */
export function activityIsOrder(cell: string | undefined): boolean {
  const s = String(cell ?? '').toLowerCase();
  if (!s) return false;
  // "Placed an order" is Wix's own wording; the others are defensive, since
  // this label is localised and has changed spelling between exports.
  return /\bplaced\b[^.]*\border\b/.test(s) || /\border\s+(placed|completed)\b/.test(s)
    || /\bmade a purchase\b/.test(s) || /\bpurchased\b/.test(s);
}

/** Cheap structural check. Deliberately not a full RFC 5322 attempt. */
export function looksLikeEmail(v: string): boolean {
  const s = String(v || '').trim();
  if (!s || s.length > 254 || /\s/.test(s)) return false;
  return /^[^@]+@[^@.]+(\.[^@.]+)+$/.test(s);
}

/**
 * Does this cell positively say the person opted in?
 *
 * Three-valued on purpose: `true` opted in, `false` explicitly not, `null`
 * unreadable. Wix writes several spellings and some exports leave it blank for
 * contacts that were never asked, which is not the same as a refusal.
 */
export function readOptIn(cell: string | undefined): boolean | null {
  const v = norm(String(cell ?? ''));
  if (!v) return null;
  if (['subscribed', 'yes', 'true', 'y', '1', 'optedin', 'active', 'subscriber'].includes(v)) return true;
  if (['notsubscribed', 'unsubscribed', 'no', 'false', 'n', '0', 'never', 'inactive', 'optedout'].includes(v)) return false;
  return null;
}

/**
 * Parse a date cell without inventing one.
 *
 * `new Date('')` is Invalid but `new Date(0)` is 1970, and a silently wrong
 * epoch date here would put a customer *outside* the CASL window and drop them.
 * So: reject anything that doesn't parse, and reject a year outside a sane range
 * rather than trusting a locale-ambiguous string that happened to parse.
 */
export function parseDate(cell: string | undefined): Date | null {
  const s = String(cell ?? '').trim();
  if (!s) return null;
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  const d = new Date(t);
  const y = d.getUTCFullYear();
  if (y < 2000 || y > 2100) return null;
  return d;
}

/** Read the whole export into contacts, dropping rows with no usable email. */
export function readContacts(rows: string[][]): { contacts: WixContact[]; cols: ColumnMap; skippedNoEmail: number } {
  if (!rows.length) return { contacts: [], cols: detectColumns([]), skippedNoEmail: 0 };
  const cols = detectColumns(rows[0]);
  const contacts: WixContact[] = [];
  let skippedNoEmail = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const at = (i: number) => (i >= 0 ? (row[i] ?? '') : '');
    const email = at(cols.email).trim();
    if (!looksLikeEmail(email)) { skippedNoEmail++; continue; }

    const name = [at(cols.first), at(cols.last)].map(s => s.trim()).filter(Boolean).join(' ')
      || at(cols.full).trim();

    const ordersRaw = at(cols.orders).trim();
    const orders = cols.orders >= 0 && /^\d+$/.test(ordersRaw) ? Number(ordersRaw) : null;

    contacts.push({
      email,
      name,
      optedIn: cols.optIn >= 0 ? readOptIn(at(cols.optIn)) : null,
      // A real order-date column wins. Failing that — and the Contacts export
      // has none — fall back to the activity pair, but ONLY when the activity
      // itself is the order. See `activityIsOrder`.
      // 🔴 A payment-status column, when the file has one, GATES the date. An
      // Orders export lists unpaid and cancelled orders alongside real ones,
      // and a basket nobody paid for establishes no consent. Files without the
      // column (the Contacts export) are unaffected — there is nothing to gate
      // on, and the activity pair already required the activity to be a
      // completed order.
      lastOrderAt: cols.paymentStatus >= 0 && !orderIsPaid(at(cols.paymentStatus))
        ? null
        : cols.lastOrder >= 0
          ? parseDate(at(cols.lastOrder))
          : (cols.activity >= 0 && cols.activityDate >= 0 && activityIsOrder(at(cols.activity))
              ? parseDate(at(cols.activityDate))
              : null),
      orders,
      row: r + 1,
    });
  }
  return { contacts, cols, skippedNoEmail };
}

export interface PickOptions {
  /** Evaluate the consent window against this instant. */
  now?: Date;
  /** CASL implied-consent window for purchasers. 24 months. */
  consentMonths?: number;
  /**
   * Include contacts whose consent cannot be established from the file.
   * Default false — see the note on the return value.
   */
  includeUnknown?: boolean;
}

export interface PickResult {
  /** Deduplicated, lowercased, safe to mail. */
  keep: WixContact[];
  /** Kept because a purchase falls inside the window (CASL implied consent). */
  byPurchase: number;
  /** Kept because a column positively says they opted in. */
  byOptIn: number;
  /** Explicitly unsubscribed — never mail these, whatever else the row says. */
  optedOut: WixContact[];
  /** Consent could not be established from the file. */
  unknown: WixContact[];
  /** Duplicate addresses collapsed (case-insensitively). */
  duplicates: number;
  /** Things a human has to decide, in plain words. */
  warnings: string[];
}

/**
 * Combine every row for one address into a single contact.
 *
 * 🔴 **This must happen BEFORE any consent decision, and the ordering is the
 * whole point.** The documented usage is two files — Wix Contacts (which has
 * the subscriber status and no order dates) and Stores → Customers (which has
 * the order dates and no status) — so **the same person arrives as two rows
 * carrying different halves of the evidence.**
 *
 * Deciding per row and de-duplicating afterwards looks equivalent and is not:
 * found by running the script, an explicit opt-out in Contacts was set aside,
 * and then the *same person's* Stores row — status unknown, order last month —
 * was evaluated fresh and kept on implied consent. The opt-out was defeated by
 * appearing in a second file, which is the exact CASL breach the consent rules
 * exist to prevent. Unit tests gave each person one row and sailed past it.
 *
 * Merge rules, each chosen for the direction it fails in:
 * - `optedIn`: **`false` beats `true` beats `null`.** A refusal recorded
 *   anywhere is a refusal, even if another export says "Subscribed" — the two
 *   files can be days apart, and the safe reading of a contradiction is no.
 * - `lastOrderAt`: the **most recent** across rows.
 * - `orders`: the **largest** count seen.
 * - `name`: the first non-empty. Names are for the invite greeting only, so
 *   nothing rests on which spelling wins.
 * - `row`: the earliest, so a report points at the first occurrence.
 */
export function mergeContacts(contacts: WixContact[]): { merged: WixContact[]; duplicates: number } {
  const byEmail = new Map<string, WixContact>();
  let duplicates = 0;

  for (const c of contacts) {
    const key = c.email.trim().toLowerCase();
    const prev = byEmail.get(key);
    if (!prev) { byEmail.set(key, { ...c, email: key }); continue; }

    duplicates++;
    byEmail.set(key, {
      email: key,
      name: prev.name || c.name,
      // false < true < null in precedence: a stated refusal always survives.
      optedIn: prev.optedIn === false || c.optedIn === false ? false
        : prev.optedIn === true || c.optedIn === true ? true
        : null,
      lastOrderAt: !prev.lastOrderAt ? c.lastOrderAt
        : !c.lastOrderAt ? prev.lastOrderAt
        : (c.lastOrderAt > prev.lastOrderAt ? c.lastOrderAt : prev.lastOrderAt),
      orders: prev.orders === null ? c.orders
        : c.orders === null ? prev.orders
        : Math.max(prev.orders, c.orders),
      row: Math.min(prev.row, c.row),
    });
  }

  return { merged: [...byEmail.values()], duplicates };
}

/**
 * Decide who may be emailed.
 *
 * Rows are merged per address first (see `mergeContacts` — the ordering is
 * load-bearing), then each merged contact is judged once.
 *
 * 🔴 **An explicit opt-out always wins**, and is checked before anything else.
 * A recent purchase does not override "unsubscribed" — that is the one
 * combination where the naive `purchased OR opted in` rule mails someone who
 * has already said no, which is both a CASL breach and the fastest way to a
 * spam complaint against a freshly-verified sending domain.
 *
 * 🔴 **Unknown consent is EXCLUDED by default, and the file says so rather than
 * quietly shrinking the list.** If the export has no purchase-date and no
 * subscriber-status column, every contact lands in `unknown` and `keep` comes
 * back empty with a warning naming the missing columns — because the failure to
 * avoid is a script that cheerfully mails 800 strangers because it could not
 * find a date column. `includeUnknown` exists so that a human can override it
 * deliberately, having read the warning. It never overrides an opt-out.
 */
export function pickCustomers(contacts: WixContact[], opts: PickOptions = {}): PickResult {
  const now = opts.now ?? new Date();
  const months = opts.consentMonths ?? 24;
  const cutoff = new Date(now);
  cutoff.setUTCMonth(cutoff.getUTCMonth() - months);

  const warnings: string[] = [];
  const optedOut: WixContact[] = [];
  const unknown: WixContact[] = [];
  const keep: WixContact[] = [];
  let byPurchase = 0;
  let byOptIn = 0;

  const hasPurchaseData = contacts.some(c => c.lastOrderAt || c.orders !== null);
  const hasOptInData = contacts.some(c => c.optedIn !== null);
  if (!hasPurchaseData && !hasOptInData) {
    warnings.push(
      'No purchase-date, order-count or subscriber-status column was found, so consent cannot be established for anybody. ' +
      'Export again including "Last order date" or "Subscriber status", or pass --include-unknown having decided you have consent another way.',
    );
  } else {
    if (!hasPurchaseData) warnings.push('No purchase data in this file — implied consent from a recent order cannot be applied, only an explicit opt-in.');
    if (!hasOptInData) warnings.push('No subscriber-status column in this file — an explicit opt-in cannot be honoured, only implied consent from a recent order.');
  }

  const { merged, duplicates } = mergeContacts(contacts);

  for (const c of merged) {
    // Opt-out first, unconditionally, and before --include-unknown can apply.
    if (c.optedIn === false) { optedOut.push(c); continue; }

    const purchasedInWindow = !!c.lastOrderAt && c.lastOrderAt >= cutoff;
    const keepFor = c.optedIn === true ? 'optin'
      : purchasedInWindow ? 'purchase'
      : null;

    if (!keepFor && !opts.includeUnknown) { unknown.push(c); continue; }

    keep.push(c);
    if (keepFor === 'purchase') byPurchase++;
    else if (keepFor === 'optin') byOptIn++;
  }

  return { keep, byPurchase, byOptIn, optedOut, unknown, duplicates, warnings };
}

/** Single-quote a string for SQL. */
export function sqlString(v: string): string {
  return `'${String(v).replace(/'/g, "''")}'`;
}

/**
 * Upsert into `subscribers`.
 *
 * ⚠️ **The guard is `where not exists (… lower(email) = …)`, not
 * `on conflict (email) do nothing`.** The unique index is on the raw column, so
 * a stored `John@example.com` does not conflict with an imported
 * `john@example.com` and the
 * conflict clause would happily insert a second row for one person — who then
 * gets every campaign twice. Old rows predate normalisation (see CLAUDE.md on
 * the Subscribers delete matching both spellings), so mixed case is the expected
 * state of that table, not a hypothetical.
 *
 * Idempotent, so a half-finished paste is safe to re-run.
 */
export function toSubscribersSql(emails: string[]): string {
  const seen = new Set<string>();
  const rows = emails
    .map(e => e.trim().toLowerCase())
    .filter(e => e && !seen.has(e) && (seen.add(e), true));

  if (!rows.length) return '-- no subscribers to insert\n';

  const values = rows.map(e => {
    const q = sqlString(e);
    return `insert into public.subscribers (email)\n` +
      `select ${q}\n` +
      `where not exists (select 1 from public.subscribers where lower(email) = ${q});`;
  });

  return `begin;\n\n${values.join('\n\n')}\n\ncommit;\n`;
}

/** One line per person for the Path B invite step. */
export interface InviteRow { email: string; name: string }

/**
 * The invite list, as data rather than as invites.
 *
 * Kept separate from sending on purpose: creating Auth users is not reversible
 * in any clean way (a pre-created account blocks the normal "Create account"
 * route until its password is set), so the list gets read by a human before
 * anything is created. It is also the artefact to keep — if the invite run dies
 * halfway, this file plus the Auth user list says who still needs one.
 */
export function toInviteList(keep: WixContact[]): InviteRow[] {
  return keep.map(c => ({ email: c.email.trim().toLowerCase(), name: c.name.trim() }));
}
