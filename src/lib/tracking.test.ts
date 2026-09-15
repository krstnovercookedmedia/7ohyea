import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { trackingUrl } from './tracking';

// trackingUrl existed twice — once in account/page.tsx (a page component being
// imported as a utility module by the order-detail page) and once privately
// inside api/orders/route.ts for the shipped email. Two copies of a switch
// statement is how one carrier gets added in one place: the customer's email
// would link to a Google search while their account page linked to the carrier,
// and neither looks wrong on its own.

describe('trackingUrl', () => {
  // 🔴 Asserts the PATH, not the hostname, and that is the whole point of this
  // test now. The old version checked `toContain('purolator.com')` — which the
  // dead `eshiponline.purolator.com/ShipOnline/Public/Track.aspx?piecePIN=`
  // satisfies perfectly, so it passed for months while every Purolator customer
  // who pressed "Track your package" landed on a login form for Purolator's
  // legacy E-Ship Online portal. A hostname is not a destination; the path and
  // the query parameter are the parts that rot.
  it('links to the carrier for each carrier it knows', () => {
    const t = '1028972140765275';   // a real Canada Post number from a live label
    expect(trackingUrl('Canada Post', t)).toContain('canadapost-postescanada.ca/cpotools/apps/track/personal/findByTrackNumber?trackingNumber=');
    expect(trackingUrl('UPS', t)).toContain('ups.com/track?tracknum=');
    expect(trackingUrl('FedEx', t)).toContain('fedex.com/apps/fedextrack/?tracknumbers=');
    expect(trackingUrl('DHL', t)).toContain('dhl.com/ca-en/home/tracking.html?tracking-id=');
  });

  it('🔴 sends Purolator to the PUBLIC tracker, not the E-Ship Online portal', () => {
    // Reported live 2026-09-15. Two things have to hold and both are easy to
    // lose: the public host (`www.`, never `eshiponline.`), and the parameter
    // name, which is `pins` — PLURAL. `?pin=` silently loads the empty tracker,
    // which reads as "the carrier has no record of this parcel".
    const u = trackingUrl('Purolator', '520726276105'); // a real PIN from a live label
    expect(u).toBe('https://www.purolator.com/en/shipping/tracker?pins=520726276105');
    expect(u).not.toContain('eshiponline');
  });

  it('matches the carrier name case-insensitively', () => {
    // Shippo returns "Canada Post"; a hand-typed carrier in the ship dialog may
    // not match that casing, and a fallback search link for a carrier we support
    // is a worse link for no reason.
    expect(trackingUrl('canada post', '123')).toContain('canadapost');
    expect(trackingUrl('CANADA POST', '123')).toContain('canadapost');
  });

  it('ignores spacing and separators, like the other carrier matchers do', () => {
    // `carrierAllowed()` and `shippoCarrierSlug()` have always normalised these.
    // Without it an order could read its delivery status from the carrier and
    // still hand the customer a Google search.
    expect(trackingUrl('canada_post', '123')).toContain('canadapost-postescanada.ca');
    expect(trackingUrl('Canada-Post', '123')).toContain('canadapost-postescanada.ca');
    expect(trackingUrl('CanadaPost', '123')).toContain('canadapost-postescanada.ca');
  });

  it('resolves a carrier name with a suffix on it', () => {
    // Freightcom and Shippo each label the carrier themselves, so a value one
    // word longer than the bare name must not fall through to a search.
    expect(trackingUrl('Purolator Courier', '999')).toContain('purolator.com/en/shipping/tracker');
    expect(trackingUrl('UPS Canada', '999')).toContain('ups.com/track');
  });

  it('carries the tracking number through, encoded', () => {
    expect(trackingUrl('Canada Post', '123 456')).toContain('123%20456');
    expect(trackingUrl('UPS', '1Z999AA1#')).toContain('1Z999AA1%23');
  });

  it('falls back to a search for an unknown carrier', () => {
    // A dead link is worse than a search: the customer has a number and will
    // search anyway.
    const u = trackingUrl('Loomis', '999');
    expect(u).toContain('google.com/search');
    expect(u).toContain('Loomis');
  });

  it('returns a harmless href with no tracking number', () => {
    // Rendered before a label is bought; must not become a link to a search for
    // the word "undefined".
    expect(trackingUrl('Canada Post', undefined)).toBe('#');
    expect(trackingUrl(undefined, undefined)).toBe('#');
  });

  it('handles a missing carrier with a number present', () => {
    expect(trackingUrl(undefined, '999')).toContain('google.com/search');
  });
});

describe('there is only one copy of it', () => {
  function walk(dir: string): string[] {
    const out: string[] = [];
    for (const entry of readdirSync(dir)) {
      const full = path.join(dir, entry);
      if (statSync(full).isDirectory()) out.push(...walk(full));
      else if (/\.tsx?$/.test(entry) && !/\.test\.tsx?$/.test(entry)) out.push(full);
    }
    return out;
  }

  it('is defined once, in lib/tracking.ts', () => {
    // The check that keeps the two links in step. A re-declaration anywhere else
    // is the duplication coming back, whatever it is called at the call sites.
    const defs: string[] = [];
    for (const file of walk(path.join(process.cwd(), 'src'))) {
      const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      if (/function trackingUrl\s*\(/.test(src)) defs.push(path.relative(process.cwd(), file));
    }
    expect(defs).toEqual([path.join('src', 'lib', 'tracking.ts')]);
  });

  it('is what the shipped email and the account pages both use', () => {
    // Guards the consolidation from the other direction: if a call site stopped
    // importing it, the test above would still pass while the link went stale.
    for (const rel of [
      // The shipped email moved out of the orders PATCH into its own module on
      // 2026-09-12, so that buying a label could send it too — the PATCH is not
      // on that path and the customer got nothing. This list names where the
      // link is BUILT, so it moves with the code rather than being relaxed.
      path.join('src', 'lib', 'shippedEmail.ts'),
      path.join('src', 'app', 'account', 'page.tsx'),
      path.join('src', 'app', 'admin', 'page.tsx'),
    ]) {
      const src = readFileSync(path.join(process.cwd(), rel), 'utf8');
      // Both spellings of the same module: pages use the `@/lib` alias, a
      // sibling inside `src/lib` uses a relative path. Matching only one would
      // fail a file that imports it perfectly well.
      expect(src, `${rel} does not import trackingUrl`).toMatch(/from '(?:@\/lib|\.)\/tracking'/);
    }
  });
});
