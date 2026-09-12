import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { computeCutoff, formatCountdown } from '../components/ShippingCountdown';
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

  it('sits at the top of the product info column on a phone', () => {
    // Top of the INFO column, not above the gallery: the info column follows the
    // photo on a phone, so this is directly under the image without pushing the
    // photo down — the measure this page has always been held to.
    const src = strip(product);
    const info = src.indexOf('className="product-info"');
    const timer = src.indexOf('<ShippingCountdown variant="compact"');
    const batch = src.indexOf('Batch #{p.batch}');
    expect(info).toBeGreaterThan(-1);
    expect(timer).toBeGreaterThan(info);
    expect(timer).toBeLessThan(batch);
    expect(src.indexOf('className="product-ship-top"')).toBeLessThan(timer);
  });

  it('🔴 moves to the top of the purchase card on desktop, and ONLY one shows', () => {
    // Client, 2026-09-11: "on PC, the timer could go on top of the pack sizes
    // box on the product page so it's more visible, or closer to the add to cart
    // button, just somewhere near where people have to look while placing an
    // order". On a desktop the info column is tall enough that the top of it is
    // a screen above the pack tiles.
    //
    // 🔴 The phone keeps its own position — the same client asked for the timer
    // "up top" on 2026-09-09, and there the column already follows the photo. So
    // there are two render sites and the breakpoint picks one. Both halves are
    // asserted: a rule that hides the desktop copy without showing the other
    // would take the timer off the product page entirely at one width, which is
    // invisible in a test that only checks the markup.
    const src = strip(product);
    const buy = src.indexOf('className="product-ship-buy"');
    const packs = src.indexOf('Choose your pack');
    expect(buy).toBeGreaterThan(-1);
    expect(buy).toBeLessThan(packs);
    expect(src.match(/<ShippingCountdown variant="compact"/g)?.length ?? 0).toBe(2);

    const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    expect(globals).toMatch(/\.product-ship-buy \{ display: none; \}/);
    const desktop = globals.slice(globals.indexOf('@media (min-width: 769px) {\n  .product-ship-top'));
    expect(desktop.slice(0, desktop.indexOf('\n}'))).toMatch(/\.product-ship-top \{ display: none; \}/);
    expect(desktop.slice(0, desktop.indexOf('\n}'))).toMatch(/\.product-ship-buy \{ display: block; \}/);
  });

  it('is drawn for PAPER, not for the dark hero', () => {
    // The hero panel is white-on-dark; this line sits on the product page's
    // light ground. A colour that works on one is invisible on the other.
    const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
    expect(globals).toMatch(/\.ship-compact, \.ship-compact-ph \{/);
    expect(globals).toMatch(/background: var\(--forest-tint\)/);
  });
});

describe('the countdown reads as a DURATION, not a clock time', () => {
  // 🔴 Client, 2026-09-09: 'can we add the word "Hours" they might mistaken it
  // with time'. `09:43:38` is the shape of a clock time, so the countdown read
  // as "order by 9:43" — a deadline a customer then misses by nine hours, or
  // panics about nine hours early. Both paper surfaces share this string, so
  // this is one function guarding two screens.
  const countdown = readFileSync(new URL('../components/ShippingCountdown.tsx', import.meta.url), 'utf8');
  const code = countdown.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  it('🔴 never renders the remaining time as h:mm:ss', () => {
    // The whole point. A colon between the units is the ambiguity.
    expect(formatCountdown('09', '43', '38')).toBe('9h 43m 38s');
    expect(formatCountdown('09', '43', '38')).not.toMatch(/:/);
    // …and the JSX must not go back to interpolating them with colons.
    expect(code).not.toMatch(/\{state\.h\}:\{state\.m\}:\{state\.s\}/);
  });

  it('drops the hours slot entirely under an hour', () => {
    // `0h 43m 12s` reads as broken, and a unit labelling a zero has thrown away
    // the thing the unit was for.
    expect(formatCountdown('00', '43', '12')).toBe('43m 12s');
    expect(formatCountdown('00', '00', '09')).toBe('00m 09s');
    expect(formatCountdown('00', '43', '12')).not.toContain('0h');
  });

  it('drops the leading zero on hours but keeps it on minutes and seconds', () => {
    // Hours: every character counts, and this string is width-bound (below).
    // Minutes/seconds: `9h 3m 8s` reads as a glitch on a ticking clock, and
    // `tnum` already holds the width steady so the padding is free.
    expect(formatCountdown('09', '43', '38').startsWith('9h')).toBe(true);
    expect(formatCountdown('11', '05', '07')).toBe('11h 05m 07s');
    expect(formatCountdown('01', '00', '00')).toBe('1h 00m 00s');
  });

  it('🔴 does NOT spell out "hours", which was measured and does not fit', () => {
    // The literal request was `09:43:38 hours`. Measured against the /shop
    // strip's real inner width: 261px for the shortest dispatch state against
    // 249px of space at 320px, and 304px for the widest ("Ships Wednesday"),
    // so it wraps the strip to two lines at every phone width. `9h 43m 38s` is
    // 238px and carries the same information.
    // If this ever needs to say the word, the strip has to stop being one line
    // first — re-measure, don't just lengthen it.
    expect(formatCountdown('09', '43', '38')).not.toMatch(/hours|hrs/i);
    expect(code).not.toMatch(/order in \{?['"`]?\s*hours/i);
  });

  it('always carries a unit on every number it shows', () => {
    // A bare number beside "order in" is the same ambiguity in a new shape.
    for (const [h, m, s] of [['09', '43', '38'], ['00', '05', '02'], ['23', '59', '59']]) {
      const out = formatCountdown(h, m, s);
      const numbers = out.match(/\d+/g) ?? [];
      const units = out.match(/[hms]/g) ?? [];
      expect(units.length, out).toBe(numbers.length);
    }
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

  it('🔴 says "order and pay within", never just "in"', () => {
    // Two separate truths in one phrase, and both surfaces carry it.
    //
    // "Ships today in 3:24:11" reads as the parcel moving in three hours. The
    // clock counts down to the ORDER CUTOFF; the shorter wording turns a
    // deadline into a delivery promise, which is the one thing this line must
    // not do.
    //
    // 🔴 "and pay" (client, 2026-09-11) is the second. NOTHING is charged at
    // checkout here — card goes out to a Square hosted link, e-Transfer and
    // crypto are sent by hand, and the order sits `pending` until the money
    // arrives. So a countdown to placing the order promises a dispatch the store
    // cannot make for someone who orders at 1:55pm and pays at 6pm. Both
    // variants must carry it, or the two paper surfaces disagree about what the
    // deadline is actually on.
    expect(countdown).toMatch(/' · order and pay within '/);
    expect(countdown).toMatch(/' — order and pay within '/);
    expect(strip(countdown)).not.toMatch(/Ships[^<]*<\/strong>\{'\s*in\s*'\}/);
    // …and neither may quietly drop back to a deadline on the click alone.
    expect(strip(countdown)).not.toMatch(/'[^']*order (in|within) '/);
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

  it('🔴 reserves TWO lines on a phone, for both strips and both placeholders', () => {
    // "order and pay within" does not fit on one line below ~412px, and which
    // states wrap depends on the day name and on whether the clock has reached
    // three digits of hours — neither of which a stylesheet can know. Measured
    // per state with scratchpad/measure-states.js; the table is in globals.css.
    // A wrap that only happens once the clock mounts is a jump on the first
    // screen of /shop, which is the bug the placeholder exists to prevent.
    expect(narrow).toMatch(/\.ship-inline,\s*\n\s*\.ship-inline-ph\s+\{ min-height: 49px; \}/);
    expect(narrow).toMatch(/\.ship-compact,\s*\n\s*\.ship-compact-ph\s+\{ min-height: 51px; \}/);
  });

  it('stays a pill in the existing row on desktop, never a full-width band', () => {
    // It sits inside the results row that was already there. It is not FREE on
    // desktop — becoming a tinted panel grew that row from 20px to 32px, so the
    // first product went 466 → 478px at 1280 and 342 → 354px at 768. That is the
    // recorded cost (CLAUDE.md), and it is bounded precisely because the
    // full-width rule lives in the phone block: a base `flex: 1 0 100%` would
    // put a whole band across every width instead.
    expect(globals).not.toMatch(/\.ship-inline, \.ship-inline-ph \{[^}]*flex: 1 0 100%/);
  });

  it('🔴 is aligned LEFT on desktop, beside the count it qualifies', () => {
    // Client, 2026-09-11: "align the timer to the left side on PC on shop page".
    // `margin-left: auto` had pushed it to the far end of a 1200px row —
    // diagonally opposite the "25 products" count it belongs with, and outside
    // the column the eye is already tracking down into the grid. Beside the
    // count it is read on the way past; against the right margin it was
    // decoration.
    // ⚠️ The phone rule (`flex: 1 0 100%`) is what makes this safe to state as
    // an absence: without `margin-left: auto` anywhere, there is no width at
    // which the strip drifts right.
    expect(globals).not.toMatch(/\.ship-inline[^{]*\{[^}]*margin-left: auto/);
    expect(narrow).not.toMatch(/\.ship-inline[^{]*\{[^}]*margin-left: auto/);
  });

  it('🔴 is a tinted panel, not quiet text', () => {
    // "Make sure the shipping time in shop is noticeable" (client, 2026-09-09).
    // It shipped as 13px --ink-2 with a small dot, i.e. the same voice as the
    // "25 products" count beside it — so it read as metadata about the list
    // rather than as a dispatch promise. Same treatment as the product page's
    // box now, which also makes the two surfaces LOOK like one thing.
    const rule = globals.slice(globals.indexOf('.ship-inline, .ship-inline-ph {'));
    expect(rule.slice(0, rule.indexOf('}'))).toMatch(/background: var\(--forest-tint\)/);
    expect(rule.slice(0, rule.indexOf('}'))).toMatch(/border: 1px solid var\(--forest-line\)/);
    // …and it must not slide back to the count's own grey.
    expect(rule.slice(0, rule.indexOf('}'))).not.toMatch(/color: var\(--ink-2\)/);
  });

  it('🔴 draws the digits in the small-text red, not the logo red', () => {
    // Measured off the rendered pixels: --forest is 3.61:1 on --forest-tint at
    // 13.5px, under the 4.5:1 AA floor — and the digits are the one thing on
    // this strip a customer has to actually read. --forest-text (RED_DEEP) is
    // 5.18:1 there and reads as the same colour at a glance.
    // The logo red stays correct for the dot, the border and the tint, which
    // clear the 3:1 threshold for non-text; see src/config/brand.ts, which names
    // this exact remedy rather than changing RED.
    expect(globals).toMatch(/\.ship-compact-time \{ color: var\(--forest-text\)/);
    expect(globals).toMatch(/--forest-text:\s*#bf2220/);
  });

  it('shares the box model with its placeholder rather than restating a height', () => {
    // A hand-copied height is what caused a 1px reflow on mount: the real line
    // box is 31.55px and the placeholder said 32px. One rule, one min-height,
    // and the live box rounds up to meet it — nothing to re-measure when the
    // padding changes. Same shape as `.ship-compact, .ship-compact-ph`.
    expect(globals).toMatch(/\.ship-inline, \.ship-inline-ph \{[^}]*min-height: 32px/);
    expect(globals).toMatch(/\.ship-inline-ph\s+\{ visibility: hidden; \}/);
  });

  it('the dot animation is a pulse a reduced-motion reader can escape', () => {
    // A live clock should look live, and a breathing dot is the only noticeable
    // thing here that costs no pixels. But it is decorative motion beside a
    // product grid, so it has to answer prefers-reduced-motion like the hero
    // glow and the scroll cue do.
    expect(globals).toMatch(/@keyframes shipDot/);
    expect(globals, 'shipDot has no reduced-motion escape').toMatch(
      /prefers-reduced-motion: reduce\)\s*\{\s*\.ship-inline \.ship-compact-dot \{ animation: none/,
    );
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
