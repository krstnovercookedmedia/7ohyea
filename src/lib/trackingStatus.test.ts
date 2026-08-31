import { describe, it, expect } from 'vitest';
import {
  normalizeTrackingStatus, shippoCarrierSlug, isFinalStatus, TRACKING_LABELS,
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
    const src = await import('node:fs').then(fs =>
      fs.readFileSync(new URL('./tracking.ts', import.meta.url), 'utf8'));
    const cases = [...src.matchAll(/case '([a-z ]+)':/g)].map(m => m[1]);
    expect(cases.length).toBeGreaterThan(3);
    for (const c of cases) {
      expect(shippoCarrierSlug(c), `${c} has no Shippo slug`).toBeTruthy();
    }
  });
});

describe('how tracking is wired up', () => {
  const read = (p: string) =>
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    require('node:fs').readFileSync(new URL(p, import.meta.url), 'utf8') as string;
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
  const src = require('node:fs').readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8') as string;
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
