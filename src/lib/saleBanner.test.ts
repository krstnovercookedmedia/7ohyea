import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  SALE_BANNER, SALE_BANNER_DISMISS_KEY, SALE_BANNER_OFF_KEY, SALE_BANNER_PREPAINT,
  saleBannerEnabledFrom,
} from './saleBanner';

const read = (p: string) => readFileSync(p, 'utf8');

describe('Black Friday sale banner', () => {
  it('carries the owner-approved wording and no signup offer', () => {
    expect(SALE_BANNER.text).toBe('Black Friday sale on now. Join our email list to hear about it first.');
    expect(SALE_BANNER.cta).toBe('Subscribe');
    expect(SALE_BANNER.text).not.toMatch(/%\s*off|\bcode\b|discount|free/i);
  });

  it('absent setting means on; explicit off values mean off', () => {
    expect(saleBannerEnabledFrom(null)).toBe(true);
    expect(saleBannerEnabledFrom('')).toBe(true);
    expect(saleBannerEnabledFrom('1')).toBe(true);
    for (const v of ['0', 'false', 'off', 'no', ' OFF ']) expect(saleBannerEnabledFrom(v)).toBe(false);
  });

  it('the pre-paint script reads both keys the component writes', () => {
    expect(SALE_BANNER_PREPAINT).toContain(JSON.stringify(SALE_BANNER_DISMISS_KEY));
    expect(SALE_BANNER_PREPAINT).toContain(JSON.stringify(SALE_BANNER_OFF_KEY));
    expect(SALE_BANNER_PREPAINT).toContain("'data-sale-done'");
    const comp = read('src/components/SaleBanner.tsx');
    expect(comp).toMatch(/localStorage\.setItem\(SALE_BANNER_DISMISS_KEY/);
    expect(comp).toMatch(/localStorage\.setItem\(SALE_BANNER_OFF_KEY/);
    expect(read('src/app/globals.css')).toMatch(/html\[data-sale-done="1"\] \.sale-banner \{ display: none/);
  });

  it('is rendered under the red notice, and the layout runs its pre-paint script', () => {
    const wrap = read('src/components/ClientWrapper.tsx');
    expect(wrap.indexOf('<SiteNotice />')).toBeGreaterThan(-1);
    expect(wrap.indexOf('<SaleBanner />')).toBeGreaterThan(wrap.indexOf('<SiteNotice />'));
    expect(wrap.indexOf('<SaleBanner />')).toBeLessThan(wrap.indexOf('<Header />'));
    expect(read('src/app/layout.tsx')).toMatch(/__html: SALE_BANNER_PREPAINT/);
  });

  it('Subscribe has somewhere to go: the footer signup carries id="subscribe"', () => {
    expect(read('src/components/Footer.tsx')).toMatch(/id="subscribe"[^]*NewsletterInline/);
  });

  it('the admin switch is guarded and writes only its own key', () => {
    const r = read('src/app/api/admin/sale-banner/route.ts');
    expect((r.match(/requirePerm\(req, 'promotions'\)/g) || []).length).toBe(2);
    expect(r).toMatch(/key: SALE_BANNER_SETTING_KEY/);
    expect(read('src/app/admin/page.tsx')).toMatch(/<SaleBannerCard \/>/);
  });
});
