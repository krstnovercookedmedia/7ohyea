import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  diagnoseShipping, bestRateChoices, refundLabel, shippoKeyKind, buyLabel, getRates,
  shipFrom, defaultParcel, clickshipShipDate, type ShipRate,
} from './shipping';
import { SITE } from '../config/site';

// The point of the diagnostic is to distinguish failure modes that all look
// identical to a customer (flat $12 shipping). These cover each one, because in
// practice they're reached only by misconfiguring a live Shippo account.

const ENV_KEYS = [
  'SHIPPO_API_KEY', 'SHIP_FROM_STREET', 'SHIP_FROM_CITY', 'SHIP_FROM_PROVINCE',
  'SHIP_FROM_POSTAL', 'SHIP_FROM_COUNTRY', 'STORE_CURRENCY',
  // SHIP_CARRIERS belongs here for the same reason as the rest: a test that
  // sets it would otherwise leak into every test after it, and since an unset
  // allow-list means "allow everything", the leak would silently narrow later
  // tests instead of failing them.
  'SHIP_CARRIERS',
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
  return { ok: status >= 200 && status < 300, status, json: async () => body };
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
        { object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '13.40', servicelevel: { name: 'Expedited' } },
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
      rates: [{ object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '13.40', servicelevel: { name: 'Expedited' } }],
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
    expect(body.address_from.zip).toBe(d.from.postal);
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
        { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '19.05', servicelevel: { name: 'Expedited' } },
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
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const r = await refundLabel('clickship', 'txn_1');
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
  const cpRates = {
    rates: [
      { object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Expedited Parcel' }, estimated_days: 7 },
      { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Regular Parcel' }, estimated_days: 8 },
    ],
  };

  it('uses the claimed service to break a tie between equally-priced rates', async () => {
    // Both cost $18.85, so matching on price alone would record whichever came
    // back first — and tell the customer the wrong delivery estimate.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(18.85, 'Canada Post · Regular Parcel', addr, 1);
    expect(out.label).toBe('Canada Post · Regular Parcel');
    expect(out.amount).toBe(18.85);
  });

  it('falls back to the first price match when the claimed service is absent', async () => {
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(18.85, 'UPS · Nonsense', addr, 1);
    expect(out.label).toBe('Canada Post · Expedited Parcel');
  });

  it('ignores the claimed label when the amount does not match any rate', async () => {
    // The label must never be able to buy a price. A claim of $1 shipping falls
    // back to the flat rate no matter what service is named alongside it.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    stubShippo(201, cpRates);
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(1, 'Canada Post · Regular Parcel', addr, 1);
    expect(out.amount).toBe(12);
    expect(out.label).toBeUndefined();
  });

  it('does not call the carrier at all for a malformed postal code', async () => {
    // The half-typed-postal path. Calling out would get both carriers to reject
    // it and record a norates row that reads as a misconfiguration.
    process.env.SHIPPO_API_KEY = 'shippo_live_x';
    goodOrigin();
    const fetchMock = stubShippo(201, { rates: [] });
    const { validateShipping } = await import('./shipping');
    const out = await validateShipping(18.85, undefined, { ...addr, postal: 'L2H 2M' }, 1);
    expect(out.amount).toBe(12);
    expect(rateCalls(fetchMock)).toHaveLength(0);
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
      rates: [{ object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Expedited' } }],
      messages: [{ source: 'CanadaPost', text: 'informational only' }],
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
    { object_id: 'r2', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Expedited' } },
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
    expect(hit?.msg).toMatch(/excluded every quoted carrier/);
    expect(hit?.msg).toMatch(/UPS/);
    expect(hit?.msg).toMatch(/Purolator/);
  });

  it('does not report when the carriers simply quoted nothing', async () => {
    // No rates at all is a different failure with its own reporting; this one
    // must not add noise on top of it.
    const { reports } = await quote('Canada Post', []);
    expect(reports.find(r => r.scope === 'shipping.carriers')).toBeUndefined();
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

  it('discards simulated rates rather than charging them', async () => {
    // A customer charged a made-up shipping figure is worse off than one charged
    // the flat rate, which they at least get told about.
    process.env.SHIPPO_API_KEY = 'shippo_test_abc';
    goodOrigin();
    stubShippo(200, { rates: [{ object_id: 'r1', provider: 'Canada Post', servicelevel: { name: 'Expedited' }, amount: '18.40', currency: 'CAD' }] });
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
    stubShippo(200, { rates: [{ object_id: 'r1', provider: 'Canada Post', servicelevel: { name: 'Expedited' }, amount: '18.40', currency: 'CAD' }] });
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
    { object_id: 'r1', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Expedited' } },
    { object_id: 'r2', provider: 'Purolator',   currency: 'CAD', amount: '22.40', servicelevel: { name: 'Ground' } },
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
      { object_id: 'b', provider: 'Purolator',   currency: 'CAD', amount: '12.99', servicelevel: { name: 'Ground' } },
      { object_id: 'c', provider: 'Canada Post', currency: 'CAD', amount: '18.85', servicelevel: { name: 'Expedited' } },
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

  it('never returns a weekend', () => {
    const dow = (d: { year: number; month: number; day: number }) =>
      new Date(Date.UTC(d.year, d.month - 1, d.day, 12)).getUTCDay();
    for (let i = 0; i < 21; i++) {
      const d = clickshipShipDate(new Date('2026-08-15T19:00:00Z').getTime() + i * 86_400_000);
      expect([1, 2, 3, 4, 5], `${JSON.stringify(d)} is a weekend`).toContain(dow(d));
    }
  });
});
