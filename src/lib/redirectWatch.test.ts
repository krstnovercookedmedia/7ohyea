// 🔴 THE DETECTOR FOR A REDIRECT THAT POINTS AT A PRODUCT NOBODY SELLS.
//
// Three occurrences in a month, each found by a person loading a URL:
// `orange-50` / `ice-berry-30` / `fullspectrum-lemonade-15` switched back ON and
// left in `RETIRED_PRODUCT_IDS` (2026-09-12); `ice-berry-30` switched OFF and
// left out of it (2026-10-11); `mojito-15` and `fruit-punch-50` found the same
// way (2026-10-12, by an external SEO crawl reporting "Product not found" as
// the title of a page whose body renders the product perfectly).
//
// Every assertion below is a way this check could fail silently — which, for a
// check whose entire job is to end a silence, is the only failure mode worth
// testing.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  productIdFromDestination, findRedirectDrift, hasDrift,
} from './redirectWatch';
import { ALL_REDIRECTS, RETIRED_PRODUCT_IDS } from './redirects';
import { PRODUCTS } from './products';

const SRC = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, SRC), 'utf8');

/** This file's prose names every scope and pattern the assertions look for, and
 *  so does the route's. `noComments()` for the eleventh time in this repo. */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

const route = noComments(read('app/api/cron/redirect-watch/route.ts'));
const lib = noComments(read('lib/redirectWatch.ts'));

describe('reading a product id off a destination', () => {
  it('takes a plain product destination', () => {
    expect(productIdFromDestination('/product/mojito-15')).toBe('mojito-15');
  });

  it('ignores everything that is not a product page', () => {
    expect(productIdFromDestination('/shop')).toBeNull();
    expect(productIdFromDestination('/blog/what-is-7oh')).toBeNull();
    expect(productIdFromDestination('/account?tab=saved')).toBeNull();
    expect(productIdFromDestination('/')).toBeNull();
  });

  it('refuses a PATTERN placeholder', () => {
    // ⚠️ No pattern points at `/product/` today, so this is insurance — but a
    // future `/product-page/:slug` → `/product/:slug` rule would otherwise be
    // reported for ever as a dead product called `:slug`. A check that cries
    // wolf every single morning is one nobody reads by the second week.
    expect(productIdFromDestination('/product/:slug')).toBeNull();
    expect(productIdFromDestination('/product/:id')).toBeNull();
  });

  it('refuses anything that is not a single segment', () => {
    // `/product/[id]` is one dynamic segment. A deeper path is a different
    // route, and judging it against the product list would be nonsense.
    expect(productIdFromDestination('/product/a/b')).toBeNull();
    expect(productIdFromDestination('/product/x?y=1')).toBeNull();
    expect(productIdFromDestination('/product/x#frag')).toBeNull();
    expect(productIdFromDestination('/product/')).toBeNull();
  });
});

describe('finding the drift', () => {
  const redirects = [
    { source: '/product-page/a', destination: '/product/live-one', permanent: true },
    { source: '/product-page/b', destination: '/product/gone-one', permanent: true },
    { source: '/product-page/c', destination: '/shop', permanent: true },
  ];

  it('names a redirect aimed at a product the catalogue does not serve', () => {
    const d = findRedirectDrift(['live-one'], redirects, []);
    expect(d.dead).toEqual([{ source: '/product-page/b', id: 'gone-one' }]);
    expect(hasDrift(d)).toBe(true);
  });

  it('counts only the product destinations it actually judged', () => {
    // `/shop` is not a product page and must not inflate the figure the
    // response reports — "checked 3" would imply a coverage it does not have.
    expect(findRedirectDrift(['live-one'], redirects, []).checked).toBe(2);
  });

  it('names an id listed as retired while the shop is selling it', () => {
    // The quieter direction, and the one that happened first: not a broken
    // page, but a ranking URL sent to `/shop` while the product it earned the
    // ranking for is on sale one click away.
    const d = findRedirectDrift(['live-one'], redirects, ['live-one']);
    expect(d.retiredButLive).toEqual(['live-one']);
    expect(hasDrift(d)).toBe(true);
  });

  it('is quiet when the map and the catalogue agree', () => {
    const d = findRedirectDrift(['live-one', 'gone-one'], redirects, []);
    expect(d.dead).toEqual([]);
    expect(d.retiredButLive).toEqual([]);
    expect(hasDrift(d)).toBe(false);
  });

  it('🔴 REFUSES an empty catalogue rather than reporting every redirect dead', () => {
    // The whole safety property. An empty answer means the database could not
    // be read (`dbFallback.ts`), and judged against it every product redirect
    // is "dead" at once — a mail naming fifteen healthy URLs on the one morning
    // the store is already broken. Same refusal as `setCatalog` declining to
    // prune a cart against an empty list.
    expect(() => findRedirectDrift([], redirects, [])).toThrow(/empty catalogue/i);
  });
});

describe('against the real map', () => {
  it('the bundled catalogue drifts from the map only by design', () => {
    // `PRODUCTS` is the outage fallback and carries all 25 including the
    // retired ones, so every redirect destination must resolve in it. A
    // mistyped id in `redirects.ts` fails here as well as in
    // `redirects.test.ts` — this one phrases it as the cron would see it.
    const d = findRedirectDrift(PRODUCTS.map(p => p.id), ALL_REDIRECTS, []);
    expect(d.dead).toEqual([]);
    // And it genuinely looked at the product redirects rather than at nothing.
    //
    // ⚠️ A TRIPWIRE, not a target, and it only ever moves DOWN as products
    // retire: 9 on 2026-11-25 when the lemon tablet's URL went to /shop, 8 on
    // 2026-11-27 when the full-spectrum mint tablet's did. Lowering it is
    // correct when a redirect was deliberately repointed and wrong if the
    // count fell on its own — which is the case this exists to catch, since a
    // parse that matched nothing would also report zero.
    expect(d.checked).toBeGreaterThanOrEqual(8);
  });

  it('every retired id is still a real product', () => {
    // Mirrors `redirects.test.ts`, from the other side: the cron reports
    // `retiredButLive` by set membership, so a typo in the retired list would
    // simply never match and the entry would be silently inert.
    const ids = new Set(PRODUCTS.map(p => p.id));
    expect(RETIRED_PRODUCT_IDS.filter(id => !ids.has(id))).toEqual([]);
  });
});

describe('the cron route', () => {
  it('reads the live catalogue, never the hand-written list', () => {
    // The point of the whole check. A version built from `RETIRED_PRODUCT_IDS`
    // alone could only confirm the list agrees with itself, which is exactly
    // the gap `redirects.test.ts` leaves and cannot close.
    expect(route).toMatch(/getProducts\(\)/);
  });

  it('fails closed without the cron secret', () => {
    expect(route).toMatch(/cronAuthorized\(req,\s*\{\s*requireSecret:\s*true\s*\}\)/);
    expect(route).toMatch(/reportMissingCronSecret\('cron\.redirect-watch'\)/);
  });

  it('a failed read is a 500, never a healthy zero', () => {
    // "No drift" from a query that failed is a clean bill of health nobody
    // earned — the rule `/api/cron/shipping-watch` and the Reports route both
    // had to learn, the second of them live.
    expect(route).toMatch(/reportError\('cron\.redirect-watch\.read'/);
    expect(route).toMatch(/status:\s*500/);
  });

  it('an empty catalogue is reported, not swallowed', () => {
    expect(route).toMatch(/reportError\('cron\.redirect-watch\.empty'/);
  });

  it('alerts under its own scope with the ids in the detail', () => {
    // ⚠️ Counts in the message, ids in the detail: `record_error` fingerprints
    // on the message with digits collapsed to `#`, so a drift left standing for
    // a week stays one row and one mail an hour instead of a fresh alert every
    // morning.
    expect(route).toMatch(/reportError\(\s*'seo\.redirect\.drift'/);
    expect(route).toMatch(/detail:\s*\{[\s\S]{0,400}?dead:/);
  });

  it('says what to do about it', () => {
    // The person reading this mail is not the person who wrote the check, and
    // the repair differs by which way it drifted.
    expect(route).toMatch(/RETIRED_PRODUCT_IDS/);
  });

  it('actually runs — the route is scheduled daily', () => {
    // A job nothing calls is the same as no job, and nothing else in the repo
    // would notice. Same guard as `shippingWatch.test.ts`.
    const vercel = JSON.parse(read('../vercel.json')) as {
      crons: { path: string; schedule: string }[];
    };
    const entry = vercel.crons.find(c => c.path === '/api/cron/redirect-watch');
    expect(entry, '/api/cron/redirect-watch is not in vercel.json').toBeTruthy();
    expect(entry!.schedule).toMatch(/^\S+ \S+ \* \* \*$/);
  });
});

describe('the module stays usable from a cron', () => {
  it('pulls in no carrier or database code', () => {
    // It is imported by a route that also imports `getProducts`; what it must
    // not do is drag in anything heavier on its own behalf.
    expect(lib).not.toMatch(/from '\.\/(shipping|supabase|email)'/);
  });
});
