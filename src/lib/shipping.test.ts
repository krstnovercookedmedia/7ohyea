import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FLAT_RATE_FALLBACK } from './shippingRates';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  diagnoseShipping, bestRateChoices, refundLabel, shippoKeyKind, buyLabel, getRates,
  shipFrom, defaultParcel, clickshipShipDate, clickshipQuotedShipDate, extractPaymentMethods, providersEnabled,
  diagnoseClickship, pickClickshipLabel, type Shipment,
  type ShipRate, type ClickshipLabel,
} from './shipping';
import { SITE } from '../config/site';
import { isShippingDay, holidayOn } from './shippingHolidays';
import { normalizePostal } from './postal';

/**
 * 🔑 Strip comments before reading this file's own source.
 *
 * `validateShipping` carries more prose than code, and that prose names every
 * scope and every spelling these checks look for — so a raw-source version
 * passes against a mutant that deleted the call and left the paragraph
 * explaining it. That is the `noComments()` rule this codebase has now paid
 * for seven times.
 */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

// The point of the diagnostic is to distinguish failure modes that all look
// identical to a customer (flat $12 shipping). These cover each one, because in
// practice they're reached only by misconfiguring a live Shippo account.

const ENV_KEYS = [
  'SHIPPO_API_KEY', 'SHIP_FROM_STREET', 'SHIP_FROM_CITY', 'SHIP_FROM_PROVINCE',
  'SHIP_FROM_POSTAL', 'SHIP_FROM_COUNTRY', 'STORE_CURRENCY',
  'CLICKSHIP_API_KEY', 'CLICKSHIP_API_BASE', 'CLICKSHIP_PAYMENT_METHOD_ID', 'SHIP_SIGNATURE',
  'SHIP_FROM_EMAIL', 'ADMIN_EMAIL',
  // SHIP_CARRIERS belongs here for the same reason as the rest: a test that
  // sets it would otherwise leak into every test after it, and since an unset
  // allow-list means "allow everything", the leak would silently narrow later
  // tests instead of failing them.
  'SHIP_CARRIERS', 'SHIPPO_CARRIERS', 'CLICKSHIP_CARRIERS',
  // Both halves of the signed quote's key. Cleared here so every test in this
  // file that does NOT set one exercises the re-quote path exactly as before —
  // an ambient service key in the environment would otherwise switch a
  // behaviour on for some machines and not others.
  'QUOTE_SIGNING_SECRET', 'SUPABASE_SERVICE_ROLE_KEY',
] as const;
const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.unstubAllGlobals();
});

/** A complete origin, so tests can isolate the failure they care about. */
function goodOrigin() {
  process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
  process.env.SHIP_FROM_CITY = 'Victoria';
  process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
}

/** Shippo response shaped like fetch's, for either endpoint. */
function reply(status: number, body: unknown) {
  // `text()` as well as `json()`: clickshipPaymentMethods() reads the body as
  // text so it can show the raw response when nothing parses. A stub with only
  // json() made that path throw, which the diagnostic then reported as "could
  // not verify" — a harness gap that looked exactly like a real failure.
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
  };
}

/**
 * diagnoseShipping() hits two endpoints: GET /carrier_accounts/ then
 * POST /shipments/. Route by URL rather than call order so a change in ordering
 * doesn't silently feed the rate response to the carrier check.
 */
function stubShippo(status: number, body: unknown, accounts?: { status: number; body: unknown }) {
  const fetchMock = vi.fn().mockImplementation((url: string) =>
    Promise.resolve(String(url).includes('/carrier_accounts/')
      ? reply(accounts?.status ?? 200, accounts?.body ?? { results: [{ carrier: 'canada_post', active: true }] })
      : reply(status, body)));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Requests actually sent to the rate endpoint. */
function rateCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(c => !String(c[0]).includes('/carrier_accounts/'));
}

describe('diagnoseShipping', () => {
  it('reports a missing key and does not call Shippo', async () => {
    goodOrigin();
    const fetchMock = stubShippo(200, {});
    const d = await diagnoseShipping();
    expect(d.keyPresent).toBe(false);
    expect(d.keyKind).toBe('none');
    expect(d.test.attempted).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('flags a test key as test, not live', async () => {
    // A test key returns fake carriers that look completely real — the worst
    // failure here is one that appears to work.
    process.env.SHIPPO_API_KEY = 'shippo_test_abc123';
    goodOrigin();
    stubShippo(200, { rates: [] });
    expect((await diagnoseShipping()).keyKind).toBe('test');
  });

  it('recognises a live key', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_abc123';
    goodOrigin();
    stubShippo(200, { rates: [] });
    expect((await diagnoseShipping()).keyKind).toBe('live');
  });

  it('names the missing origin fields and skips the call', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.SHIP_FROM_CITY = 'Victoria';   // street + postal still missing
    const fetchMock = stubShippo(200, {});
    const d = await diagnoseShipping();
    expect(d.missingFrom).toEqual(['street1', 'postal']);
    expect(d.test.attempted).toBe(false);
    expect(rateCalls(fetchMock)).toHaveLength(0);
    // The carrier check needs only the key, so it still runs — otherwise an
    // incomplete origin would mask a second, separate problem.
    expect(d.carrierAccounts.checked).toBe(true);
  });

  it('does not treat the defaulted city as missing, so a wrong pairing is visible', async () => {
    // city/province/country have defaults, so they never appear as "missing" —
    // the UI shows the whole origin string instead so Vancouver+V9T is spottable.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.SHIP_FROM_STREET = '1 Main St';
    process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
    stubShippo(200, { rates: [] });
    const d = await diagnoseShipping();
    expect(d.missingFrom).toEqual([]);
    expect(d.from.city).toBe('Vancouver');   // the default, i.e. probably wrong
  });

  it('explains a 401 as a key problem', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_bad';
    goodOrigin();
    // A bad key fails both endpoints, so both should say so.
    stubShippo(401, { detail: 'Invalid token' }, { status: 401, body: { detail: 'Invalid token' } });
    const d = await diagnoseShipping();
    expect(d.test.httpStatus).toBe(401);
    expect(d.test.error).toMatch(/rejected the API key/i);
    expect(d.carrierAccounts.error).toMatch(/401/);
  });

  it('surfaces Shippo messages when it returns no rates', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(200, {
      rates: [],
      messages: [{ source: 'UPS', text: 'No carrier account connected' }],
    });
    const d = await diagnoseShipping();
    expect(d.test.rateCount).toBe(0);
    expect(d.test.messages).toEqual(['UPS: No carrier account connected']);
    expect(d.test.error).toMatch(/no rates/i);
  });

  it('states it as a fact when Shippo has no carriers connected', async () => {
    // The most likely real scenario with a fresh live key, and the one that used
    // to produce no signal anywhere. Asked directly, so it's not a guess.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(200, { rates: [] }, { status: 200, body: { results: [] } });
    const d = await diagnoseShipping();
    expect(d.carrierAccounts.total).toBe(0);
    expect(d.test.error).toMatch(/no carriers connected/i);
  });

  it('distinguishes a connected-but-inactive carrier from having none', async () => {
    // An inactive account quotes nothing and looks identical to no account,
    // but the fix is different — enable it rather than add one.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(200, { rates: [] }, {
      status: 200,
      body: { results: [{ carrier: 'canada_post', active: false }, { carrier: 'ups', active: false }] },
    });
    const d = await diagnoseShipping();
    expect(d.carrierAccounts.total).toBe(2);
    expect(d.carrierAccounts.active).toBe(0);
    expect(d.carrierAccounts.list).toEqual(['canada_post (inactive)', 'ups (inactive)']);
    expect(d.test.error).toMatch(/none of the 2 connected carrier account/i);
  });

  it('does not blame carrier accounts when a carrier is active and still quotes nothing', async () => {
    // Blaming carrier accounts here would send the owner to the one screen that
    // is already correct.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(200, { rates: [] }, { status: 200, body: { results: [{ carrier: 'canada_post', active: true }] } });
    const d = await diagnoseShipping();
    expect(d.carrierAccounts.active).toBe(1);
    expect(d.test.error).not.toMatch(/no carriers connected/i);
    expect(d.test.error).toMatch(/none of them serves|exceeds/i);
  });

  it('reports a carrier-account lookup failure without losing the rate check', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(200, { rates: [] }, { status: 500, body: {} });
    const d = await diagnoseShipping();
    expect(d.carrierAccounts.checked).toBe(false);
    expect(d.carrierAccounts.error).toMatch(/HTTP 500/);
    expect(d.test.attempted).toBe(true);   // still quoted
  });

  it('catches a currency mismatch, which silently discards every rate', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(200, {
      rates: [{ object_id: 'r1', provider: 'UPS', currency: 'USD', amount: '14.20', servicelevel: { name: 'Ground' } }],
    });
    const d = await diagnoseShipping();
    expect(d.test.rateCount).toBe(1);
    expect(d.test.currencies).toEqual(['USD']);
    expect(d.test.error).toMatch(/USD/);
    expect(d.test.error).toMatch(/CAD/);
  });

  it('reports success with the carriers that answered', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(200, {
      rates: [
        { object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '13.40', servicelevel: { name: 'Xpresspost' } },
        { object_id: 'r2', provider: 'UPS', currency: 'CAD', amount: '18.10', servicelevel: { name: 'Standard' } },
      ],
    });
    const d = await diagnoseShipping();
    expect(d.test.rateCount).toBe(2);
    expect(d.test.carriers).toEqual(['Canada Post', 'UPS']);
    expect(d.test.currencies).toEqual(['CAD']);
    expect(d.test.error).toBeNull();
  });

  it('treats Shippo\'s real 201 as success, not a failure', async () => {
    // Shippo answers a shipment POST with 201 Created. Every test above stubbed
    // 200, which is why an `httpStatus !== 200` check in the admin UI shipped
    // showing a red "problem" on a working setup.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, {
      rates: [{ object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '13.40', servicelevel: { name: 'Xpresspost' } }],
    });
    const d = await diagnoseShipping();
    expect(d.test.httpStatus).toBe(201);
    expect(d.test.rateCount).toBe(1);
    expect(d.test.error).toBeNull();
  });

  it('keeps informational messages from suppressing real rates', async () => {
    // UPS attaches RatedShipmentAlert to perfectly good rate sets. Treating any
    // `messages` entry as a problem would report a working setup as broken.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, {
      rates: [{ object_id: 'r1', provider: 'UPS', currency: 'CAD', amount: '18.10', servicelevel: { name: 'Standard' } }],
      messages: [{ source: 'UPS', text: 'RatedShipmentAlert: Your invoice may vary from the displayed reference rates' }],
    });
    const d = await diagnoseShipping();
    expect(d.test.rateCount).toBe(1);
    expect(d.test.messages).toHaveLength(1);
    expect(d.test.error).toBeNull();
  });

  it('reports a network failure rather than throwing', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND')));
    const d = await diagnoseShipping();
    expect(d.test.error).toMatch(/Could not reach Shippo/);
  });

  it('sends the origin it reports, so the check matches what checkout sends', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    const fetchMock = stubShippo(200, { rates: [] });
    const d = await diagnoseShipping();
    const body = JSON.parse(rateCalls(fetchMock)[0][1].body);
    expect(body.address_from.street1).toBe(d.from.street1);
    // ⚠️ Rewritten 2026-11-02, in the change that made it false. The origin is
    // now normalised at the carrier boundary (`carrierPostal`), so the SENT zip
    // carries no separator while the REPORTED one keeps its display form. The
    // property is unchanged and is the point of this test: the check describes
    // the same origin checkout transmits, with one transformation we control —
    // the `SHIP_FROM_COUNTRY` lesson, where the screen said `Canada` and the
    // carrier was sent something else.
    expect(body.address_from.zip).toBe(normalizePostal(d.from.postal));
    expect(body.address_from.city).toBe(d.from.city);
    // Shippo uses state/zip, not province/postal — an easy field-name mistake.
    expect(body.address_from).toHaveProperty('state');
    expect(body.address_from).toHaveProperty('zip');
    expect(body.parcels).toHaveLength(1);
  });

  // The live failure this section exists for (2026-08-14): the check reported
  // "live rates are working" — true — while checkout offered UPS at $15.35,
  // which this Shippo account can quote but cannot buy a label from. The
  // diagnostic described Shippo's response and never the allow-list applied to
  // it, so the one setting that decides what a customer sees was invisible.
  describe('SHIP_CARRIERS reporting', () => {
    const BOTH = {
      rates: [
        { object_id: 'r1', provider: 'UPS', currency: 'CAD', amount: '15.35', servicelevel: { name: 'Standard' } },
        { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '19.05', servicelevel: { name: 'Xpresspost' } },
      ],
      messages: [],
    };

    it('warns when the allow-list is unset, even though the rates are fine', async () => {
      process.env.SHIPPO_API_KEY = 'shippo_live_x';
      goodOrigin();
      stubShippo(201, BOTH);
      const d = await diagnoseShipping();
      // Rates genuinely work — this must not be reported as a failure.
      expect(d.test.error).toBeNull();
      expect(d.test.rateCount).toBe(2);
      expect(d.test.warning).toMatch(/SHIP_CARRIERS is not set/);
      expect(d.test.warning).toContain('UPS');
      expect(d.allowlist.raw).toBe('');
      expect(d.allowlist.entries).toEqual([]);
    });

    it('reports what checkout shows, not just what Shippo quoted', async () => {
      process.env.SHIPPO_API_KEY = 'shippo_live_x';
      process.env.SHIP_CARRIERS = 'Canada Post,Purolator';
      goodOrigin();
      stubShippo(201, BOTH);
      const d = await diagnoseShipping();
      expect(d.test.carriers.sort()).toEqual(['Canada Post', 'UPS']);
      expect(d.test.offered).toEqual(['Canada Post']);
      expect(d.test.blocked).toEqual(['UPS']);
      // Configured correctly, so nothing to warn about.
      expect(d.test.warning).toBeNull();
    });

    it('matches the allow-list the way getRates does, not by exact string', async () => {
      // Shippo names carriers "Canada Post" in rates and "canada_post" in
      // carrier accounts. If this report used a stricter comparison than
      // getRates, it would show a carrier as excluded that checkout offers.
      process.env.SHIPPO_API_KEY = 'shippo_live_x';
      process.env.SHIP_CARRIERS = 'canada_post';
      goodOrigin();
      stubShippo(201, BOTH);
      const d = await diagnoseShipping();
      expect(d.test.offered).toEqual(['Canada Post']);
    });

    it('does not warn about the allow-list on a test key', async () => {
      // The test-key message already says checkout discards these rates
      // entirely. Adding "and the wrong carriers are offered" on top would send
      // the owner to fix a setting that isn't yet reachable.
      process.env.SHIPPO_API_KEY = 'shippo_test_x';
      goodOrigin();
      stubShippo(201, BOTH);
      const d = await diagnoseShipping();
      expect(d.test.warning).toBeNull();
      expect(d.test.error).toMatch(/TEST token/);
    });
  });

  describe('carrier account grouping', () => {
    // A real account holds one Shippo carrier_account per carrier CONTRACT, so
    // UPS legitimately appears five times with four inactive. Listed flat, the
    // report read "ups (inactive)" while UPS was quoting at checkout.
    const MANY = {
      status: 200,
      body: {
        results: [
          { carrier: 'ups', active: false }, { carrier: 'canada_post', active: true },
          { carrier: 'fedex', active: false }, { carrier: 'ups', active: false },
          { carrier: 'ups', active: true }, { carrier: 'ups', active: false },
          { carrier: 'ups', active: false },
        ],
      },
    };

    it('groups duplicate carriers instead of contradicting itself', async () => {
      process.env.SHIPPO_API_KEY = 'shippo_live_x';
      goodOrigin();
      stubShippo(201, { rates: [], messages: [] }, MANY);
      const d = await diagnoseShipping();
      expect(d.carrierAccounts.total).toBe(7);
      expect(d.carrierAccounts.active).toBe(2);
      expect(d.carrierAccounts.list).toContain('ups (1 of 5 active)');
      expect(d.carrierAccounts.list).toContain('canada_post (active)');
      expect(d.carrierAccounts.list).toContain('fedex (inactive)');
      // The exact string that caused the confusion must not appear at all.
      expect(d.carrierAccounts.list).not.toContain('ups (inactive)');
      // One row per carrier, not per account.
      expect(d.carrierAccounts.list).toHaveLength(3);
    });

    it('puts the carriers that actually quote first', async () => {
      process.env.SHIPPO_API_KEY = 'shippo_live_x';
      goodOrigin();
      stubShippo(201, { rates: [], messages: [] }, MANY);
      const d = await diagnoseShipping();
      // On the live account the active ones are outnumbered 9:1, so burying
      // them mid-list is how "2 active" and the list appear to disagree.
      expect(d.carrierAccounts.list.slice(0, 2).sort())
        .toEqual(['canada_post (active)', 'ups (1 of 5 active)']);
    });
  });
});

// ── bestRateChoices ─────────────────────────────────────────────────────────
// What the customer is offered. Getting this wrong either hides the cheap option
// or fills the picker with duplicates, and both cost real orders.

function rate(p: Partial<ShipRate> & { carrier: string; service: string; amount: number }): ShipRate {
  return { provider: 'shippo', id: `${p.carrier}-${p.service}`, currency: 'CAD', days: null, ...p };
}

describe('bestRateChoices gives every carrier a slot first', () => {
  // The live quote to Niagara Falls, exactly as it reached the cart: cheapest
  // first spent two of three slots on Canada Post and dropped UPS, which had
  // quoted and passed the allow-list. From the cart that is indistinguishable
  // from UPS not quoting at all.
  const LIVE = () => [
    rate({ carrier: 'Canada Post', service: 'Expedited Parcel', amount: 19.33, days: 7 }),
    rate({ carrier: 'Purolator', service: 'Ground', amount: 23.13, days: 6 }),
    rate({ carrier: 'Canada Post', service: 'Xpresspost', amount: 23.21, days: 3 }),
    rate({ carrier: 'UPS', service: 'Standard', amount: 24.90, days: 5 }),
  ];

  it('shows the third carrier ahead of a second service from the first', () => {
    const out = bestRateChoices(LIVE(), 3);
    expect(out.map(r => r.carrier)).toEqual(['Canada Post', 'Purolator', 'UPS']);
  });

  it('keeps the runner-up service when there is room for it', () => {
    // A second Canada Post service is a real choice about speed — Xpresspost is
    // ~3 days against Expedited's ~7 — so it is queued behind the first round,
    // not discarded. Four slots fit three carriers plus the best extra.
    const out = bestRateChoices(LIVE(), 4);
    expect(out.map(r => r.service)).toEqual(['Expedited Parcel', 'Ground', 'Xpresspost', 'Standard']);
  });

  it('still lists cheapest first', () => {
    // Slots are filled carrier by carrier; the picker is read top to bottom.
    const out = bestRateChoices(LIVE(), 4);
    expect(out.map(r => r.amount)).toEqual([19.33, 23.13, 23.21, 24.90]);
  });

  it('does not pad the list when one carrier is all there is', () => {
    const out = bestRateChoices([
      rate({ carrier: 'Canada Post', service: 'Expedited', amount: 19.33, days: 7 }),
      rate({ carrier: 'Canada Post', service: 'Xpresspost', amount: 23.21, days: 3 }),
    ], 4);
    expect(out).toHaveLength(2);
  });

  it('matches carriers case-insensitively when filling the first round', () => {
    // Two providers spell the same carrier differently and would otherwise each
    // claim a "first" slot, which is the crowding this exists to prevent.
    const out = bestRateChoices([
      rate({ carrier: 'Canada Post', service: 'Expedited', amount: 19.33, days: 7 }),
      rate({ carrier: 'canada post', service: 'Xpresspost', amount: 20.00, days: 3 }),
      rate({ carrier: 'Purolator', service: 'Ground', amount: 23.13, days: 6 }),
    ], 2);
    expect(out.map(r => r.carrier)).toEqual(['Canada Post', 'Purolator']);
  });

  it('the route asks for enough slots to fit every allowed carrier', () => {
    // Three carriers are allowed. At three slots the runner-up service could
    // only appear by displacing a whole carrier, which is the bug above.
    const route = readFileSync(new URL('../app/api/shipping-rates/route.ts', import.meta.url), 'utf8');
    const limit = Number(/bestRateChoices\(rates, (\d+)\)/.exec(route)?.[1]);
    expect(limit).toBeGreaterThanOrEqual(4);
  });
});

describe('bestRateChoices', () => {
  it('drops an option beaten on both price and speed', () => {
    // The real quote from a BC -> Niagara Falls order: Canada Post offered
    // Expedited (~7 days) and Regular (~8 days) at exactly the same price, so
    // Regular was identical money for a slower delivery.
    const out = bestRateChoices([
      rate({ carrier: 'UPS', service: 'Standard', amount: 15.35, days: 4 }),
      rate({ carrier: 'Canada Post', service: 'Expedited Parcel', amount: 18.85, days: 7 }),
      rate({ carrier: 'Canada Post', service: 'Regular Parcel', amount: 18.85, days: 8 }),
    ]);
    expect(out.map(r => r.service)).toEqual(['Standard', 'Expedited Parcel']);
  });

  it('keeps a slower option when it is genuinely cheaper', () => {
    // Slower-but-cheaper is a real choice, not noise — dropping it would remove
    // the only affordable option.
    const out = bestRateChoices([
      rate({ carrier: 'UPS', service: 'Express', amount: 30, days: 2 }),
      rate({ carrier: 'Canada Post', service: 'Regular', amount: 12, days: 9 }),
    ]);
    expect(out.map(r => r.amount)).toEqual([12, 30]);
  });

  it('never drops a rate with no transit estimate', () => {
    // days == null means unknown, which is not the same as slow. Treating it as
    // slow would silently hide the cheapest option in the list. Same carrier, so
    // this exercises the domination rule rather than passing by carrier identity.
    const out = bestRateChoices([
      rate({ carrier: 'UPS', service: 'Standard', amount: 15, days: 3 }),
      rate({ carrier: 'UPS', service: 'Ground', amount: 15, days: null }),
    ]);
    expect(out).toHaveLength(2);
  });

  it('never collapses two carriers into one, even when one wins outright', () => {
    // UPS was cheaper AND faster than every Canada Post service in the real
    // quote. Filtering across carriers on that basis leaves a single carrier,
    // which loses PO-box delivery and brokerage-free shipping as options.
    const out = bestRateChoices([
      rate({ carrier: 'UPS', service: 'Standard', amount: 15.35, days: 4 }),
      rate({ carrier: 'Canada Post', service: 'Expedited Parcel', amount: 18.85, days: 7 }),
    ]);
    expect(out.map(r => r.carrier)).toEqual(['UPS', 'Canada Post']);
  });

  it('keeps exact ties, having no basis to prefer either', () => {
    const out = bestRateChoices([
      rate({ carrier: 'UPS', service: 'A', amount: 20, days: 5 }),
      rate({ carrier: 'Purolator', service: 'B', amount: 20, days: 5 }),
    ]);
    expect(out).toHaveLength(2);
  });

  it('keeps only the cheapest quote for one carrier+service', () => {
    const out = bestRateChoices([
      rate({ carrier: 'UPS', service: 'Standard', amount: 22, days: 4 }),
      rate({ carrier: 'UPS', service: 'Standard', amount: 15, days: 4 }),
    ]);
    expect(out).toEqual([expect.objectContaining({ amount: 15 })]);
  });

  it('returns the cheapest first and honours the limit', () => {
    const out = bestRateChoices([
      rate({ carrier: 'C', service: 'c', amount: 30, days: 1 }),
      rate({ carrier: 'B', service: 'b', amount: 20, days: 5 }),
      rate({ carrier: 'A', service: 'a', amount: 10, days: 9 }),
      rate({ carrier: 'D', service: 'd', amount: 25, days: 3 }),
    ], 3);
    expect(out.map(r => r.amount)).toEqual([10, 20, 25]);
  });

  it('handles an empty list without throwing', () => {
    expect(bestRateChoices([])).toEqual([]);
  });
});

// ── refundLabel ─────────────────────────────────────────────────────────────
// A cancelled order's unused label is postage already paid for. The states here
// are easy to get backwards: Shippo refunds asynchronously, so a QUEUED response
// is success-in-progress, and calling that a failure sends the owner chasing a
// refund that's already on its way.

describe('refundLabel', () => {
  it('treats QUEUED as in-progress, not failure', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(201, { status: 'QUEUED' })));
    const r = await refundLabel('shippo', 'txn_1');
    expect(r.state).toBe('queued');
  });

  it('reports SUCCESS', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(201, { status: 'SUCCESS' })));
    expect((await refundLabel('shippo', 'txn_1')).state).toBe('success');
  });

  it('surfaces why an ERROR refund was rejected', async () => {
    // Usually "label already used" — the owner has to know, because that postage
    // is simply gone and no retry will bring it back.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(201, {
      status: 'ERROR', messages: [{ text: 'Label has already been used' }],
    })));
    const r = await refundLabel('shippo', 'txn_1');
    expect(r.state).toBe('error');
    expect(r.message).toMatch(/already been used/);
  });

  it('reports an HTTP failure as an error rather than throwing', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(422, { detail: 'Unknown transaction' })));
    const r = await refundLabel('shippo', 'bad');
    expect(r.state).toBe('error');
    expect(r.message).toMatch(/Unknown transaction/);
  });

  it('sends the transaction id Shippo expects', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    const fetchMock = vi.fn().mockResolvedValue(reply(201, { status: 'QUEUED' }));
    vi.stubGlobal('fetch', fetchMock);
    await refundLabel('shippo', 'txn_abc');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/\/refunds\/$/);
    expect(JSON.parse(init.body).transaction).toBe('txn_abc');
  });

  it('refuses rather than pretending for a provider with no refund wired up', async () => {
    // Reporting success while the postage stays paid is the worst outcome here.
    // Shippo and ClickShip both have a real path now (Shippo refunds, ClickShip
    // cancels), so this covers anything else that ever reaches here.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await refundLabel('canadapost', 'txn_1');
    expect(r.state).toBe('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('does not call out with no API key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await refundLabel('shippo', 'txn_1')).state).toBe('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

// ── validateShipping label ──────────────────────────────────────────────────
// The label is what the admin panel shows as "what the customer paid for", so
// recording the wrong service misroutes a real parcel.

describe('validateShipping label', () => {
  const addr = { street: '7777 Ethel St', city: 'Niagara Falls', province: 'ON', postal: 'L2H 2M9' };
  // Two SOLD services at the same price, which is the whole point of the
  // tie-break: price alone cannot say which one the customer picked.
  //
  // ⚠️ This fixture has now been moved TWICE, and the reason is the same both
  // times — it kept being written from services the store had stopped selling.
  // First Canada Post Expedited vs Regular, then Purolator's timed Express
  // variants, which 2026-09-17 narrowed away. Each carrier now sells exactly
  // one service, so a same-carrier tie cannot arise through the rules at all;
  // the tie is expressed across two carriers instead. **A fixture naming a
  // service the store does not sell tests a path no customer can reach.**
  const cpRates = {
    rates: [
      { object_id: 'r1', provider: 'Purolator', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Express' }, estimated_days: 7 },
      { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' }, estimated_days: 8 },
    ],
  };

  it('uses the claimed service to break a tie between equally-priced rates', async () => {
    // Both cost $18.85, so matching on price alone would record whichever came
    // back first — and tell the customer the wrong delivery estimate.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(18.85, 'Canada Post · Xpresspost', addr, 1);
    expect(out.label).toBe('Canada Post · Xpresspost');
    expect(out.amount).toBe(18.85);
  });

  it('falls back to the first price match when the claimed service is absent', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(18.85, 'UPS · Nonsense', addr, 1);
    expect(out.label).toBe('Purolator · Express');
  });

  it('ignores the claimed label when the amount does not match any rate', async () => {
    // The label must never be able to buy a price. A claim of $1 shipping falls
    // back to the flat rate no matter what service is named alongside it.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(1, 'Canada Post · Regular Parcel', addr, 1);
    expect(out.amount).toBe(FLAT_RATE_FALLBACK);
    expect(out.label).toBeUndefined();
  });

  // ── the carrier re-priced between the cart and the till ───────────────────
  // 🔴 The THIRD cause of the flat-$25 order, after the 09-17 timeout and the
  // 09-20 partial rate list. The match was exact to the cent and the two quotes
  // are separate calls seconds apart, so any carrier movement charged $25 —
  // MORE than either real figure. Live evidence: shown UPS · Standard $11.53,
  // re-quoted UPS · Standard $13.07, charged $25.
  //
  // Every case below is built from that real pair rather than round numbers, so
  // a band that would not have fixed the reported fault fails the build.
  const upsDrift = {
    rates: [
      { object_id: 'd1', provider: 'UPS', currency: 'CAD', amount: '13.07', servicelevel: { name: 'Standard' }, estimated_days: 3 },
      { object_id: 'd2', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' }, estimated_days: 2 },
    ],
  };

  async function quote(claimed: number, label: string | undefined, body: unknown = upsDrift) {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, body);
    const { validateShipping } = await import('./shipping');
    return validateShipping(claimed, label, addr, 1);
  }

  it('🔴 accepts a re-priced rate and charges what the customer was SHOWN', async () => {
    // The reported order. $1.54 of movement on a service the customer really
    // picked must not become a $25 charge.
    const out = await quote(11.53, 'UPS · Standard');
    // 🔴 11.53, never 13.07. They were shown a number and agreed to it; billing
    // the carrier's newer figure is a bait-and-switch. The store absorbs it.
    expect(out.amount).toBe(11.53);
    expect(out.label).toBe('UPS · Standard');
  });

  it('🔴 still refuses a claim that is nowhere near the quoted price', async () => {
    // The property the whole re-quote exists for, and the one a tolerance could
    // have thrown away: $1 against a $13.07 service is tampering, not drift.
    const out = await quote(1, 'UPS · Standard');
    expect(out.amount).toBe(FLAT_RATE_FALLBACK);
    expect(out.label).toBeUndefined();
  });

  it('🔴 refuses a drift claim that names a DIFFERENT carrier', async () => {
    // $13.50 sits inside the band of UPS's $13.07 and $5.35 outside Canada
    // Post's $18.85. On price alone it would match, buying Canada Post at UPS's
    // price; the label is what refuses it, and is what stops the band becoming
    // a discount on anything else in the list.
    //
    // ⚠️ The first version of this test claimed $16.00, which is within $3 of
    // Canada Post's OWN rate — so it was correctly accepted and the test was
    // asserting the wrong thing. A cross-carrier case has to be far from the
    // named carrier and near a different one, or it proves nothing.
    const out = await quote(13.5, 'Canada Post · Xpresspost');
    expect(out.amount).toBe(FLAT_RATE_FALLBACK);
  });

  it('🔴 gives no second chance to a claim carrying no label at all', async () => {
    // Half the guard is missing, so there is nothing to match the band against.
    // 13.50 is inside $3 of the UPS rate and must still fall back.
    const out = await quote(13.5, undefined);
    expect(out.amount).toBe(FLAT_RATE_FALLBACK);
  });

  it('holds the band at $3 — inside is accepted, outside falls back', async () => {
    // Boundary either side of the real $13.07, so widening or narrowing the
    // tolerance fails here rather than in production.
    expect((await quote(10.08, 'UPS · Standard')).amount).toBe(10.08);
    expect((await quote(10.06, 'UPS · Standard')).amount).toBe(FLAT_RATE_FALLBACK);
  });

  it('takes the CLOSEST rate when two providers quote the same service', async () => {
    // Shippo and ClickShip both sell Canada Post, so one label can appear
    // twice. The customer was shown $22.00; one provider has since re-priced
    // down to $18.90 while the other still quotes $22.50.
    //
    // 🔑 **`getRates` returns rates sorted ASCENDING** (one `sort` at the end of
    // it), so duplicates of a label always arrive cheapest-first — and that is
    // what makes "first" and "closest" differ only when the claim sits nearer
    // the DEARER copy, as here. Taking the first gives $18.90, which is $3.10
    // from the claim and outside the band, so a perfectly good order would drop
    // to the flat rate with a rate that supports it sitting in the same list.
    //
    // ⚠️ Two earlier fixtures here could not tell the two rules apart and
    // survived mutation: $20.00/$18.90 against a $18.85 claim (both inside the
    // band) and then $22.50/$18.90 against the same claim (the sort reorders
    // them, so "first" *is* the closest). A duplicate-handling case has to put
    // the claim nearest the rate that is NOT cheapest.
    const out = await quote(22.0, 'Canada Post · Xpresspost', {
      rates: [
        { object_id: 'x1', provider: 'Canada Post', currency: 'CAD', amount: '22.50', servicelevel: { name: 'Xpresspost' }, estimated_days: 2 },
        { object_id: 'x2', provider: 'Canada Post', currency: 'CAD', amount: '18.90', servicelevel: { name: 'Xpresspost' }, estimated_days: 2 },
      ],
    });
    expect(out.amount).toBe(22.0);
  });

  it('records the drift rather than absorbing it silently', async () => {
    // The store is giving away the difference. Right in the moment, wrong if it
    // stops being rare — which is only knowable if every one leaves a row.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const at = lib.indexOf("reportError('shipping.drift'");
    expect(at).toBeGreaterThan(-1);
    const call = lib.slice(at, at + 900);
    // What it cost, and which way round: the carrier coming back cheaper costs
    // nothing, and a bare magnitude cannot tell the two apart.
    expect(call).toMatch(/absorbed:/);
    expect(call).toMatch(/shown:/);
    expect(call).toMatch(/requoted:/);
  });

  it('🔑 the fallback row says whether the service was quoted at all', async () => {
    // The field that names WHICH fault a $25 row is, and what lets the band be
    // tuned from evidence instead of guessed at a second time. A number means
    // only the price moved and the band may simply be too narrow; null means
    // the service was not quoted — a different problem the band cannot fix.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const at = lib.indexOf("reportError('shipping.fallback'");
    const call = lib.slice(at, at + 1400);
    expect(call).toMatch(/sameService:/);
    expect(call).toMatch(/drift:/);
  });

  // ── the invariant, rather than one more per-bug guard ────────────────────
  // 🔴 EVERY EXIT THAT CHARGES THE FLAT RATE MUST REPORT. Four causes of a $25
  // order were each found by a customer days later, and what made all four
  // expensive was not the fault — it was that the order landed in the database
  // indistinguishable from an address no carrier serves. Instrumenting them one
  // at a time only ever covers the ones somebody already knows about.
  //
  // 🔑 This found TWO more the moment it was written: no carrier configured at
  // all (every order silently $25, the whole store quoting nothing), and an
  // unquotable address. Neither was on anyone's list.

  it('🔴 no exit charges the flat rate in silence', () => {
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const fn = noComments(
      lib.slice(
        lib.indexOf('export async function validateShipping'),
        lib.indexOf('// ── Diagnostics'),
      ),
    );

    // Every place the function hands back the fallback. `return fallback` is
    // the common spelling; the claim-equals-flat path returns a literal so the
    // customer's own label survives, so that shape counts too.
    const exits: number[] = [];
    for (const m of fn.matchAll(/return (?:fallback|\{ amount: FLAT_RATE_FALLBACK)/g)) {
      exits.push(m.index);
    }
    // The final `return fallback` is the one the reported paths above fall
    // through to, so a healthy function has several.
    expect(exits.length).toBeGreaterThanOrEqual(4);

    // ⚠️ Anchored on the PRECEDING report, not on one appearing anywhere in the
    // function — a single reportError at the top would otherwise satisfy every
    // exit. The window back to the previous exit is that branch's own body.
    // ⚠️ And on the report being ABOUT the flat rate. The function reports
    // other things now — `shipping.quote.token` records a signed quote that did
    // not verify, and it sits between two of these exits — so "a reportError
    // somewhere in the window" would let an unrelated row stand in for a
    // deleted one. The last report before the exit has to name the flat rate,
    // which every one of them does and none of the others do.
    let prev = 0;
    for (const at of exits) {
      const branch = fn.slice(prev, at);
      const reported = branch.lastIndexOf('reportError(');
      expect(
        reported >= 0,
        `a flat-rate exit at offset ${at} has no reportError in its own branch`,
      ).toBe(true);
      expect(
        branch.slice(reported),
        `the report before the flat-rate exit at offset ${at} does not say the flat rate was charged`,
      ).toMatch(/flat/);
      prev = at;
    }
  });

  it('🔴 the no-carrier exit ALERTS — it is the whole store, not one address', () => {
    // Both keys go missing together on exactly the events this project has had:
    // a fresh environment, an ownership move, an env var edited in Vercel. The
    // storefront looks perfectly healthy while every order pays $25.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const fn = noComments(lib.slice(lib.indexOf('export async function validateShipping')));
    const call = fn.slice(fn.indexOf("reportError('shipping.noproviders'"));
    expect(call.slice(0, call.indexOf('return fallback'))).not.toMatch(/alert:\s*false/);
    // Its own scope: sharing shipping.flat's fingerprint would bury a
    // store-wide outage inside a count of legitimate flat-rate orders.
    expect(fn).toMatch(/reportError\('shipping\.noproviders'/);
    expect(fn).toMatch(/reportError\('shipping\.unquotable'/);
  });

  it('an order placed AT the flat rate is recorded, not silent', () => {
    // The fourth cause of a $25 order and the only one that left nothing to
    // find. `validateShipping` returns at its first line when the claim already
    // equals FLAT_RATE_FALLBACK — correctly, since re-quoting someone shown $25
    // could only bait-and-switch them — so every instrumented path below is
    // skipped and the order looks, from the database, exactly like an address
    // no carrier serves.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const fn = lib.slice(lib.indexOf('export async function validateShipping'));
    const head = fn.slice(0, fn.indexOf('const on = providersEnabled()'));
    expect(head).toMatch(/reportError\('shipping\.flat'/);
    // Its own scope. Sharing `shipping.fallback`'s fingerprint would merge "the
    // flat rate was charged" into "nothing matched the customer's choice" —
    // two different faults, and telling them apart is the entire point.
    expect(head).not.toMatch(/reportError\('shipping\.fallback'/);
    // ⚠️ Counted, never alerted: an address the carriers genuinely cannot price
    // legitimately pays this, so a mail per order would be noise and the row
    // would go unread — the rule this file records about `.norates`.
    // ⚠️ Anchored on the CLAIM-EQUALS-FLAT call, not on the first
    // `shipping.flat` in the function — there are two now, and the other one
    // (no amount claimed at all) sits above it. `indexOf` would slice from
    // there and run past this call, so every assertion below would pass on the
    // strength of the wrong one. Slice to the boundary you mean.
    const at = head.indexOf('the order was placed at the flat');
    expect(at).toBeGreaterThan(-1);
    const call = head.slice(head.lastIndexOf("reportError('shipping.flat'", at));
    expect(call).toMatch(/alert: false/);
    // Whether a rate was ever picked is what separates the two shapes.
    expect(call).toMatch(/claimedLabel/);
  });

  it('🔴 a claim of ZERO is recorded too — the last silent $25', () => {
    // The honest cart cannot post this (it sends the selected rate or the
    // fallback), so today it is a crafted body. It is instrumented because
    // every silent return of the flat rate in this function has eventually
    // cost days, and a future cart that stops sending the field would bring
    // the whole class back with nothing to find.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const fn = lib.slice(lib.indexOf('export async function validateShipping'));
    const zero = fn.slice(0, fn.indexOf('const on = providersEnabled()'));
    expect(zero).toMatch(/reportError\('shipping\.flat'/);
    // 🔴 Its own MESSAGE. `record_error` fingerprints on the message, so
    // reusing the other call's wording would merge "no amount was claimed"
    // into "the customer agreed to $25" — one count over two faults, which is
    // the merge this whole scope exists to prevent.
    expect(zero).toMatch(/no shipping amount was claimed/);
    expect(zero).toMatch(/the order was placed at the flat/);
  });

  it('the zero claim still returns the flat rate, and asks no carrier', async () => {
    // Recorded, never refused: the flat rate is the designed floor, and
    // blocking a sale over a missing field is the wrong trade.
    // ⚠️ The amount is asserted, not just the row. A first version checked only
    // that a report was written — so returning $0 shipping passed it, which is
    // the one outcome worse than the $25 being diagnosed here: free postage on
    // a malformed body, silently.
    let out: { amount: number } | undefined;
    const rows = await reportsFrom(async v => {
      out = await v(0, undefined, addr, 1, undefined, { orderNumber: 'ORD-ZERO1' });
    });
    expect(out?.amount).toBe(FLAT_RATE_FALLBACK);
    const hit = rows.find(r => r.scope === 'shipping.flat');
    expect(hit?.msg).toMatch(/no shipping amount was claimed/);
    expect(hit?.detail?.order).toBe('ORD-ZERO1');
  });

  it('⚠️ still charges the flat rate without re-quoting it', () => {
    // The report must not turn into a re-quote. They agreed to $25; asking the
    // carrier again can only produce a different number to bill them.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const fn = lib.slice(lib.indexOf('export async function validateShipping'));
    const head = fn.slice(0, fn.indexOf('const on = providersEnabled()'));
    expect(head).toMatch(/return \{ amount: FLAT_RATE_FALLBACK, label: claimedLabel \}/);
    expect(head).not.toMatch(/getRates\(/);
  });

  it('does not call the carrier at all for a malformed postal code', async () => {
    // The half-typed-postal path. Calling out would get both carriers to reject
    // it and record a norates row that reads as a misconfiguration.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    const fetchMock = stubShippo(201, { rates: [] });
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(18.85, undefined, { ...addr, postal: 'L2H 2M' }, 1);
    expect(out.amount).toBe(FLAT_RATE_FALLBACK);
    expect(rateCalls(fetchMock)).toHaveLength(0);
  });

  // ── the signed quote ──────────────────────────────────────────────────────
  // 🔴 Three of the four causes of a silent flat-$25 order were the cart's
  // quote and the order's re-quote disagreeing — a clock, a partial rate list,
  // a $1.54 re-price. All three are fixed, and all three existed only because
  // the carriers were asked twice. These pin that a verified token means they
  // are asked ONCE, and that nothing about it can reach the flat rate.

  it('🔴 honours a signed quote without calling a carrier at all', async () => {
    process.env.QUOTE_SIGNING_SECRET = 'test-secret-for-shipping-spec';
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    // Deliberately quoting something ELSE. If a carrier is asked, this is what
    // comes back and the assertion below cannot pass by coincidence.
    const fetchMock = stubShippo(201, { rates: [] });
    const { signQuote } = await import('./quoteToken');
    const { validateShipping, defaultParcel } = await import('./shipping');
    const token = signQuote(
      [{ carrier: 'UPS', service: 'Standard', amount: 15.35 }],
      addr, defaultParcel(1).weight,
    )!;
    const out = await validateShipping(15.35, 'UPS · Standard', addr, 1, undefined, { quoteToken: token });
    expect(out).toEqual({ amount: 15.35, label: 'UPS · Standard' });
    // The point of the whole change: no second question, so no second clock,
    // no partial rate list and no re-price.
    expect(rateCalls(fetchMock)).toHaveLength(0);
  });

  it('🔴 a token that does not verify falls through to the re-quote', async () => {
    // The one way this could make things worse. A rejected token must cost a
    // carrier call, never a customer's $25.
    process.env.QUOTE_SIGNING_SECRET = 'test-secret-for-shipping-spec';
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    const fetchMock = stubShippo(201, cpRates);
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(
      18.85, 'Canada Post · Xpresspost', addr, 1, undefined, { quoteToken: 'q1.forged.forged' });
    expect(out.amount).toBe(18.85);
    expect(rateCalls(fetchMock).length).toBeGreaterThan(0);
  });

  it('🔴 a signed quote cannot bless a price it never offered', async () => {
    // The token is a record of what this server issued. A claim outside it gets
    // the ordinary re-quote, and the ordinary answer when nothing matches.
    process.env.QUOTE_SIGNING_SECRET = 'test-secret-for-shipping-spec';
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, { rates: [] });
    const { signQuote } = await import('./quoteToken');
    const { validateShipping, defaultParcel } = await import('./shipping');
    const token = signQuote(
      [{ carrier: 'UPS', service: 'Standard', amount: 15.35 }],
      addr, defaultParcel(1).weight,
    )!;
    const out = await validateShipping(1.99, 'UPS · Standard', addr, 1, undefined, { quoteToken: token });
    expect(out.amount).toBe(FLAT_RATE_FALLBACK);
  });

  it('reports a token that was issued and did not hold, without alerting', async () => {
    process.env.QUOTE_SIGNING_SECRET = 'test-secret-for-shipping-spec';
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const rows = await reportsFrom(v =>
      v(18.85, 'Canada Post · Xpresspost', addr, 1, undefined,
        { quoteToken: 'q1.forged.forged', orderNumber: 'ORD-TOKEN1' }));
    const hit = rows.find(r => r.scope === 'shipping.quote.token');
    expect(hit?.detail?.order).toBe('ORD-TOKEN1');
    expect(hit?.msg).toMatch(/bad-signature/);
  });

  it('⚠️ says nothing at all when no token was sent', async () => {
    // The ordinary state of an older cart, and of a deployment with no key. A
    // row for it would sit permanently at the top of a screen headed "failures
    // the store recovered from silently" — which is how a log stops being read.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const rows = await reportsFrom(v => v(18.85, 'Canada Post · Xpresspost', addr, 1));
    expect(rows.find(r => r.scope === 'shipping.quote.token')).toBeUndefined();
  });

  // ── which ORDER a shipping row belongs to ─────────────────────────────────
  // 🔴 Every row this function writes described a fault and named no order, so
  // Kyle reporting "$25 showed up on ORD-MUFTDZJ2 and ORD-MUFVN43Z" could only
  // be answered by matching `last_seen` against the order's timestamp by eye.
  // Four causes of a $25 charge now have instrumentation and the first question
  // asked of any of them is *which order is this*.

  /** Capture the rows a real call writes, with the module freshly imported. */
  async function reportsFrom(fn: (v: typeof import('./shipping').validateShipping) => Promise<unknown>) {
    const rows: { scope: string; msg: string; detail?: Record<string, unknown> }[] = [];
    vi.doMock('./report', () => ({
      reportError: (scope: string, err: unknown, opts?: { detail?: Record<string, unknown> }) =>
        { rows.push({ scope, msg: String(err), detail: opts?.detail }); },
    }));
    vi.resetModules();
    const { validateShipping } = await import('./shipping');
    await fn(validateShipping);
    vi.doUnmock('./report');
    return rows;
  }

  it('🔴 names the order on the flat-rate row', async () => {
    const rows = await reportsFrom(v =>
      v(FLAT_RATE_FALLBACK, undefined, addr, 1, undefined, { orderNumber: 'ORD-MUFTDZJ2' }));
    const hit = rows.find(r => r.scope === 'shipping.flat');
    expect(hit?.detail?.order).toBe('ORD-MUFTDZJ2');
  });

  it('names the order when nothing matched the customer’s choice', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, { rates: [] });
    const rows = await reportsFrom(v =>
      v(18.85, 'Canada Post · Xpresspost', addr, 1, undefined, { orderNumber: 'ORD-MUFVN43Z' }));
    const hit = rows.find(r => r.scope === 'shipping.fallback');
    expect(hit?.detail?.order).toBe('ORD-MUFVN43Z');
  });

  it('names the order when the carrier re-priced', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, upsDrift);
    const rows = await reportsFrom(v => v(11.53, 'UPS · Standard', addr, 1, undefined, { orderNumber: 'ORD-DRIFT1' }));
    const hit = rows.find(r => r.scope === 'shipping.drift');
    expect(hit?.detail?.order).toBe('ORD-DRIFT1');
  });

  it('🔴 puts it in the DETAIL and never in the message', async () => {
    // `record_error` fingerprints on the message with digits collapsed to `#`.
    // An order number is base36, so its LETTERS survive — every order would
    // mint its own fingerprint, its own row and its own alert, and the dedup
    // that makes this log readable would be gone. Checked on all three paths,
    // since one of them leaking is enough to do it.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, { rates: [] });
    const rows = await reportsFrom(async v => {
      await v(FLAT_RATE_FALLBACK, undefined, addr, 1, undefined, { orderNumber: 'ORD-MUFTDZJ2' });
      await v(18.85, 'Canada Post · Xpresspost', addr, 1, undefined, { orderNumber: 'ORD-MUFTDZJ2' });
    });
    expect(rows.length).toBeGreaterThan(1);
    for (const r of rows) expect(r.msg).not.toMatch(/ORD-/);
  });

  it('omits it rather than inventing one when it was not passed', async () => {
    // The two diagnostics call this with no order behind them. `null` is a fact
    // ("this row cannot be tied to an order"); a made-up id would be a lie that
    // reads exactly like a real one.
    const rows = await reportsFrom(v => v(FLAT_RATE_FALLBACK, undefined, addr, 1));
    expect(rows.find(r => r.scope === 'shipping.flat')?.detail?.order).toBeNull();
  });

  it('is threaded from the route, not re-derived', async () => {
    // Three files have to agree or the field is permanently null: the route
    // mints the number before pricing, priceOrder forwards it, validateShipping
    // takes it as its last argument. Nothing would fail if one of them dropped
    // it — the row would simply say `null` for ever.
    const route = readFileSync(new URL('../app/api/orders/route.ts', import.meta.url), 'utf8');
    const checkout = readFileSync(new URL('./checkout.ts', import.meta.url), 'utf8');
    expect(route).toMatch(/priceOrder\(supabase, body, catalog, orderNumber\)/);
    // Minted BEFORE it is used, or it cannot be passed at all.
    expect(route.indexOf('const orderNumber =')).toBeLessThan(route.indexOf('priceOrder('));
    const call = checkout.slice(checkout.indexOf('await validateShipping('));
    // ⚠️ Named, not positional. Both extras are optional strings, so passing
    // them the wrong way round would typecheck and fail in silence — every row
    // naming a token where the order belongs, and the token never verifying.
    expect(call.slice(0, call.indexOf('\n  );'))).toMatch(/orderNumber,/);
  });
});

// ── defaultParcel weight ────────────────────────────────────────────────────

describe('defaultParcel', () => {
  it('never emits a float artefact in the weight', async () => {
    // The bug this guards: 0.2 + 2 * 0.05 is 0.30000000000000004, String()ed
    // straight into the carrier request, which Canada Post and UPS both reject —
    // producing zero rates and a silent fall back to the flat $12. One and four
    // items land on exact binaries, so it presented as intermittent.
    const { defaultParcel } = await import('./shipping');
    for (let n = 1; n <= 60; n++) {
      const w = String(defaultParcel(n).weight);
      const decimals = w.includes('.') ? w.split('.')[1].length : 0;
      expect(decimals, `items=${n} weight=${w}`).toBeLessThanOrEqual(3);
    }
  });

  it('rounds to the gram rather than changing the estimate', async () => {
    const { defaultParcel } = await import('./shipping');
    expect(defaultParcel(1).weight).toBe(0.25);
    expect(defaultParcel(2).weight).toBe(0.3);
    expect(defaultParcel(3).weight).toBe(0.35);
    expect(defaultParcel(10).weight).toBe(0.7);
  });

  it('still caps at the maximum parcel weight', async () => {
    const { defaultParcel } = await import('./shipping');
    expect(defaultParcel(100000).weight).toBe(30);
  });
});

// ── defaultParcel DIMENSIONS ────────────────────────────────────────────────
//
// 🔴 The declared size is a PRICE, not a description. Couriers bill the GREATER
// of actual and volumetric weight, so an oversized box is charged as a heavy
// one however light the contents are — and this store shipped 20 × 15 × 8 cm
// (7.87 × 5.91 × 3.15 in, 146.5 in³) when the real mailer is 6 × 9 × 2 in.
//
//   146.5 in³ / 139 = 1.05 lb volumetric  → billed at 2 lb  → $37.61
//   108.0 in³ / 139 = 0.78 lb             → billed at 1 lb  → $33.92
//
// 🔑 The parcel was never *weighed* at 2 lb, it was *measured* at 2 lb — which
// is why the weight arithmetic never explained it, and why nothing in the rate
// code, the carrier accounts or error_log had anything to say. Reported by the
// owner 2026-09-15 with both figures off his own ClickShip account.
//
// 🔴 And it was STILL 2 lb after that fix, because 6 × 9 × 2 in is 22.86 ×
// 15.24 × 5.08 cm and a carrier rounds every dimension UP before it measures
// anything: 5.08 → 6 is an 18% rise on the shortest side, and 1770 cm³ becomes
// 2208 for a box nobody changed. Kyle, 2026-09-26, quoting the same box on
// Freightcom's own screen and getting 1 lb. So the dimensions are declared in
// WHOLE centimetres now — there is nothing left to round up.
describe('defaultParcel dimensions', () => {
  const IN = 2.54;
  const LB = 0.45359237;

  it('🔴 is 22 × 15 × 5 cm, declared in WHOLE centimetres', async () => {
    const { defaultParcel } = await import('./shipping');
    const p = defaultParcel(1);
    expect(p.distanceUnit).toBe('cm');
    expect(p.length).toBe(22);
    expect(p.width).toBe(15);
    expect(p.height).toBe(5);
  });

  it('🔴 measures under one pound volumetric, which is the billed tier', async () => {
    // The property that actually costs money, asserted as the outcome rather
    // than as three numbers — a future mailer change is fine as long as it
    // still lands in the 1 lb band, and is a regression the moment it does not.
    const { defaultParcel } = await import('./shipping');
    const p = defaultParcel(1);
    const cubicInches = (p.length / IN) * (p.width / IN) * (p.height / IN);
    expect(cubicInches / 139).toBeLessThan(1);
    // The box we shipped before was 1.05 lb. Pin the gap, so a change that
    // creeps back over the line fails here rather than on an invoice.
    expect(cubicInches).toBeLessThan(139);
  });

  it('🔴 stays in the 1 lb tier however the carrier ROUNDS IT UP', async () => {
    // 🔑 This is the assertion the previous size would have failed while every
    // other one here passed. 22.86 × 15.24 × 5.08 is under a pound on exact
    // arithmetic — so the test above was green — and 23 × 16 × 6 is not. The
    // rounding is the carrier's, it is invisible from our side, and the only
    // defence is enough headroom to survive it.
    const { defaultParcel } = await import('./shipping');
    const p = defaultParcel(1);
    const dims = [p.length, p.width, p.height];

    // Whole centimetres, so the rounded figure IS the figure. Everything below
    // follows from this one property; without it the sweep proves nothing.
    for (const d of dims) expect(Number.isInteger(d)).toBe(true);

    const tier = (lb: number) => Math.max(1, Math.ceil(lb));
    const cubic = (xs: number[]) => xs[0] * xs[1] * xs[2];

    // Every divisor a Canadian courier bills volumetric weight on, against the
    // dimensions as sent AND against each one rounded up to the next whole
    // inch — a carrier quoting in imperial converts before it rounds.
    const ceilIn = dims.map(c => Math.ceil(c / IN));
    for (const [what, in3] of [
      ['as sent', cubic(dims.map(c => c / IN))],
      ['rounded up to whole inches', cubic(ceilIn)],
    ] as const) {
      expect(tier(in3 / 139), `${what}: ${in3.toFixed(1)} in³ / 139`).toBe(1);
    }
    for (const divisor of [4000, 5000, 6000]) {
      const lb = cubic(dims) / divisor / LB;
      expect(tier(lb), `${cubic(dims)} cm³ / ${divisor} = ${lb.toFixed(2)} lb`).toBe(1);
    }
  });

  it('🔴 is NOT overridable by an env var', async () => {
    // `SHIP_FROM_COUNTRY` reading "Canada" instead of "CA" cost a day of
    // refused bookings precisely because it lived in Vercel where no screen
    // showed it. The mailer is a fact about what is on the shelf, and the ask
    // was "make sure it's set to that size for all couriers" — a guarantee a
    // variable somebody may already have set cannot give.
    vi.resetModules();
    process.env.SHIP_PARCEL_L = '99';
    process.env.SHIP_PARCEL_W = '99';
    process.env.SHIP_PARCEL_H = '99';
    try {
      const { defaultParcel } = await import('./shipping');
      const p = defaultParcel(1);
      expect([p.length, p.width, p.height]).toEqual([22, 15, 5]);
    } finally {
      delete process.env.SHIP_PARCEL_L;
      delete process.env.SHIP_PARCEL_W;
      delete process.env.SHIP_PARCEL_H;
      vi.resetModules();
    }
  });

  it('emits no float artefact in a dimension either', async () => {
    // `shippoShipmentBody()` does String() on each dimension, and both carriers
    // reject a 17-digit float — zero rates and a silent fall back to the flat
    // rate, the trap the weight already paid for, one field along. Whole
    // centimetres are exact in binary so there is nothing to emit; this is what
    // fails if a future size is ever converted from inches again (6 × 9 × 2 in
    // is 22.86 / 15.24 / 5.08, and 16.5 in is 41.910000000000004).
    const { defaultParcel } = await import('./shipping');
    const p = defaultParcel(1);
    for (const [name, v] of [['length', p.length], ['width', p.width], ['height', p.height]] as const) {
      expect(String(v), name).toMatch(/^\d+$/);
    }
  });

  it('🔴 sends the SAME box to both carriers', async () => {
    // "Make sure it's set to that size for all couriers." Shippo takes
    // length/width/height + distance_unit; Freightcom takes a `cuboid` with its
    // own unit key. One builder feeds both, and a test that only checked one
    // would miss exactly the half that is wrong.
    const src = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    expect(src).toMatch(/length: String\(s\.parcel\.length\)/);
    expect(src).toMatch(/cuboid: \{ unit: s\.parcel\.distanceUnit, l: s\.parcel\.length, w: s\.parcel\.width, h: s\.parcel\.height \}/);
    // Neither may invent its own numbers.
    expect(src).not.toMatch(/cuboid: \{ unit: '[a-z]+', l: \d/);
  });
});

// ── partial carrier failure ─────────────────────────────────────────────────
// "Canada Post stopped appearing but UPS still works" had no recorded reason,
// because the messages block only ran when the whole response was empty.

describe('getRates partial carrier failure', () => {
  async function ratesWithMessages(body: unknown) {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
    process.env.SHIP_FROM_CITY = 'Victoria';
    process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
    const reports: { scope: string; msg: string }[] = [];
    vi.doMock('./report', () => ({
      reportError: (scope: string, msg: unknown) => { reports.push({ scope, msg: String(msg) }); },
    }));
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: true, status: 201, json: async () => body }));
    const { getRates, shipFrom, defaultParcel } = await import('./shipping');
    const out = await getRates({
      from: shipFrom(),
      to: { name: 'C', street1: '1 A St', city: 'Niagara Falls', province: 'ON', postal: 'L2H 2M9', country: 'CA' },
      parcel: defaultParcel(2),
    });
    vi.doUnmock('./report');
    return { out, reports };
  }

  it('records the carrier that quoted nothing while another succeeded', async () => {
    const { out, reports } = await ratesWithMessages({
      rates: [{ object_id: 'r1', provider: 'UPS', currency: 'CAD', amount: '15.35', servicelevel: { name: 'Standard' } }],
      messages: [{ source: 'CanadaPost', text: 'Account not authorised for this origin' }],
    });
    expect(out).toHaveLength(1);
    const hit = reports.find(r => r.scope === 'shipping.shippo.carrier');
    expect(hit?.msg).toMatch(/CanadaPost/);
    expect(hit?.msg).toMatch(/not authorised/i);
  });

  it("ignores a message from a carrier that did quote, so UPS's own alerts stay out", async () => {
    // UPS attaches RatedShipmentAlert to good quotes; logging those would bury
    // the real failures under noise.
    const { reports } = await ratesWithMessages({
      rates: [{ object_id: 'r1', provider: 'UPS', currency: 'CAD', amount: '15.35', servicelevel: { name: 'Standard' } }],
      messages: [{ source: 'UPS', text: 'RatedShipmentAlert: your invoice may vary' }],
    });
    expect(reports.find(r => r.scope === 'shipping.shippo.carrier')).toBeUndefined();
  });

  it('matches carrier names across spacing differences', async () => {
    // Shippo says "CanadaPost" in messages and "Canada Post" on rates.
    const { reports } = await ratesWithMessages({
      rates: [{ object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } }],
      messages: [{ source: 'CanadaPost', text: 'informational only' }],
    });
    expect(reports.find(r => r.scope === 'shipping.shippo.carrier')).toBeUndefined();
  });

  it('says nothing about a carrier the ALLOW-LIST excludes', async () => {
    // 🔴 Read off the live error_log, 2026-09-17: ~40 of ~45 shipping rows over
    // four days were Shippo's UPS refusing a PO box or an out-of-province
    // postal code — while SHIPPO_CARRIERS is `Canada Post`, so UPS is never
    // offered from Shippo at all and its silence is the configured outcome.
    // A log that full is a log nobody reads, which is how the e2e suite went
    // unwatched for four days in the same repo.
    process.env.SHIPPO_CARRIERS = 'Canada Post';
    try {
      const { reports } = await ratesWithMessages({
        rates: [{ object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } }],
        messages: [{ source: 'UPS', text: 'Shipments to P.O. Boxes are not supported' }],
      });
      expect(reports.find(r => r.scope === 'shipping.shippo.carrier')).toBeUndefined();
    } finally {
      delete process.env.SHIPPO_CARRIERS;
    }
  });

  it('still reports an ALLOWED carrier that goes silent', async () => {
    // The other half, and the one that matters: excluding UPS must not buy
    // silence for Canada Post, which is the carrier this store actually sells
    // and the only one that delivers to a PO box.
    process.env.SHIPPO_CARRIERS = 'Canada Post';
    try {
      const { reports } = await ratesWithMessages({
        rates: [{ object_id: 'r1', provider: 'UPS', currency: 'CAD', amount: '15.35', servicelevel: { name: 'Standard' } }],
        messages: [{ source: 'CanadaPost', text: 'Account not authorised for this origin' }],
      });
      expect(reports.find(r => r.scope === 'shipping.shippo.carrier')?.msg).toMatch(/not authorised/i);
    } finally {
      delete process.env.SHIPPO_CARRIERS;
    }
  });

  it("drops RatedShipmentAlert even when that carrier quoted NOTHING", async () => {
    // The `!quoted` guard only kept UPS's advisories out while UPS was quoting.
    // The moment it went silent, three surcharge notices became the bulk of the
    // recorded "reason" around the one line that says why — exactly what the
    // live rows look like.
    const { reports } = await ratesWithMessages({
      rates: [{ object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } }],
      messages: [
        { source: 'UPS', text: 'RatedShipmentAlert: Your invoice may vary from the displayed reference rates' },
        { source: 'UPS', text: 'RatedShipmentAlert: Modifier is not applied on Package(s).' },
        { source: 'UPS', text: 'Hard: The postal code T5G2L7 is invalid for BC Canada.' },
      ],
    });
    const hit = reports.find(r => r.scope === 'shipping.shippo.carrier');
    expect(hit?.msg).toMatch(/invalid for BC/);
    expect(hit?.msg).not.toMatch(/RatedShipmentAlert/);
  });

  it('reports nothing at all when every message was an advisory', async () => {
    const { reports } = await ratesWithMessages({
      rates: [{ object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } }],
      messages: [{ source: 'UPS', text: 'RatedShipmentAlert: A Delivery Area surcharge has been added.' }],
    });
    expect(reports.find(r => r.scope === 'shipping.shippo.carrier')).toBeUndefined();
  });
});

describe('SHIP_CARRIERS allowlist', () => {
  async function quote(allow: string | undefined, rates: unknown[]) {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
    process.env.SHIP_FROM_CITY = 'Victoria';
    process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
    if (allow === undefined) delete process.env.SHIP_CARRIERS;
    else process.env.SHIP_CARRIERS = allow;
    const reports: { scope: string; msg: string }[] = [];
    vi.doMock('./report', () => ({
      reportError: (scope: string, msg: unknown) => { reports.push({ scope, msg: String(msg) }); },
    }));
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 201, json: async () => ({ rates, messages: [] }),
    }));
    const { getRates, shipFrom, defaultParcel } = await import('./shipping');
    const out = await getRates({
      from: shipFrom(),
      to: { name: 'C', street1: '1 A St', city: 'Niagara Falls', province: 'ON', postal: 'L2H 2M9', country: 'CA' },
      parcel: defaultParcel(2),
    });
    vi.doUnmock('./report');
    delete process.env.SHIP_CARRIERS;
    return { out, reports };
  }

  const BOTH = [
    { object_id: 'r1', provider: 'UPS', currency: 'CAD', amount: '15.35', servicelevel: { name: 'Standard' } },
    { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } },
  ];

  it('offers everything when unset, so the switch cannot hide carriers by accident', async () => {
    const { out } = await quote(undefined, BOTH);
    expect(out.map(r => r.carrier).sort()).toEqual(['Canada Post', 'UPS']);
  });

  it('offers everything when set to an empty string', async () => {
    const { out } = await quote('   ', BOTH);
    expect(out).toHaveLength(2);
  });

  it('drops a carrier that is not on the list', async () => {
    // The case this exists for: UPS quotes fine and cannot be bought, so the
    // customer must never be offered it.
    const { out } = await quote('Canada Post', BOTH);
    expect(out.map(r => r.carrier)).toEqual(['Canada Post']);
  });

  it('matches regardless of case, spacing or punctuation', async () => {
    for (const spelling of ['canada post', 'CANADAPOST', 'canada_post', ' Canada-Post ']) {
      const { out } = await quote(spelling, BOTH);
      expect(out.map(r => r.carrier), spelling).toEqual(['Canada Post']);
    }
  });

  it('accepts several carriers', async () => {
    const { out } = await quote('canadapost, ups', BOTH);
    expect(out).toHaveLength(2);
  });

  it('reports when the list excludes every quoted carrier', async () => {
    // Otherwise the store silently falls back to the flat rate, which looks
    // exactly like Shippo being switched off.
    const { out, reports } = await quote('Purolator', BOTH);
    expect(out).toEqual([]);
    const hit = reports.find(r => r.scope === 'shipping.carriers');
    expect(hit?.msg).toMatch(/excluded every quoted rate/);
    expect(hit?.msg).toMatch(/UPS/);
    expect(hit?.msg).toMatch(/Purolator/);
    // Names the provider and the variable in force, because with two
    // allow-lists "Purolator was excluded" no longer says which one did it.
    expect(hit?.msg).toMatch(/shippo/);
    expect(hit?.msg).toMatch(/SHIP_CARRIERS/);
  });

  it('does not report when the carriers simply quoted nothing', async () => {
    // No rates at all is a different failure with its own reporting; this one
    // must not add noise on top of it.
    const { reports } = await quote('Canada Post', []);
    expect(reports.find(r => r.scope === 'shipping.carriers')).toBeUndefined();
  });
});

// ── PO box destinations ─────────────────────────────────────────────────────
// 🔴 Canada Post is the only carrier this store sells that delivers to a PO
// box. Offering Purolator or UPS sells a parcel that will not arrive, and the
// customer finds out days later. Found in the live `error_log` as
// `shipping.clickship.norates`, 68 occurrences, one Sechelt PO box.

describe('PO box destinations', () => {
  async function quote(street: string, rates: unknown[], opts: { allow?: string; unit?: string } = {}) {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
    process.env.SHIP_FROM_CITY = 'Victoria';
    process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
    if (opts.allow !== undefined) process.env.SHIP_CARRIERS = opts.allow;
    const reports: { scope: string; msg: string }[] = [];
    vi.doMock('./report', () => ({
      reportError: (scope: string, msg: unknown) => { reports.push({ scope, msg: String(msg) }); },
    }));
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 201, json: async () => ({ rates, messages: [] }),
    }));
    const { getRates, shipFrom, defaultParcel } = await import('./shipping');
    const out = await getRates({
      from: shipFrom(),
      to: {
        name: 'C', street1: street, street2: opts.unit,
        city: 'Sechelt', province: 'BC', postal: 'V0N 0B7', country: 'CA',
      },
      parcel: defaultParcel(2),
    });
    vi.doUnmock('./report');
    delete process.env.SHIP_CARRIERS;
    return { out, reports };
  }

  const BOTH = [
    { object_id: 'r1', provider: 'UPS', currency: 'CAD', amount: '15.35', servicelevel: { name: 'Standard' } },
    { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } },
  ];

  it('leaves an ordinary street address alone', async () => {
    // The control. Without this, a rule that dropped every carrier everywhere
    // would pass every other case here.
    const { out } = await quote('1 A St', BOTH);
    expect(out.map(r => r.carrier).sort()).toEqual(['Canada Post', 'UPS']);
  });

  it('🔴 offers ONLY Canada Post to the PO box from the error log', async () => {
    const { out } = await quote('PO BOX 99900 YS 124 995', BOTH);
    expect(out.map(r => r.carrier)).toEqual(['Canada Post']);
  });

  it('🔴 holds with NO allow-list set, which is the case an intersection breaks', async () => {
    // An empty allow-list means "allow everything", so intersecting it with
    // PO_BOX_CARRIERS yields empty — which reads as allow-everything again.
    // This is the exact configuration where that mistake lets UPS through, and
    // `SHIP_CARRIERS` is genuinely unset on a fresh deployment.
    const { out } = await quote('PO Box 45', BOTH, { allow: '' });
    expect(out.map(r => r.carrier)).toEqual(['Canada Post']);
  });

  it('⚠️ catches a PO box typed into the UNIT field', async () => {
    // `unit` reaches both carriers as address line 2, so a box named only
    // there is still a box the parcel gets labelled for.
    const { out } = await quote('123 Main St', BOTH, { unit: 'PO Box 45' });
    expect(out.map(r => r.carrier)).toEqual(['Canada Post']);
  });

  it('🔴 reports when nothing that serves a PO box quoted', async () => {
    // Canada Post is the only carrier left, so there is no second chance
    // behind it — the customer drops to the flat rate and no screen says why.
    const { out, reports } = await quote('PO Box 45', [BOTH[0]]);
    expect(out).toEqual([]);
    const hit = reports.find(r => r.scope === 'shipping.pobox');
    expect(hit?.msg).toMatch(/PO box/i);
    expect(hit?.msg).toMatch(/Canada Post/);
    // ⚠️ And NOT as an allow-list misconfiguration — that row would send
    // someone to edit SHIP_CARRIERS over an address the postal system
    // constrains, and nothing there is wrong.
    expect(reports.find(r => r.scope === 'shipping.carriers')).toBeUndefined();
  });

  it('🔴 reports when there was NOBODY to ask', async () => {
    // An allow-list naming only carriers that cannot serve a PO box skips
    // every provider — so no request is made, no provider writes a row of its
    // own, and the customer silently gets the flat rate. This was genuinely
    // silent until the test caught it: the first version gated the report on
    // `allowKept.length > 0`, i.e. on rates having come back, which is exactly
    // what this case does not produce.
    const { out, reports } = await quote('PO Box 45', BOTH, { allow: 'Purolator' });
    expect(out).toEqual([]);
    const hit = reports.find(r => r.scope === 'shipping.pobox');
    expect(hit).toBeDefined();
    // ⚠️ And NOT as an allow-list exclusion: nothing was excluded, because
    // nothing was quoted. `shipping.carriers` would send someone looking for a
    // rejected rate that does not exist.
    expect(reports.find(r => r.scope === 'shipping.carriers')).toBeUndefined();
  });

  it('⚠️ does not ask a provider whose carriers cannot serve a PO box', async () => {
    // The latency half: Freightcom rejects a PO box before querying anyone, so
    // asking spends ~12s for nothing and writes the log row this was found in.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.CLICKSHIP_API_KEY = 'cs_live_x';
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_1';
    process.env.SHIPPO_CARRIERS = 'Canada Post';
    process.env.CLICKSHIP_CARRIERS = 'Purolator,UPS';
    process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
    process.env.SHIP_FROM_CITY = 'Victoria';
    process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true, status: 201, text: async () => '{}',
      json: async () => ({ rates: [BOTH[1]], messages: [] }),
    });
    vi.resetModules();
    vi.stubGlobal('fetch', fetchMock);
    const { getRates, shipFrom, defaultParcel } = await import('./shipping');
    await getRates({
      from: shipFrom(),
      to: { name: 'C', street1: 'PO Box 45', city: 'Sechelt', province: 'BC', postal: 'V0N 0B7', country: 'CA' },
      parcel: defaultParcel(2),
    });
    const urls = fetchMock.mock.calls.map(c => String(c[0]));
    expect(urls.some(u => u.includes('goshippo'))).toBe(true);
    expect(urls.some(u => u.includes('freightcom'))).toBe(false);
  });
});

describe('test-token guards', () => {
  // Shippo's test mode is not a sandbox that fails loudly. It returns carriers
  // and rates that look real, and buys transactions carrying a real-shaped
  // tracking number for postage that was never purchased. Nothing downstream can
  // tell the difference, which is why these are refused at the source.

  it('classifies the token kind', () => {
    process.env.SHIPPO_API_KEY = 'shippo_test_abc123';
    expect(shippoKeyKind()).toBe('test');
    process.env.SHIPPO_API_KEY = 'shippo_live_abc123';
    expect(shippoKeyKind()).toBe('live');
    delete process.env.SHIPPO_API_KEY;
    expect(shippoKeyKind()).toBe('none');
  });

  it('is case-insensitive about the test prefix', () => {
    // The value is pasted by hand into a Vercel field.
    process.env.SHIPPO_API_KEY = 'SHIPPO_TEST_ABC';
    expect(shippoKeyKind()).toBe('test');
  });

  it('does not mistake a live token containing "test" for a test token', () => {
    // A live key whose random part happens to contain the word must not be
    // downgraded — that would silently disable real rates and refuse real
    // labels. (The `^` anchor in the implementation is belt-and-braces beyond
    // this: no realistic token carries `shippo_test` anywhere but the start.)
    process.env.SHIPPO_API_KEY = 'shippo_live_testing123';
    expect(shippoKeyKind()).toBe('live');
  });

  it('refuses to buy a label on a test token', async () => {
    // The failure this prevents: a SUCCESS transaction with a plausible tracking
    // number, the order marked fulfilled, and the customer emailed a tracking
    // link for a parcel that will never move.
    process.env.SHIPPO_API_KEY = 'shippo_test_abc';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(buyLabel('shippo', 'rate_123', 'Canada Post')).rejects.toThrow(/test token/i);
    // And it must not reach Shippo at all — a refusal that still spends the call
    // would leave a test transaction sitting in the account.
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('still buys a label on a live token', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_abc';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(200, {
      status: 'SUCCESS', tracking_number: '1234', label_url: 'https://x/l.pdf',
      object_id: 'txn_1', tracking_url_provider: 'https://track/1234',
    })));
    const r = await buyLabel('shippo', 'rate_123', 'Canada Post');
    expect(r.tracking).toBe('1234');
    // The carrier NAME, not the tracking URL — trackingUrl() switches on it.
    expect(r.carrier).toBe('Canada Post');
    expect(r.txn).toBe('txn_1');
  });

  it('🔴 asks Shippo for a 4x6 label, not a full page', async () => {
    // Reported on the first real order (2026-09-12): "when I go to download the
    // PDF to print it the scale is wrong". Plain `PDF` is an 8.5x11 sheet with
    // the label printed on part of it, so a 4x6 thermal printer scales the whole
    // page and the label lands small and off-centre.
    //
    // ⚠️ Worth a test despite being one string, because NOTHING else can catch
    // it: the label is valid either way, the carrier scans it either way, no
    // error is raised anywhere, and the only symptom is at a printer nobody in
    // CI has. It is exactly the kind of value a later reader "simplifies".
    process.env.SHIPPO_API_KEY = 'shippo_live_abc';
    const fetchMock = vi.fn().mockResolvedValue(reply(200, {
      status: 'SUCCESS', tracking_number: '1234', label_url: 'https://x/l.pdf', object_id: 'txn_1',
    }));
    vi.stubGlobal('fetch', fetchMock);
    await buyLabel('shippo', 'rate_123', 'Canada Post');
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.label_file_type).toBe('PDF_4x6');
  });

  it('🔴 ClickShip takes the a6 PDF, which IS the 4x6 label', () => {
    // 🔑 THE REAL RESPONSE, off the live account (ORD-MU07HS0L, 2026-09-13).
    // The account had been offering a 4x6 page the whole time; we were taking
    // the first PDF in the list, which is letter. So the fix was never a request
    // field — the belief that Freightcom had to be ASKED for a size, and that
    // guessing the field name costs a deploy per attempt, is what kept this
    // open for a day.
    const offered: ClickshipLabel[] = [
      { format: 'pdf', size: 'letter', url: 'https://x/letter-1.pdf' },
      { format: 'zpl', size: 'a6', url: 'https://x/label.zpl' },
      { format: 'pdf', size: 'letter', url: 'https://x/letter-2.pdf' },
      { format: 'pdf', size: 'a6', url: 'https://x/a6-padded.pdf', padded: true },
      { format: 'pdf', size: 'a6', url: 'https://x/a6.pdf', padded: false },
    ];
    const got = pickClickshipLabel(offered);
    expect(got?.size).toBe('a6');
    expect(got?.format).toBe('pdf');
    // The OLD rule was `labels.find(l => l.format === 'pdf')`, which is this:
    expect(got?.url).not.toBe('https://x/letter-1.pdf');
  });

  it('⚠️ never picks ZPL, even though the a6 ZPL comes first', () => {
    // ZPL is raw printer language. It is correct for a thermal printer fed
    // directly and an unreadable text file to the browser print path in
    // labelPrint.ts, which renders a PDF in an iframe — so an a6-first rule
    // that ignored `format` would hand the admin a label nobody can open,
    // which is worse than one that prints small.
    const got = pickClickshipLabel([
      { format: 'zpl', size: 'a6', url: 'z' },
      { format: 'pdf', size: 'a6', url: 'p' },
    ]);
    expect(got?.format).toBe('pdf');
  });

  it('prefers the unpadded a6 when both are offered', () => {
    // A tie-break on inference, not evidence: padding is added whitespace, and
    // a printer scaling to fit would shrink the label by whatever was added.
    expect(pickClickshipLabel([
      { format: 'pdf', size: 'a6', url: 'padded', padded: true },
      { format: 'pdf', size: 'a6', url: 'plain', padded: false },
    ])?.url).toBe('plain');
    // But a padded a6 still beats a letter page, and an a6 with no `padded` key
    // at all is perfectly usable — absence must not disqualify it.
    expect(pickClickshipLabel([
      { format: 'pdf', size: 'letter', url: 'big' },
      { format: 'pdf', size: 'a6', url: 'padded', padded: true },
    ])?.url).toBe('padded');
    expect(pickClickshipLabel([
      { format: 'pdf', size: 'a6', url: 'plain' },
    ])?.url).toBe('plain');
  });

  it('🔴 falls back the whole way down rather than returning nothing', () => {
    // A provider that stops offering a6 must leave the admin with a label that
    // prints badly, never with no label at all — clickshipBuy only returns once
    // it has a tracking number or a label URL, so an over-strict filter here
    // turns a bought label into a thrown purchase.
    expect(pickClickshipLabel([{ format: 'pdf', size: 'letter', url: 'big' }])?.url).toBe('big');
    expect(pickClickshipLabel([{ format: 'zpl', size: 'a6', url: 'z' }])?.url).toBe('z');
    expect(pickClickshipLabel([{ url: 'mystery' }])?.url).toBe('mystery');
    expect(pickClickshipLabel([])).toBeUndefined();
  });

  it('matches 4x6 spelled as a carrier might spell it', () => {
    // `a6` is what this account returns. The others cost nothing to accept and
    // remove a silent regression if the wording ever changes.
    for (const size of ['a6', 'A6', '4x6', '4X6', ' a6 ', '4 x 6']) {
      expect(pickClickshipLabel([
        { format: 'pdf', size: 'letter', url: 'big' },
        { format: 'pdf', size, url: 'small' },
      ])?.url, size).toBe('small');
    }
    // And a size that merely CONTAINS the token is not a 4x6 page.
    expect(pickClickshipLabel([
      { format: 'pdf', size: 'letter', url: 'big' },
      { format: 'pdf', size: '14x6', url: 'nope' },
    ])?.url).toBe('big');
  });

  it('🔴 records the label shape ONLY when it is not the a6 PDF', () => {
    // The instrumentation is what answered this question and it stays — but it
    // fires on the EXCEPTION now, not on every purchase.
    //
    // 🔴 Rewritten in the same change that made the old assertions false, per
    // the standing rule: a test asserting removed behaviour goes red and then
    // goes unread. What it asserted was `alert: false` and an unconditional
    // call, which by 2026-09-17 was 125 rows at the top of a screen headed
    // "Failures the store recovered from silently" — describing a success.
    //
    // 🔑 The property being pinned has not moved: a label that is not the 4x6
    // a6 PDF prints at the wrong scale and nothing else says so. What changed
    // is that the row now appears when that is TRUE.
    const src = readFileSync(join(process.cwd(), 'src/lib/shipping.ts'), 'utf8');
    // ⚠️ Comments stripped before every assertion below, presence and absence
    // alike. This repo has tripped its own guards on its own prose five times;
    // the note above this very call explains why `alert: false` was dropped,
    // and an unstripped absence check would read that sentence as the bug.
    const buy = src.slice(src.indexOf('async function clickshipBuy'))
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    // Still no fabricated size field on the way OUT — the response is where the
    // size comes from, so inventing a request field remains the wrong move.
    expect(buy).not.toMatch(/label_(size|format|file_type|type)\s*:/);
    expect(buy).toMatch(/shipping\.clickship\.labelshape/);
    expect(buy).toMatch(/firstKeys: Object\.keys\(labels\[0\] \|\| \{\}\)/);
    // The chosen entry must record size and padding, not just the format —
    // `chosen: 'pdf'` is what could not tell letter from a6.
    expect(buy).toMatch(/chosen: label \? \{ format: label\.format, size: label\.size, padded: label\.padded \}/);
    // 🔴 Gated on the shape, and gated on BOTH halves of it. `size === 'a6'`
    // alone would pass the a6 ZPL, which is a text file the print path cannot
    // open; `format === 'pdf'` alone is the letter-size sheet that started all
    // of this.
    expect(buy).toMatch(/const wantedShape = label\?\.format === 'pdf' && label\?\.size === 'a6'/);
    expect(buy).toMatch(/if \(!wantedShape\) \{[\s\S]{0,400}?shipping\.clickship\.labelshape/);
    // 🔴 And it must NOT be silenced. The old row could not alert because it
    // fired on every success; this one only fires when every label from now on
    // prints wrong, which is worth a mail.
    expect(buy).not.toMatch(/labelshape'[\s\S]{0,600}?alert: false/);
    // And the pick goes through the shared function, not a re-inlined find().
    expect(buy).toMatch(/const label = pickClickshipLabel\(labels\)/);
    expect(buy).not.toMatch(/labels\.find\(l => l\.format === 'pdf'\)/);
  });

  it('discards simulated rates rather than charging them', async () => {
    // A customer charged a made-up shipping figure is worse off than one charged
    // the flat rate, which they at least get told about.
    process.env.SHIPPO_API_KEY = 'shippo_test_abc';
    goodOrigin();
    stubShippo(200, { rates: [{ object_id: 'r1', provider: 'Canada Post', servicelevel: { name: 'Xpresspost' }, amount: '18.40', currency: 'CAD' }] });
    const rates = await getRates({
      from: shipFrom(),
      to: { name: 'T', street1: '1 Main St', city: 'Vancouver', province: 'BC', postal: 'V6E 3P3', country: 'CA' },
      parcel: defaultParcel(1),
    });
    expect(rates).toEqual([]);
  });

  it('does not let the diagnostic claim rates work while checkout discards them', async () => {
    // The disagreement the diagnostic exists to prevent: "3 rates, all good"
    // on screen while every customer silently gets the flat rate.
    process.env.SHIPPO_API_KEY = 'shippo_test_abc';
    process.env.STORE_CURRENCY = 'CAD';
    goodOrigin();
    stubShippo(200, { rates: [{ object_id: 'r1', provider: 'Canada Post', servicelevel: { name: 'Xpresspost' }, amount: '18.40', currency: 'CAD' }] });
    const d = await diagnoseShipping();
    expect(d.keyKind).toBe('test');
    expect(d.test.rateCount).toBe(1);
    expect(d.test.error).toMatch(/TEST token/);
    expect(d.test.error).toMatch(/simulated/i);
  });
});

describe('SHIP_CARRIERS with two carriers (Canada Post + Purolator)', () => {
  // The store ships with both, so the allowlist has to carry two entries and
  // both must survive. A single-carrier value here would silently hide the other
  // and every Purolator-bound order would fall back to the flat rate.
  async function quote(allow: string | undefined, rates: unknown[]) {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.SHIP_FROM_STREET = '3206 Arrowsmith Rd';
    process.env.SHIP_FROM_CITY = 'Victoria';
    process.env.SHIP_FROM_POSTAL = 'V9T 5V3';
    if (allow === undefined) delete process.env.SHIP_CARRIERS;
    else process.env.SHIP_CARRIERS = allow;
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 201, json: async () => ({ rates, messages: [] }),
    }));
    const { getRates, shipFrom, defaultParcel } = await import('./shipping');
    const out = await getRates({
      from: shipFrom(),
      to: { name: 'C', street1: '1 A St', city: 'Niagara Falls', province: 'ON', postal: 'L2H 2M9', country: 'CA' },
      parcel: defaultParcel(2),
    });
    delete process.env.SHIP_CARRIERS;
    return out;
  }

  const THREE = [
    { object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } },
    { object_id: 'r2', provider: 'Purolator',   currency: 'CAD', amount: '22.40', servicelevel: { name: 'Express' } },
    { object_id: 'r3', provider: 'UPS',         currency: 'CAD', amount: '15.35', servicelevel: { name: 'Standard' } },
  ];

  it('keeps both allowed carriers and drops the one not on the list', async () => {
    // UPS is excluded deliberately: it quoted happily and then refused to sell a
    // label, which is the whole reason this is a manual switch.
    const out = await quote('Canada Post,Purolator', THREE);
    expect(out.map(r => r.carrier).sort()).toEqual(['Canada Post', 'Purolator']);
  });

  it('tolerates the spacing a person actually types', async () => {
    for (const value of ['Canada Post, Purolator', ' canada post ,purolator ',
                         'CANADA POST,PUROLATOR', 'canada-post,purolator']) {
      const out = await quote(value, THREE);
      expect(out.map(r => r.carrier).sort(), value).toEqual(['Canada Post', 'Purolator']);
    }
  });

  it('does not let one carrier crowd the other out of the picker', async () => {
    // Cheapest-wins across the whole list would leave a single carrier, and
    // carrier identity matters independently of price — Canada Post reaches PO
    // boxes, Purolator is faster to business addresses.
    const out = await quote('Canada Post,Purolator', [
      { object_id: 'a', provider: 'Purolator',   currency: 'CAD', amount: '9.99',  servicelevel: { name: 'Express' } },
      { object_id: 'b', provider: 'Purolator',   currency: 'CAD', amount: '12.99', servicelevel: { name: 'Express 9AM' } },
      { object_id: 'c', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Xpresspost' } },
    ]);
    expect([...new Set(out.map(r => r.carrier))].sort()).toEqual(['Canada Post', 'Purolator']);
  });
});

// ── ClickShip: expected_ship_date must match what the storefront promises ─────
//
// Freightcom REQUIRES expected_ship_date on /rate and /shipment, and it decides
// which services are offered and what transit times come back. The dispatch rule
// (today if a weekday before the 2pm PT cutoff, else the next weekday) already
// exists in ShippingCountdown's computeCutoff(), which is a 'use client' module
// that shipping.ts must not import — so the arithmetic is repeated there. These
// pin the two together, because a silent disagreement means quoting a pickup day
// the warehouse never promised.
describe('clickshipShipDate agrees with the storefront countdown', () => {
  const { timeZone } = SITE.shipping;
  /** The y/m/d of an instant, in the shipping timezone. */
  const dayOf = (ms: number) => {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
      .formatToParts(new Date(ms));
    const g = (t: string) => Number(f.find(x => x.type === t)?.value);
    return { year: g('year'), month: g('month'), day: g('day') };
  };

  const cases: [string, string][] = [
    ['weekday, before cutoff',        '2026-08-18T18:00:00Z'], // Tue 11:00 PT
    ['weekday, one minute before',    '2026-08-18T20:59:00Z'], // Tue 13:59 PT
    ['weekday, just after cutoff',    '2026-08-18T21:01:00Z'], // Tue 14:01 PT
    ['Friday after cutoff',           '2026-08-21T23:00:00Z'], // Fri 16:00 PT
    ['Saturday',                      '2026-08-22T19:00:00Z'],
    ['Sunday',                        '2026-08-23T19:00:00Z'],
    ['Monday before cutoff',          '2026-08-24T16:00:00Z'],
    // 🔴 The cases this function got WRONG until 2026-10-14, and the reason the
    // ones above all passed while it was broken: August 2026 carries no
    // statutory holiday, so every fixture here agreed with the countdown by
    // accident. A rule about closed days needs a closed day in the fixtures.
    ['Friday before Thanksgiving, after cutoff', '2026-10-09T23:00:00Z'], // → Tue 13th, not Mon 12th
    ['Thanksgiving itself, before cutoff',       '2026-10-12T18:00:00Z'], // closed, though a weekday before 2pm
    ['Christmas Eve after cutoff',               '2026-12-24T23:00:00Z'], // Fri 25 + weekend + Mon 28 observed → Tue 29
  ];

  afterEach(() => vi.useRealTimers());

  for (const [label, iso] of cases) {
    it(label, async () => {
      const now = new Date(iso).getTime();
      vi.useFakeTimers();
      vi.setSystemTime(now);
      // Imported lazily: it is a client component, and pulling it in at module
      // scope would load it for every test in this file.
      const { computeCutoff } = await import('../components/ShippingCountdown');
      const expected = dayOf(computeCutoff().target);
      expect(clickshipShipDate(now)).toEqual(expected);
    });
  }

  // ⚠️ REWRITTEN in the change that made it insufficient, per the standing rule
  // — it read `never returns a weekend`, swept 21 days of August 2026 and so
  // could never have failed on a holiday. The property it existed for (the date
  // handed to a carrier is a day parcels actually move) is unchanged; "weekend"
  // was simply the wrong spelling of "closed".
  it('never returns a closed day', () => {
    const start = new Date('2026-09-01T19:00:00Z').getTime();
    // 140 days covers Labour Day, Truth and Reconciliation, Thanksgiving,
    // Remembrance Day and the whole Christmas/Boxing Day cluster — i.e. every
    // shape in NO_SHIP_DATES, including an observed day adjacent to a weekend.
    for (let i = 0; i < 140; i++) {
      // Both sides of the cutoff: "ships today" and "ships next" are different
      // branches and only one of them was ever weekend-aware.
      for (const offset of [-3 * 3_600_000, +3 * 3_600_000]) {
        const d = clickshipShipDate(start + i * 86_400_000 + offset);
        expect(isShippingDay(d.year, d.month, d.day),
          `${d.year}-${d.month}-${d.day} is closed (${holidayOn(d.year, d.month, d.day) ?? 'weekend'})`)
          .toBe(true);
      }
    }
  });

  // 🔴 The two look-ahead loops must span the same number of days, and today's
  // holiday list CANNOT show it: the longest closed run in NO_SHIP_DATES is
  // four days, so 7 and 9 behave identically and every assertion above passes
  // either way (mutation-checked — reverting 9 to 7 survives all eleven). The
  // bound only starts to matter when a list with a longer closure is added, by
  // which point the divergence is silent and the fallback returns a CLOSED day.
  //
  // 🔑 Which is precisely this bug's own shape: one rule, two implementations,
  // drifting apart with nothing comparing them. So they are compared.
  it('looks ahead as far as the storefront countdown does', () => {
    const bound = (src: string, after: string) => {
      const body = noComments(src.slice(src.indexOf(after)));
      const m = body.match(/for \(let i = 1; i <= (\d+); i\+\+\)/);
      expect(m, `no look-ahead loop found after ${after}`).toBeTruthy();
      return Number(m![1]);
    };
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const ui = readFileSync(new URL('../components/ShippingCountdown.tsx', import.meta.url), 'utf8');
    expect(bound(lib, 'export function clickshipShipDate'))
      .toBe(bound(ui, 'export function computeCutoff'));
  });
});

// ── ClickShip / Freightcom ───────────────────────────────────────────────────
//
// None of this can be exercised against the real API from here — the sandbox has
// no egress to it and the only credentials are for their test environment — so
// these tests pin the request and response handling to the published spec
// (Freightcom Customer API v2.10.0) instead. That is the whole reason they exist:
// every one of them covers a shape that was wrong in the pre-spec code, and would
// have produced either a 400 on every quote or, once, a four-figure shipping
// charge.

const CS_BASE = 'https://cs.example.test';

/** A destination that looks like a real order. */
const CS_TO = {
  name: 'Philip J Fry', street1: '200 University Ave W', city: 'Waterloo',
  province: 'ON', postal: 'N2L 3G1', country: 'CA', phone: '(250) 555-0134',
} as const;

/**
 * Route ClickShip's calls by URL + method. Freightcom is asynchronous on both
 * rating and booking, so a stub that answers every call the same way can't
 * distinguish "submitted" from "polled".
 */
function stubClickship(handlers: {
  rateSubmit?: { status: number; body: unknown };
  ratePoll?: { status: number; body: unknown };
  /**
   * Rate polls answered IN ORDER, so an incremental rating run can be tested —
   * Freightcom returns rates as each carrier reports. The last entry repeats
   * once the sequence is spent, which is what a request that never completes
   * looks like. Takes precedence over `ratePoll`.
   */
  ratePollSeq?: { status: number; body: unknown }[];
  shipSubmit?: { status: number; body: unknown };
  /** Answered in order, so a 202-then-200 sequence can be tested. */
  shipPoll?: { status: number; body: unknown }[];
  cancel?: { status: number; body?: unknown };
  /** GET /finance/payment-methods — the diagnostic now verifies the id here. */
  methods?: { status: number; body: unknown };
}) {
  let pollIndex = 0;
  let ratePollIndex = 0;
  const fetchMock = vi.fn().mockImplementation((url: string, init?: { method?: string }) => {
    const u = String(url);
    const method = (init?.method || 'GET').toUpperCase();
    const pick = (r?: { status: number; body?: unknown }) =>
      Promise.resolve(reply(r?.status ?? 200, r?.body ?? {}));

    // Not a ClickShip call — reportError() writes through Supabase, which uses
    // the same global fetch. Answered blandly rather than thrown at, so a
    // recorded error doesn't look like a test failure. csCalls() filters these
    // out of any assertion about what ClickShip was sent.
    if (!u.startsWith(CS_BASE)) return pick({ status: 500, body: {} });

    if (u.includes('/finance/payment-methods')) return pick(handlers.methods ?? { status: 200, body: { 'payment-methods': [] } });
    if (u.endsWith('/rate') && method === 'POST') return pick(handlers.rateSubmit);
    if (u.includes('/rate/')) {
      const seq = handlers.ratePollSeq;
      if (!seq?.length) return pick(handlers.ratePoll);
      return pick(seq[Math.min(ratePollIndex++, seq.length - 1)]);
    }
    if (u.endsWith('/shipment') && method === 'POST') return pick(handlers.shipSubmit);
    if (u.includes('/shipment/') && method === 'DELETE') return pick(handlers.cancel);
    if (u.includes('/shipment/')) {
      const seq = handlers.shipPoll || [];
      return pick(seq[Math.min(pollIndex++, seq.length - 1)]);
    }
    throw new Error(`unstubbed ClickShip call: ${method} ${u}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** Only the calls that went to ClickShip. */
function csCalls(fetchMock: ReturnType<typeof vi.fn>) {
  return fetchMock.mock.calls.filter(c => String(c[0]).startsWith(CS_BASE));
}

/**
 * ClickShip on, Shippo off, complete origin — the configuration under test.
 *
 * The payment method id is part of "on" and not an extra: quoting requires it,
 * because it is only read at buy time and the key alone would let a customer pay
 * for a rate whose label can't then be purchased. See providersEnabled().
 */
function clickshipOn() {
  process.env.CLICKSHIP_API_KEY = 'cs_test_key';
  process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
  process.env.CLICKSHIP_API_BASE = CS_BASE;
  goodOrigin();
  delete process.env.SHIPPO_API_KEY;
}

/**
 * Both ClickShip paths sleep between polls, so the promise has to be driven
 * rather than awaited — with real timers each of these tests would cost seconds.
 */
async function withFakeClock<T>(run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers();
  try {
    // The rejection is captured rather than left on the promise: awaiting the
    // clock first would let a rejection sit unhandled in between, which vitest
    // reports as an unhandled error even when the test then asserts on it.
    let out: { ok: T } | { err: unknown } | undefined;
    const p = run().then(ok => { out = { ok }; }, err => { out = { err }; });
    // Long enough to exhaust either poll loop (rate: 8 × 1.5s, buy: 12 × 1.5s).
    await vi.advanceTimersByTimeAsync(40_000);
    await p;
    if (out && 'err' in out) throw out.err;
    return (out as { ok: T }).ok;
  } finally {
    vi.useRealTimers();
  }
}

/**
 * The rate loop's poll schedule, read out of the source by name.
 *
 * Read rather than imported because it is module-private — and read by NAME
 * rather than by shape, which is the lesson this file has already paid for
 * twice: a regex that finds the right loop by position finds a different one
 * the moment anything above it moves.
 */
function pollSchedule(): number[] {
  const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
  const body = /const CLICKSHIP_POLL_MS = \[([^\]]+)\]/.exec(lib)?.[1] || '';
  const ms = [...body.matchAll(/\d+/g)].map(m => Number(m[0]));
  expect(ms.length).toBeGreaterThan(0);
  return ms;
}

const CS_SHIPMENT = () => ({ from: shipFrom(), to: { ...CS_TO }, parcel: defaultParcel(2) });

/** One complete rate, in the spec's shapes: Money in cents, as a string. */
const CS_RATE = {
  carrier_name: 'Canada Post',
  service_name: 'Xpresspost',
  service_id: 'svc_xpresspost',
  total: { currency: 'CAD', value: '1885' },
  transit_time_days: 4,
};

async function csQuote(rates: unknown[] = [CS_RATE]) {
  clickshipOn();
  const fetchMock = stubClickship({
    rateSubmit: { status: 202, body: { request_id: 'req_1' } },
    ratePoll: { status: 200, body: { status: { done: true }, rates } },
  });
  const out = await withFakeClock(() => getRates(CS_SHIPMENT()));
  return { out, fetchMock };
}

/** The `details` block actually sent to an endpoint. */
function detailsSentTo(fetchMock: ReturnType<typeof vi.fn>, path: '/rate' | '/shipment') {
  const call = fetchMock.mock.calls.find(c =>
    String(c[0]).endsWith(path) && (c[1]?.method || '').toUpperCase() === 'POST');
  return JSON.parse(call![1].body).details;
}

describe('ClickShip rate request shape', () => {
  it('sends the three destination fields whose absence rejects every request', async () => {
    // Freightcom's Destination = Establishment + ready_at + ready_until +
    // signature_requirement, all three required. The pre-spec code sent an
    // Establishment for both ends, so ClickShip would have 400'd every quote and
    // looked exactly like a provider that was switched off.
    const { fetchMock } = await csQuote();
    const dest = detailsSentTo(fetchMock, '/rate').destination;
    expect(dest.ready_at).toEqual({ hour: 9, minute: 0 });
    expect(dest.ready_until).toEqual({ hour: 17, minute: 0 });
    expect(dest.signature_requirement).toBe('not-required');
  });

  it('🔴 does NOT declare the destination residential by default', async () => {
    // ⚠️ Rewritten 2026-09-17 in the same change that made it false. It used to
    // assert `true`, on the reasoning that the surcharge is billed either way so
    // it may as well sit inside the customer's price. That reasoning is sound in
    // isolation and wrong in context: Shippo is NEVER asked this question, so
    // Purolator and UPS carried a surcharge Canada Post did not, and
    // `bestRateChoices()` ranked all three on price anyway. The owner's own
    // ClickShip quote came to $33.92 against $37.67 charged — a $3.75 gap, the
    // size of a Purolator residential surcharge.
    const { fetchMock } = await csQuote();
    expect(detailsSentTo(fetchMock, '/rate').destination.residential).toBe(false);
  });

  it('declares it when SHIP_RESIDENTIAL says so', async () => {
    // The owner can put the charge back inside the customer's price with one
    // variable. 🔑 If that happens, Shippo needs the same field in the same
    // edit — the defect was one provider bearing it alone, not the surcharge.
    process.env.SHIP_RESIDENTIAL = 'true';
    try {
      const { fetchMock } = await csQuote();
      expect(detailsSentTo(fetchMock, '/rate').destination.residential).toBe(true);
    } finally {
      delete process.env.SHIP_RESIDENTIAL;
    }
  });

  it('takes a signature requirement from SHIP_SIGNATURE, and only a valid one', async () => {
    process.env.SHIP_SIGNATURE = 'adult-required';
    const a = await csQuote();
    expect(detailsSentTo(a.fetchMock, '/rate').destination.signature_requirement).toBe('adult-required');

    // Anything unrecognised must not reach the carrier as-is: an invalid enum is
    // a 400, i.e. the flat rate for everyone because of one typo.
    process.env.SHIP_SIGNATURE = 'yes please';
    const b = await csQuote();
    expect(detailsSentTo(b.fetchMock, '/rate').destination.signature_requirement).toBe('not-required');
  });

  it('strips the phone number to digits', async () => {
    // "Phone number without any special characters", per the spec — and checkout
    // collects free text, where "(250) 555-0134" is what people actually type.
    const { fetchMock } = await csQuote();
    expect(detailsSentTo(fetchMock, '/rate').destination.phone_number).toEqual({ number: '2505550134' });
  });

  it('sends no reference code when quoting', async () => {
    // There is no order yet at checkout, and inventing one would put a
    // meaningless code on the shipment record.
    const { fetchMock } = await csQuote();
    expect(detailsSentTo(fetchMock, '/rate').reference_codes).toBeUndefined();
  });

  it('does not call ClickShip at all with an incomplete origin', async () => {
    process.env.CLICKSHIP_API_KEY = 'cs_test_key';
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
    process.env.CLICKSHIP_API_BASE = CS_BASE;
    delete process.env.SHIPPO_API_KEY;
    const fetchMock = stubClickship({});
    const out = await withFakeClock(() => getRates(CS_SHIPMENT()));
    expect(out).toEqual([]);
    expect(csCalls(fetchMock)).toEqual([]);
  });
});

describe('ClickShip rate parsing', () => {
  it('reads Freightcom money as cents', async () => {
    // The one that mattered. `total.value` is "1885" meaning $18.85, and the
    // pre-spec code did Number(value) — so an $18.85 quote reached checkout as a
    // shipping charge of $1,885.00, on a real storefront, with nothing to catch
    // it. Every other field error produced an HTTP 400; this one produced a sale.
    const { out } = await csQuote();
    expect(out).toHaveLength(1);
    expect(out[0].amount).toBe(18.85);
    expect(out[0].currency).toBe('CAD');
    expect(out[0].carrier).toBe('Canada Post');
    expect(out[0].service).toBe('Xpresspost');
  });

  it('drops rates quoted in another currency instead of charging them as CAD', async () => {
    // A ClickShip account set up in USD quotes a smaller number. Charged as
    // dollars-Canadian it undercharges on every order — same failure the Shippo
    // path is already guarded against.
    const { out } = await csQuote([{ ...CS_RATE, total: { currency: 'USD', value: '1885' } }]);
    expect(out).toEqual([]);
  });

  it('drops a rate with no service_id rather than offering an unbuyable option', async () => {
    // service_id is what /shipment books with, and the rate id is the only place
    // it survives to the buy call. A rate that can be shown, chosen and paid for
    // and then never turned into a label is worse than one fewer option.
    const { out } = await csQuote([{ ...CS_RATE, service_id: undefined }, CS_RATE]);
    expect(out).toHaveLength(1);
  });

  it('ignores transit_time_days when the carrier says it is not available', async () => {
    // The spec says ignore it "regardless of the value provided". It matters
    // because bestRateChoices() deletes an option beaten on price AND speed, so a
    // stale 1-day estimate would wipe out every honest slower service.
    const { out } = await csQuote([{ ...CS_RATE, transit_time_days: 1, transit_time_not_available: true }]);
    expect(out[0].days).toBeNull();
  });

  // ⚠️ REWRITTEN in the change that made it false, per the standing rule. It
  // read `toBe('req_1:svc_xpresspost')`, i.e. it pinned the id's exact SHAPE —
  // and the shape had to grow a `YYYYMMDD|` prefix so the quoted ship date can
  // survive to the buy call. The property it existed for is unchanged: the
  // request id and the service id both reach the booking, and the service id is
  // the TAIL, because `clickshipServiceId` splits on the last colon.
  it('carries service_id into the rate id, so the label can be bought', async () => {
    const { out } = await csQuote();
    expect(out[0].id.endsWith(':svc_xpresspost')).toBe(true);
    expect(out[0].id).toContain('req_1');
  });

  // 🔴 The ship date rides in FRONT of the request id, and that position is the
  // load-bearing part: `clickshipServiceId` reads the last colon, so a prefix
  // is invisible to it and a rate id minted before this existed still books.
  it('stamps the rate id with the ship date it quoted for', async () => {
    const { out } = await csQuote();
    const stamp = out[0].id.slice(0, out[0].id.indexOf('|'));
    expect(stamp).toMatch(/^\d{8}$/);
    const d = clickshipShipDate();
    expect(stamp).toBe(`${d.year}${String(d.month).padStart(2, '0')}${String(d.day).padStart(2, '0')}`);
  });
});

// ── The quoted ship date survives to the booking ─────────────────────────────
//
// 🔴 `expected_ship_date` is the ONLY field in `clickshipDetails()` that is not
// derived from the shipment — it is a clock read, and it moves at the 2pm PT
// cutoff. Quoting and booking are two HTTP requests minutes apart, so a Ship
// modal open across that moment asked Freightcom about one date and booked
// another, and got `fields: ["rate (not found)"]` back on a quote that was
// minutes old and perfect. `clickshipDetails` is shared by /rate and /shipment
// and a test already diffs the two bodies, which is exactly why this was the
// one thing that could still differ.
describe('clickshipQuotedShipDate replays the date the rate was quoted for', () => {
  const stampOf = (ms: number) => {
    const d = clickshipShipDate(ms);
    return `${d.year}${String(d.month).padStart(2, '0')}${String(d.day).padStart(2, '0')}`;
  };
  const idFor = (ms: number) => `${stampOf(ms)}|req_1:svc_x`;

  it('reads back the stamp it was given', () => {
    const now = new Date('2026-10-14T18:00:00Z').getTime(); // Wed 11:00 PT
    expect(clickshipQuotedShipDate(idFor(now), now)).toEqual(clickshipShipDate(now));
  });

  // 🔑 THE CASE THIS EXISTS FOR. Quote at 13:55 PT, buy at 14:05: the cutoff has
  // passed, so computing the date again now answers TOMORROW — and the service
  // id in hand was never rated for tomorrow.
  it('survives the cutoff passing between the quote and the purchase', () => {
    const quotedAt = new Date('2026-10-14T20:55:00Z').getTime(); // Wed 13:55 PT
    const boughtAt = new Date('2026-10-14T21:05:00Z').getTime(); // Wed 14:05 PT
    const id = idFor(quotedAt);
    expect(clickshipShipDate(boughtAt)).not.toEqual(clickshipShipDate(quotedAt));
    expect(clickshipQuotedShipDate(id, boughtAt)).toEqual(clickshipShipDate(quotedAt));
  });

  // ⚠️ A rate id minted before this existed carries no stamp, and must still
  // book — the caller falls back to computing the date, which is what it always
  // did. Silence, not a refusal.
  it('answers null for an un-stamped rate id', () => {
    expect(clickshipQuotedShipDate('req_1:svc_x')).toBeNull();
  });

  // 🔴 It comes back through the client, so it is CHECKED. A tab left open
  // overnight holds yesterday's stamp; replaying it books for a day that has
  // gone, which is strictly worse than recomputing.
  it('refuses a stamp whose day is already over', () => {
    const quotedAt = new Date('2026-10-13T18:00:00Z').getTime();
    const boughtAt = new Date('2026-10-15T18:00:00Z').getTime();
    expect(clickshipQuotedShipDate(idFor(quotedAt), boughtAt)).toBeNull();
  });

  // ⚠️ The floor is the CALENDAR day, not the dispatch day. After the cutoff
  // `clickshipShipDate()` already answers tomorrow, so using it as the floor
  // would refuse today's own quote — i.e. refuse the one case above. This is
  // the mutation that silently switches the whole fix off.
  it('still accepts today after the cutoff has passed', () => {
    const boughtAt = new Date('2026-10-14T21:05:00Z').getTime(); // Wed 14:05 PT
    expect(clickshipQuotedShipDate('20261014|req_1:svc_x', boughtAt))
      .toEqual({ year: 2026, month: 10, day: 14 });
  });

  // ⚠️ `clickshipShipDate()`'s own look-ahead spans at most 9 days, so anything
  // beyond MAX_QUOTED_SHIP_AHEAD was not minted by it.
  it('refuses a stamp implausibly far ahead', () => {
    const now = new Date('2026-10-14T18:00:00Z').getTime();
    expect(clickshipQuotedShipDate('20270401|req_1:svc_x', now)).toBeNull();
  });

  it('refuses a malformed or impossible stamp', () => {
    const now = new Date('2026-10-14T18:00:00Z').getTime();
    for (const bad of ['2026101|r:s', 'abcdefgh|r:s', '20261344|r:s', '20261400|r:s', '|r:s']) {
      expect(clickshipQuotedShipDate(bad, now), bad).toBeNull();
    }
  });

  // 🔴 The prefix must be invisible to the service-id split, or every booking
  // ships the wrong service — which is far worse than the bug being fixed.
  it('leaves the service id as the tail of the rate id', () => {
    const now = new Date('2026-10-14T18:00:00Z').getTime();
    const id = idFor(now);
    expect(id.slice(id.lastIndexOf(':') + 1)).toBe('svc_x');
  });

  it('is wired into the booking body and reported only when it differs', () => {
    // ⚠️ Comment-stripped: `clickshipBuy`'s own prose names every scope and
    // spelling below, so a raw-source read passes against a mutant that deleted
    // the call and left the paragraph explaining it. The `noComments()` rule.
    const src = noComments(readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8'));
    const fn = src.slice(src.indexOf('async function clickshipBuy'));
    const body = fn.slice(0, fn.indexOf('const submit = await fetch'));
    expect(body.length, 'did not find the booking body').toBeGreaterThan(100);
    // The booking is built from the QUOTED date, falling back to today's.
    expect(fn).toMatch(/details: clickshipDetails\(shipment, uniqueId, quoted \?\? today\)/);
    expect(body).toMatch(/clickshipQuotedShipDate\(rateId\)/);
    // 🔑 Reported only on a DIFFERENCE. A row on every successful purchase is
    // what put `shipping.clickship.labelshape` at 125 occurrences on a screen
    // headed "failures the store recovered from silently".
    expect(body).toMatch(/quoted\.day !== today\.day[^]*?shipping\.clickship\.shipdate/);
    expect(body).toMatch(/alert: false/);
  });
});

describe('ClickShip label purchase', () => {
  const BOOKED = {
    status: 200,
    body: {
      shipment: {
        id: 'shp_1', state: 'waiting-for-transit',
        primary_tracking_number: '1234567890',
        tracking_url: 'https://track.example/1234567890',
        transaction_number: 'TXN-9',
        labels: [
          { format: 'zpl', url: 'https://cs.example/l.zpl', size: 'a6' },
          { format: 'pdf', url: 'https://cs.example/l.pdf', size: 'letter' },
        ],
      },
    },
  };

  function buyStub(overrides: Parameters<typeof stubClickship>[0] = {}) {
    clickshipOn();
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
    return stubClickship({
      shipSubmit: { status: 202, body: { id: 'shp_1', previously_created: false } },
      shipPoll: [BOOKED],
      ...overrides,
    });
  }

  const buy = (ref = 'ORD-ABC123') =>
    withFakeClock(() => buyLabel('clickship', 'req_1:svc_xpresspost', 'Canada Post', {
      shipment: CS_SHIPMENT(), reference: ref,
    }));

  it('books the service from the rate, charged to the configured payment method', async () => {
    const fetchMock = buyStub();
    await buy();
    const call = fetchMock.mock.calls.find(c => String(c[0]).endsWith('/shipment'));
    const body = JSON.parse(call![1].body);
    expect(body.service_id).toBe('svc_xpresspost');
    expect(body.payment_method_id).toBe('pm_net_terms');
  });

  it('uses the order number as unique_id, which is what makes a retry safe', async () => {
    // Freightcom returns the shipment already booked for a repeated unique_id
    // instead of creating another, so the order number is what stops a second
    // click from buying a second label. A random id would lose that silently.
    const fetchMock = buyStub();
    await buy();
    const body = JSON.parse(fetchMock.mock.calls.find(c => String(c[0]).endsWith('/shipment'))![1].body);
    expect(body.unique_id).toBe('ORD-ABC123');
    expect(body.details.reference_codes).toEqual(['ORD-ABC123']);
  });

  it('books exactly what it quoted', async () => {
    // Freightcom re-sends the whole shipment when booking, so the two bodies can
    // drift — quoting one parcel and shipping another. The reference code is the
    // only field allowed to differ, and it carries no price.
    clickshipOn();
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
      shipSubmit: { status: 202, body: { id: 'shp_1' } },
      shipPoll: [BOOKED],
    });
    const shipment = CS_SHIPMENT();
    const rates = await withFakeClock(() => getRates(shipment));
    await withFakeClock(() => buyLabel('clickship', rates[0].id, rates[0].carrier, { shipment, reference: 'ORD-1' }));

    const quoted = detailsSentTo(fetchMock, '/rate');
    const booked = { ...detailsSentTo(fetchMock, '/shipment') };
    delete booked.reference_codes;
    expect(booked).toEqual(quoted);
  });

  it('waits through a 202 and returns the PDF label, tracking and shipment id', async () => {
    // GET /shipment/{id} answers 202 with no body while the booking is still in
    // progress; giving up on that would leave paid postage with no tracking.
    const fetchMock = buyStub({ shipPoll: [{ status: 202, body: {} }, BOOKED] });
    const r = await buy();
    void fetchMock;
    expect(r.tracking).toBe('1234567890');
    // The PDF, not the ZPL that came first in the array: PDF prints from any
    // browser, ZPL needs a label printer.
    expect(r.labelUrl).toBe('https://cs.example/l.pdf');
    expect(r.trackingUrl).toBe('https://track.example/1234567890');
    // The shipment id, because cancelling is DELETE /shipment/{id}. Storing
    // transaction_number here would leave the postage unreclaimable.
    expect(r.txn).toBe('shp_1');
  });

  it('keeps the carrier name from the chosen rate', async () => {
    // trackingUrl() switches on the carrier name to build the customer's link,
    // and the shipment response has no carrier field to recover it from.
    buyStub();
    expect((await buy()).carrier).toBe('Canada Post');
  });

  it('refuses, without calling out, when no payment method is configured', async () => {
    const fetchMock = buyStub();
    delete process.env.CLICKSHIP_PAYMENT_METHOD_ID;
    await expect(buy()).rejects.toThrow(/CLICKSHIP_PAYMENT_METHOD_ID/);
    expect(csCalls(fetchMock)).toEqual([]);
  });

  it('refuses, without calling out, with no order number to key on', async () => {
    // Filling in a random unique_id here would make every retry buy another
    // label — the failure this check exists to prevent is a silent one.
    const fetchMock = buyStub();
    await expect(buy('')).rejects.toThrow(/order number/i);
    expect(csCalls(fetchMock)).toEqual([]);
  });

  it('surfaces a rejected booking rather than reporting a label', async () => {
    buyStub({ shipSubmit: { status: 400, body: { message: 'Invalid postal code' } } });
    await expect(buy()).rejects.toThrow(/Invalid postal code/);
  });

  it('surfaces a booking that failed after being accepted', async () => {
    // The spec gives GET no error state — a booking that fails comes back as a
    // 400 on the poll, so this is the only place that failure can be seen.
    buyStub({ shipPoll: [{ status: 400, body: { message: 'Carrier rejected the shipment' } }] });
    await expect(buy()).rejects.toThrow(/Carrier rejected the shipment/);
  });

  it('records the FIELD Freightcom refused when the poll rejects the booking', async () => {
    // 🔴 The live failure this exists for. ORD-MU4KCAMD refused four times on
    // 2026-09-16 and `error_log` held only
    // `{shipmentId, order, status: 400}` under "bad or missing data" — which is
    // Freightcom's generic envelope and names nothing. The field it refused
    // sits in `data`, and the SUBMIT path had always extracted it while this
    // one did not; this is the path a booking takes once the submit has been
    // accepted, i.e. the likelier of the two. CLAUDE.md promised the detail
    // carried the response body, and on this path it never had.
    const reports: { scope: string; detail?: unknown }[] = [];
    vi.doMock('./report', () => ({
      reportError: (scope: string, _m: unknown, opts?: { detail?: unknown }) =>
        { reports.push({ scope, detail: opts?.detail }); },
    }));
    vi.resetModules();
    const { buyLabel: buyL } = await import('./shipping');
    clickshipOn();
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
    stubClickship({
      shipSubmit: { status: 202, body: { id: 'shp_1', previously_created: false } },
      shipPoll: [{ status: 400, body: {
        message: 'bad or missing data',
        data: { 'details.destination.contact_name': 'contact-name-required' },
      } }],
    });
    await expect(withFakeClock(() => buyL('clickship', 'req_1:svc_xpresspost', 'Canada Post', {
      shipment: CS_SHIPMENT(), reference: 'ORD-MU4KCAMD',
    }))).rejects.toThrow(/contact.?name/i);
    vi.doUnmock('./report');

    const hit = reports.find(r => r.scope === 'shipping.clickship.buy');
    const detail = hit?.detail as { fields?: string[]; body?: string } | undefined;
    // The field map, named rather than left in a blob...
    expect(detail?.fields?.join(' ')).toMatch(/contact.?name/i);
    // ...and the raw body too, because the next failure will name a field
    // nothing here has ever seen — which in this integration is the usual case.
    expect(detail?.body).toMatch(/contact-name-required/);
  });

  it('names the shipment and says a retry is safe when the label never arrives', async () => {
    // The dangerous outcome isn't a failed booking, it's a successful one we
    // stopped listening to: postage paid, nothing on the order. The id has to
    // reach a human, and so does the fact that clicking Buy again is safe.
    buyStub({ shipPoll: [{ status: 202, body: {} }] });
    await expect(buy()).rejects.toThrow(/shp_1/);
    await expect(buy()).rejects.toThrow(/safe/i);
  });
});

describe('ClickShip cancellation', () => {
  it('cancels the shipment by id', async () => {
    clickshipOn();
    const fetchMock = stubClickship({ cancel: { status: 200 } });
    const r = await refundLabel('clickship', 'shp_1');
    expect(r.state).toBe('success');
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(`${CS_BASE}/shipment/shp_1`);
    expect(init.method).toBe('DELETE');
  });

  it('reports a refusal instead of claiming the postage came back', async () => {
    clickshipOn();
    stubClickship({ cancel: { status: 400, body: { message: 'Already in transit' } } });
    const r = await refundLabel('clickship', 'shp_1');
    expect(r.state).toBe('error');
    expect(r.message).toMatch(/Already in transit/);
  });

  it('does not call out with no key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await refundLabel('clickship', 'shp_1')).state).toBe('error');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('extractPaymentMethods', () => {
  // Nothing here has ever seen ClickShip's real response — the sandbox has no
  // egress to Freightcom — so the parser is deliberately forgiving about the
  // envelope, and these cases are every plausible shape it might arrive in.
  const NET = { id: 'pm_abc123', type: 'net-terms' };

  it('reads a bare array', () => {
    expect(extractPaymentMethods([NET])).toEqual([{ id: 'pm_abc123', label: 'net-terms', detail: '' }]);
  });

  for (const key of ['payment-methods', 'payment_methods', 'paymentMethods', 'methods', 'data', 'items', 'results']) {
    it(`reads a "${key}" envelope`, () => {
      expect(extractPaymentMethods({ [key]: [NET] })).toEqual([{ id: 'pm_abc123', label: 'net-terms', detail: '' }]);
    });
  }

  it('falls back to the first array-valued property under an unknown key', () => {
    // Better a right answer from a wrong-looking key than "something went wrong"
    // for the one person who needs the value.
    expect(extractPaymentMethods({ whatever: [NET] })).toEqual([{ id: 'pm_abc123', label: 'net-terms', detail: '' }]);
  });

  it('prefers a human name over the type for the label', () => {
    expect(extractPaymentMethods([{ id: 'x', type: 'net-terms', name: 'Net Terms' }])[0].label).toBe('Net Terms');
  });

  it('still labels an entry that carries no name at all', () => {
    expect(extractPaymentMethods([{ id: 'x' }])).toEqual([{ id: 'x', label: 'payment method', detail: '' }]);
  });

  it('accepts the other spellings of the id field', () => {
    expect(extractPaymentMethods([{ payment_method_id: 'a' }])[0].id).toBe('a');
    expect(extractPaymentMethods([{ paymentMethodId: 'b' }])[0].id).toBe('b');
  });

  it('drops an entry with no id', () => {
    // The id is the only thing being looked for; listing a choice that can't be
    // used is worse than listing nothing.
    expect(extractPaymentMethods([{ name: 'Net Terms' }, NET])).toEqual([{ id: 'pm_abc123', label: 'net-terms', detail: '' }]);
  });

  it('returns nothing rather than throwing on junk', () => {
    // The caller shows the raw body when this comes back empty, which is the
    // honest outcome — so it must not throw and lose the body.
    for (const junk of [null, undefined, 42, 'a string', {}, [], [null], [1, 2], { a: 1 }]) {
      expect(() => extractPaymentMethods(junk)).not.toThrow();
      expect(extractPaymentMethods(junk)).toEqual([]);
    }
  });

  it('trims whitespace off the id', () => {
    expect(extractPaymentMethods([{ id: '  pm_x  ' }])[0].id).toBe('pm_x');
  });

  it('ignores a non-string id', () => {
    expect(extractPaymentMethods([{ id: 12345 }])).toEqual([]);
  });
});

describe('ClickShip stays off until it can actually buy a label', () => {
  const reset = (key?: string, pm?: string) => {
    if (key === undefined) delete process.env.CLICKSHIP_API_KEY; else process.env.CLICKSHIP_API_KEY = key;
    if (pm === undefined) delete process.env.CLICKSHIP_PAYMENT_METHOD_ID; else process.env.CLICKSHIP_PAYMENT_METHOD_ID = pm;
  };

  afterEach(() => reset());

  it('does not quote with the key alone', () => {
    // CLICKSHIP_PAYMENT_METHOD_ID is read only at buy time. With the key alone,
    // checkout would quote ClickShip rates perfectly, the customer would pay,
    // and the purchase would then fail with no account to charge — money taken,
    // order stuck. Same shape as the UPS bug.
    reset('live_token');
    expect(providersEnabled().clickship).toBe(false);
  });

  it('does not quote with the payment method alone', () => {
    reset(undefined, 'pm_abc');
    expect(providersEnabled().clickship).toBe(false);
  });

  it('quotes once both are set', () => {
    reset('live_token', 'pm_abc');
    expect(providersEnabled().clickship).toBe(true);
  });

  it('treats a blank payment method as unset', () => {
    // An empty Vercel variable is a real state, and it reaches here as ''.
    reset('live_token', '   ');
    expect(providersEnabled().clickship).toBe(false);
  });

  it('leaves Shippo alone', () => {
    // Shippo has no second variable, and this must not have introduced one.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    reset();
    expect(providersEnabled().shippo).toBe(true);
    delete process.env.SHIPPO_API_KEY;
  });
});

describe('telling two look-alike payment methods apart', () => {
  // The real production account returned FOUR methods, two of them both typed
  // "credit-card" — identical on screen. Which one is chosen decides which card
  // every shipping label is charged to, so the row has to carry whatever
  // distinguishes them.
  const TWO_CARDS = [
    { id: 'aaa', type: 'credit-card', last4: '4242', brand: 'Visa' },
    { id: 'bbb', type: 'credit-card', last4: '1881', brand: 'Amex' },
  ];

  it('surfaces the fields that differ', () => {
    const [a, b] = extractPaymentMethods(TWO_CARDS);
    expect(a.label).toBe(b.label);          // the label alone cannot separate them
    expect(a.detail).not.toBe(b.detail);    // the detail line must
    expect(a.detail).toContain('4242');
    expect(b.detail).toContain('Amex');
  });

  it('prints whatever keys are actually there, without knowing their names', () => {
    // Generic on purpose: nothing here has seen the real payload, so reaching
    // for a guessed field name is how the distinguishing value goes missing.
    const [m] = extractPaymentMethods([{ id: 'x', some_unforeseen_field: 'ZZ' }]);
    expect(m.detail).toContain('some_unforeseen_field: ZZ');
  });

  it('does not repeat the id or the label in the detail line', () => {
    const [m] = extractPaymentMethods([{ id: 'x', type: 'credit-card', last4: '9999' }]);
    expect(m.detail).toBe('last4: 9999');
  });

  it('skips nested objects and arrays', () => {
    // A billing address would swamp the row, and the distinguishing value is a
    // scalar in every plausible shape.
    const [m] = extractPaymentMethods([{ id: 'x', last4: '4242', billing: { line1: 'a' }, tags: [1, 2] }]);
    expect(m.detail).toBe('last4: 4242');
  });

  it('skips null and undefined rather than printing them', () => {
    const [m] = extractPaymentMethods([{ id: 'x', last4: '4242', nickname: null, expiry: undefined }]);
    expect(m.detail).toBe('last4: 4242');
  });

  it('masks anything that looks like a full card number', () => {
    // Freightcom should never return a PAN and nothing suggests it does — but
    // this renders straight into a page, and "should never" is a poor reason to
    // be the thing that puts one on screen.
    const [m] = extractPaymentMethods([{ id: 'x', number: '4242424242424242' }]);
    expect(m.detail).toContain('••••4242');
    expect(m.detail).not.toContain('4242424242424242');
  });

  it('masks a spaced or hyphenated card number too', () => {
    const [a] = extractPaymentMethods([{ id: 'x', number: '4242 4242 4242 4242' }]);
    expect(a.detail).not.toContain('4242 4242 4242 4242');
    expect(a.detail).toContain('••••4242');
    const [b] = extractPaymentMethods([{ id: 'y', number: '4242-4242-4242-4242' }]);
    expect(b.detail).toContain('••••4242');
  });

  it('leaves a short number alone', () => {
    // last4, expiry years and postal codes must stay readable — masking them
    // would remove the very thing the line exists to show.
    const [m] = extractPaymentMethods([{ id: 'x', last4: '4242', exp: '2029', zip: 'V9T5V3' }]);
    expect(m.detail).toContain('last4: 4242');
    expect(m.detail).toContain('exp: 2029');
  });
});

describe('diagnoseClickship', () => {
  // The Shippo check reads SHIPPO_API_KEY and calls Shippo, so it reports "live
  // rates are working" while ClickShip is misconfigured. And at checkout the two
  // providers merge with nothing naming the source, so when both quote Canada
  // Post the cheaper wins and the other is invisible. This is the only way to
  // answer "is ClickShip on?" short of placing an order.
  beforeEach(() => { delete process.env.SHIP_CARRIERS; });

  it('says so when the key is missing, without calling anything', async () => {
    delete process.env.CLICKSHIP_API_KEY;
    delete process.env.CLICKSHIP_PAYMENT_METHOD_ID;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const d = await diagnoseClickship();
    expect(d.keyPresent).toBe(false);
    expect(d.attempted).toBe(false);
    expect(d.error).toContain('CLICKSHIP_API_KEY');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  /** ClickShip answering a rate request with `rates`. */
  const stubQuote = (rates: unknown[] = [CS_RATE]) => stubClickship({
    rateSubmit: { status: 202, body: { request_id: 'req_1' } },
    ratePoll: { status: 200, body: { status: { done: true }, rates } },
  });

  it('runs on the key alone, which is the silent-failure case', async () => {
    // Quoting needs the payment method id too, and without it ClickShip is
    // never asked — no failed request, nothing logged. That is the state most
    // likely to be the reason somebody is reading this screen, so the check
    // must still make the call and report what it finds.
    clickshipOn();
    delete process.env.CLICKSHIP_PAYMENT_METHOD_ID;
    stubQuote();
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.keyPresent).toBe(true);
    expect(d.paymentMethodPresent).toBe(false);
    expect(d.enabled).toBe(false);
    expect(d.attempted).toBe(true);
  });

  it('flags a sandbox base URL', async () => {
    // A test-mode base quotes happily and means nothing in production.
    clickshipOn();
    process.env.CLICKSHIP_API_BASE = 'https://customer-external-api.ssd-test.freightcom.com';
    stubQuote();
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.baseIsTest).toBe(true);
  });

  it('does not call ClickShip with an incomplete origin', async () => {
    clickshipOn();
    delete process.env.SHIP_FROM_STREET;
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const d = await diagnoseClickship();
    expect(d.missingFrom).toContain('street1');
    expect(d.attempted).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('separates what is quoted from what reaches checkout', async () => {
    // The whole "I can't see Purolator" case: quoting fine, dropped by the
    // allow-list, and nothing at checkout able to say so.
    clickshipOn();
    process.env.SHIP_CARRIERS = 'Canada Post';
    stubQuote([
      { ...CS_RATE, carrier_name: 'Canada Post' },
      { ...CS_RATE, service_id: 'svc_pur', carrier_name: 'Purolator' },
    ]);
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.carriers).toEqual(expect.arrayContaining(['Canada Post', 'Purolator']));
    expect(d.offered).toEqual(['Canada Post']);
    expect(d.blocked).toEqual(['Purolator']);
  });

  it('reports the allow-list as typed', async () => {
    clickshipOn();
    process.env.SHIP_CARRIERS = 'Canada Post,Purolator';
    stubQuote();
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.allowlist.raw).toBe('Canada Post,Purolator');
  });

  it('points at the error log when nothing comes back', async () => {
    // clickshipRates reports the reason and returns [] — it cannot throw
    // without changing checkout — so the check names where the detail landed
    // rather than inventing a cause.
    clickshipOn();
    stubQuote([]);
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.rateCount).toBe(0);
    expect(d.error).toContain('shipping.clickship');
  });
});

describe('the recipient phone reaches the carrier', () => {
  // Checkout requires a phone, validates it, normalises it and stores it on the
  // order — and the admin ship route rebuilt the address without it, so every
  // carrier request from /admin went out with no destination phone. Rating does
  // not care, which is what hid it: ClickShip quoted Purolator perfectly and the
  // booking came back "bad or missing data".
  it('is carried into the ClickShip destination', async () => {
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const s: Shipment = CS_SHIPMENT();
    s.to.phone = '(250) 555-0134';
    await withFakeClock(() => getRates(s));
    const sent = detailsSentTo(fetchMock, '/rate');
    // Digits only — the spec says "without any special characters", and checkout
    // collects free text.
    expect(sent.destination.phone_number).toEqual({ number: '2505550134' });
  });

  it('is omitted, not blanked, when the order genuinely has none', async () => {
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const s: Shipment = CS_SHIPMENT();
    s.to.phone = '';
    await withFakeClock(() => getRates(s));
    expect(detailsSentTo(fetchMock, '/rate').destination.phone_number).toBeUndefined();
  });
});

describe('🔴 a PARTIAL Freightcom rate list is not a finished one', () => {
  // Kyle, 2026-09-20: *"One customer chose UPS and then it charged the $25
  // default fee on order confirmation"*, and *"still seem to be getting at
  // least one of these default $25 shipping orders daily"* — after the
  // 2026-09-17 timeout fix, so a second cause wearing the same symptom.
  //
  // 🔑 Freightcom rates INCREMENTALLY: rates arrive as each carrier reports,
  // with `status: {done, total, complete}` counting them in. The poll loop's
  // completion test ended `|| Array.isArray(rates)`, so the FIRST poll carrying
  // one carrier's rate ended it and the rest were never collected. A race —
  // hence intermittent, hence nothing in `error_log`, and hence the cart and
  // the order disagreeing: two quotes seconds apart, one of which caught UPS.
  const CP = { ...CS_RATE };
  const UPS = {
    carrier_name: 'UPS', service_name: 'Standard', service_id: 'svc_ups_std',
    total: { currency: 'CAD', value: '1535' }, transit_time_days: 3,
  };
  const PURO = {
    carrier_name: 'Purolator', service_name: 'Express', service_id: 'svc_puro_exp',
    total: { currency: 'CAD', value: '1633' }, transit_time_days: 2,
  };
  const ratePolls = (m: ReturnType<typeof vi.fn>) =>
    csCalls(m).filter(c => String(c[0]).includes('/rate/')).length;

  it('keeps polling until Freightcom says done, and collects every carrier', async () => {
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      // ⚠️ The FIRST response carries a rates array. That is what makes this a
      // regression test rather than a restatement — under the old condition the
      // loop stopped here and UPS never existed as far as the order knew.
      ratePollSeq: [
        { status: 200, body: { status: { done: false, total: 3, complete: 1 }, rates: [CP] } },
        { status: 200, body: { status: { done: false, total: 3, complete: 2 }, rates: [CP, UPS] } },
        { status: 200, body: { status: { done: true, total: 3, complete: 3 }, rates: [CP, UPS, PURO] } },
      ],
    });
    const out = await withFakeClock(() => getRates(CS_SHIPMENT()));
    expect(out.map(r => r.carrier).sort()).toEqual(['Canada Post', 'Purolator', 'UPS']);
    expect(out.find(r => r.carrier === 'UPS')?.amount).toBe(15.35);
    expect(ratePolls(fetchMock)).toBe(3);
  });

  it('treats complete >= total as done, and stops there', async () => {
    // Freightcom's own arithmetic is a completion signal in its own right —
    // otherwise a response that counts the carriers in but omits `done` would
    // spend the whole budget for nothing.
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { total: 2, complete: 2 }, rates: [CP, UPS] } },
    });
    const out = await withFakeClock(() => getRates(CS_SHIPMENT()));
    expect(out).toHaveLength(2);
    expect(ratePolls(fetchMock)).toBe(1);
  });

  it('⚠️ does NOT read total: 0 as "everyone has answered"', async () => {
    // `status: {done:true, total:0, complete:0}` is a real response — the
    // request was rejected before any carrier was asked, which
    // shipping.clickship.norates already records. `0 >= 0` is true, so a naive
    // complete >= total would call that finished on the first poll and
    // reintroduce the bug for exactly the requests that are already broken.
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { total: 0, complete: 0 }, rates: [CP] } },
    });
    await withFakeClock(() => getRates(CS_SHIPMENT()));
    expect(ratePolls(fetchMock)).toBe(pollSchedule().length);
  });

  it('still prices from the best partial when it never completes, and says so', async () => {
    // ⚠️ Deleting the partial path outright would mean a renamed completion
    // field turns every quote into "no rates" — strictly worse than the bug,
    // and silent in the same way. So the budget is spent and then the partial
    // is taken: today's behaviour, only after waiting for the carriers.
    const reports: { scope: string; detail?: unknown; alert?: boolean }[] = [];
    vi.doMock('./report', () => ({
      reportError: (scope: string, _m: unknown, opts?: { detail?: unknown; alert?: boolean }) =>
        { reports.push({ scope, detail: opts?.detail, alert: opts?.alert }); },
    }));
    vi.resetModules();
    const { getRates: fresh } = await import('./shipping');
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: false, total: 3, complete: 2 }, rates: [CP, UPS] } },
    });
    const out = await withFakeClock(() => fresh(CS_SHIPMENT()));
    vi.doUnmock('./report');

    expect(out.map(r => r.carrier).sort()).toEqual(['Canada Post', 'UPS']);
    const hit = reports.find(r => r.scope === 'shipping.clickship.partial');
    expect(hit).toBeTruthy();
    // 🔴 It ALERTS, unlike this file's other ClickShip rows: `.norates` costs a
    // customer nothing while Shippo still quotes, and this one can charge the
    // wrong price for a carrier that was silently missing.
    expect(hit?.alert).not.toBe(false);
    expect((hit?.detail as { carriers?: string[] })?.carriers).toContain('UPS');
    expect(ratePolls(fetchMock)).toBeGreaterThan(1);
  });

  it('🔴 the completion test does not accept a bare rates array', () => {
    // The mutation that caused all of this, pinned by shape: any reading of
    // `Array.isArray(rates)` as completion on its own puts it straight back.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const at = lib.indexOf('const finished =');
    expect(at).toBeGreaterThan(-1);
    const expr = lib.slice(at, lib.indexOf(';', at));
    expect(expr).not.toMatch(/Array\.isArray/);
    expect(expr).toMatch(/status\?\.done/);
  });
});

describe('the admin ship route builds a complete address', () => {
  // A grep rather than a call: the route pulls in Supabase and admin auth, and
  // what matters is one field that was silently absent.
  const src = readFileSync(new URL('../app/api/admin/shipping/route.ts', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('passes the order phone through to the carrier', () => {
    expect(code).toContain('phone: a.phone');
  });

  it('reads phone off the order row it selects', () => {
    // Dropping it from the interface would make the line above a type error at
    // best and silently undefined at worst.
    const iface = code.slice(code.indexOf('interface OrderRow'), code.indexOf('function toAddress'));
    expect(iface).toContain('phone?: string');
    expect(code).toContain('address,items');
  });
});

describe('contact_name, which Freightcom requires to book but not to quote', () => {
  // The real failure: /rate succeeded, /shipment came back 400 with
  // {"message":"bad or missing data","data":{"details.origin.contact_name":
  // "contact-name-required"}}. The only human-readable part is "bad or missing
  // data" — the field name is buried in `data`, which is why error_log's detail
  // column is what solved it.
  const quote = async () => {
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    await withFakeClock(() => getRates(CS_SHIPMENT()));
    return detailsSentTo(fetchMock, '/rate');
  };

  it('is sent on the origin', async () => {
    expect((await quote()).origin.contact_name).toBeTruthy();
  });

  it('is sent on the destination too', async () => {
    // Freightcom reports one missing field at a time, so the origin failing
    // first says nothing about whether the destination would fail next.
    expect((await quote()).destination.contact_name).toBeTruthy();
  });

  it('is never an empty string, which reproduces the same rejection', async () => {
    const d = await quote();
    expect(String(d.origin.contact_name).trim().length).toBeGreaterThan(0);
    expect(String(d.destination.contact_name).trim().length).toBeGreaterThan(0);
  });

  it('carries the real name when there is one', async () => {
    const d = await quote();
    expect(d.destination.contact_name).toBe(CS_TO.name);
  });

  it('goes to the booking as well, since /rate and /shipment share the block', async () => {
    // The shared `details` builder is what makes "quote one thing, ship
    // another" impossible. This asserts it stayed shared.
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
      shipSubmit: { status: 200, body: { id: 'shp_1' } },
      shipPoll: [{ status: 200, body: { status: { done: true }, labels: [{ url: 'https://x/l.pdf' }], tracking_numbers: ['1Z'] } }],
    });
    await withFakeClock(() => buyLabel('clickship', 'req_1:svc_xpresspost', 'Canada Post', {
      shipment: CS_SHIPMENT(), reference: 'ORD-TEST',
    }).catch(() => null));
    expect(detailsSentTo(fetchMock, '/shipment').origin.contact_name).toBeTruthy();
  });
});

describe('cancelling a label uses the provider that sold it', () => {
  // Shippo and ClickShip cancel through completely different endpoints —
  // Shippo POSTs /refunds/, ClickShip does DELETE /shipment/{id}. The orders
  // PATCH hardcoded 'shippo', so cancelling an order whose label came from
  // ClickShip called Shippo with a Freightcom shipment id: the call fails, the
  // postage stays paid, and nothing on screen says so.
  const route = readFileSync(new URL('../app/api/orders/route.ts', import.meta.url), 'utf8');
  const buyRoute = readFileSync(new URL('../app/api/admin/shipping/route.ts', import.meta.url), 'utf8');
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('no longer hardcodes shippo', () => {
    expect(strip(route)).not.toContain("refundLabel('shippo'");
  });

  it('reads the provider off the order', () => {
    const code = strip(route);
    expect(code).toContain('label_provider');
    expect(code).toContain("refundLabel(labelProvider || 'shippo', labelTxn)");
  });

  it('falls back to shippo for labels bought before the column existed', () => {
    // Every one of those came from Shippo — ClickShip had never bought a label.
    expect(strip(route)).toContain("labelProvider || 'shippo'");
  });

  it('records the provider when the label is bought', () => {
    // Written in the same statement as label_txn: the txn is the handle a
    // cancellation needs and the provider decides which endpoint accepts it, so
    // a txn stored without one is a label that cannot be refunded.
    const code = strip(buyRoute);
    expect(code).toMatch(/label_txn: label\.txn, label_provider: label\.provider/);
  });

  it('ships a migration for the column', () => {
    const sql = readFileSync(new URL('../../supabase/migrations/2026_08_order_label_provider.sql', import.meta.url), 'utf8');
    expect(sql).toContain('add column if not exists label_provider');
  });

  it('routes a clickship refund to the DELETE endpoint, not shippo', async () => {
    // The behaviour the whole change exists for.
    const fetchMock = stubClickship({ cancel: { status: 200 } });
    process.env.CLICKSHIP_API_KEY = 'cs_test_key';
    process.env.CLICKSHIP_API_BASE = CS_BASE;
    const r = await refundLabel('clickship', 'shp_123');
    expect(r.state).toBe('success');
    const call = fetchMock.mock.calls.find(c => String(c[0]).includes('/shipment/shp_123'));
    expect(call).toBeTruthy();
    expect((call![1]?.method || '').toUpperCase()).toBe('DELETE');
  });
});

describe('the shipping origin name', () => {
  // 🔴 Rewritten 2026-10-08, in the change that made the old assertions false.
  // They pinned `Ember Peaks Inc.`, which was right while the reasoning was
  // "the parcel and the card statement should agree". The owner reversed that
  // for the parcel only: *"can you take the 'ember peaks' off the return
  // address on both API's… Just put a '.' in there"*. The card statement is
  // unchanged, and `cardPayment.test.ts` still pins the name there.
  //
  // What is pinned now is the PROPERTY — no company name reaches a carrier —
  // rather than the one string, so the guards below survive a change of
  // placeholder and still fail on a well-meaning revert.

  it('carries no company name — a bare dot', () => {
    delete process.env.SHIP_FROM_NAME;
    expect(shipFrom().name).toBe('.');
  });

  it('is overridable without a deploy', () => {
    process.env.SHIP_FROM_NAME = 'Someone Else Ltd.';
    expect(shipFrom().name).toBe('Someone Else Ltd.');
    delete process.env.SHIP_FROM_NAME;
  });

  it('never falls back to the legal entity or the storefront brand', async () => {
    // Both have been the answer here at some point and both are now wrong, so
    // this is the assertion that catches a revert — including the tidy-up that
    // reads `.` as a placeholder somebody forgot to fill in.
    const { SITE } = await import('../config/site');
    delete process.env.SHIP_FROM_NAME;
    const name = shipFrom().name;
    expect(name).not.toBe(SITE.brandName);
    expect(name).not.toMatch(/ember\s*peaks/i);
    expect(name).not.toMatch(/7\s*oh\s*yea/i);
  });

  it('is trimmed, so a pasted trailing newline cannot reach a carrier', () => {
    // Vercel's env field keeps one and does not show it — the trap that made a
    // correct DEVELOPER_PASSWORD read as "Incorrect password". On a
    // one-character name it is most of the value.
    process.env.SHIP_FROM_NAME = '.\n';
    expect(shipFrom().name).toBe('.');
    // Whitespace alone is not a name, and must not become one.
    process.env.SHIP_FROM_NAME = '   ';
    expect(shipFrom().name).toBe('.');
    delete process.env.SHIP_FROM_NAME;
  });

  it('reaches the carrier as both name and contact_name', async () => {
    // 🔴 BOTH, and that is the point rather than an accident: Freightcom
    // requires `contact_name` to book and ignores it when quoting, so leaving
    // the entity there would put the company back on whichever of the two it
    // prints — while every rate quote went on looking perfect.
    delete process.env.SHIP_FROM_NAME;
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    await withFakeClock(() => getRates(CS_SHIPMENT()));
    const origin = detailsSentTo(fetchMock, '/rate').origin;
    expect(origin.name).toBe('.');
    expect(origin.contact_name).toBe('.');
  });

  it('reaches Shippo as the address_from name', async () => {
    // The other carrier, and the one that prints the Canada Post label. Pinned
    // separately because the two providers build their request bodies in
    // completely different functions — fixing one and leaving the other is how
    // half a change ships, and nothing on any screen would disagree.
    delete process.env.SHIP_FROM_NAME;
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    const fetchMock = stubShippo(201, { rates: [], messages: [] });
    await getRates({
      from: shipFrom(),
      to: { name: 'C', street1: '1 Main St', city: 'Niagara Falls', province: 'ON', postal: 'L2G 1A1', country: 'CA' },
      parcel: defaultParcel(2),
    });
    const body = JSON.parse(String(rateCalls(fetchMock)[0][1]?.body));
    expect(body.address_from.name).toBe('.');
  });
});

describe('one slow provider cannot suppress the other', () => {
  // Reported as "I can't see Purolator on mobile". Not a device issue — rates
  // come from one server endpoint with no device branching. The cause was that
  // getRates ran both providers under Promise.all and the route wrapped the
  // whole thing in a single 7s race, while ClickShip polls for up to ~18s. So a
  // slow ClickShip did not merely cost its own carriers: the race resolved to
  // [], and the customer silently got the flat fallback instead of the Canada
  // Post rate Shippo had already returned.
  it('still returns Shippo rates when ClickShip never answers', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.CLICKSHIP_API_KEY = 'cs_test_key';
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
    process.env.CLICKSHIP_API_BASE = CS_BASE;
    goodOrigin();

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      const u = String(url);
      if (u.startsWith(CS_BASE)) {
        // Accepts the rate request and then never finishes polling.
        if (u.endsWith('/rate')) return Promise.resolve(reply(202, { request_id: 'req_1' }));
        return Promise.resolve(reply(200, { status: { done: false } }));
      }
      if (u.includes('/shipments')) {
        return Promise.resolve(reply(201, {
          rates: [{ object_id: 'r1', provider: 'Canada Post', servicelevel: { name: 'Xpresspost' }, amount: '19.33', currency: 'CAD', estimated_days: 7 }],
        }));
      }
      return Promise.resolve(reply(500, {}));
    });
    vi.stubGlobal('fetch', fetchMock);

    const out = await withFakeClock(() => getRates(CS_SHIPMENT()));
    // The whole point: Canada Post survives ClickShip hanging.
    expect(out.map(r => r.carrier)).toEqual(['Canada Post']);
    expect(out[0].amount).toBe(19.33);
  });

  it('caps every provider below the route backstop', () => {
    // If a per-provider cap were the higher of the two, the outer race would
    // pre-empt it and restore the all-or-nothing behaviour.
    const route = readFileSync(new URL('../app/api/shipping-rates/route.ts', import.meta.url), 'utf8');
    const backstop = Number(/getRates\(shipment\), (\d+),/.exec(route)?.[1]);
    expect(caps().length).toBe(2);
    for (const cap of caps()) {
      expect(cap).toBeGreaterThan(0);
      expect(backstop).toBeGreaterThan(cap);
    }
  });

  it('gives ClickShip longer than its own poll loop takes', () => {
    // 🔴 The bug this pins: the cap was a single 6s for both providers, while
    // ClickShip is POLLED for ~12s in total, so checkout cut it off while it
    // was working normally and Purolator/UPS silently never appeared.
    //
    // ⚠️ It reads the SCHEDULE by name and sums it. Two earlier versions each
    // measured the wrong thing: `for (let i = 0; i < N; i++)` found the poll
    // loop only by coincidence and broke the moment the count was named, and
    // `rounds × interval` assumed a flat wait that no longer exists — the first
    // bare `setTimeout(r, 1500)` in the file is now the BOOKING loop, which is
    // a different budget entirely and would have made this assertion pass for
    // the wrong reason.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const clickship = Number(/clickship: (\d+),/.exec(lib)?.[1]);
    const budget = pollSchedule().reduce((a, b) => a + b, 0);
    expect(budget).toBeGreaterThan(0);
    expect(clickship).toBeGreaterThan(budget);
  });

  it('🔴 checks EARLY before it backs off', () => {
    // The whole point of the schedule. A flat 1.5s meant a request that
    // finished at 1.6s was not noticed until 3.0s — up to a second of dead
    // waiting on every quote, which is the cart "acting slow". Ascending, so
    // the cost of checking often is paid only by requests that are fast.
    const ms = pollSchedule();
    expect(ms.length).toBeGreaterThan(2);
    expect(ms[0]).toBeLessThanOrEqual(600);
    for (let i = 1; i < ms.length; i++) expect(ms[i]).toBeGreaterThanOrEqual(ms[i - 1]);
    // ⚠️ And the loop must actually WAIT on it. A schedule that is declared,
    // asserted here and then ignored in favour of a literal is the one mutation
    // every assertion above passes — the count is unchanged, the sum is
    // unchanged, and only the latency it exists to fix comes back.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const at = lib.indexOf('for (let i = 0; i < CLICKSHIP_POLLS; i++)');
    expect(at).toBeGreaterThan(-1);
    expect(lib.slice(at, at + 200)).toMatch(/setTimeout\(r, CLICKSHIP_POLL_MS\[i\]\)/);
  });

  /** Every per-provider cap, in ms. */
  function caps(): number[] {
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const block = /PROVIDER_QUOTE_TIMEOUT_MS[^=]*= \{([^}]+)\}/.exec(lib)?.[1] || '';
    return [...block.matchAll(/(\d+)/g)].map(m => Number(m[1]));
  }

  it('gives the route longer than its own backstop to answer', () => {
    // The platform default is 10s. A backstop above that is never reached,
    // because the function is killed first.
    const route = readFileSync(new URL('../app/api/shipping-rates/route.ts', import.meta.url), 'utf8');
    const maxDuration = Number(/maxDuration = (\d+)/.exec(route)?.[1]);
    const backstop = Number(/getRates\(shipment\), (\d+),/.exec(route)?.[1]);
    expect(maxDuration * 1000).toBeGreaterThan(backstop);
  });

  /**
   * `shipping.ts` with comments removed.
   *
   * ⚠️ Every slice-and-assert below needs this. The first version of the
   * ClickShip check sliced 700 characters from the reportError call and failed
   * against CORRECT code, because the 🔴 comment explaining the fix sat between
   * the call and the field being looked for. That is this repo's standing rule
   * arriving again: strip comments before any presence or absence check, or the
   * prose describing a fix reads as the fix being absent.
   */
  function bare(): string {
    return readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  }

  it('🔴 the ORDER re-quote waits longer than the slowest provider', () => {
    // The bug Kyle reported as "quite a few orders coming through with the
    // default $25 shipping charge". validateShipping's backstop was 7000 while
    // ClickShip's own budget is 14000 — so at the moment the order was priced,
    // ClickShip was cut off BELOW the ~12s it needs when polling normally. The
    // cart (17s) showed a real Purolator rate, the customer picked it, the
    // re-quote returned nothing, and the order silently recorded the flat rate.
    //
    // 🔑 This is the SAME fault the per-provider cap above exists for, one
    // layer out: it was fixed for the cart route on 2026-09-01 and this
    // backstop was never moved with it. Fixing one instance of a shared clock
    // and leaving the other is how the symptom migrates instead of going away.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    expect(lib).toMatch(/const ORDER_QUOTE_BACKSTOP_MS\s*=\s*\n?\s*Math\.max\(\.\.\.Object\.values\(PROVIDER_QUOTE_TIMEOUT_MS\)\)/);
    // Derived, never a literal — a hardcoded number goes stale the moment a
    // provider's cap moves, exactly as 7000 did.
    expect(lib).not.toMatch(/getRates\(shipment\), \d+,/);
    expect(lib).toMatch(/getRates\(shipment\), ORDER_QUOTE_BACKSTOP_MS,/);
  });

  it('🔴 the orders route can actually afford that backstop', () => {
    // It had NO maxDuration at all, so it ran on the platform's 10s default —
    // which is what forced the backstop down to 7s in the first place. A
    // backstop above the function's own budget is never reached: the function
    // is killed first, and the order still lands on the flat rate.
    const route = readFileSync(new URL('../app/api/orders/route.ts', import.meta.url), 'utf8');
    const maxDuration = Number(/maxDuration = (\d+)/.exec(route)?.[1]);
    expect(Number.isFinite(maxDuration)).toBe(true);
    // Real headroom, not just clearance: stock reservation, the insert and two
    // emails all run after the re-quote.
    expect(maxDuration * 1000).toBeGreaterThan(Math.max(...caps()) + 3000 + 5000);
  });

  it('🔴 falling back to the flat rate is REPORTED', () => {
    // Until now this happened in silence: the cart quoted, the customer chose,
    // the re-quote returned nothing and the order was charged the fallback —
    // every step correct on its own, nothing in error_log, and "quite a few
    // orders" impossible to find. The destination and what was actually quoted
    // are what make the next one diagnosable rather than anecdotal.
    const lib = bare();
    expect(lib).toContain("reportError('shipping.fallback'");
    const at = lib.indexOf("reportError('shipping.fallback'");
    const block = lib.slice(at, at + 900);
    expect(block).toMatch(/to:/);
    expect(block).toMatch(/claimed/);
    expect(block).toMatch(/quoted:/);
  });

  it('⚠️ it separates "no rates" from "none matched"', () => {
    // Opposite fixes: one is the carriers not answering, the other is a stale
    // cart or a quote that has moved. One message for both is barely better
    // than no row — the same reasoning as `.slow` vs `.timeout` below.
    const lib = bare();
    const at = lib.indexOf("reportError('shipping.fallback'");
    const block = lib.slice(at, at + 700);
    expect(block).toMatch(/none matched/i);
    expect(block).toMatch(/no rates/i);
  });

  it('ClickShip’s no-rates row records WHERE it could not quote', () => {
    // It fired 52 times in four days with every row identical, so "no carrier
    // serves this pair" could not be checked against a single real address.
    // The Shippo equivalent has recorded `to` all along.
    const lib = bare();
    const at = lib.indexOf("reportError('shipping.clickship.norates'");
    expect(at).toBeGreaterThan(-1);
    expect(lib.slice(at, at + 900)).toMatch(/to: `\$\{s\.to\.city\}/);
  });

  it('🔴 …and WHAT it could not quote, because the address alone ruled itself out', () => {
    // The first row `to` produced was `Vancouver BC V5X0B6` at 0.23 kg from
    // Nanaimo, with `status: {done:true, total:0, complete:0}` and no
    // messages — a lane every carrier on the account serves. So the row's own
    // wording ("no carrier serves this pair") was disproved by its own detail
    // and left nothing to look at next.
    //
    // 🔑 `total: 0` is the number of carriers Freightcom QUERIED, so zero means
    // it rejected the request before asking anyone: origin, ship date or
    // parcel, never coverage. Each is recorded here because the row is deduped
    // by fingerprint and keeps only the newest detail — one occurrence has to
    // be enough to answer it.
    const lib = bare();
    const block = lib.slice(lib.indexOf("reportError('shipping.clickship.norates'"), lib.indexOf("reportError('shipping.clickship.norates'") + 900);
    // The street: the cart's gate only requires it to be non-empty, so "1"
    // passes and an unparseable address is indistinguishable from a good one.
    expect(block).toMatch(/street: s\.to\.street1/);
    expect(block).toMatch(/from: `/);
    // ⚠️ REWRITTEN in the change that made it false: it required the literal
    // `shipDate: clickshipShipDate()`, which is a SECOND clock read — the row
    // could print a different day from the request it is describing, which is
    // the exact fault one function along. The property is stronger now: it
    // reports the stamp that was SENT, and never recomputes it.
    expect(block).toMatch(/shipDate: stamp/);
    expect(block).not.toMatch(/shipDate: clickshipShipDate\(\)/);
    expect(block).toMatch(/parcel: `/);
    // Still not an alert: ClickShip going quiet costs a customer nothing while
    // Shippo still quotes. `shipping.fallback` is the row that means money.
    expect(block).toMatch(/alert: false/);
  });

  it('reports a provider that overruns, under its own scope', () => {
    // Otherwise the carrier is simply missing from checkout and nothing says
    // why — which is exactly how this went unnoticed. `.slow` and not
    // `.timeout`: clickshipRates() already uses that scope for its own poll
    // loop running out, and one fingerprint for two failures needing opposite
    // fixes is barely better than no row at all.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    expect(lib).toContain('.slow`');
    expect(lib).not.toContain('shipping.${name}.timeout');
  });
});

describe('every ClickShip party carries an email address', () => {
  // 🔴 The reason ClickShip quoted nothing on the live account. email_addresses
  // was sent only when the address happened to carry one, and a QUOTE never
  // does — checkout rates a street address, and the diagnostic's own test
  // destination has no email either. Freightcom 400'd every rate request with
  //   details.destination.email_addresses:
  //   "at least one email address is required for international shipments"
  // on a Nanaimo BC → Vancouver BC shipment. The "international" wording is
  // what kept the field looking inapplicable; the requirement is real anyway.
  it('sends one on the destination even when nobody supplied it', async () => {
    process.env.SHIP_FROM_EMAIL = 'ship@example.com';
    const { fetchMock } = await csQuote();
    const dest = detailsSentTo(fetchMock, '/rate').destination;
    expect(dest.email_addresses).toEqual(['ship@example.com']);
  });

  it('sends one on the origin too', async () => {
    // Freightcom reports one missing field at a time, so the destination
    // failing first says nothing about whether the origin would fail next —
    // the same reasoning that put contact_name on both.
    process.env.SHIP_FROM_EMAIL = 'ship@example.com';
    const { fetchMock } = await csQuote();
    expect(detailsSentTo(fetchMock, '/rate').origin.email_addresses).toEqual(['ship@example.com']);
  });

  it('never sends an empty list', async () => {
    // With no address configured at all it must still fall back to something
    // real, or the 400 comes straight back.
    const { fetchMock } = await csQuote();
    for (const party of ['origin', 'destination'] as const) {
      const emails = detailsSentTo(fetchMock, '/rate')[party].email_addresses;
      expect(Array.isArray(emails), party).toBe(true);
      expect(emails.length, party).toBeGreaterThan(0);
      expect(String(emails[0]), party).toContain('@');
    }
  });

  it('prefers the customer\'s own address when the order has one', async () => {
    // At booking time toAddress() carries it, and the carrier's delivery
    // notifications should reach the customer, not the store.
    clickshipOn();
    process.env.SHIP_FROM_EMAIL = 'ship@example.com';
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    await withFakeClock(() => getRates({
      from: shipFrom(),
      to: { ...CS_TO, email: 'buyer@example.com' },
      parcel: defaultParcel(2),
    }));
    expect(detailsSentTo(fetchMock, '/rate').destination.email_addresses).toEqual(['buyer@example.com']);
  });
});

describe('ClickShip completing with no rates is reported, not silent', () => {
  // Found from the live admin: "ClickShip is on, but returned nothing — the
  // reason is in Settings → Errors", and there was no row to find. Every other
  // path in clickshipRates() reports; a request that COMPLETES with an empty
  // list did not, so the one outcome the check sent you looking for was the one
  // that left no trace. Same shape as the Shippo 200-with-no-rates bug.
  async function quoteReporting(poll: unknown) {
    clickshipOn();
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: poll },
    });
    const reports: { scope: string; msg: string }[] = [];
    vi.resetModules();
    vi.doMock('./report', () => ({
      reportError: (scope: string, err: unknown) => {
        reports.push({ scope, msg: err instanceof Error ? err.message : String(err) });
        return Promise.resolve();
      },
    }));
    const lib = await import('./shipping');
    const out = await withFakeClock(() =>
      lib.getRates({ from: lib.shipFrom(), to: { ...CS_TO }, parcel: lib.defaultParcel(2) }));
    vi.doUnmock('./report');
    return { out, reports };
  }

  it('reports an empty rate list', async () => {
    const { out, reports } = await quoteReporting({ status: { done: true }, rates: [] });
    expect(out).toEqual([]);
    expect(reports.find(r => r.scope === 'shipping.clickship.norates')).toBeTruthy();
  });

  it('reports a completed response carrying no rate list at all', async () => {
    // A renamed response field would otherwise present as "ClickShip quotes
    // nothing", indefinitely and with nothing to read.
    const { out, reports } = await quoteReporting({ status: { done: true } });
    expect(out).toEqual([]);
    expect(reports.find(r => r.scope === 'shipping.clickship.norates')).toBeTruthy();
  });

  it('says nothing when rates actually came back', async () => {
    const { out, reports } = await quoteReporting({ status: { done: true }, rates: [CS_RATE] });
    expect(out).toHaveLength(1);
    expect(reports.find(r => r.scope === 'shipping.clickship.norates')).toBeUndefined();
  });
});

// ── Service rules reach checkout, not just the display ───────────────────────
//
// serviceAllowed() is unit-tested in shipServices.test.ts. What these check is
// that getRates() actually applies it, because that is what decides both the
// options a customer sees AND what validateShipping() will let them buy. A
// filter applied only in the cart's rendering would leave Purolator Ground
// purchasable at its own price by a crafted request.
describe('service rules applied by getRates', () => {
  async function quoteServices(rates: unknown[]) {
    delete process.env.SHIP_CARRIERS;
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    vi.resetModules();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true, status: 201, json: async () => ({ rates, messages: [] }),
    }));
    const { getRates, shipFrom, defaultParcel } = await import('./shipping');
    return getRates({
      from: shipFrom(),
      to: { name: 'C', street1: '1 A St', city: 'Niagara Falls', province: 'ON', postal: 'L2H 2M9', country: 'CA' },
      parcel: defaultParcel(2),
    });
  }

  it('drops Canada Post Expedited and keeps Xpresspost', async () => {
    // The real shape of a Canada Post quote: Expedited is the CHEAPEST, so
    // before this it was the pre-selected default on most orders.
    const out = await quoteServices([
      { object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Expedited Parcel' } },
      { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '23.21', servicelevel: { name: 'Xpresspost' } },
    ]);
    expect(out.map(r => r.service)).toEqual(['Xpresspost']);
  });

  it('drops Purolator Ground and keeps Express', async () => {
    const out = await quoteServices([
      { object_id: 'r1', provider: 'Purolator', currency: 'CAD', amount: '23.13', servicelevel: { name: 'Ground' } },
      { object_id: 'r2', provider: 'Purolator', currency: 'CAD', amount: '29.40', servicelevel: { name: 'Express' } },
    ]);
    expect(out.map(r => r.service)).toEqual(['Express']);
  });

  it('leaves a carrier with no rule alone', async () => {
    const out = await quoteServices([
      { object_id: 'r1', provider: 'FedEx', currency: 'CAD', amount: '15.35', servicelevel: { name: 'Ground' } },
    ]);
    expect(out.map(r => r.service)).toEqual(['Ground']);
  });

  it('🔴 keeps Canada Post even when it quotes no Xpresspost', async () => {
    // The PO box case. Canada Post is the only carrier on this store that
    // delivers to a PO box — hence the "Must use for PO Boxes" note on its
    // option. A strict filter would remove it from any address where Xpresspost
    // is not quoted, leaving that customer to pick Purolator or UPS, neither of
    // which can deliver to them. They pay, and find out days later.
    //
    // So the service preference yields to the carrier being available at all:
    // Expedited comes back, and getRates reports the fallback under
    // shipping.services so it is visible if it stops being rare.
    const out = await quoteServices([
      { object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Expedited Parcel' } },
    ]);
    expect(out.map(r => r.carrier)).toEqual(['Canada Post']);
    expect(out.map(r => r.service)).toEqual(['Expedited Parcel']);
  });

  it('🔴 a rescue is COUNTED, never emailed', () => {
    // It emailed the owner until 2026-10-28, headed like a failure, about a
    // branch whose own comment reads "Not an error: nothing is broken" — and
    // reached occurrence 9 on one Purolator fingerprint first. Same trap as
    // `shipping.clickship.labelshape` at 125 occurrences on a screen headed
    // "failures the store recovered from silently".
    //
    // The omission was provable rather than a matter of taste: `shipping.drift`
    // a few hundred lines below says "`alert: false` for the same reason as
    // `shipping.services`", citing a flag this call did not carry.
    //
    // ⚠️ Read off the COMMENT-STRIPPED source and sliced to this call's own
    // argument object. Both paragraphs around it now contain the string
    // `alert: false` while explaining it, so a raw whole-file match passes
    // against a mutant that deleted the flag and kept the prose — `noComments()`
    // for the eighth time, and "slice to the boundary you mean" beside it.
    // ⚠️ Not the `bare()` of the ClickShip blocks — that is a local declaration
    // inside another describe and is not in scope here.
    const lib = noComments(readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8'));
    const at = lib.indexOf("reportError(\n      'shipping.services'");
    expect(at).toBeGreaterThan(-1);
    const block = lib.slice(at, lib.indexOf('}\n\n', at));
    expect(block.length).toBeLessThan(700);
    expect(block).toMatch(/alert: false/);
    // The detail is what makes the counted row answerable on its own, since
    // record_error keeps only the newest: which service was sold, what the
    // carrier actually quoted, and the rule that rejected it.
    expect(block).toMatch(/rescued: rescued\.map/);
    expect(block).toMatch(/quoted: carrierKept\.map/);
    expect(block).toMatch(/rules: SERVICE_RULES\.map/);
  });
});

describe('per-provider carrier allow-lists', () => {
  // A service each carrier actually sells. These tests are about which CARRIER
  // gets through, so every rate has to survive the service rules in
  // shipServices.ts — otherwise the harness quietly filters out Canada Post and
  // the test reads as a carrier-allowlist failure. There is no single service
  // name that works for all three: Canada Post sells only Xpresspost,
  // Purolator only Express, and UPS only Standard.
  // ⚠️ UPS was 'Express' here until 2026-09-11, matching a service rule that
  // had the UPS decision backwards — so this harness agreed with the bug and
  // the carrier-filtering tests it feeds went on passing. A fixture that
  // encodes the rule it is standing next to cannot contradict it; keep this in
  // step with SERVICE_RULES whenever that changes.
  const okService = (carrier: string) =>
    /canada\s*post/i.test(carrier) ? 'Xpresspost'
    : /purolator/i.test(carrier)    ? 'Express'
    : /ups/i.test(carrier)          ? 'Standard'
    : 'Ground';

  // The store's real rule: Canada Post from Shippo, Purolator and UPS from
  // ClickShip. A single SHIP_CARRIERS cannot express it — it filters the merged
  // list by carrier NAME, and the merged list has no provider on it, so
  // "Purolator" either passes from both providers or from neither. Which one
  // quoted it is the part that decides whether the label can be bought:
  // Purolator has no carrier account in Shippo at all, and UPS quotes there but
  // refuses to sell a label on this account.

  /** Both providers on, each answering with the carriers named. */
  function bothProviders(shippo: string[], clickship: string[]) {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    process.env.CLICKSHIP_API_KEY = 'cs_test_key';
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
    process.env.CLICKSHIP_API_BASE = CS_BASE;
    goodOrigin();

    vi.stubGlobal('fetch', vi.fn().mockImplementation((url: string) => {
      const u = String(url);
      if (u.startsWith(CS_BASE)) {
        if (u.endsWith('/rate')) return Promise.resolve(reply(202, { request_id: 'req_1' }));
        return Promise.resolve(reply(200, {
          status: { done: true },
          rates: clickship.map((c, i) => ({
            carrier_name: c, service_name: okService(c), service_id: `svc_${i}`,
            total: { currency: 'CAD', value: String(2000 + i * 100) }, transit_time_days: 4,
          })),
        }));
      }
      if (u.includes('/shipments')) {
        return Promise.resolve(reply(201, {
          rates: shippo.map((c, i) => ({
            object_id: `r${i}`, provider: c, servicelevel: { name: okService(c) },
            amount: String(18 + i), currency: 'CAD', estimated_days: 7,
          })),
        }));
      }
      return Promise.resolve(reply(500, {}));
    }));
  }

  const carriersOf = async () =>
    [...new Set((await withFakeClock(() => getRates(CS_SHIPMENT()))).map(r => r.carrier))].sort();

  it('lets the same carrier through from one provider and not the other', async () => {
    // The reported problem, stated exactly: Shippo was returning Purolator.
    process.env.SHIPPO_CARRIERS = 'Canada Post';
    process.env.CLICKSHIP_CARRIERS = 'Purolator,UPS';
    bothProviders(['Canada Post', 'Purolator'], ['Purolator', 'UPS']);
    expect(await carriersOf()).toEqual(['Canada Post', 'Purolator', 'UPS']);
  });

  it('drops a carrier the provider is not allowed to sell', async () => {
    // UPS quotes cheapest in Shippo and cannot be bought there, so it must not
    // survive from that provider even while it is allowed from ClickShip.
    process.env.SHIPPO_CARRIERS = 'Canada Post';
    process.env.CLICKSHIP_CARRIERS = 'Purolator,UPS';
    bothProviders(['Canada Post', 'UPS'], ['Purolator']);
    expect(await carriersOf()).toEqual(['Canada Post', 'Purolator']);
  });

  it('falls back to SHIP_CARRIERS for a provider with no list of its own', async () => {
    // Backwards compatibility is the safety property here: a deployment that
    // sets neither new variable must behave exactly as it did before.
    process.env.SHIP_CARRIERS = 'Canada Post';
    bothProviders(['Canada Post', 'UPS'], ['Purolator']);
    expect(await carriersOf()).toEqual(['Canada Post']);
  });

  it('a provider list overrides SHIP_CARRIERS rather than narrowing it', async () => {
    // Intersecting the two would make Purolator unreachable, since the global
    // list names only Canada Post — and the override would silently do nothing.
    process.env.SHIP_CARRIERS = 'Canada Post';
    process.env.CLICKSHIP_CARRIERS = 'Purolator';
    bothProviders(['Canada Post'], ['Purolator']);
    expect(await carriersOf()).toEqual(['Canada Post', 'Purolator']);
  });

  it('reads the list in force, and says which variable it came from', async () => {
    const { carrierAllowlistFor } = await import('./shipping');
    process.env.SHIP_CARRIERS = 'Canada Post';
    expect(carrierAllowlistFor('clickship')).toEqual({
      source: 'SHIP_CARRIERS', raw: 'Canada Post', entries: ['canada post'],
    });
    process.env.CLICKSHIP_CARRIERS = ' Purolator , UPS ';
    expect(carrierAllowlistFor('clickship')).toEqual({
      source: 'CLICKSHIP_CARRIERS', raw: 'Purolator , UPS', entries: ['purolator', 'ups'],
    });
    // Shippo is unaffected by ClickShip's override.
    expect(carrierAllowlistFor('shippo').source).toBe('SHIP_CARRIERS');
  });

  it('the diagnostics read their own provider\'s list', async () => {
    // A check that reports the other provider's filter names carriers this one
    // never offers — the same class of mistake as diagnoseShipping describing
    // Shippo's response while checkout offered an unbuyable carrier.
    process.env.SHIPPO_CARRIERS = 'Canada Post';
    process.env.CLICKSHIP_CARRIERS = 'Purolator,UPS';
    goodOrigin();

    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    stubShippo(201, { rates: [], messages: [] });
    expect((await diagnoseShipping()).allowlist).toEqual({
      source: 'SHIPPO_CARRIERS', raw: 'Canada Post', entries: ['canada post'],
    });

    process.env.CLICKSHIP_API_KEY = 'cs_test_key';
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_net_terms';
    process.env.CLICKSHIP_API_BASE = CS_BASE;
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [
        { carrier_name: 'Purolator', service_name: 'Express', service_id: 's1', total: { currency: 'CAD', value: '2313' } },
        { carrier_name: 'Canada Post', service_name: 'Xpresspost', service_id: 's2', total: { currency: 'CAD', value: '1885' } },
      ] } },
    });
    const cs = await withFakeClock(() => diagnoseClickship());
    expect(cs.allowlist.source).toBe('CLICKSHIP_CARRIERS');
    expect(cs.offered).toEqual(['Purolator']);
    expect(cs.blocked).toEqual(['Canada Post']);
  });
});

describe('clickshipFieldErrors names what Freightcom complained about', () => {
  // 🔴 Its rejection body carries the field name as a KEY inside `data`, and the
  // only human-readable part is "bad or missing data". Four separate failures in
  // this integration have needed a trip to error_log to read that key — the
  // destination phone, contact_name, the rate-time email_addresses, and a UPS
  // booking. Surfacing it puts the cause in front of whoever hit the failure.
  it('reads the real rejection shape', async () => {
    const { clickshipFieldErrors } = await import('./shipping');
    expect(clickshipFieldErrors({
      message: 'bad or missing data',
      data: { 'details.origin.contact_name': 'contact-name-required' },
    })).toEqual(['details.origin.contact_name (contact-name-required)']);
  });

  it('handles several fields at once', async () => {
    const { clickshipFieldErrors } = await import('./shipping');
    const out = clickshipFieldErrors({
      data: { 'details.destination.phone_number': 'required', 'details.origin.name': 'required' },
    });
    expect(out).toHaveLength(2);
    expect(out[0]).toContain('phone_number');
  });

  it('degrades quietly on any shape it does not recognise', async () => {
    // This runs inside an error path. Throwing here would replace a useful
    // message with a stack trace, and nothing in this repo has ever seen the
    // real API — so an unexpected envelope must mean "no extra detail".
    const { clickshipFieldErrors } = await import('./shipping');
    for (const junk of [null, undefined, {}, { data: null }, { data: 'nope' }, { data: [1, 2] }, 'string', 42]) {
      expect(clickshipFieldErrors(junk), JSON.stringify(junk)).toEqual([]);
    }
  });

  it('names a field even when the reason is empty', async () => {
    const { clickshipFieldErrors } = await import('./shipping');
    expect(clickshipFieldErrors({ data: { 'details.origin.postal_code': '' } }))
      .toEqual(['details.origin.postal_code']);
  });

  it('is bounded, so one rejection cannot fill the message', async () => {
    const { clickshipFieldErrors } = await import('./shipping');
    const many = Object.fromEntries([...Array(30)].map((_, i) => [`f${i}`, 'required']));
    expect(clickshipFieldErrors({ data: many }).length).toBeLessThanOrEqual(6);
  });
});

describe('the ClickShip check reports what the Shippo one does', () => {
  // Asked for after the Purolator/UPS booking failure, when the screen said
  // "Payment method ID: present" and "ClickShip is quoting" while every label
  // purchase was being refused. Neither statement was wrong; between them they
  // just could not describe the fault.

  it('prints the whole resolved origin, not only which fields are empty', async () => {
    // 🔴 The check this exists for: `missingFrom` cannot tell you the country
    // says "Canada" instead of "CA", and that is the class of value Freightcom
    // accepts when rating and rejects when booking.
    clickshipOn();
    process.env.SHIP_FROM_COUNTRY = 'Canada';
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    // Shows what the CARRIER receives, which is the normalised code — and the
    // warning names the raw variable, so the misconfiguration is still visible
    // without the report lying about what was sent.
    expect(d.from.country).toBe('CA');
    expect(d.warning).toMatch(/"Canada"/);
    expect(d.from.street1).toBe('3206 Arrowsmith Rd');
    expect(d.missingFrom).toEqual([]);
  });

  it('verifies the payment method id against the account, not against itself', async () => {
    // "present" only ever meant "the variable is not empty". The id is read at
    // BUY time only, so a wrong one quotes perfectly and refuses every booking —
    // which is exactly how this presented.
    clickshipOn();
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_does_not_exist';
    stubClickship({
      methods: { status: 200, body: { 'payment-methods': [{ id: 'pm_real', nickname: 'Amazon' }] } },
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.paymentMethod.checked).toBe(true);
    expect(d.paymentMethod.found).toBe(false);
    expect(d.paymentMethod.count).toBe(1);
    // And it must WARN rather than error: rating genuinely works, which is the
    // dangerous state — nothing looks broken until a purchase fails.
    expect(d.error).toBeNull();
    expect(d.warning).toMatch(/not one of the 1 payment method/);
  });

  it('says the id is fine when the account confirms it', async () => {
    clickshipOn();
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_real';
    stubClickship({
      methods: { status: 200, body: { 'payment-methods': [{ id: 'pm_real' }] } },
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.paymentMethod.found).toBe(true);
    // Not `warning === null`: with no CLICKSHIP_CARRIERS set the allow-everything
    // warning fires, and legitimately. What must be absent is the billing one.
    expect(d.warning ?? '').not.toMatch(/payment method/i);
  });

  it('reports the HTTP status and poll count', async () => {
    // 202 is what success looks like here — Freightcom accepts and is then
    // polled — so a check that expected 200 would call a healthy setup broken.
    const { out: _o, ...rest } = await csQuote();
    void _o; void rest;
    clickshipOn();
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.httpStatus).toBe(202);
    expect(d.polls).toBeGreaterThan(0);
  });

  it('names the currency when the account quotes the wrong one', async () => {
    // Recorded before the STORE_CURRENCY filter drops them, or this reports the
    // useless "no rates" for a fully working account set up in USD.
    clickshipOn();
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [
        { ...CS_RATE, total: { currency: 'USD', value: '1885' } },
      ] } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.currencies).toEqual(['USD']);
    expect(d.rateCount).toBe(0);
    expect(d.error).toMatch(/quoted in USD/);
  });

  it('quotes Freightcom\'s own field-error map back', async () => {
    // Its rejections put the offending field in `data` as a key and nothing
    // readable in `message`, so this is the only useful part of the response.
    clickshipOn();
    stubClickship({
      rateSubmit: { status: 400, body: { message: 'bad or missing data', data: { 'details.origin.postal_code': 'required' } } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.httpStatus).toBe(400);
    expect(d.messages.join(' ')).toMatch(/details\.origin\.postal_code/);
    expect(d.error).toMatch(/HTTP 400/);
  });

  it('flags the sandbox base, which quotes happily and means nothing', async () => {
    clickshipOn();
    // The real sandbox host. Note the `customer-` prefix — it differs from live
    // by more than the ssd-test part, which is why this is matched on the
    // distinctive fragment rather than reconstructed.
    process.env.CLICKSHIP_API_BASE = 'https://customer-external-api.ssd-test.freightcom.com';
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    expect(d.baseIsTest).toBe(true);
    expect(d.warning).toMatch(/sandbox/i);
  });

  it('still uses the real rate path rather than its own request', async () => {
    // The rule this file states twice: a diagnostic that assembles a
    // near-identical body can pass while checkout fails. The trace is how the
    // internals are reported without a second request.
    const lib = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    expect(lib).toMatch(/await clickshipRates\(shipment, trace\)/);
    expect(lib.match(/fetch\(`\$\{clickshipBase\(\)\}\/rate`/g)?.length ?? 0).toBe(1);
  });
});

describe('the two carrier checks read the same way', () => {
  // Asked for directly: "make the design identical". Two diagnostics answering
  // the same question about different providers should not need to be read
  // differently — and the asymmetry was not cosmetic, it was why the ClickShip
  // screen could not describe a booking failure.
  const PANEL = readFileSync(new URL('../app/admin/dev/DevPanel.tsx', import.meta.url), 'utf8');

  it('both offer a button labelled Run check', () => {
    expect(PANEL.match(/'Run check'/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    // The old label is gone, so neither check reads as the lesser of the two.
    expect(PANEL).not.toMatch(/Check ClickShip/);
    // Both busy states say the same thing too.
    expect(PANEL.match(/'Checking…'/g)?.length ?? 0).toBe(2);
  });

  it('both use the same three-card layout', () => {
    // Configuration, an account lookup, then the test request — in that order,
    // twice.
    const headings = [...PANEL.matchAll(/<h3 style=\{\{ fontSize: 14[^>]*>([^<]+)</g)].map(m => m[1].trim());
    expect(headings.filter(h => h === 'Configuration')).toHaveLength(2);
    expect(headings.filter(h => h === 'Test rate request')).toHaveLength(2);
    // The account-lookup card differs by provider: carrier accounts for Shippo,
    // the payment method for ClickShip. Both turn "present" into a fact.
    expect(headings).toContain('Carriers connected to Shippo');
    expect(headings).toContain('Payment method');
  });

  it('both prompt the same way before they have run', () => {
    expect(PANEL.match(/Press <strong>Run check<\/strong>/g)?.length ?? 0).toBe(2);
  });

  it('both separate a warning from an error in the summary banner', () => {
    // `live && !warn` is the three-state banner: working, working-but-wrong,
    // not working. The middle one is the dangerous state.
    expect(PANEL.match(/live && !warn \? 'var\(--ok\)' : 'var\(--warn\)'/g)?.length ?? 0).toBe(2);
  });

  it('a PASSING check is not painted in the brand red', () => {
    // 🔴 This assertion used to demand `var(--forest)` for the healthy state —
    // it encoded the bug. The brand red is this site's stop/danger colour
    // everywhere else, so "Live rates are working" rendered as a red bar and
    // was reported as an error on the shipping screen. Rewritten here rather
    // than deleted: the property it existed for (three states, warning kept
    // separate from error) is still true and still checked above.
    expect(PANEL).not.toMatch(/live && !warn \? 'var\(--forest\)'/);
    // And the success token has to be a real one, or the border disappears and
    // the healthy state becomes indistinguishable from no border at all.
    expect(readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8'))
      .toMatch(/--ok:\s*#[0-9a-f]{6}/i);
  });
});

describe('SHIP_FROM_COUNTRY is normalised to an ISO-2 code', () => {
  // 🔴 The bug this exists for, and it cost most of a day. The variable was set
  // to "Canada" instead of "CA". Freightcom stopped treating the origin as
  // Canadian, decided the shipment was international, and refused EVERY booking
  // with {"customs_invoice":"required"} on a Nanaimo-to-Ontario parcel — while
  // rating carried on returning 23 rates across 7 carriers, and Shippo
  // tolerated it too so Canada Post kept working. Nothing on any screen said
  // the country was the problem.

  it('maps the long forms people actually type', async () => {
    const { normalizeCountry } = await import('./shipping');
    expect(normalizeCountry('Canada')).toBe('CA');
    expect(normalizeCountry('canada')).toBe('CA');
    expect(normalizeCountry('  CANADA  ')).toBe('CA');
    expect(normalizeCountry('United States')).toBe('US');
    expect(normalizeCountry('USA')).toBe('US');
  });

  it('passes a real code through, uppercased', async () => {
    const { normalizeCountry } = await import('./shipping');
    expect(normalizeCountry('CA')).toBe('CA');
    expect(normalizeCountry('ca')).toBe('CA');
    expect(normalizeCountry(' gb ')).toBe('GB');
  });

  it('does not invent a code for something it does not recognise', async () => {
    // Guessing would be worse than letting the carrier reject it and say so.
    const { normalizeCountry } = await import('./shipping');
    expect(normalizeCountry('Freedonia')).toBe('Freedonia');
    expect(normalizeCountry('')).toBe('');
  });

  it('reaches the ClickShip request as a code, whatever the variable says', async () => {
    // The end that matters: what Freightcom is actually sent.
    clickshipOn();
    process.env.SHIP_FROM_COUNTRY = 'Canada';
    const { fetchMock } = await csQuote();
    expect(detailsSentTo(fetchMock, '/rate').origin.address.country).toBe('CA');
  });

  it('still flags the variable, so the misconfiguration is not just hidden', async () => {
    const { countryNeedsFixing } = await import('./shipping');
    expect(countryNeedsFixing('Canada')).toBe(true);
    expect(countryNeedsFixing('ca')).toBe(true);
    expect(countryNeedsFixing('CA')).toBe(false);
    expect(countryNeedsFixing('')).toBe(false);
  });

  it('the ClickShip check warns while the value is still long', async () => {
    clickshipOn();
    process.env.SHIP_FROM_COUNTRY = 'Canada';
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    const d = await withFakeClock(() => diagnoseClickship());
    // Working, and wrong — a warning rather than an error, because rating is
    // genuinely fine and that is what made this so hard to see.
    expect(d.rateCount).toBe(1);
    expect(d.warning).toMatch(/SHIP_FROM_COUNTRY/);
    expect(d.warning).toMatch(/customs_invoice/);
  });
});

// ── describeParcel: what the check tells a human ────────────────────────────
//
// 🔴 Built 2026-09-16, after the owner reported Purolator still being too high
// and asked whether the dimensions had been changed at all. The code was right
// and deployed — and there was NO WAY TO SEE THAT from any screen, so the only
// way to answer was to re-quote sizes by hand in his own ClickShip account.
// Same shape as the SHIP_FROM_COUNTRY incident, which cost a day: the report
// listed which origin fields were EMPTY and never what the non-empty ones
// contained. A diagnostic that reports only absences cannot find a wrong value.
describe('describeParcel', () => {
  it('prints the size in inches AND the units actually sent', async () => {
    const { describeParcel } = await import('./shipping');
    const p = describeParcel(1);
    // Both, because the mailer is spec'd in inches and SENT in centimetres —
    // and it is the centimetre figure the carrier rounds up, so a report that
    // printed only the familiar one could not have shown this fault.
    expect(p.size).toContain('22 × 15 × 5 cm');
    expect(p.size).toMatch(/^[\d.]+ × [\d.]+ × [\d.]+ in/);
  });

  it('🔴 reports the tier the carrier BILLS, not just the weight declared', async () => {
    // The number the whole fault turned on: a 0.55 lb parcel in a 1.05 lb box
    // is charged at 2 lb, and reading the weight alone says nothing about it.
    const { describeParcel } = await import('./shipping');
    const p = describeParcel(1);
    expect(p.weightLb).toBeLessThan(1);
    expect(p.volumetricLb).toBeLessThan(1);
    expect(p.billedLb).toBe(1);
  });

  it('🔴 warns when the BOX alone pushes past a tier', async () => {
    // 🔑 Driven with synthetic numbers, because with the box correctly sized
    // this branch is UNREACHABLE through the real constants — deleting it fails
    // nothing otherwise, and it is the very line that would have caught the
    // Purolator overcharge. The same reason billedTierLb is exported.
    const { parcelWarnings, describeParcel } = await import('./shipping');
    const noEnv = { base: '', perItem: '', max: '' };
    const bad = parcelWarnings(1.05, 0.55, noEnv) || '';
    expect(bad).toMatch(/BOX alone measures 1\.05 lb/);
    expect(bad).toMatch(/at least the 2 lb tier/);
    // The contents driving it is a different sentence — one says re-size the
    // mailer, the other says take something out of it.
    expect(parcelWarnings(0.78, 2.2, noEnv) || '').toMatch(/declared WEIGHT/);
    // Healthy stays silent, or the warnings become noise nobody reads.
    expect(parcelWarnings(0.78, 0.55, noEnv)).toBeNull();
    // And the real parcel today is the healthy case.
    const p = describeParcel(1);
    expect(p.warning ?? '').not.toMatch(/BOX alone/);
    // With real margin under the line rather than at it — the box the carrier
    // rounds up to must still be a 1 lb box. See "stays in the 1 lb tier
    // however the carrier ROUNDS IT UP".
    expect(p.volumetricLb).toBeLessThan(0.8);
  });

  it('🔴 bills on the GREATER of the box and the contents', async () => {
    // The half the whole fault turned on, and unobservable through
    // describeParcel() now that the box is correctly sized — both weights sit
    // under a pound, so the max() can be deleted without failing anything.
    // Pinned on synthetic values for that reason.
    const { billedTierLb } = await import('./shipping');
    expect(billedTierLb(1.05, 0.55)).toBe(2);   // the box wins — the real bug
    expect(billedTierLb(0.78, 2.20)).toBe(3);   // the contents win
    expect(billedTierLb(0.78, 0.55)).toBe(1);   // both under, floor of 1
    expect(billedTierLb(0, 0)).toBe(1);         // never quotes a 0 lb tier
  });

  it('⚠️ names a weight override, because that half IS still env-settable', async () => {
    // The dimensions are code constants now; the weight is not. A base weight
    // set once in Vercel and forgotten is the remaining way this can be wrong
    // with nothing on screen showing it.
    vi.resetModules();
    process.env.SHIP_PARCEL_BASE_KG = '0.9';
    try {
      const { describeParcel } = await import('./shipping');
      const p = describeParcel(1);
      expect(p.weightEnv.base).toBe('0.9');
      expect(p.warning || '').toMatch(/overridden in the environment/i);
      // 0.9 + 0.05 = 0.95 kg = 2.09 lb, so it must also report the tier jump.
      expect(p.billedLb).toBeGreaterThan(1);
    } finally {
      delete process.env.SHIP_PARCEL_BASE_KG;
      vi.resetModules();
    }
  });

  it('🔴 both checks report it — "for all couriers" is only answerable if both do', async () => {
    const src = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    // Each function's own body, bounded by the next top-level `export`, so a
    // single call in one of them cannot satisfy the check for both.
    const body = (name: string) => {
      const start = src.indexOf(`export async function ${name}`);
      expect(start, `${name} not found`).toBeGreaterThan(-1);
      const end = src.indexOf('\nexport ', start + 1);
      return src.slice(start, end < 0 ? undefined : end);
    };
    expect(body('diagnoseShipping'), 'Shippo check').toContain('describeParcel(');
    expect(body('diagnoseClickship'), 'ClickShip check').toContain('describeParcel(');
  });
});

// ── Residential: one provider was asked, the other never was ───────────────
//
// 🔴 `residential: true` was hardcoded in the ClickShip destination and has no
// counterpart in the Shippo body at all. So Purolator and UPS quoted a
// residential surcharge that Canada Post was never asked about, `bestRateChoices()`
// then ranked all three on price, and "cheapest" quietly meant "the one we asked
// to do less" — the exact reasoning already written down for SHIP_SIGNATURE one
// field along, and missed here.
//
// The owner reported the symptom from 2026-09-15 onward: his own ClickShip quote
// was $33.92 while the customer was charged $37.67. The $3.75 gap is the size of
// a Purolator residential surcharge, and an exact match.
describe('residential surcharge', () => {
  it('🔴 is NOT declared by default, matching Shippo', async () => {
    vi.resetModules();
    const { default: _ } = { default: null } as { default: null };
    void _;
    const src = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    // Never hardcoded again — that is the whole defect.
    expect(src).not.toMatch(/residential: true/);
    expect(src).toMatch(/residential: clickshipResidential\(\)/);
    // Default false: the env var has to say `true` to opt in.
    expect(src).toMatch(/SHIP_RESIDENTIAL[\s\S]{0,120}=== 'true'/);
  });

  it('⚠️ Shippo is still never asked, so the two stay comparable', async () => {
    // If this ever changes, the flag must go on BOTH providers in the same
    // edit — the defect was never the surcharge, it was one carrier bearing it
    // alone while a price comparison ranked all three.
    const src = readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8');
    const body = src.slice(src.indexOf('function shippoShipmentBody'));
    const fn = body.slice(0, body.indexOf('\nasync function') > 0 ? body.indexOf('\nasync function') : 2000);
    expect(fn).not.toMatch(/residential/);
  });

  it('opts in through the environment when the owner wants it back', async () => {
    vi.resetModules();
    process.env.SHIP_RESIDENTIAL = 'true';
    try {
      const { diagnoseClickship } = await import('./shipping');
      // The check reports it, so a surcharge can never again be applied with
      // nothing on screen saying so.
      const d = await diagnoseClickship();
      expect(d.surcharges.residential).toBe(true);
    } finally {
      delete process.env.SHIP_RESIDENTIAL;
      vi.resetModules();
    }
  });

  it('🔴 the ClickShip check reports it either way', async () => {
    vi.resetModules();
    const { diagnoseClickship } = await import('./shipping');
    const d = await diagnoseClickship();
    expect(d.surcharges.residential).toBe(false);
    expect(d.surcharges.signature).toBe('not-required');
  });
});

// ── "Why are the rates too high?" needs a service-by-service answer ─────────
// 🔴 The ClickShip check reported carrier NAMES and nothing else, so nobody
// could see what Freightcom quoted, at which service, for how much, or which of
// them our own rules dropped. Kyle spent days comparing two numbers that could
// not be lined up (2026-09-17: "we are still checking it why the rates are
// high"). It matters most for the services we deliberately DON'T sell —
// Purolator is Express only — because a cheaper Ground quote can be dropped by
// us and look exactly like Freightcom being expensive.

describe('the ClickShip check shows every quote and whether we sell it', () => {
  const bare = () => readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('records the price, not just the carrier name', () => {
    const lib = bare();
    expect(lib).toMatch(/d\.quotes = rates\.map\(/);
    const at = lib.indexOf('d.quotes = rates.map(');
    const block = lib.slice(at, at + 900);
    expect(block).toMatch(/amount: r\.amount/);
    expect(block).toMatch(/service: r\.service/);
    expect(block).toMatch(/carrier: r\.carrier/);
  });

  it('🔴 marks a rate we chose NOT to offer, and says which rule did it', () => {
    // `sold: false` is the whole point — it means we had this price and did not
    // show it. Without the reason the screen raises a question it cannot answer.
    const lib = bare();
    const at = lib.indexOf('d.quotes = rates.map(');
    const block = lib.slice(at, at + 900);
    expect(block).toMatch(/sold: carrierOk && serviceOk/);
    expect(block).toMatch(/serviceAllowed\(r\.carrier, r\.service\)/);
    expect(block).toMatch(/carrierAllowed\(r\.carrier, allow\)/);
  });

  it('⚠️ reports the reasons in the order getRates APPLIES them', () => {
    // Carrier allow-list first, then the service rule. A screen that reports
    // them in a different order than the code applies them eventually names the
    // wrong one on a rate that fails both.
    const lib = bare();
    const at = lib.indexOf('d.quotes = rates.map(');
    const block = lib.slice(at, at + 900);
    // ⚠️ Both must be PRESENT before their order means anything. The first
    // version asserted only `indexOf(a) < indexOf(b)` and a mutant that deleted
    // `!carrierOk` entirely walked straight through, because indexOf returns
    // -1 and -1 is less than everything. An ordering check on a value that may
    // not exist is not an ordering check.
    expect(block).toContain('!carrierOk');
    expect(block).toContain('!serviceOk');
    expect(block.indexOf('!carrierOk')).toBeLessThan(block.indexOf('!serviceOk'));
  });

  it('uses the RULE’s own wording rather than a sentence built here', () => {
    // So the screen and the rule cannot describe the same policy differently.
    const lib = bare();
    const at = lib.indexOf('d.quotes = rates.map(');
    // ⚠️ Lazy across the whole call, not `[^)]*` — the finder is an arrow
    // function carrying its own parens, so a "not a )" match stops dead at the
    // first inner one and reports correct code as missing. The same slip the
    // formField() helper in addressUnit.test.ts records.
    expect(lib.slice(at, at + 900)).toMatch(/SERVICE_RULES\.find\([\s\S]*?\)\?\.why/);
  });

  it('the panel renders the price and strikes through what is not sold', () => {
    const panel = readFileSync(new URL('../app/admin/dev/DevPanel.tsx', import.meta.url), 'utf8')
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
    expect(panel).toMatch(/d\.quotes\.map\(/);
    expect(panel).toMatch(/\$\{?q\.amount\.toFixed\(2\)/);
    expect(panel).toMatch(/line-through/);
    expect(panel).toMatch(/not sold/);
  });
});

// ── what Freightcom actually returns per rate ───────────────────────────────
//
// 🔴 Kristine, 2026-09-26, of the 2 lb dimensional weight: *"is it possible
// its because of the API?"* It is — and NOTHING in this repo could answer it.
// `describeParcel()` reports our own arithmetic on the 139 in³/lb divisor, so
// the check reads "1 lb" whatever the carrier bills, and `clickshipRates()`
// maps five fields off each rate and discards the rest. If Freightcom states a
// billed weight, it has been arriving and being thrown away all along.
//
// 🔑 Third time in this integration that the answer was already in the
// response — the 4x6 label size, `SHIP_FROM_PHONE`, the card nicknames. Read
// what a provider returns before theorising about what to send it.
describe('ClickShip rate fields reach the diagnostic', () => {
  it('🔴 finds a NESTED weight, because the request nests its measurements', async () => {
    const { clickshipRateWeights } = await import('./shipping');
    // The shape we SEND is { unit, value }, so a reply almost certainly
    // answers in kind — and a top-level-only read prints "[object Object]"
    // for the one field worth having.
    const out = clickshipRateWeights({
      billed_weight: { unit: 'lb', value: 1 },
      total: { currency: 'CAD', value: '1833' },
    });
    expect(out).toContain('billed_weight.unit=lb');
    expect(out).toContain('billed_weight.value=1');
    // The price is not a weight and must not be dredged up as one.
    expect(out.join(' ')).not.toMatch(/currency|1833/);
  });

  it('🔴 matches on the NAME, not a list of names we guessed', async () => {
    // Nothing here has ever seen this response. Hardcoding `billed_weight`
    // and missing `chargeable_weight` would report "Freightcom sends no
    // weight" — a false negative on the exact question being asked.
    const { clickshipRateWeights } = await import('./shipping');
    for (const key of ['chargeable_weight', 'dim_weight', 'billableWeight', 'measurements']) {
      const out = clickshipRateWeights({ [key]: 2 });
      expect(out, key).toEqual([`${key}=2`]);
    }
  });

  it('is bounded, so a fat response cannot bloat the report', async () => {
    const { clickshipRateWeights } = await import('./shipping');
    const fat: Record<string, unknown> = {};
    for (let i = 0; i < 40; i++) fat[`weight_${i}`] = 'x'.repeat(200);
    const out = clickshipRateWeights(fat);
    expect(out.length).toBeLessThanOrEqual(12);
    for (const line of out) expect(line.length).toBeLessThan(80);
  });

  it('🔴 is filled by the REAL rate path, not a second request', async () => {
    // The whole design of ClickshipTrace: a diagnostic that assembles its own
    // near-identical body can pass while checkout fails. So the keys reported
    // have to be the keys checkout itself saw.
    const { clickshipRates } = await import('./shipping') as unknown as {
      clickshipRates?: unknown;
    };
    // clickshipRates is module-private, so drive it through diagnoseClickship,
    // which is the only exported caller that carries a trace.
    expect(clickshipRates).toBeUndefined();
    clickshipOn();
    stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: {
        status: 200,
        body: { status: { done: true }, rates: [{ ...CS_RATE, billed_weight: { unit: 'lb', value: 2 } }] },
      },
    });
    const { diagnoseClickship } = await import('./shipping');
    const d = await withFakeClock(() => diagnoseClickship());
    // ⚠️ FLAT on the ClickShip diagnosis — the Shippo one nests its rate
    // request under `test`. The first version of this test read `d.test` and
    // caught the defaults having been added to the wrong normaliser, where
    // they would have blanked the whole dev page on an older response.
    expect(d.rateKeys).toContain('carrier_name');
    expect(d.rateKeys).toContain('billed_weight');
    expect(d.rateWeights).toContain('billed_weight.value=2');
  });

  it('🔴 writes NOTHING to error_log, on a successful quote', async () => {
    // `shipping.clickship.labelshape` reached 125 occurrences at the top of a
    // screen headed "failures the store recovered from silently" by firing on
    // every success. A log whose loudest row is not a failure is one nobody
    // reads — so this rides the trace, which is only rendered when somebody
    // presses Run check.
    const reports: string[] = [];
    vi.doMock('./report', () => ({
      reportError: (scope: string) => { reports.push(scope); },
    }));
    const { out } = await csQuote([{ ...CS_RATE, billed_weight: { unit: 'lb', value: 2 } }]);
    expect(out.length).toBe(1);
    expect(reports).toEqual([]);
    vi.doUnmock('./report');
  });
});

/**
 * 🔴 The Freightcom token is TRIMMED before it reaches the header.
 *
 * Vercel's env field keeps a pasted trailing newline and does not show it —
 * the trap `DEVELOPER_PASSWORD` cost a day on. Here it is worse: the value goes
 * straight into `Authorization`, and Freightcom answers **403 Forbidden**,
 * which is byte-for-byte what a revoked token gets. So without the trim the one
 * thing `/admin/dev` → Shipping cannot tell you is whether the token is dead or
 * merely has a newline on it, and re-pasting a good token loops forever.
 *
 * Found 2026-11-02, while diagnosing a real 403 on a token that had genuinely
 * expired — the trim was not that outage's cause, it was the thing that would
 * have made fixing it unfalsifiable.
 */
describe('the ClickShip token is trimmed', () => {
  it('🔴 a pasted trailing newline never reaches the Authorization header', async () => {
    // NOT through csQuote(): it calls clickshipOn() itself, which would put the
    // clean fixture key back and leave this asserting nothing.
    clickshipOn();
    process.env.CLICKSHIP_API_KEY = 'cs_live_token\n';
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    await withFakeClock(() => getRates(CS_SHIPMENT()));
    const auth = fetchMock.mock.calls
      .map(c => (c[1] as { headers?: Record<string, string> } | undefined)?.headers?.Authorization)
      .filter(Boolean);
    expect(auth.length).toBeGreaterThan(0);
    for (const a of auth) expect(a).toBe('cs_live_token');
  });

  it('🔴 a whitespace-only key counts as NOT configured', () => {
    // Otherwise `providersEnabled().clickship` is true, ClickShip is asked on
    // every order, and every request 403s — a provider that is "on" and can
    // never answer, which is the silent half of this outage.
    process.env.CLICKSHIP_API_KEY = '   ';
    process.env.CLICKSHIP_PAYMENT_METHOD_ID = 'pm_1';
    expect(providersEnabled().clickship).toBe(false);
  });

  it('🔴 nothing reads the raw variable except the resolver', () => {
    // One implementation, or a site that kept the raw read sends the untrimmed
    // value while every other site reports the key as fine.
    const lib = noComments(readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8'));
    const raw = [...lib.matchAll(/process\.env\.CLICKSHIP_API_KEY/g)];
    expect(raw.length, 'a raw CLICKSHIP_API_KEY read crept back in').toBe(1);
    expect(lib).toMatch(/function clickshipKey\(\)[^\n]*\.trim\(\)/);
  });
});

/**
 * 🔴 A hyphenated postal code reaches the carriers WITHOUT its hyphen.
 *
 * Canada Post's schema type is six characters and nothing else, and Shippo
 * passes the value through — so `L5H-0A9` came back
 * "postal-code is not a valid instance of type PostalCodeType" and Canada Post
 * quoted nothing. `CA_POSTAL` accepts `[ -]?` on purpose, so the address
 * validates and the customer sees nothing wrong; the only consequence is a
 * short carrier list, and with Canada Post gone the allow-list drops UPS and
 * the order silently pays the flat rate.
 *
 * Found live 2026-11-02: 13 × `shipping.shippo.carrier` beside 10 ×
 * `shipping.carriers`, both naming the same cause.
 */
describe('the postal code a carrier is given', () => {
  const hyphenated = () => ({
    ...CS_SHIPMENT(),
    to: { ...CS_TO, postal: 'L5H-0A9' },
  });

  it('🔴 Shippo gets the six characters, not the hyphen', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_k';
    delete process.env.CLICKSHIP_API_KEY;
    goodOrigin();
    const fetchMock = stubShippo(200, { rates: [] });
    await getRates(hyphenated());
    const body = JSON.parse(rateCalls(fetchMock)[0][1].body);
    expect(body.address_to.zip).toBe('L5H0A9');
  });

  it('🔴 ClickShip gets it too — one boundary is not a fix', async () => {
    clickshipOn();
    const fetchMock = stubClickship({
      rateSubmit: { status: 202, body: { request_id: 'req_1' } },
      ratePoll: { status: 200, body: { status: { done: true }, rates: [CS_RATE] } },
    });
    await withFakeClock(() => getRates(hyphenated()));
    const submit = fetchMock.mock.calls.find(c => String(c[0]).endsWith('/rate'));
    const body = JSON.parse(String((submit?.[1] as { body?: string })?.body ?? '{}'));
    expect(body.details.destination.address.postal_code).toBe('L5H0A9');
  });

  it('⚠️ a space is normalised too — that is the form the ORDER stores', () => {
    // `formatPostal()` writes `A1A 1A1` onto the order, and the re-quote reads
    // it back, so the stored form has to survive the same boundary.
    expect(normalizePostal('L5H 0A9')).toBe('L5H0A9');
  });

  it('⚠️ a value that is NOT a Canadian postal code passes through untouched', () => {
    // A US ZIP+4's hyphen is meaningful. Stripping it would corrupt an address
    // this store does not ship to today but might — the `normalizeCountry()`
    // rule: pass an unrecognised value through rather than inventing one.
    const lib = noComments(readFileSync(new URL('./shipping.ts', import.meta.url), 'utf8'));
    const fn = lib.slice(lib.indexOf('function carrierPostal'));
    expect(fn.slice(0, 220)).toMatch(/isCanadianPostal\(\s*s\s*\)\s*\?\s*normalizePostal\(\s*s\s*\)\s*:\s*s/);
  });
});
