import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { diagnoseShipping } from './shipping';

// The point of the diagnostic is to distinguish failure modes that all look
// identical to a customer (flat $12 shipping). These cover each one, because in
// practice they're reached only by misconfiguring a live Shippo account.

const ENV_KEYS = [
  'SHIPPO_API_KEY', 'SHIP_FROM_STREET', 'SHIP_FROM_CITY', 'SHIP_FROM_PROVINCE',
  'SHIP_FROM_POSTAL', 'SHIP_FROM_COUNTRY', 'STORE_CURRENCY',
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
  process.env.SHIP_FROM_CITY = 'Nanaimo';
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
    process.env.SHIP_FROM_CITY = 'Nanaimo';   // street + postal still missing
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
});
