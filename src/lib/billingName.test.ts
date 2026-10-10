// 🔴 THE BILLING COMPANY'S NAME IS ON NO CRAWLABLE PAGE.
//
// Owner, 2026-10-08: *"The problem right now is that a customers wife googled
// ember peaks Inc and it came up 7oh related, search engines must have picked
// it up from my site. I haven't been able to replicate that though."*
//
// 🔑 It was replicable, and it came from the home page. A search for
// `"Ember Peaks Inc" 7ohyea` returned `7ohyea.ca` as the first result and
// quoted the reassurance line back verbatim — *"Plain unmarked packaging, and
// card statements read 'Ember Peaks Inc.' — never 7OHYEA"*. The name sat on
// three indexable pages (`/`, `/shipping`, `/about`), each one a sentence
// putting the legal entity and the brand in the same breath, which is exactly
// the association a search engine is built to make.
//
// 🔴 **He asked for an IMAGE of the name at checkout instead of text, and that
// would have fixed nothing.** `/cart` is already `robots: { index: false }` and
// already in robots.txt's disallow list, so it is the one place the name was
// NOT reachable from. The indexed copies were marketing copy on pages nobody
// was thinking about. Rendering text as a picture also loses screen readers and
// copy-paste, and both Google and the AI crawlers read images anyway — so it
// costs real accessibility for protection it does not provide.
//
// ⚠️ **The name is KEPT where it earns its place**: the card screen on `/cart`
// (named twice, on the client's own 2026-09-09 instruction — an unfamiliar
// vendor on a payment page loses the sale, and an unrecognised line on a
// statement weeks later becomes a chargeback) and the order-confirmation email.
// Neither is crawlable. `cardPayment.test.ts` pins that half; this file pins
// that it spreads nowhere else.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { SITE } from '../config/site';

const SRC = new URL('../', import.meta.url);

/** The legal entity, matched loosely: a later edit writing "Ember Peaks" or
 *  "EMBER PEAKS INC" is the same disclosure. */
const ENTITY = /ember\s*peaks/i;

/**
 * Files allowed to name it, and why each one is safe:
 *  - `app/cart/*`         — `robots: { index: false }` AND disallowed in
 *                           robots.txt. Both are asserted below, because the
 *                           allow-list is only safe while they hold.
 *  - `lib/orderEmails.ts` — an email. Not a page, not crawled.
 */
const ALLOWED = [/^app\/cart\//, /^lib\/orderEmails\.ts$/];

/**
 * 🔴 The e-Transfer address CONTAINS the entity — `emberpeaksinc@gmail.com`,
 * set 2026-10-09 when the owner moved to a new business account. It is a bank
 * auto-deposit address, so it cannot be spelled around; a customer types it
 * into their banking app and a near-miss is money sent to a stranger.
 *
 * Stripping it before the match keeps the rule intact for everything else —
 * prose naming the company in the config would still fail — and what makes the
 * strip SAFE is the assertion below that every file rendering it sits on a
 * route no crawler reaches. `contactEmail.test.ts` separately forbids this
 * literal anywhere but the config, so there is exactly one place it can be.
 */
const stripPaymentAddress = (s: string) => s.split(SITE.etransferEmail).join('');

/** Prose describing this rule names the entity; matching raw text would read
 *  the explanation as the thing being explained. `noComments()` for the eighth
 *  time in this repo — see CLAUDE.md. */
const noComments = (s: string) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

function walk(dir: URL, prefix = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const rel = prefix ? `${prefix}/${name}` : name;
    const child = new URL(`${name}${statSync(new URL(name, dir)).isDirectory() ? '/' : ''}`, dir);
    if (statSync(new URL(name, dir)).isDirectory()) out.push(...walk(child, rel));
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(rel);
  }
  return out;
}

const files = walk(SRC);

describe('the billing company is named on no crawlable surface', () => {
  it('found a real source tree', () => {
    // A walker that silently matched nothing would make every assertion below
    // pass against anything — the guard this repo has had to add twice before.
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain('app/page.tsx');
    expect(files).toContain('app/cart/page.tsx');
  });

  it('appears only in the cart and the order email', () => {
    const offenders = files.filter(rel => {
      if (ALLOWED.some(re => re.test(rel))) return false;
      return ENTITY.test(stripPaymentAddress(noComments(readFileSync(new URL(rel, SRC), 'utf8'))));
    });
    expect(
      offenders,
      `The billing company must not be named on a page a search engine can read.\n` +
        `Google indexed it from /, /shipping and /about and started returning this\n` +
        `store for a search on the company. Offending files:\n  ${offenders.join('\n  ')}`,
    ).toEqual([]);
  });

  it('is still named on the card screen, where it prevents a chargeback', () => {
    // The fix must not become "delete it everywhere". The customer has to
    // recognise the vendor on the payment page and on their statement.
    const cart = noComments(readFileSync(new URL('app/cart/page.tsx', SRC), 'utf8'));
    expect(ENTITY.test(cart)).toBe(true);
    const email = noComments(readFileSync(new URL('lib/orderEmails.ts', SRC), 'utf8'));
    expect(ENTITY.test(email)).toBe(true);
  });
});

describe('what makes the allow-list safe', () => {
  // 🔴 These two are the whole reason /cart may carry the name. If either is
  // dropped the name becomes indexable again and nothing else would say so.
  it('/cart is noindex', () => {
    const layout = noComments(readFileSync(new URL('app/cart/layout.tsx', SRC), 'utf8'));
    expect(layout).toMatch(/robots:\s*\{[^}]*index:\s*false/);
  });

  it('/cart is disallowed in robots.txt', () => {
    const robots = noComments(readFileSync(new URL('app/robots.ts', SRC), 'utf8'));
    const disallow = robots.slice(robots.indexOf('disallow'), robots.indexOf('disallow') + 200);
    expect(disallow).toMatch(/'\/cart'/);
  });

  // 🔴 Since 2026-10-09 the payment address itself carries the company name, so
  // every page that prints it discloses the company. That is only acceptable
  // while all of them are unreachable by a crawler — which is precisely the
  // mistake this whole file exists to catch, arriving by a different route.
  it('every surface rendering the payment address is off-limits to crawlers', () => {
    const CRAWL_SAFE = [
      /^app\/cart\//,          // noindex + robots-disallowed, both asserted above
      /^app\/account\//,       // robots-disallowed, asserted below
      /^app\/api\//,           // not a page
      /^config\//,             // a constant, not a route
      /^lib\//,                // emails and server helpers, never rendered as a page
    ];
    const renders = files.filter(rel => /SITE\.etransferEmail/.test(noComments(readFileSync(new URL(rel, SRC), 'utf8'))));
    // Vacuous-guard: if the constant is ever renamed this list empties and the
    // assertion stops meaning anything.
    expect(renders.length, 'nothing renders the payment address — did it get renamed?').toBeGreaterThan(2);

    const exposed = renders.filter(rel => !CRAWL_SAFE.some(re => re.test(rel)));
    expect(
      exposed,
      'The e-Transfer address contains the billing company, so printing it on a\n' +
        'crawlable page puts the company name back in the search index — the exact\n' +
        'problem fixed on 2026-10-08. Offending files:\n  ' + exposed.join('\n  '),
    ).toEqual([]);
  });

  it('/account is disallowed in robots.txt', () => {
    // The order list and the order detail page both print the payment address
    // to a customer waiting to pay. Neither should ever be indexed anyway.
    const robots = noComments(readFileSync(new URL('app/robots.ts', SRC), 'utf8'));
    const disallow = robots.slice(robots.indexOf('disallow'), robots.indexOf('disallow') + 200);
    expect(disallow).toMatch(/'\/account'/);
  });

  // 🔴 THE ROUTE THE FILE-LEVEL ALLOW-LIST ABOVE CANNOT SEE. Every assertion in
  // this file reasons about which SOURCE FILES print the address; the build then
  // inlines the whole `SITE` object into a shared client chunk, and that chunk is
  // served from a `/_next/static/` URL that `robots.ts` does not disallow. So the
  // address leaves the allow-listed routes by a path no static check of `src/`
  // could notice. Measured 2026-10-10, not inferred.
  it('the static bundle is noindex', () => {
    const cfg = noComments(readFileSync(new URL('../next.config.ts', SRC), 'utf8'));
    // ⚠️ Anchor on the index, not on the slice's length: a missing anchor gives
    // `indexOf` -1, and `slice(-1)` is the file's last character — one byte,
    // truthy, non-empty. A length check there passes against the exact mutation
    // it exists to catch. This repo has shipped that slip five times.
    const at = cfg.indexOf('"/_next/static/:path*"');
    expect(at, 'no rule for /_next/static — the chunk carrying the payment address is indexable')
      .toBeGreaterThan(-1);
    expect(cfg.slice(at, at + 300)).toMatch(/"X-Robots-Tag"[^}]*"noindex"/);
  });

  it('robots.txt still lets Googlebot FETCH the bundle', () => {
    // ⚠️ The mutation that looks exactly like a stronger fix and is the one
    // genuinely dangerous edit here. Blocking `/_next/` stops Google rendering
    // the storefront at all — every ranking this repo's redirect map exists to
    // protect. `noindex` above governs whether the URL is LISTED; robots.txt
    // governs whether it is READ, and it must stay readable.
    const robots = noComments(readFileSync(new URL('app/robots.ts', SRC), 'utf8'));
    expect(robots).not.toMatch(/_next/);
  });
});

describe('the promise the customer was given survives', () => {
  // Removing the name must not quietly remove the discretion claim with it —
  // that claim is a real reason people buy here, and it is still true.
  // ⚠️ Sliced to each list, never swept over the whole file — the first version
  // read `app/page.tsx` whole, and deleting the reassurance line SURVIVED
  // because the marquee's own shorter sentence still matched. They are not
  // interchangeable: the marquee is `aria-hidden` and moving, i.e. decorative
  // reinforcement, and the reassurance list is the half a customer reads while
  // deciding. Slice to the boundary you mean.
  const home = noComments(readFileSync(new URL('app/page.tsx', SRC), 'utf8'));
  const between = (from: string, to: string) => {
    const a = home.indexOf(from);
    const b = home.indexOf(to, a);
    expect(a, `anchor ${from} missing`).toBeGreaterThan(-1);
    expect(b, `anchor ${to} missing`).toBeGreaterThan(a);
    return home.slice(a, b);
  };

  it('the reassurance list still says a card statement never names the brand', () => {
    expect(between('REASSURANCE', 'const MARQUEE')).toMatch(/card statements? never read[^.]*7OHYEA/i);
  });

  it('the marquee still carries it too', () => {
    expect(between('const MARQUEE', '];')).toMatch(/card statement never says 7OHYEA/i);
  });

  it('/shipping still answers what shows on a bank statement', () => {
    const shipping = noComments(readFileSync(new URL('app/shipping/page.tsx', SRC), 'utf8'));
    expect(shipping).toMatch(/show up on my bank statement/i);
    expect(shipping).toMatch(/never 7OHYEA or any product name/i);
  });
});
