import { describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { PRODUCTS, FAQ } from './products';

/** Every source file under a directory, recursively. */
function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const SRC = path.join(process.cwd(), 'src');

describe('no "flavoured" in customer-facing copy', () => {
  // Owner's call, 2026-08-28. The word is a claim about eating something, and it
  // sat directly under "not for human consumption" on every product card. The
  // live values live in `products.sub` in the database — see
  // 2026_08_products_drop_flavored.sql, which is what actually changes the site.
  // This guards the bootstrap array and the seeds, so a fresh project and the
  // outage fallback don't reintroduce it.

  it('is absent from every bundled product', () => {
    for (const p of PRODUCTS) {
      for (const field of [p.name, p.sub, p.blurb] as (string | undefined)[]) {
        expect(field ?? '', p.id).not.toMatch(/flavou?red/i);
      }
    }
  });

  it('leaves no dangling separator where it was removed', () => {
    // "Mid strength ·" reads worse than the word that was taken out.
    for (const p of PRODUCTS) {
      expect(p.sub ?? '', p.id).not.toMatch(/[·|,-]\s*$/);
    }
  });

  it('is absent from the FAQ', () => {
    for (const f of FAQ) {
      expect(`${f.q} ${f.a}`).not.toMatch(/flavou?r/i);
    }
  });

  it('is absent from the SQL seeds, which a fresh project would replay', () => {
    for (const f of ['supabase/schema.sql', 'supabase/bundle.sql']) {
      const src = readFileSync(path.join(process.cwd(), f), 'utf8');
      // The review-import statements quote customers verbatim and are left
      // alone on purpose, so this checks the product seed rows only.
      const productSeed = src.slice(src.indexOf('INSERT INTO public.products'), src.indexOf('INSERT INTO public.blog_posts'));
      expect(productSeed, f).not.toMatch(/flavou?red/i);
    }
  });

  it('does not touch the old Wix product URL, which is matched and never shown', () => {
    // '/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors' is a URL
    // Google still has indexed. Renaming it to tidy the wording would break the
    // redirect and lose the page's ranking — the opposite of the intent.
    const src = readFileSync(path.join(SRC, 'lib/redirects.ts'), 'utf8');
    expect(src).toContain('/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors');
  });

  it('has no other occurrence anywhere in src', () => {
    const offenders = walk(SRC)
      .filter(f => !f.endsWith('storeCopy.test.ts') && !f.endsWith(path.join('lib', 'redirects.ts')))
      // 🔑 Owner-approved 2026-11-28: the signup wording is "new flavours and
      // restocks" (checkbox, welcome email, newsletter copy). That phrase is
      // allowed and nothing else is — it is removed before matching, so
      // "flavoured", "flavour profile" etc. still fail anywhere in src.
      .filter(f => /flavou?r/i.test(readFileSync(f, 'utf8').replace(/\bnew flavou?rs\b/gi, '')))
      .map(f => path.relative(process.cwd(), f));
    expect(offenders).toEqual([]);
  });
});

describe('turning the loyalty program off hides all of it', () => {
  // `loyalty_enabled` in site_content is the single switch, and the owner flips
  // it in /admin without a deploy. That only works while EVERY customer-facing
  // surface reads it — one ungated panel and "off" quietly means "off except
  // here", which is the same shape as the blog bug where deletion didn't stick.
  //
  // The server half is already enforced: quoteRedemption, awardOrderPoints, the
  // signup bonus, the review reward and the referral payout all return early on
  // `!cfg.enabled` (see loyalty.ts and loyalty.test.ts). This covers the UI.

  const callers = walk(SRC)
    .filter(f => !f.includes(`${path.sep}admin${path.sep}`))
    .filter(f => readFileSync(f, 'utf8').includes("'/api/loyalty'"))
    .map(f => path.relative(process.cwd(), f));

  it('finds the pages that ask for loyalty data', () => {
    // Fails loudly if the endpoint is renamed, rather than silently checking
    // nothing — an empty list would make every assertion below vacuous.
    expect(callers.length).toBeGreaterThanOrEqual(4);
  });

  // ⚠️ What this proves and what it does not. It shows each file READS the
  // flag — not that every loyalty element in the file is behind it. That gap
  // was not theoretical: the cart read `enabled` for its redeem box and passed
  // this check while the "Friend's code" referral field rendered regardless,
  // and the owner found it on the live site. A per-element rule isn't reliably
  // greppable, so the known surfaces are named individually below.
  it.each(callers)('%s reads enabled from /api/loyalty', f => {
    const src = readFileSync(path.join(process.cwd(), f), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '');
    // Either it checks the field directly, or it maps it onto a local flag
    // (`on: !!d?.enabled`) that the render is gated on.
    expect(src, `${f} never reads 'enabled' from /api/loyalty`).toMatch(/d\??\.?\??enabled|d\?\.enabled|\.enabled/);
  });

  const cart = () => readFileSync(path.join(SRC, 'app/cart/page.tsx'), 'utf8');

  it("hides the cart's referral field when the program is off", () => {
    const src = cart();
    const gate = src.indexOf('{programOn && (');
    const field = src.indexOf("placeholder=\"Friend's code\"");
    expect(gate, 'the referral field is not behind a programOn gate').toBeGreaterThan(-1);
    expect(field).toBeGreaterThan(gate);
    // The gate has to be the one immediately around the field, not some earlier
    // block that happens to sit above it.
    expect(src.slice(gate, field)).not.toContain('</div>');
  });

  it('asks for the loyalty config even when nobody is signed in', () => {
    // `loyalty.enabled` additionally requires a session, so it is the wrong flag
    // for the referral field: that is filled in by the person being referred,
    // usually a new customer with no account. Gating on it would hide the field
    // from almost everyone it exists for, even with the program switched on.
    const src = cart().replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
    // Scoped to the loyalty effect. Other effects bail out for guests quite
    // correctly — the saved-address one, for instance — so checking the whole
    // file would fail on code that is right.
    const fetchAt = src.indexOf("'/api/loyalty'");
    expect(fetchAt).toBeGreaterThan(-1);
    const effect = src.slice(src.lastIndexOf('useEffect(', fetchAt), fetchAt);
    expect(effect, 'the loyalty effect still returns early for guests')
      .not.toMatch(/if\s*\(\s*!session\s*\)\s*return\s*;/);
    expect(src).toContain('setProgramOn(!!d?.enabled)');
  });

  it('does not attach a referral code to an order while the program is off', () => {
    // A ?ref= link prefills the hidden state, so without this the order carries
    // a code the customer never saw — and re-enabling loyalty before it is paid
    // would pay out on an invisible input.
    expect(cart()).toContain('(programOn && referralCode.trim()) || undefined');
  });
});
