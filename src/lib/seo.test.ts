import { describe, it, expect } from 'vitest';
import { absoluteUrl, absoluteImageUrl, isCanonicalHost, SITE_URL } from './seo';

describe('isCanonicalHost', () => {
  const canonical = new URL(SITE_URL).host;

  it('accepts the canonical host', () => {
    expect(isCanonicalHost(canonical)).toBe(true);
  });

  it('accepts the www form of it', () => {
    // The old site was reachable at www.7ohyea.ca. Treating www as foreign would
    // noindex the real production site — the expensive failure, and invisible
    // until the traffic went away.
    expect(isCanonicalHost(`www.${canonical}`)).toBe(true);
  });

  it('is case- and port-insensitive', () => {
    expect(isCanonicalHost(canonical.toUpperCase())).toBe(true);
    expect(isCanonicalHost(`${canonical}:443`)).toBe(true);
    expect(isCanonicalHost(`  ${canonical}  `)).toBe(true);
  });

  it('rejects the Vercel deploy hosts', () => {
    // These serve canonical tags naming the real domain, so letting them be
    // crawled sets up a duplicate competing with the site itself.
    for (const h of ['7ohyea.vercel.app', '7ohyea-git-clean-main.vercel.app',
                     '7ohyea-abc123.vercel.app']) {
      expect(isCanonicalHost(h), h).toBe(false);
    }
  });

  it('rejects a staging copy on another account and look-alike domains', () => {
    for (const h of ['7ohyea-kyle.vercel.app', '7ohyea.com', '7ohyea.ca.evil.example',
                     'localhost:3000', 'staging.7ohyea.ca']) {
      expect(isCanonicalHost(h), h).toBe(false);
    }
  });

  it('rejects a missing host rather than assuming production', () => {
    // Erring toward "don't invite crawlers" — a host we can't identify is not
    // one we should be publishing an allow-all for.
    for (const h of [null, undefined, '', '   ']) {
      expect(isCanonicalHost(h), String(h)).toBe(false);
    }
  });
});

describe('absoluteUrl', () => {
  it('makes a site-relative path absolute', () => {
    expect(absoluteUrl('/shop')).toBe(`${SITE_URL}/shop`);
    expect(absoluteUrl('shop')).toBe(`${SITE_URL}/shop`);
    expect(absoluteUrl('//shop')).toBe(`${SITE_URL}/shop`);
  });

  it('leaves an absolute URL alone', () => {
    expect(absoluteUrl('https://other.example/x.png')).toBe('https://other.example/x.png');
  });
});

describe('absoluteImageUrl', () => {
  it('absolutises the original catalogue paths', () => {
    expect(absoluteImageUrl('/products/blue-razz-30.webp'))
      .toBe(`${SITE_URL}/products/blue-razz-30.webp`);
  });

  it('passes an uploaded Supabase URL through unchanged', () => {
    // The bug this exists to prevent: prefixing the site origin onto an already
    // absolute URL, which yields "https://7ohyea.ca https://xyz.supabase.co/..."
    // and a product with no image in search results.
    const url = 'https://xyz.supabase.co/storage/v1/object/public/product-images/a-1234567890.webp';
    expect(absoluteImageUrl(url)).toBe(url);
    // Against SITE_URL, not a literal domain. This line used to name the domain
    // outright, which meant that changing the domain would have turned it into
    // an assertion that a string doesn't contain a domain nobody uses — passing
    // for the wrong reason, forever.
    expect(absoluteImageUrl(url)).not.toContain(SITE_URL);
  });

  it('is undefined when there is no image, rather than a broken URL', () => {
    for (const v of [null, undefined, '', '   ']) {
      expect(absoluteImageUrl(v), String(v)).toBeUndefined();
    }
  });

  it('refuses anything that must not reach a meta tag', () => {
    for (const bad of ['//evil.example/a.png', 'javascript:alert(1)',
                       'data:image/png;base64,AAA', 'http://insecure.example/a.png',
                       'products/relative.webp']) {
      expect(absoluteImageUrl(bad), bad).toBeUndefined();
    }
  });

  it('never returns a value containing two schemes', () => {
    const inputs = ['/products/a.webp', 'https://x.supabase.co/a.webp'];
    for (const i of inputs) {
      const out = absoluteImageUrl(i)!;
      expect((out.match(/https?:\/\//g) || []).length, i).toBe(1);
    }
  });
});
