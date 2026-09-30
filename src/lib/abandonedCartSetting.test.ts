import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { ABANDONED_CART_EMAIL_KEY, abandonedCartEnabledFrom, abandonedCartValue } from './abandonedCartSetting';

const read = (...p: string[]) => readFileSync(path.join(process.cwd(), 'src', ...p), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const CRON = read('app', 'api', 'cron', 'abandoned-cart', 'route.ts');
const ROUTE = read('app', 'api', 'admin', 'email-templates', 'route.ts');
const ADMIN = read('app', 'admin', 'page.tsx');

describe('abandonedCartEnabledFrom', () => {
  it('treats a missing or blank row as ON, so an untouched store keeps sending', () => {
    expect(abandonedCartEnabledFrom(undefined)).toBe(true);
    expect(abandonedCartEnabledFrom(null)).toBe(true);
    expect(abandonedCartEnabledFrom('  ')).toBe(true);
  });
  it('reads the off spellings as off, and round-trips its own values', () => {
    for (const v of ['0', 'false', 'OFF', ' no ']) expect(abandonedCartEnabledFrom(v), v).toBe(false);
    expect(abandonedCartEnabledFrom(abandonedCartValue(false))).toBe(false);
    expect(abandonedCartEnabledFrom(abandonedCartValue(true))).toBe(true);
  });
});

describe('the daily cron obeys the switch', () => {
  it('reads it BEFORE it looks at any cart or sends anything', () => {
    const at = CRON.indexOf('ABANDONED_CART_EMAIL_KEY');
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(CRON.indexOf("from('abandoned_carts')"));
    expect(at).toBeLessThan(CRON.indexOf('sendEmail('));
  });
  it('returns without sending when switched off', () => {
    expect(CRON).toMatch(/if \(!abandonedCartEnabledFrom\(setting\?\.value\)\) \{[\s\S]{0,200}?return NextResponse\.json\(\{ ok: true, disabled: true, sent: 0 \}\)/);
  });
  it('sends NOTHING when the switch cannot be read', () => {
    expect(CRON).toMatch(/if \(settingError\) \{[\s\S]{0,200}?status: 500/);
    expect(CRON).toMatch(/\.maybeSingle\(\)/);
  });
  it('does not mark carts reminded while off, so switching back on resumes', () => {
    const off = CRON.slice(CRON.indexOf('if (!abandonedCartEnabledFrom'), CRON.indexOf('const now = Date.now()'));
    expect(off).not.toMatch(/reminded_at/);
  });
});

describe('the admin switch', () => {
  it('writes exactly the one key, validated as a boolean', () => {
    const patch = ROUTE.slice(ROUTE.indexOf('export async function PATCH'));
    expect(patch).toMatch(/requirePerm\(req, 'emails'\)/);
    expect(patch).toMatch(/typeof abandonedCartEnabled !== 'boolean'/);
    expect(patch).toMatch(/key: ABANDONED_CART_EMAIL_KEY, value: abandonedCartValue\(abandonedCartEnabled\)/);
    expect(ABANDONED_CART_EMAIL_KEY).toBe('abandoned_cart_email_enabled');
  });
  it('reports an unreadable setting as null rather than guessing', () => {
    expect(ROUTE).toMatch(/const abandonedCartEnabled = settingError \? null : abandonedCartEnabledFrom/);
  });
  it('only shows the new state once the server accepted it', () => {
    const fn = ADMIN.slice(ADMIN.indexOf('const toggleCart'), ADMIN.indexOf('const test = async'));
    expect(fn).toMatch(/if \(r\.ok && d\.ok\) \{ setCartOn\(next\)/);
    expect(ADMIN).toMatch(/cartOn !== null && \(/);
  });
});
