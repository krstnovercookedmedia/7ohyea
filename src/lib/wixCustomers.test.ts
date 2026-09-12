import { describe, it, expect } from 'vitest';
import {
  parseCsv, detectColumns, looksLikeEmail, readOptIn, parseDate,
  readContacts, pickCustomers, mergeContacts, toSubscribersSql, toInviteList,
  activityIsOrder, orderIsPaid,
  type WixContact,
} from './wixCustomers';

// Every way this can be wrong is silent. A shifted column attaches one person's
// consent status to another's address; a missed opt-out mails somebody who said
// no, from a sending domain verified days earlier; an over-eager default mails
// the whole contact list. None of it shows up on a screen, so it is checked here.

const NOW = new Date('2026-09-03T00:00:00Z');

function contact(over: Partial<WixContact> = {}): WixContact {
  return { email: 'a@example.com', name: '', optedIn: null, lastOrderAt: null, orders: null, row: 2, ...over };
}

describe('parseCsv', () => {
  it('keeps a comma inside a quoted field in one cell', () => {
    // The whole reason this isn't split(','): one stray comma in a company name
    // shifts every later column, and consent status is a later column.
    const rows = parseCsv('Email,Company\na@x.com,"Acme, Inc."');
    expect(rows[1]).toEqual(['a@x.com', 'Acme, Inc.']);
  });

  it('handles a doubled quote and an embedded newline', () => {
    const rows = parseCsv('Email,Note\na@x.com,"say ""hi""\nsecond line"');
    expect(rows[1][1]).toBe('say "hi"\nsecond line');
  });

  it('strips a UTF-8 BOM so the first header still matches', () => {
    // Excel writes one, and without this the header reads as '﻿Email' and
    // detectColumns finds no email column at all — an empty import that looks
    // like an empty file.
    const rows = parseCsv('﻿Email\na@x.com');
    expect(detectColumns(rows[0]).email).toBe(0);
  });

  it('drops blank lines rather than emitting empty contacts', () => {
    expect(parseCsv('Email\na@x.com\n\n\nb@x.com').length).toBe(3);
  });

  it('handles CRLF', () => {
    const rows = parseCsv('Email,Name\r\na@x.com,Ann\r\n');
    expect(rows).toEqual([['Email', 'Name'], ['a@x.com', 'Ann']]);
  });
});

describe('detectColumns', () => {
  it('finds the columns whatever the spelling', () => {
    const c = detectColumns(['First Name', 'Last Name', 'Email 1', 'Subscriber Status', 'Last Order Date', 'Total Orders']);
    expect(c.first).toBe(0);
    expect(c.last).toBe(1);
    expect(c.email).toBe(2);
    expect(c.optIn).toBe(3);
    expect(c.lastOrder).toBe(4);
    expect(c.orders).toBe(5);
  });

  it('ignores case, spacing, underscores and hyphens', () => {
    // Nothing here has seen the real export; the headers differ by account,
    // locale and which Wix screen you export from.
    const c = detectColumns(['e-mail_address', 'MARKETING STATUS', 'last purchase date']);
    expect(c.email).toBe(0);
    expect(c.optIn).toBe(1);
    expect(c.lastOrder).toBe(2);
  });

  it('reports -1 for anything absent rather than guessing 0', () => {
    // 0 would silently mean "the first column", which is the email — so an
    // absent consent column would read every address as its own opt-in status.
    const c = detectColumns(['Email']);
    expect(c.email).toBe(0);
    expect(c.optIn).toBe(-1);
    expect(c.lastOrder).toBe(-1);
    expect(c.orders).toBe(-1);
    expect(c.first).toBe(-1);
  });

  it('does not mistake "Email Subscriber Status" for the email column', () => {
    // The contains-match makes this a real risk: 'email' is a substring of it.
    // Exact matches are tried for every candidate before any contains-match, so
    // the plain 'Email' column wins.
    const c = detectColumns(['Email Subscriber Status', 'Email']);
    expect(c.email).toBe(1);
    expect(c.optIn).toBe(0);
  });
});

describe('looksLikeEmail', () => {
  it('accepts ordinary addresses and rejects junk', () => {
    for (const good of ['a@x.com', 'first.last+tag@sub.example.co.uk']) {
      expect(looksLikeEmail(good)).toBe(true);
    }
    for (const bad of ['', '   ', 'nope', 'a@b', 'a@@b.com', 'a b@x.com', 'a@x', '@x.com', 'a@.com']) {
      expect(looksLikeEmail(bad)).toBe(false);
    }
  });
});

describe('readOptIn', () => {
  it('is three-valued: yes, no, and unreadable', () => {
    expect(readOptIn('Subscribed')).toBe(true);
    expect(readOptIn('yes')).toBe(true);
    expect(readOptIn('Not Subscribed')).toBe(false);
    expect(readOptIn('unsubscribed')).toBe(false);
    // Blank is "never asked", which is not a refusal and not a consent.
    expect(readOptIn('')).toBe(null);
    expect(readOptIn(undefined)).toBe(null);
    expect(readOptIn('pending')).toBe(null);
  });

  it('does not read "not subscribed" as subscribed', () => {
    // Both contain 'subscribed'; a substring test here would invert consent for
    // everyone who opted out. Normalised comparison is exact, so it can't.
    expect(readOptIn('not subscribed')).toBe(false);
    expect(readOptIn('NotSubscribed')).toBe(false);
  });
});

describe('parseDate', () => {
  it('parses a real date and refuses the rest', () => {
    expect(parseDate('2025-11-04')?.getUTCFullYear()).toBe(2025);
    expect(parseDate('')).toBe(null);
    expect(parseDate('not a date')).toBe(null);
  });

  it('refuses a year outside a sane range instead of returning an epoch date', () => {
    // A silently wrong 1970 would put a live customer outside the CASL window
    // and drop them, with nothing on screen to say why.
    expect(parseDate('1970-01-01')).toBe(null);
    expect(parseDate('0001-01-01')).toBe(null);
  });
});

describe('readContacts', () => {
  const HEADER = 'First Name,Last Name,Email,Subscriber Status,Last Order Date,Total Orders';

  it('reads a row into a contact', () => {
    const { contacts } = readContacts(parseCsv(`${HEADER}\nAnn,Lee,ANN@x.com,Subscribed,2026-02-01,3`));
    expect(contacts).toHaveLength(1);
    expect(contacts[0]).toMatchObject({ email: 'ANN@x.com', name: 'Ann Lee', optedIn: true, orders: 3 });
    expect(contacts[0].lastOrderAt?.getUTCFullYear()).toBe(2026);
  });

  it('skips rows with no usable email and counts them', () => {
    const { contacts, skippedNoEmail } = readContacts(parseCsv(`${HEADER}\nAnn,Lee,,Subscribed,,\nBo,Ng,bo@x.com,,,`));
    expect(contacts.map(c => c.email)).toEqual(['bo@x.com']);
    expect(skippedNoEmail).toBe(1);
  });

  it('falls back to a single Name column', () => {
    const { contacts } = readContacts(parseCsv('Name,Email\nAnn Lee,ann@x.com'));
    expect(contacts[0].name).toBe('Ann Lee');
  });

  it('reports null rather than 0 for an absent order count', () => {
    // 0 would read as "never bought", which is a claim the file did not make.
    const { contacts } = readContacts(parseCsv('Email\nann@x.com'));
    expect(contacts[0].orders).toBe(null);
    expect(contacts[0].lastOrderAt).toBe(null);
    expect(contacts[0].optedIn).toBe(null);
  });

  it('survives a short row without throwing', () => {
    const { contacts } = readContacts(parseCsv(`${HEADER}\nAnn,Lee,ann@x.com`));
    expect(contacts[0].optedIn).toBe(null);
  });

  it('returns no contacts for an empty file', () => {
    expect(readContacts([]).contacts).toEqual([]);
  });
});

describe('pickCustomers — consent', () => {
  it('keeps someone who purchased inside the window', () => {
    const r = pickCustomers([contact({ lastOrderAt: new Date('2026-06-01T00:00:00Z') })], { now: NOW });
    expect(r.keep).toHaveLength(1);
    expect(r.byPurchase).toBe(1);
  });

  it('drops someone whose last purchase is outside the window', () => {
    const r = pickCustomers([contact({ lastOrderAt: new Date('2023-01-01T00:00:00Z') })], { now: NOW });
    expect(r.keep).toHaveLength(0);
    expect(r.unknown).toHaveLength(1);
  });

  it('keeps an explicit opt-in with no purchase at all', () => {
    const r = pickCustomers([contact({ optedIn: true })], { now: NOW });
    expect(r.keep).toHaveLength(1);
    expect(r.byOptIn).toBe(1);
  });

  it('🔴 an explicit opt-out beats a recent purchase', () => {
    // The one combination the naive "purchased OR opted in" rule gets wrong. It
    // mails someone who has already said no — a CASL breach, and the fastest
    // route to a spam complaint against a domain verified days earlier.
    const r = pickCustomers([
      contact({ email: 'no@x.com', optedIn: false, lastOrderAt: new Date('2026-08-01T00:00:00Z') }),
    ], { now: NOW });
    expect(r.keep).toHaveLength(0);
    expect(r.optedOut.map(c => c.email)).toEqual(['no@x.com']);
  });

  it('🔴 excludes unknown consent by default, and says why', () => {
    // The failure to avoid is a script that mails 800 strangers because it
    // could not find a date column.
    const r = pickCustomers([contact(), contact({ email: 'b@x.com' })], { now: NOW });
    expect(r.keep).toHaveLength(0);
    expect(r.unknown).toHaveLength(2);
    expect(r.warnings.join(' ')).toMatch(/consent cannot be established/i);
  });

  it('includes unknown consent only when explicitly asked', () => {
    const r = pickCustomers([contact()], { now: NOW, includeUnknown: true });
    expect(r.keep).toHaveLength(1);
  });

  it('still refuses an opt-out under --include-unknown', () => {
    // The override is about *unknown* consent, never about a stated refusal.
    const r = pickCustomers([contact({ optedIn: false })], { now: NOW, includeUnknown: true });
    expect(r.keep).toHaveLength(0);
    expect(r.optedOut).toHaveLength(1);
  });

  it('warns separately when only one of the two consent signals is present', () => {
    const purchaseOnly = pickCustomers([contact({ lastOrderAt: new Date('2026-06-01T00:00:00Z') })], { now: NOW });
    expect(purchaseOnly.warnings.join(' ')).toMatch(/no subscriber-status column/i);

    const optInOnly = pickCustomers([contact({ optedIn: true })], { now: NOW });
    expect(optInOnly.warnings.join(' ')).toMatch(/no purchase data/i);
  });

  it('measures the window from `now`, inclusively at the boundary', () => {
    const justInside = new Date('2024-09-03T00:00:00Z'); // exactly 24 months back
    expect(pickCustomers([contact({ lastOrderAt: justInside })], { now: NOW }).keep).toHaveLength(1);
    const justOutside = new Date('2024-09-02T00:00:00Z');
    expect(pickCustomers([contact({ lastOrderAt: justOutside })], { now: NOW }).keep).toHaveLength(0);
  });

  it('honours a different consent window', () => {
    const d = new Date('2025-01-01T00:00:00Z');
    expect(pickCustomers([contact({ lastOrderAt: d })], { now: NOW, consentMonths: 6 }).keep).toHaveLength(0);
    expect(pickCustomers([contact({ lastOrderAt: d })], { now: NOW, consentMonths: 24 }).keep).toHaveLength(1);
  });
});

describe('pickCustomers — deduplication', () => {
  it('collapses the same address in different cases', () => {
    const r = pickCustomers([
      contact({ email: 'Ann@X.com', optedIn: true }),
      contact({ email: 'ann@x.com', optedIn: true, row: 3 }),
    ], { now: NOW });
    expect(r.keep).toHaveLength(1);
    expect(r.duplicates).toBe(1);
    expect(r.keep[0].email).toBe('ann@x.com');
  });

  it('lowercases every kept address', () => {
    const r = pickCustomers([contact({ email: '  MiXeD@Case.COM  ', optedIn: true })], { now: NOW });
    expect(r.keep[0].email).toBe('mixed@case.com');
  });
});

describe('mergeContacts — the two-file case', () => {
  // The documented usage is two exports: Contacts carries the subscriber status
  // and no order dates, Stores carries the order dates and no status. So one
  // person arrives as two rows holding different halves of the evidence, and
  // every rule below was written after running the script found it wrong.

  it('🔴 an opt-out in one file is NOT defeated by a silent row in the other', () => {
    // The bug this file was written for. Found by running the script, not by a
    // unit test: deciding consent per row set the opt-out aside, then judged the
    // same person's second row fresh — status unknown, ordered last month — and
    // kept them. Every test here gave each person one row and sailed past it.
    const r = pickCustomers([
      contact({ email: 'bo@x.com', optedIn: false }),                                     // Contacts
      contact({ email: 'bo@x.com', optedIn: null, lastOrderAt: new Date('2026-08-11T00:00:00Z'), orders: 1, row: 3 }), // Stores
    ], { now: NOW });
    expect(r.keep.map(c => c.email)).not.toContain('bo@x.com');
    expect(r.optedOut.map(c => c.email)).toEqual(['bo@x.com']);
  });

  it('holds regardless of which file is read first', () => {
    const rows = [
      contact({ email: 'bo@x.com', optedIn: null, lastOrderAt: new Date('2026-08-11T00:00:00Z') }),
      contact({ email: 'bo@x.com', optedIn: false, row: 3 }),
    ];
    expect(pickCustomers(rows, { now: NOW }).keep).toHaveLength(0);
  });

  it('a stated refusal survives a contradicting "Subscribed" in the other file', () => {
    // The exports can be days apart, and the safe reading of a contradiction is
    // no — being wrong the other way mails someone who has said no.
    const { merged } = mergeContacts([
      contact({ email: 'a@x.com', optedIn: true }),
      contact({ email: 'a@x.com', optedIn: false, row: 3 }),
    ]);
    expect(merged[0].optedIn).toBe(false);
  });

  it('unions the evidence instead of picking one row', () => {
    // The name lives in Contacts and the order data in Stores. Picking the
    // "richer" row — the previous behaviour — dropped whichever half lost.
    const { merged } = mergeContacts([
      contact({ email: 'ann@x.com', name: 'Ann Lee', optedIn: true }),
      contact({ email: 'ann@x.com', name: '', lastOrderAt: new Date('2026-06-01T00:00:00Z'), orders: 3, row: 3 }),
    ]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ name: 'Ann Lee', optedIn: true, orders: 3 });
    expect(merged[0].lastOrderAt?.getUTCFullYear()).toBe(2026);
  });

  it('takes the most recent order date and the largest order count', () => {
    const { merged } = mergeContacts([
      contact({ email: 'a@x.com', lastOrderAt: new Date('2025-01-01T00:00:00Z'), orders: 1 }),
      contact({ email: 'a@x.com', lastOrderAt: new Date('2026-06-01T00:00:00Z'), orders: 4, row: 3 }),
      contact({ email: 'a@x.com', lastOrderAt: new Date('2024-01-01T00:00:00Z'), orders: 2, row: 4 }),
    ]);
    expect(merged[0].lastOrderAt?.toISOString()).toBe('2026-06-01T00:00:00.000Z');
    expect(merged[0].orders).toBe(4);
  });

  it('an old row in one file cannot pull a recent purchase out of the window', () => {
    // Taking the *earliest* date instead would drop a live customer.
    const r = pickCustomers([
      contact({ email: 'a@x.com', lastOrderAt: new Date('2019-04-02T00:00:00Z') }),
      contact({ email: 'a@x.com', lastOrderAt: new Date('2026-06-01T00:00:00Z'), row: 3 }),
    ], { now: NOW });
    expect(r.keep).toHaveLength(1);
    expect(r.byPurchase).toBe(1);
  });

  it('reports the earliest row number for a merged contact', () => {
    const { merged } = mergeContacts([contact({ email: 'a@x.com', row: 9 }), contact({ email: 'a@x.com', row: 4 })]);
    expect(merged[0].row).toBe(4);
  });

  it('counts each collapsed row once', () => {
    const { duplicates } = mergeContacts([
      contact({ email: 'a@x.com' }), contact({ email: 'a@x.com' }), contact({ email: 'a@x.com' }),
      contact({ email: 'b@x.com' }),
    ]);
    expect(duplicates).toBe(2);
  });
});

describe('toSubscribersSql', () => {
  it('🔴 guards on lower(email), not on conflict (email)', () => {
    // The unique index is on the raw column, so a stored 'John@x.com' does not
    // conflict with an imported 'john@x.com' — `on conflict do nothing` would
    // insert a second row for one person, who then gets every campaign twice.
    const sql = toSubscribersSql(['a@x.com']);
    expect(sql).toMatch(/where not exists/);
    expect(sql).toMatch(/lower\(email\) = 'a@x\.com'/);
    expect(sql).not.toMatch(/on conflict/);
  });

  it('lowercases and dedupes before emitting', () => {
    const sql = toSubscribersSql(['A@x.com', 'a@X.com', 'b@x.com']);
    expect(sql.match(/insert into public\.subscribers/g)).toHaveLength(2);
    expect(sql).not.toMatch(/A@x\.com/);
  });

  it('escapes a quote in an address', () => {
    expect(toSubscribersSql(["o'brien@x.com"])).toMatch(/'o''brien@x\.com'/);
  });

  it('wraps the batch in a transaction', () => {
    const sql = toSubscribersSql(['a@x.com']);
    expect(sql.startsWith('begin;')).toBe(true);
    expect(sql.trimEnd().endsWith('commit;')).toBe(true);
  });

  it('says so rather than emitting an empty transaction', () => {
    // An empty `begin; commit;` pasted into the editor reports success and does
    // nothing, which reads as a working import of zero people.
    expect(toSubscribersSql([])).toMatch(/no subscribers/i);
    expect(toSubscribersSql([])).not.toMatch(/begin;/);
  });
});

describe('toInviteList', () => {
  it('emits one lowercased row per person', () => {
    const rows = toInviteList([contact({ email: 'Ann@X.com', name: 'Ann Lee' })]);
    expect(rows).toEqual([{ email: 'ann@x.com', name: 'Ann Lee' }]);
  });
});

describe('end to end, against a realistic export', () => {
  // Two Wix screens' worth of columns, a duplicate across them, an opt-out with
  // a recent order, a stale customer, and a junk row.
  const CSV = [
    'First Name,Last Name,Email,Subscriber Status,Last Order Date,Total Orders',
    'Ann,Lee,ann@x.com,Subscribed,2026-06-01,3',
    'Ann,Lee,ANN@X.COM,Subscribed,,',
    'Bo,Ng,bo@x.com,Not Subscribed,2026-08-11,1',
    'Cal,Roy,cal@x.com,,2026-01-15,2',
    'Dee,Sim,dee@x.com,,2019-04-02,1',
    'Eve,Tan,,Subscribed,,',
    'Fay,Wu,"fay@x.com",Subscribed,"2026-07-20",1',
  ].join('\n');

  const { contacts, skippedNoEmail } = readContacts(parseCsv(CSV));
  const r = pickCustomers(contacts, { now: NOW });

  it('reads every row that has an address', () => {
    expect(contacts).toHaveLength(6);
    expect(skippedNoEmail).toBe(1);
  });

  it('keeps exactly the three it should', () => {
    // ann (opted in, recent), cal (implied consent, no status), fay (opted in).
    expect(r.keep.map(c => c.email).sort()).toEqual(['ann@x.com', 'cal@x.com', 'fay@x.com']);
  });

  it('excludes the opt-out even though he ordered last month', () => {
    expect(r.optedOut.map(c => c.email)).toEqual(['bo@x.com']);
    expect(r.keep.map(c => c.email)).not.toContain('bo@x.com');
  });

  it('excludes the customer whose only order is seven years old', () => {
    expect(r.unknown.map(c => c.email)).toContain('dee@x.com');
  });

  it('collapses the duplicate and keeps the row with the order data', () => {
    expect(r.duplicates).toBe(1);
    expect(r.keep.find(c => c.email === 'ann@x.com')?.orders).toBe(3);
  });

  it('produces SQL for exactly the kept addresses', () => {
    const sql = toSubscribersSql(r.keep.map(c => c.email));
    expect(sql.match(/insert into public\.subscribers/g)).toHaveLength(3);
    expect(sql).not.toMatch(/bo@x\.com/);
    expect(sql).not.toMatch(/dee@x\.com/);
  });
});

/**
 * 🔴 Wix's Contacts export has NO order-date column.
 *
 * It carries a PAIR — "Last Activity" (free text) and "Last Activity Date" —
 * and the date is an order date only when the activity itself is the order.
 * Without reading that pair the importer could establish consent from an
 * explicit opt-in alone: on the owner's real 1,263-contact export that was 154
 * people out of 321 legitimately mailable, so more than half the list was
 * being left behind as "consent unknown".
 */
describe('the Wix Contacts activity pair', () => {
  it('recognises the columns, and does not confuse the two', () => {
    const cols = detectColumns(['Email 1', 'Last Activity', 'Last Activity Date (UTC+0)']);
    expect(cols.activity).toBe(1);
    expect(cols.activityDate).toBe(2);
  });

  it('🔴 the DATE column is never mistaken for the activity LABEL', () => {
    // 'last activity date (utc+0)' contains 'last activity', so a forgiving
    // match points `activity` at the date column on an export carrying the
    // date and not the label. The damage is silent: a date never satisfies
    // `activityIsOrder`, so every purchaser reads as consent-unknown and the
    // list quietly halves. Exact matching on this one column is the guard —
    // mutation-checked, because every OTHER column here is forgiving on
    // purpose and copying that habit here is the obvious mistake.
    const cols = detectColumns(['Email 1', 'Last Activity Date (UTC+0)']);
    expect(cols.activity).toBe(-1);
    expect(cols.activityDate).toBe(1);
  });

  it('reads the order date when the activity IS an order', () => {
    const { contacts } = readContacts([
      ['Email 1', 'Last Activity', 'Last Activity Date (UTC+0)'],
      ['buyer@example.com', 'Placed an order', '2026-04-24 14:59'],
    ]);
    expect(contacts[0].lastOrderAt?.toISOString().slice(0, 10)).toBe('2026-04-24');
  });

  it('🔴 does NOT read it when the activity is anything else', () => {
    // The date is of whatever happened LAST. Someone who bought in 2023 and
    // logged in yesterday carries yesterday's date against "Logged in" —
    // trusting it would manufacture recency and mail a person whose implied
    // consent expired a year ago. Missing a real buyer costs nothing; inventing
    // one is a CASL breach against the domain every order email depends on.
    for (const activity of ['Logged in to your site', 'Contact was created', 'Opened an email campaign', '']) {
      const { contacts } = readContacts([
        ['Email 1', 'Last Activity', 'Last Activity Date (UTC+0)'],
        ['x@example.com', activity, '2026-09-01 10:00'],
      ]);
      expect(contacts[0].lastOrderAt, activity || '(blank)').toBeNull();
    }
  });

  it('a real order-date column still wins over the activity pair', () => {
    // The Stores → Customers export has one, and it is the better source:
    // it is the order date whatever the contact has done since.
    const { contacts } = readContacts([
      ['Email 1', 'Last Order Date', 'Last Activity', 'Last Activity Date (UTC+0)'],
      ['b@example.com', '2025-01-05', 'Logged in to your site', '2026-09-01 10:00'],
    ]);
    expect(contacts[0].lastOrderAt?.toISOString().slice(0, 10)).toBe('2025-01-05');
  });

  it('an export without the pair is unchanged', () => {
    const { contacts, cols } = readContacts([['Email 1'], ['c@example.com']]);
    expect(cols.activity).toBe(-1);
    expect(cols.activityDate).toBe(-1);
    expect(contacts[0].lastOrderAt).toBeNull();
  });
});

describe('activityIsOrder', () => {
  it('matches how Wix words it, and defensively', () => {
    expect(activityIsOrder('Placed an order')).toBe(true);
    expect(activityIsOrder('placed an order')).toBe(true);
    expect(activityIsOrder('Order placed')).toBe(true);
    expect(activityIsOrder('Made a purchase')).toBe(true);
  });

  it('refuses everything that is not a purchase', () => {
    for (const s of [
      'Logged in to your site', 'Signed up to your site', 'Contact was created',
      'Subscribed to promotional emails', 'Opened an email campaign',
      'Email campaign sent to this contact', 'Email campaign bounced',
      'Submitted a form', 'Abandoned an order', '', undefined,
    ]) expect(activityIsOrder(s), String(s)).toBe(false);
  });

  it('⚠️ "Abandoned an order" is NOT a purchase', () => {
    // It contains the word "order" and is the opposite of buying. A loose
    // /order/ test would mail every abandoned cart as a customer.
    expect(activityIsOrder('Abandoned an order')).toBe(false);
    expect(activityIsOrder('Abandoned checkout')).toBe(false);
  });
});

/**
 * 🔴 Wix's ORDERS export is one row per order, and lists baskets nobody paid
 * for alongside real sales — 115 unpaid and 111 cancelled in the owner's file.
 * CASL implied consent comes from a transaction, so an unpaid order proves
 * nothing and must not put anyone on the list.
 */
describe('the Wix Orders export', () => {
  const header = ['Order number', 'Date created', 'Contact email', 'Payment status'];

  it('reads the order date from "Date created"', () => {
    const { contacts, cols } = readContacts([header, ['1', 'Sep 12, 2026', 'b@example.com', 'Paid']]);
    expect(cols.lastOrder).toBe(1);
    expect(cols.paymentStatus).toBe(3);
    expect(contacts[0].lastOrderAt?.toISOString().slice(0, 10)).toBe('2026-09-12');
  });

  it('🔴 an UNPAID or cancelled order establishes nothing', () => {
    for (const status of ['Unpaid', 'Canceled', 'Cancelled', 'Pending', 'Declined']) {
      const { contacts } = readContacts([header, ['1', 'Sep 12, 2026', 'b@example.com', status]]);
      expect(contacts[0].lastOrderAt, status).toBeNull();
    }
  });

  it('a refunded order still means a purchase happened', () => {
    for (const status of ['Refunded', 'Partially refunded']) {
      const { contacts } = readContacts([header, ['1', 'Sep 12, 2026', 'b@example.com', status]]);
      expect(contacts[0].lastOrderAt, status).not.toBeNull();
    }
  });

  it('one row per order merges to the LATEST date per address', () => {
    const { contacts } = readContacts([
      header,
      ['1', 'Jan 03, 2025', 'b@example.com', 'Paid'],
      ['2', 'Aug 20, 2026', 'b@example.com', 'Paid'],
    ]);
    const { merged, duplicates } = mergeContacts(contacts);
    expect(duplicates).toBe(1);
    expect(merged[0].lastOrderAt?.toISOString().slice(0, 10)).toBe('2026-08-20');
  });

  it('⚠️ a file with NO payment-status column is not gated', () => {
    // The Contacts export has none. Gating on an absent column would drop
    // every purchaser it does evidence.
    const { contacts, cols } = readContacts([
      ['Contact email', 'Last Order Date'], ['b@example.com', '2026-05-01'],
    ]);
    expect(cols.paymentStatus).toBe(-1);
    expect(contacts[0].lastOrderAt).not.toBeNull();
  });

  it('🔴 "Created At" on the CONTACTS export is NOT an order date', () => {
    // It is the date the contact record was made. Matching it would turn all
    // 1,263 contacts into recent buyers and mail the entire list — the single
    // most expensive mistake available in this file.
    const cols = detectColumns(['Email 1', 'Created At (UTC+0)', 'Last Activity', 'Last Activity Date (UTC+0)']);
    expect(cols.lastOrder).toBe(-1);
  });
});

describe('orderIsPaid', () => {
  it('accepts a completed transaction', () => {
    for (const s of ['Paid', 'paid', 'Refunded', 'Partially refunded', 'Completed'])
      expect(orderIsPaid(s), s).toBe(true);
  });

  it('refuses anything that is not one', () => {
    for (const s of ['Unpaid', 'Not paid', 'Pending', 'Declined', 'Failed', 'Canceled',
                     'Cancelled', 'Voided', 'Expired', '', undefined])
      expect(orderIsPaid(s), String(s)).toBe(false);
  });

  it('🔴 an unrecognised status is NOT treated as paid', () => {
    // The gate only runs when the file has the column, so the safe reading of
    // wording nobody anticipated is "not proven" — never "probably fine".
    for (const s of ['Awaiting review', 'On hold', 'Awaiting payment', 'whatever'])
      expect(orderIsPaid(s), s).toBe(false);
  });

  it('a PARTIAL payment still counts — money changed hands', () => {
    // Deliberately on the permissive side of this one, unlike the unrecognised
    // wording above: a part-paid order is a transaction that happened, which is
    // what CASL's implied consent turns on.
    expect(orderIsPaid('Partially paid')).toBe(true);
  });

  it('⚠️ "Unpaid" is not read as "paid" by a substring match', () => {
    // 'unpaid' contains 'paid'. A naive includes() check counts every unpaid
    // basket as a sale — 115 of them in the owner's real export.
    expect(orderIsPaid('Unpaid')).toBe(false);
  });
});
