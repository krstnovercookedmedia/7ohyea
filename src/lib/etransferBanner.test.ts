import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  ETRANSFER_BANNER_ENABLED,
  ETRANSFER_BANNER_HREF,
  ETRANSFER_BANNER_LEAD,
  ETRANSFER_BANNER_SITEWIDE,
  etransferBannerText,
} from './etransferBanner';
import { ETRANSFER_SECURITY_QUESTION, ETRANSFER_SECURITY_ANSWER } from './etransferPayment';

const read = (p: string) => readFileSync(p, 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const BANNER = noComments(read('src/components/EtransferBanner.tsx'));
const CART = noComments(read('src/app/cart/page.tsx'));

describe('the yellow e-Transfer banner', () => {
  it('is behind one boolean switch', () => {
    expect(typeof ETRANSFER_BANNER_ENABLED).toBe('boolean');
    expect(BANNER).toMatch(/if \(!ETRANSFER_BANNER_ENABLED\) return null/);
    expect(CART).toMatch(/ETRANSFER_BANNER_ENABLED && payReady \?/);
  });

  it('reads as the owner wrote it, with the values from the setting', () => {
    const t = etransferBannerText({ question: 'password', answer: 'embers' });
    expect(ETRANSFER_BANNER_LEAD).toBe('NEW e-Transfer details:');
    expect(t).toBe('Autodeposit is OFF. Security question: password. Answer: embers.');
    expect(etransferBannerText({ question: 'q', answer: 'a' }, 'x@example.com'))
      .toBe('send to x@example.com. Autodeposit is OFF. Security question: q. Answer: a.');
  });

  it('🔴 the yellow box says auto-deposit is ON when it is, and keeps the password as a fallback', () => {
    const on = etransferBannerText({ question: 'password', answer: 'embers' }, 'x@example.com', true);
    expect(on).toContain('Autodeposit is ON');
    expect(on).not.toContain('Autodeposit is OFF');
    expect(on).toContain('Answer: embers');
    expect(etransferBannerText({ question: 'password', answer: 'embers' }, 'x@example.com', false)).toContain('Autodeposit is OFF');
  });

  it('🔴 the site-wide bar says only that autodeposit is off — no address, no password', () => {
    // It is on every crawlable page. Kyle asked that the address never be
    // associated with the site, and the 25 Oct decision keeps the question and
    // answer to checkout.
    expect(ETRANSFER_BANNER_SITEWIDE).toBe('NEW e-Transfer details — new email address and autodeposit is now OFF, see checkout');
    expect(ETRANSFER_BANNER_SITEWIDE).not.toMatch(/@/);
    expect(ETRANSFER_BANNER_SITEWIDE.toLowerCase()).not.toContain(ETRANSFER_SECURITY_ANSWER.toLowerCase());
    expect(ETRANSFER_BANNER_SITEWIDE).not.toContain(`question: ${ETRANSFER_SECURITY_QUESTION}`);
    expect(BANNER).toMatch(/\{ETRANSFER_BANNER_SITEWIDE\}/);
    expect(BANNER).not.toMatch(/etransferEmail|SITE\b|etransferBannerText|pay\.(question|answer)/);
  });

  it('hides itself when the admin setting says auto-deposit is on', () => {
    expect(BANNER).toMatch(/if \(pay\.autodeposit\) return null/);
  });

  it('the server-rendered placeholder carries no text', () => {
    expect(BANNER).toMatch(/<div className="et-banner et-banner-ph" aria-hidden="true" \/>/);
  });

  it('links to the cart and cannot be dismissed', () => {
    expect(ETRANSFER_BANNER_HREF).toBe('/cart');
    expect(BANNER).toMatch(/<Link href=\{ETRANSFER_BANNER_HREF\}/);
    expect(BANNER).not.toMatch(/<button|onClick|localStorage|sessionStorage/);
  });

  it('is NOT on the site any more (removed 2026-11-14) — the checkout boxes stay', () => {
    const w = noComments(read('src/components/ClientWrapper.tsx'));
    expect(w).not.toMatch(/EtransferBanner/);
    // Rewritten 2026-11-28: the slot between the notice and the header now
    // holds the Black Friday bar (saleBanner.test.ts). This used to require the
    // slot to be EMPTY, i.e. it pinned the mechanism; the property is that the
    // e-Transfer bar is gone, which the line above still checks.
    expect(w).toMatch(/<div className="site-top">\s*<SiteNotice \/>\s*(\{\}\s*)?(<SaleBanner \/>\s*)?(\{\}\s*)?<Header \/>/);
  });

  it('checkout shows the box ONCE, above the payment options (owner, 2026-12-07: not repeated below)', () => {
    const uses = CART.match(/\{etDetailsBox\}/g) || [];
    expect(uses.length).toBe(1);
    expect(CART).toMatch(/etransferBannerText\(etPay, SITE\.etransferEmail, etPay\.autodeposit\)/);
    const h2 = CART.indexOf('Payment method\n');
    const first = CART.indexOf('{etDetailsBox}');
    const options = CART.indexOf("label: 'Credit / Debit card'");
    expect(h2).toBeGreaterThan(-1);
    expect(first).toBeGreaterThan(h2);
    expect(first).toBeLessThan(options);
  });

  it('the placeholder and the bar share one min-height rule', () => {
    const css = read('src/app/globals.css');
    const rule = css.slice(css.indexOf('.et-banner {'), css.indexOf('}', css.indexOf('.et-banner {')));
    expect(rule).toMatch(/min-height:\s*\d+px/);
    expect(css).not.toMatch(/\.et-banner-ph\s*\{/);
  });
});
