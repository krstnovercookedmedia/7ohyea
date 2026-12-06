import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, afterEach } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { SIGNUP_BENEFIT, SIGNUP_FINE_PRINT, SIGNUP_DONE, SIGNUP_INVITE } from './signupCopy';
import { subscribeToNewsletter } from './newsletterClient';
import { gaEvent, signups } from './track';
import { restockEmailHtml, isPending, RESTOCK_MAX_ATTEMPTS, RESTOCK_COPY } from './restockAlert';
import { mintWelcomeCode, welcomeDiscountRow, welcomeCodeRefusal, welcomeOfferEmailHtml } from './welcomeOffer';
import {
  WELCOME_OFFER_PERCENT, WELCOME_CODE_PREFIX, WELCOME_POPUP_COPY, isWelcomeCode,
} from './welcomeOfferCopy';
import { pathAllowsPopup, popupEligible, msUntilTimed, isExitIntent, type PopupState } from './welcomePopupRules';
import { priceOrder } from './checkout';
import type { Product } from './products';

/**
 * The owner's 2026-10-22 list-growth to-do, all six items:
 *   1. the checkout box sells the benefit       → signupCopy.ts
 *   2. signup on product / cart / blog / footer  → NewsletterInline.tsx
 *   3. a popup with a first-order code           → welcomeOffer*.ts, WelcomePopup.tsx
 *   4. "Notify me" on sold-out products          → restockAlert.ts + cron
 *   5. an invite after the order                 → PostOrderInvite.tsx
 *   6. signups as a GA4 event                     → track.ts `signups`
 */

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

// ── 1. The words ────────────────────────────────────────────────────────────
describe('signup copy', () => {
  // 🔴 Owner-approved 2026-11-28 brief: NO offer for signing up — no deal, no
  // discount, no code, no `% off`. The previous wording ("Get subscriber-only
  // deals + restock alerts") was pinned here as REQUIRED; that assertion is
  // replaced by its opposite in the same change, per the standing rule.
  const OFFER = /\bdeals?\b|discount|%\s*off|\bcodes?\b|\bpromos?\b|\boffers?\b|\bsave\s+\$?\d|\bfree\b/i;

  it('promises no deal, discount, code or offer for signing up', () => {
    for (const t of [SIGNUP_BENEFIT, SIGNUP_INVITE, SIGNUP_FINE_PRINT, SIGNUP_DONE]) {
      expect(t, t).not.toMatch(OFFER);
    }
    // What it DOES say: the owner's own wording for the checkbox.
    expect(SIGNUP_BENEFIT).toBe('Email me about new flavours and restocks');
    expect(SIGNUP_INVITE).toMatch(/new flavours/i);
    expect(SIGNUP_INVITE).toMatch(/restock/i);
    expect(SIGNUP_INVITE.trim().endsWith('?')).toBe(true);
  });

  it('the post-order invite asks its own question, not the tickbox label with a "?" glued on', () => {
    const src = noComments(read('components/PostOrderInvite.tsx'));
    expect(src).toMatch(/\{SIGNUP_INVITE\}/);
    expect(src).not.toMatch(/\{SIGNUP_BENEFIT\}\?/);
  });

  it('the home/shop panel sells no discount either', () => {
    const src = noComments(read('components/NewsletterSignup.tsx'));
    // Visible text only: JSX text nodes and string literals, which is where a
    // promise would be typed. className/style values contain none of these words.
    expect(src).not.toMatch(OFFER);
    expect(src).toMatch(/New flavours and restocks/);
    expect(src).not.toMatch(/COA/);
  });

  it('sells the benefit and promises no figure, no timing, no first-order discount', () => {
    for (const t of [SIGNUP_BENEFIT, SIGNUP_INVITE, SIGNUP_FINE_PRINT, SIGNUP_DONE]) {
      expect(t).not.toMatch(/%|\$\d|first order|use code/i);
      // The owner DECLINED "Get sales 24h early" as a promise every sale would
      // have to keep. Pinned so it does not come back as a tidy-up.
      expect(t).not.toMatch(/\b\d+\s*h(ours?)?\b|early access|before anyone/i);
    }
    expect(SIGNUP_FINE_PRINT).toMatch(/unsubscribe/i);
  });

  it('the checkout box renders the shared string, not its own', () => {
    const cart = noComments(read('app/cart/page.tsx'));
    const at = cart.indexOf('name="subscribe"');
    expect(cart.slice(at, at + 900)).toMatch(/\{SIGNUP_BENEFIT\}/);
    expect(cart).not.toMatch(/Email me discount codes/);
  });

  it('the popup is the ONLY copy that names a percentage, and it is the constant', () => {
    expect(WELCOME_POPUP_COPY.heading).toContain(`${WELCOME_OFFER_PERCENT}%`);
    expect(WELCOME_POPUP_COPY.fine).toMatch(/one code per email/i);
    expect(WELCOME_POPUP_COPY.fine).toMatch(/first order/i);
    expect(WELCOME_POPUP_COPY.fine).toMatch(/unsubscribe/i);
  });
});

// ── 2. One signup path, and it reads the response ───────────────────────────
describe('subscribeToNewsletter', () => {
  it('reports the SERVER’s failure instead of claiming success (the old panel bug)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: 'saved nothing' }), { status: 500 })));
    const ga = vi.fn();
    vi.stubGlobal('gtag', ga);
    const r = await subscribeToNewsletter('a@example.com', 'footer');
    expect(r).toEqual({ ok: false, error: 'saved nothing' });
    expect(ga, 'a failed signup must not be counted').not.toHaveBeenCalled();
  });

  it('counts a signup in GA4 only after the server said yes, with its placement', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{"ok":true}', { status: 200 })));
    const ga = vi.fn();
    vi.stubGlobal('gtag', ga);
    expect(await subscribeToNewsletter('a@example.com', 'product')).toEqual({ ok: true });
    expect(ga).toHaveBeenCalledWith('event', 'newsletter_signup', { placement: 'product' });
  });

  it('refuses a malformed address without a request', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect((await subscribeToNewsletter('not-an-email', 'cart')).ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });

  it('the home/shop panel goes through it and no longer prints success unconditionally', () => {
    const src = noComments(read('components/NewsletterSignup.tsx'));
    expect(src).toMatch(/subscribeToNewsletter\(/);
    expect(src).not.toMatch(/fetch\('\/api\/subscribe'/);
    expect(src).toMatch(/if \(r\.ok\) setDone\(true\)/);
  });

  it('is placed on the product page, the cart, the blog article and the footer', () => {
    expect(read('components/Footer.tsx')).toMatch(/<NewsletterInline placement="footer"/);
    expect(read('app/blog/[slug]/page.tsx')).toMatch(/<NewsletterInline placement="blog"/);
    expect(read('app/product/[id]/page.tsx')).toMatch(/<NewsletterInline placement="product"/);
    expect(noComments(read('app/cart/page.tsx')).match(/<NewsletterInline placement="cart"/g)?.length).toBe(2);
  });

  it('the blog article stays a server component with a client island', () => {
    expect(read('app/blog/[slug]/page.tsx')).not.toMatch(/^['"]use client['"]/m);
    expect(read('components/NewsletterInline.tsx')).toMatch(/^'use client'/);
  });
});

// ── 6. GA4 ──────────────────────────────────────────────────────────────────
describe('GA4 signup events', () => {
  it('gaEvent is a no-op without gtag (GA4 off, or blocked) and never throws', () => {
    expect(() => gaEvent('x')).not.toThrow();
    vi.stubGlobal('gtag', () => { throw new Error('boom'); });
    expect(() => gaEvent('x')).not.toThrow();
  });

  it('restock signups get their own event name', () => {
    const ga = vi.fn();
    vi.stubGlobal('gtag', ga);
    signups.restockAlert('lime-30');
    expect(ga).toHaveBeenCalledWith('event', 'restock_alert_signup', { product_id: 'lime-30' });
  });

  it('🔴 the funnel is NOT forwarded to GA4 — its names are GA4’s reserved ecommerce events', () => {
    const src = noComments(read('lib/track.ts'));
    const track = src.slice(src.indexOf('export function track('), src.indexOf('export const funnel'));
    expect(track).not.toMatch(/gaEvent|gtag/);
  });
});

// ── 4. Notify me ────────────────────────────────────────────────────────────
describe('restock alerts', () => {
  it('the email escapes the product name and promises no quantity', () => {
    const html = restockEmailHtml('Lime <b>30</b>', 'https://7ohyea.ca/product/x');
    expect(html).toContain('Lime &lt;b&gt;30&lt;/b&gt;');
    expect(html).not.toMatch(/plenty|limited stock|only \d+ left/i);
    expect(html).toMatch(/not been added to any mailing list/i);
    expect(RESTOCK_COPY.fine).toMatch(/not a newsletter/i);
  });

  it('isPending: not yet sent and under the attempt cap', () => {
    expect(isPending({ notified_at: null, attempts: 0 })).toBe(true);
    expect(isPending({ notified_at: null, attempts: RESTOCK_MAX_ATTEMPTS })).toBe(false);
    expect(isPending({ notified_at: '2026-10-22', attempts: 0 })).toBe(false);
  });

  it('the request route never touches the newsletter list and uses a plain insert', () => {
    const src = noComments(read('app/api/restock-alert/route.ts'));
    expect(src).not.toMatch(/subscribers/);
    expect(src).toMatch(/from\('restock_alerts'\)\.insert\(/);
    expect(src).not.toMatch(/onConflict/);
    expect(src).toMatch(/'23505'/);
    expect(src).toMatch(/enforce\(req, LIMITS\.restock\)/);
  });

  it('🔴 the cron reads products DIRECTLY — never getProducts(), whose outage fallback has nothing sold out', () => {
    const src = noComments(read('app/api/cron/restock-alerts/route.ts'));
    expect(src).not.toMatch(/getProducts\(/);
    expect(src).toMatch(/from\('products'\)/);
    expect(src).toMatch(/if \(prodErr\)[\s\S]{0,200}status: 500/);
  });

  it('🔴 the cron stamps each row right after its own send, not in a batch', () => {
    const src = noComments(read('app/api/cron/restock-alerts/route.ts'));
    const at = src.indexOf('if (ok) {');
    expect(src.slice(at, at + 200)).toMatch(/notified_at/);
    expect(src).toMatch(/cronAuthorized\(req/);
  });

  it('is scheduled in vercel.json', () => {
    const crons = JSON.parse(read('../vercel.json')).crons as { path: string }[];
    expect(crons.some(c => c.path === '/api/cron/restock-alerts')).toBe(true);
  });

  it('the product page swaps Buy it now for Notify me, and drops the newsletter form when sold out', () => {
    const src = noComments(read('app/product/[id]/page.tsx'));
    expect(src).toMatch(/\{inStock \? \([\s\S]{0,300}handleBuyNow[\s\S]{0,200}\) : \([\s\S]{0,40}<RestockNotify productId=\{p\.id\}/);
    expect(src).toMatch(/\{inStock && \([\s\S]{0,120}<NewsletterInline placement="product"/);
  });

  it('the migration keeps the table server-only', () => {
    const sql = read('../supabase/migrations/2026_10_restock_alerts.sql');
    expect(sql).toMatch(/enable row level security/);
    expect(sql).not.toMatch(/create policy/i);
    expect(sql).toMatch(/where notified_at is null/);
  });
});

// ── 3. The first-order code ─────────────────────────────────────────────────
describe('first-order code', () => {
  it('mints readable, unambiguous single codes', () => {
    const c = mintWelcomeCode();
    expect(c).toMatch(new RegExp(`^${WELCOME_CODE_PREFIX}[A-HJ-NP-Z2-9]{8}$`));
    expect(isWelcomeCode(c)).toBe(true);
    expect(isWelcomeCode('SUMMER10')).toBe(false);
  });

  it('the discount row is single use, guest-usable and the configured percentage', () => {
    const r = welcomeDiscountRow('WELCOME-ABCDEFGH', Date.UTC(2026, 9, 22));
    expect(r).toMatchObject({ type: 'percent', value: WELCOME_OFFER_PERCENT, max_uses: 1, login_required: false, active: true });
    expect(new Date(r.expires_at).getTime()).toBeGreaterThan(Date.UTC(2026, 9, 22));
  });

  it('🔴 the code is never in the route’s responses — it is only emailed', () => {
    const src = noComments(read('app/api/welcome-offer/route.ts'));
    for (const m of src.matchAll(/NextResponse\.json\(([^)]*)\)/g)) {
      expect(m[1]).not.toMatch(/\bcode\b/);
    }
    expect(src).toMatch(/welcomeOfferEmailHtml\(code/);
  });

  it('the email carries the code and an unsubscribe link', () => {
    const html = welcomeOfferEmailHtml('WELCOME-ABCDEFGH', new Date(Date.UTC(2026, 10, 21)), 'https://7ohyea.ca/shop', 'https://7ohyea.ca/u');
    expect(html).toContain('WELCOME-ABCDEFGH');
    expect(html).toMatch(/Unsubscribe/);
  });

  /** A tiny Supabase stand-in for the two reads welcomeCodeRefusal makes. */
  function sbWith(opts: { pair?: { norm_email: string } | null; pairError?: boolean; prior?: number; discount?: Record<string, unknown> }) {
    const table = (name: string) => {
      const chain: Record<string, unknown> = {};
      const ret = <T,>(v: T) => () => chain as T;
      Object.assign(chain, {
        select: ret(chain), eq: ret(chain), ilike: ret(chain), neq: ret(chain), in: ret(chain), not: ret(chain), order: ret(chain), limit: ret(chain),
        maybeSingle: () => Promise.resolve(
          name === 'welcome_offers'
            ? (opts.pairError ? { data: null, error: { message: 'down' } } : { data: opts.pair ?? null, error: null })
            : { data: name === 'discount_codes' ? opts.discount ?? null : null, error: null }),
        single: () => Promise.resolve({ data: name === 'discount_codes' ? opts.discount ?? null : null, error: null }),
        then: (res: (v: unknown) => unknown) => Promise.resolve(
          name === 'orders' ? { count: opts.prior ?? 0, error: null } : { data: [], error: null }).then(res),
      });
      return chain;
    };
    return { from: table, rpc: () => Promise.resolve({ data: null, error: null }), auth: { getUser: () => Promise.resolve({ data: { user: null } }) } } as unknown as SupabaseClient;
  }

  it('refuses a code used by a different address', async () => {
    const sb = sbWith({ pair: { norm_email: 'alice@example.com' } });
    expect(await welcomeCodeRefusal(sb, 'WELCOME-ABCDEFGH', 'bob@example.com')).toMatch(/different email/);
  });

  it('accepts the address it was sent to on a first order', async () => {
    const sb = sbWith({ pair: { norm_email: 'alice@example.com' }, prior: 0 });
    expect(await welcomeCodeRefusal(sb, 'welcome-abcdefgh', 'Alice@Example.com')).toBeNull();
  });

  it('refuses a returning customer', async () => {
    const sb = sbWith({ pair: { norm_email: 'alice@example.com' }, prior: 2 });
    expect(await welcomeCodeRefusal(sb, 'WELCOME-ABCDEFGH', 'alice@example.com')).toMatch(/first order only/);
  });

  it('fails OPEN on a lookup error, on an ordinary code, and on a hand-made WELCOME code', async () => {
    expect(await welcomeCodeRefusal(sbWith({ pairError: true }), 'WELCOME-X', 'a@example.com')).toBeNull();
    expect(await welcomeCodeRefusal(sbWith({}), 'SUMMER10', 'a@example.com')).toBeNull();
    expect(await welcomeCodeRefusal(sbWith({ pair: null }), 'WELCOME-OWNERMADE', 'a@example.com')).toBeNull();
  });

  it('🔴 priceOrder refuses the order rather than silently dropping a discount the cart showed', async () => {
    const cat = [{ id: 'tab', name: 'tab', sub: '', cat: 'tab7oh', strength: 's30', tone: 't1', price: 10 } as unknown as Product];
    const sb = sbWith({
      pair: { norm_email: 'alice@example.com' },
      discount: { id: 'd', code: 'WELCOME-ABCDEFGH', type: 'percent', value: 10, active: true, max_uses: 1, uses_count: 0, login_required: false },
    });
    const r = await priceOrder(sb, {
      items: [{ id: 'tab', qty: 1, pack: 1 }], email: 'bob@example.com', discount_code: 'WELCOME-ABCDEFGH',
      address: { province: 'BC', postal: 'V9T 5V3', street: '1 Main St', city: 'Nanaimo' },
    }, cat);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/different email/);
  });

  it('the Promotions tab folds the minted codes behind one chip', () => {
    const src = noComments(read('app/admin/page.tsx'));
    expect(src).toMatch(/isWelcomeCode\(c\.code\) !== showWelcome/);
  });

  it('the migration pairs one code per normalised address, server-only', () => {
    const sql = read('../supabase/migrations/2026_10_welcome_offers.sql');
    expect(sql).toMatch(/norm_email\s+text primary key/);
    expect(sql).toMatch(/code\s+text not null unique/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).not.toMatch(/create policy/i);
  });
});

// ── 3. When the popup may appear ────────────────────────────────────────────
describe('popup rules', () => {
  const base: PopupState = { pathname: '/shop', ageVerified: true, subscribed: false, shownThisSession: false, snoozedAt: null, now: 1e12 };

  it('never over checkout, payment or the account', () => {
    for (const p of ['/cart', '/cart?order=1', '/checkout/success', '/pay', '/account', '/account/orders/x', '/admin']) {
      expect(pathAllowsPopup(p.split('?')[0]), p).toBe(false);
    }
    expect(pathAllowsPopup('/')).toBe(true);
    expect(pathAllowsPopup('/product/lime-30')).toBe(true);
    expect(pathAllowsPopup('/cartoons')).toBe(true);
  });

  it('never before the age gate, never twice a session, never for a subscriber, never while snoozed', () => {
    expect(popupEligible(base)).toBe(true);
    expect(popupEligible({ ...base, ageVerified: false })).toBe(false);
    expect(popupEligible({ ...base, subscribed: true })).toBe(false);
    expect(popupEligible({ ...base, shownThisSession: true })).toBe(false);
    expect(popupEligible({ ...base, snoozedAt: base.now - 86_400_000 })).toBe(false);
    expect(popupEligible({ ...base, snoozedAt: base.now - 30 * 86_400_000 })).toBe(true);
  });

  it('the timer counts from the session start, not the page load', () => {
    expect(msUntilTimed(1000, 1000)).toBeGreaterThan(0);
    expect(msUntilTimed(0, 10 * 60_000)).toBe(0);
  });

  it('exit intent is the cursor leaving through the top', () => {
    expect(isExitIntent({ clientY: -1, relatedTarget: null })).toBe(true);
    expect(isExitIntent({ clientY: 300, relatedTarget: null })).toBe(false);
    expect(isExitIntent({ clientY: -1, relatedTarget: {} })).toBe(false);
  });

  it('is NOT mounted — removed from the site 2026-10-24 (owner request)', () => {
    const wrapper = noComments(read('components/ClientWrapper.tsx'));
    expect(wrapper).not.toMatch(/<WelcomePopup/);
    expect(wrapper).not.toMatch(/import WelcomePopup/);
  });
});

// ── 5. The post-order invite ────────────────────────────────────────────────
describe('post-order invite', () => {
  it('records whether the box was ticked on the stored order', () => {
    const cart = noComments(read('app/cart/page.tsx'));
    expect(cart).toMatch(/subscribed: form\.subscribe === true/);
    expect(cart).toMatch(/<PostOrderInvite email=\{etransferOrder\.email\} subscribed=\{etransferOrder\.subscribed\}/);
  });

  it('🔴 shows only on an explicit false — an older stored order carries nothing to go on', () => {
    const src = noComments(read('components/PostOrderInvite.tsx'));
    expect(src).toMatch(/subscribed === false/);
    expect(src).toMatch(/'thank_you'/);
  });
});
