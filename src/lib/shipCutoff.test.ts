import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { computeCutoff } from '../components/ShippingCountdown';
import { SITE } from '../config/site';

// The ship-cutoff countdown is date arithmetic across a timezone with a weekend
// rule, which is easy to get subtly wrong and hard to notice — it just quietly
// promises a dispatch day the warehouse can't meet. Pinned to fixed instants so
// these never depend on when the suite runs.

const { cutoffHour, timeZone } = SITE.shipping;

/** A UTC instant for the given Pacific wall-clock time. PT is UTC-7 in August. */
function pacific(day: number, hour: number, minute = 0) {
  return new Date(Date.UTC(2026, 7, day, hour + 7, minute)); // Aug 2026, PDT
}

afterEach(() => vi.useRealTimers());

function at(d: Date) {
  vi.useFakeTimers();
  vi.setSystemTime(d);
  return computeCutoff();
}

describe('computeCutoff', () => {
  it('is configured for a weekday afternoon cutoff in Pacific time', () => {
    expect(timeZone).toMatch(/Los_Angeles|Vancouver|Pacific/);
    expect(cutoffHour).toBeGreaterThanOrEqual(12);
  });

  it('ships today when a weekday order beats the cutoff', () => {
    // Monday 3 Aug 2026, well before a 14:00 cutoff.
    const r = at(pacific(3, 9));
    expect(r.shipsToday).toBe(true);
    expect(r.daysAhead).toBe(0);
  });

  it('rolls to the next weekday once the cutoff passes', () => {
    // Monday after the cutoff -> Tuesday.
    const r = at(pacific(3, cutoffHour + 1));
    expect(r.shipsToday).toBe(false);
    expect(r.shipDow).toBe(2); // Tuesday
  });

  it('skips the weekend after Friday cutoff', () => {
    // Friday 7 Aug after cutoff -> Monday, not Saturday.
    const r = at(pacific(7, cutoffHour + 1));
    expect(r.shipsToday).toBe(false);
    expect(r.shipDow).toBe(1); // Monday
    expect(r.daysAhead).toBe(3);
  });

  it('still ships Friday when the order beats Friday cutoff', () => {
    const r = at(pacific(7, 8));
    expect(r.shipsToday).toBe(true);
  });

  it('targets Monday all through the weekend', () => {
    for (const [day, label] of [[8, 'Saturday'], [9, 'Sunday']] as const) {
      const r = at(pacific(day, 10));
      expect(r.shipsToday, label).toBe(false);
      expect(r.shipDow, label).toBe(1); // Monday
    }
  });

  it('never targets a Saturday or Sunday dispatch', () => {
    // Sweep a full week at several hours; the warehouse is closed at weekends,
    // so no input may ever produce a weekend ship day.
    for (let day = 3; day <= 9; day++) {
      for (const hour of [0, 8, cutoffHour, cutoffHour + 1, 23]) {
        const r = at(pacific(day, hour));
        expect([1, 2, 3, 4, 5], `day ${day} hour ${hour}`).toContain(r.shipDow);
      }
    }
  });

  it('always returns a target in the future', () => {
    for (let day = 3; day <= 9; day++) {
      const now = pacific(day, 11);
      const r = at(now);
      expect(r.target, `day ${day}`).toBeGreaterThan(now.getTime());
    }
  });
});

describe('the compact variant on the product page', () => {
  const countdown = readFileSync(new URL('../components/ShippingCountdown.tsx', import.meta.url), 'utf8');
  const product = readFileSync(new URL('../app/product/[id]/page.tsx', import.meta.url), 'utf8');
  const strip = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

  it("🔴 reuses this file's clock rather than a second copy", () => {
    // computeCutoff is weekend- AND holiday-aware, searches 9 days because of
    // the Christmas cluster, and is seeded with today's holiday for someone
    // browsing ON one. A reimplementation for the product page would get one of
    // those wrong quietly, and the two pages would promise different dispatch
    // days. One component, one clock.
    expect(strip(product)).toMatch(/import ShippingCountdown from '@\/components\/ShippingCountdown'/);
    expect(strip(product)).toMatch(/<ShippingCountdown variant="compact"/);
    expect(strip(product)).not.toMatch(/computeCutoff|isShippingDay|holidayOn/);
    expect(countdown.match(/export function computeCutoff/g)?.length ?? 0).toBe(1);
  });

  it("🔴 reserves the compact height, not the hero panel's", () => {
    // The clock needs the visitor's own timezone, so nothing renders until
    // mount. One placeholder for both variants would reserve 118px on a page
    // whose line is 34px, and everything below would jump when it arrived.
    expect(countdown).toMatch(/variant === 'compact'/);
    expect(countdown).toMatch(/ship-compact-ph/);
  });

  it('sits at the top of the product info column', () => {
    // Top of the INFO column, not above the gallery: same position on both
    // breakpoints without pushing the product photo down, which is the measure
    // this page has always been held to.
    const src = strip(product);
    const info = src.indexOf('className="product-info"');
    const timer = src.indexOf('<ShippingCountdown variant="compact"');
    const batch = src.indexOf('Batch #{p.batch}');
    expect(info).toBeGreaterThan(-1);
    expect(timer).toBeGreaterThan(info);
    expect(timer).toBeLessThan(batch);
  });

  it('is drawn for PAPER, not for the dark hero', () => {
    // The hero panel is white-on-dark; this line sits on the product page's
    // light ground. A colour that works on one is invisible on the other.
    const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    expect(globals).toMatch(/\.ship-compact, \.ship-compact-ph \{/);
    expect(globals).toMatch(/background: var\(--forest-tint\)/);
  });
});

describe('the inline variant on /shop', () => {
  const countdown = readFileSync(new URL('../components/ShippingCountdown.tsx', import.meta.url), 'utf8');
  const shop = readFileSync(new URL('../app/shop/page.tsx', import.meta.url), 'utf8');
  const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
  const strip = (x: string) => x.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');
  /** The ≤560px block, where the phone layout of the results row is set. */
  const narrow = (() => {
    const at = globals.indexOf('@media (max-width: 560px)');
    return at < 0 ? '' : globals.slice(at, globals.indexOf('\n}\n', at));
  })();

  it('🔴 uses the same clock, again', () => {
    // Third surface quoting this cutoff. The failure mode is not a crash, it is
    // /shop and /product/[id] drifting into different promises about the same
    // parcel — so /shop must not reach for the date helpers itself either.
    expect(strip(shop)).toMatch(/import ShippingCountdown from '@\/components\/ShippingCountdown'/);
    expect(strip(shop)).toMatch(/<ShippingCountdown variant="inline"/);
    expect(strip(shop)).not.toMatch(/computeCutoff|isShippingDay|holidayOn/);
  });

  it('🔴 shares ONE sentence with the compact variant', () => {
    // Two near-identical strings is how the two pages start disagreeing. The
    // variants differ in chrome only, so the copy is built once and both render
    // it — a second literal here would be the drift itself.
    expect(countdown.match(/Ships <strong>/g)?.length ?? 0).toBe(1);
    expect(countdown).toMatch(/variant === 'compact' \|\| variant === 'inline'/);
  });

  it('🔴 says "order in", never just "in"', () => {
    // "Ships today in 3:24:11" reads as the parcel moving in three hours. The
    // clock counts down to the ORDER CUTOFF; the shorter wording turns a
    // deadline into a delivery promise, which is the one thing this line must
    // not do. It cost ~30px of width to say it properly.
    expect(countdown).toMatch(/' · order in '/);
    expect(strip(countdown)).not.toMatch(/Ships[^<]*<\/strong>\{'\s*in\s*'\}/);
  });

  it('🔴 reserves its own row on a phone BEFORE the clock arrives', () => {
    // No wording fits beside the product count at every width and every
    // dispatch state — at 320px the widest ("Ships Wednesday · order in
    // 03:24:11") needs 259px of the 193px going spare. So it wraps, and the
    // placeholder has to wrap with it: reserving one line and then reflowing to
    // two on mount is a jump on the first screen of the page whose whole job is
    // showing products above the fold.
    expect(countdown).toMatch(/ship-inline-ph/);
    expect(narrow, 'the phone row must reserve the same basis for both')
      .toMatch(/\.ship-inline,\s*\n\s*\.ship-inline-ph\s+\{ flex: 1 0 100%/);
  });

  it('costs the desktop nothing — it sits in space the row already had', () => {
    // `margin-left: auto` puts it hard right of the product count, inside the
    // existing results row. Measured: first product 466px before and after at
    // 1280, and 342px at 768. The phone pays ~20px and that is recorded in
    // CLAUDE.md; a base rule that stacked it would cost every width.
    expect(globals).toMatch(/\.ship-inline \{[^}]*margin-left: auto/);
    expect(globals).not.toMatch(/\.ship-inline \{[^}]*flex: 1 0 100%/);
  });

  it('renders below the filters, directly above the grid', () => {
    // The client's brief for this page is product and price first; the dispatch
    // line answers the other half of it ("when am I gonna get it") at the point
    // the eye reaches the products, rather than pushing them further down.
    const src = strip(shop);
    const meta = src.indexOf('className="shop-filter-meta"');
    const timer = src.indexOf('<ShippingCountdown variant="inline"');
    const grid = src.indexOf('className="shop-grid"');
    expect(meta).toBeGreaterThan(-1);
    expect(timer).toBeGreaterThan(meta);
    expect(timer).toBeLessThan(grid);
  });
});
