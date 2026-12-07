import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  normalizeTrackingStatus, shippoCarrierSlug, isFinalStatus, TRACKING_LABELS, clickshipTrackStatus,
  type TrackingStatus,
} from './trackingStatus';

describe('normalizeTrackingStatus', () => {
  it('reads Shippo\'s documented values', () => {
    expect(normalizeTrackingStatus('PRE_TRANSIT')).toBe('pre_transit');
    expect(normalizeTrackingStatus('TRANSIT')).toBe('transit');
    expect(normalizeTrackingStatus('DELIVERED')).toBe('delivered');
    expect(normalizeTrackingStatus('RETURNED')).toBe('returned');
    expect(normalizeTrackingStatus('FAILURE')).toBe('failure');
    expect(normalizeTrackingStatus('UNKNOWN')).toBe('unknown');
  });

  it('does not read a failed delivery as delivered', () => {
    // 'delivery_failed' contains 'deliver'. Telling a customer their parcel
    // arrived when the carrier said the opposite is the worst wrong answer
    // this function can give, so the failure tests run first.
    for (const s of ['delivery_failed', 'DELIVERY_EXCEPTION', 'Delivery problem', 'undeliverable', 'refused']) {
      expect(normalizeTrackingStatus(s), s).toBe('failure');
    }
  });

  it('does not read a return as delivered either', () => {
    for (const s of ['RETURN_TO_SENDER', 'returned_to_shipper', 'Return in progress']) {
      expect(normalizeTrackingStatus(s), s).toBe('returned');
    }
  });

  it('tolerates spacing, case and separators', () => {
    expect(normalizeTrackingStatus('Out For Delivery')).toBe('out_for_delivery');
    expect(normalizeTrackingStatus('out-for-delivery')).toBe('out_for_delivery');
    expect(normalizeTrackingStatus('  DELIVERED  ')).toBe('delivered');
  });

  it('maps plausible Freightcom wording', () => {
    // Nothing here has seen Freightcom's real vocabulary, so these are the
    // shapes a carrier API tends to use.
    expect(normalizeTrackingStatus('booked')).toBe('pre_transit');
    expect(normalizeTrackingStatus('picked_up')).toBe('transit');
    expect(normalizeTrackingStatus('en route')).toBe('transit');
  });

  it('says unknown rather than guessing', () => {
    // An unrecognised value must not be forced into a status. 'unknown' is a
    // real answer: the carrier was asked and said nothing useful.
    for (const v of ['', null, undefined, 'wat', '{}', 42, 'somethingelse']) {
      expect(normalizeTrackingStatus(v)).toBe('unknown');
    }
  });
});

describe('isFinalStatus', () => {
  it('is true only where the parcel has stopped for good', () => {
    expect(isFinalStatus('delivered')).toBe(true);
    expect(isFinalStatus('returned')).toBe(true);
    expect(isFinalStatus('failure')).toBe(true);
  });

  it('is false while it could still move', () => {
    // The cron re-checks anything not final; treating 'unknown' as final would
    // permanently strand an order that simply has not been scanned yet.
    for (const s of ['pre_transit', 'transit', 'out_for_delivery', 'unknown'] as TrackingStatus[]) {
      expect(isFinalStatus(s), s).toBe(false);
    }
  });
});

describe('TRACKING_LABELS', () => {
  it('covers every status, so the UI can never render undefined', () => {
    const all: TrackingStatus[] = ['pre_transit', 'transit', 'out_for_delivery', 'delivered', 'returned', 'failure', 'unknown'];
    for (const s of all) {
      expect(TRACKING_LABELS[s], s).toBeTruthy();
      expect(TRACKING_LABELS[s].label.length).toBeGreaterThan(0);
    }
  });

  it('flags only the two a human has to act on', () => {
    const alerting = Object.entries(TRACKING_LABELS).filter(([, v]) => v.alert).map(([k]) => k);
    expect(alerting.sort()).toEqual(['failure', 'returned']);
  });
});

describe('shippoCarrierSlug', () => {
  it('bridges the display name to Shippo\'s token', () => {
    // orders.carrier holds "Canada Post" because trackingUrl() switches on the
    // name; Shippo's /tracks/ endpoint wants canada_post.
    expect(shippoCarrierSlug('Canada Post')).toBe('canada_post');
    expect(shippoCarrierSlug('canada post')).toBe('canada_post');
    expect(shippoCarrierSlug('Canada_Post')).toBe('canada_post');
    expect(shippoCarrierSlug('UPS')).toBe('ups');
    expect(shippoCarrierSlug('Purolator')).toBe('purolator');
    expect(shippoCarrierSlug('DHL')).toBe('dhl_express');
  });

  it('returns null for a carrier with no slug', () => {
    // So the caller can say "tracking isn't wired up for this carrier" instead
    // of asking Shippo a nonsense URL and getting a 404 that reads like "no
    // tracking information yet".
    expect(shippoCarrierSlug('Some Local Courier')).toBeNull();
    expect(shippoCarrierSlug('')).toBeNull();
    expect(shippoCarrierSlug(null)).toBeNull();
    expect(shippoCarrierSlug(undefined)).toBeNull();
  });

  it('covers every carrier trackingUrl() knows about', async () => {
    // The two switch on the same value. A carrier the customer can get a
    // tracking link for should also be one we can read a status for.
    const src = readFileSync(new URL('./tracking.ts', import.meta.url), 'utf8');
    const cases = [...src.matchAll(/case '([a-z ]+)':/g)].map(m => m[1]);
    expect(cases.length).toBeGreaterThan(3);
    for (const c of cases) {
      expect(shippoCarrierSlug(c), `${c} has no Shippo slug`).toBeTruthy();
    }
  });
});

describe('how tracking is wired up', () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('reads the status through the provider that sold the label', () => {
    // Shippo and ClickShip report through completely different endpoints, and
    // the same hardcoding that broke label refunds would break this.
    const lib = strip(read('./shipping.ts'));
    expect(lib).toContain('export async function trackShipment');
    expect(lib).toContain("provider === 'clickship'");
    expect(strip(read('../app/api/admin/shipping/route.ts'))).toContain('provider: o.label_provider');
  });

  it('treats a Shippo 404 as not-yet-scanned, not as a fault', () => {
    // Ordinary for a parcel the carrier has not picked up. Reporting it would
    // fill error_log with normal operation.
    expect(strip(read('./shipping.ts'))).toContain("res.status === 404) return { status: 'pre_transit'");
  });

  it('separates "could not ask" from "asked, no news"', () => {
    // Collapsing them makes a broken integration look like a slow carrier
    // forever, since both would store as 'unknown' with no error.
    expect(read('./shipping.ts')).toContain('error: string | null');
  });

  it('does not re-check parcels that have stopped moving', () => {
    // delivered/returned/failure never change, so re-asking is a wasted call
    // per order per day, forever.
    expect(strip(read('../app/api/cron/track-shipments/route.ts'))).toContain('isFinalStatus');
  });

  it('alerts on a returned or failed parcel', () => {
    // The one outcome nobody finds on their own — it needs a refund, a re-ship
    // or a conversation, and would otherwise sit in the orders table unseen.
    const cron = strip(read('../app/api/cron/track-shipments/route.ts'));
    expect(cron).toContain('shipping.delivery.problem');
  });

  it('says which migration is missing rather than reporting an empty run', () => {
    // A failed select over a missing column otherwise looks exactly like
    // "no parcels to check".
    expect(read('../app/api/cron/track-shipments/route.ts')).toContain('2026_08_order_delivery_status.sql');
  });

  it('is scheduled', () => {
    const cfg = JSON.parse(read('../../vercel.json')) as { crons: { path: string }[] };
    expect(cfg.crons.map(c => c.path)).toContain('/api/cron/track-shipments');
  });

  it('ships the migration it needs', () => {
    const sql = read('../../supabase/migrations/2026_08_order_delivery_status.sql');
    for (const col of ['delivery_status', 'delivery_detail', 'delivery_checked_at']) {
      expect(sql).toContain(`add column if not exists ${col}`);
    }
  });
});

describe('delivery status in the orders list', () => {
  const src = readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('shows on the row, not only in the expanded order', () => {
    // A status you must open each order to read answers "is this one stuck?"
    // rather than "which of these are stuck?", which is the question anyone
    // scanning the table is actually asking.
    expect(code).toContain('o.delivery_status &&');
  });

  it('can be filtered to the parcels that need action', () => {
    // A returned or failed parcel needs a refund or a re-ship and is otherwise
    // invisible among shipped orders that are fine.
    expect(code).toContain("filter === 'problem'");
    expect(code).toContain("o.delivery_status === 'returned' || o.delivery_status === 'failure'");
    expect(code).toContain("['problem', 'Delivery problem']");
  });

  it('never renders a blank status for a value it has no label for', () => {
    // A missing key would print nothing, which reads as "not checked".
    expect(code).toMatch(/TRACKING_LABELS\[o\.delivery_status as TrackingStatus\]\?\.label \|\| o\.delivery_status/);
  });

  it('shows nothing at all until a check has happened', () => {
    // "Not checked yet" on every row is noise; the cron fills it in.
    expect(code).toContain("o.fulfillment_status === 'fulfilled' && o.delivery_status");
  });
});

describe('clickshipTrackStatus — the record is nested under `shipment`', () => {
  const ship = readFileSync('src/lib/shipping.ts', 'utf8');
  // Comments here name every field and scope these checks look for.
  const noComments = (s: string) =>
    s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('reads a status nested under `shipment`, which is the whole bug', () => {
    // The version this replaces read body.status / body.state at the ROOT, so
    // `raw` was always '' and every ClickShip parcel answered 'unknown'.
    expect(clickshipTrackStatus({ shipment: { status: 'in_transit' } }).raw).toBe('in_transit');
    expect(normalizeTrackingStatus(clickshipTrackStatus({ shipment: { status: 'in_transit' } }).raw)).toBe('transit');
    expect(normalizeTrackingStatus(clickshipTrackStatus({ shipment: { status: 'delivered' } }).raw)).toBe('delivered');
  });

  it('still reads a flat record, so a shape change costs the hunt and not the read', () => {
    expect(clickshipTrackStatus({ status: 'delivered' }).raw).toBe('delivered');
  });

  it('reads a status that arrives as an object', () => {
    expect(clickshipTrackStatus({ shipment: { status: { name: 'Delivered' } } }).raw).toBe('Delivered');
    expect(clickshipTrackStatus({ shipment: { status: { code: 'RETURNED' } } }).raw).toBe('RETURNED');
    expect(clickshipTrackStatus({ shipment: { state: 'picked_up' } }).raw).toBe('picked_up');
  });

  it('🔴 never reads `done` as a status', () => {
    // `done: true` means the BOOKING finished, not that the parcel moved. The
    // old version mapped it to 'booked' → 'pre_transit', which would write a
    // plausible status over every parcel including the RETURNED ones — and a
    // returned parcel reading pre_transit never fires
    // shipping.delivery.problem, the one alert this path feeds.
    const got = clickshipTrackStatus({ shipment: { done: true, labels: [] } });
    expect(got.raw).toBe('');
    expect(normalizeTrackingStatus(got.raw)).toBe('unknown');
  });

  it('hands back the keys it saw when nothing matched, so the next run names the vocabulary', () => {
    const got = clickshipTrackStatus({ shipment: { done: true, carrier_name: 'Purolator', foo: 1 } });
    expect(got.raw).toBe('');
    expect(got.keys).toEqual(expect.arrayContaining(['done', 'carrier_name', 'foo']));
  });

  it('reports one level into a status-shaped object it could not read', () => {
    const got = clickshipTrackStatus({ shipment: { status: { weird_field: 'x' } } });
    expect(got.raw).toBe('');
    expect(got.keys).toEqual(expect.arrayContaining(['status.weird_field']));
  });

  it('survives junk without throwing', () => {
    for (const v of [null, undefined, '', 0, [], { shipment: null }, { shipment: [] }]) {
      expect(() => clickshipTrackStatus(v)).not.toThrow();
      expect(clickshipTrackStatus(v).raw).toBe('');
    }
  });

  it('is what trackShipment uses — a second parser here would drift', () => {
    const code = noComments(ship);
    expect(code).toMatch(/clickshipTrackStatus\(body\)/);
    // The root reads that caused this must not come back.
    expect(code).not.toMatch(/body\.state/);
    expect(code).not.toMatch(/st\?\.\w+\s*\?\?/);
  });

  it('reports an unreadable record, and only then', () => {
    const code = noComments(ship);
    const at = code.indexOf('clickshipTrackStatus(body)');
    expect(at).toBeGreaterThan(-1);
    const win = code.slice(at, at + 900);
    // Gated on an empty raw — not on the normalised status, which is 'unknown'
    // for a word we simply do not recognise as well as for a record we could
    // not read, and the two need different fixes.
    // ⚠️ Anchored on the BRANCH, never on the call's text: `void 0 &&
    // reportError(…)` leaves every character of the call in place and a
    // `toContain` passes against it. Mutation-verified — that spelling
    // survived. Same correction shippedEmail.test.ts and orderIp.test.ts
    // already carry.
    expect(win).toMatch(/if \(!raw\) \{\s*void reportError\('shipping\.clickship\.trackshape'/);
    expect(win).toMatch(/detail: \{[^}]*\bkeys\b/);
    // alert:false — with the parse wrong this is every parcel on every run.
    expect(win).toMatch(/alert:\s*false/);
  });
});
