import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  LOYALTY_KEYS, LOYALTY_FIELDS, LOYALTY_FALLBACKS, LOYALTY_GROUPS,
  settingsFromRows, settingsToRows, validateLoyaltySettings,
  returnPct, spendPerPoint, minSpendToEarn, describeScheme, ledgerTypeLabel,
  type LoyaltySettings,
} from './loyaltyAdmin';

const LIVE: LoyaltySettings = { ...LOYALTY_FALLBACKS };

describe('the settings map', () => {
  it('covers every loyalty_* key getLoyaltyConfig reads', () => {
    // If getLoyaltyConfig reads a key this screen can't edit, that setting is
    // invisible and un-fixable from the admin panel — which is the entire
    // problem this feature exists to solve. Read from the source rather than a
    // hand-copied list, so adding a key there fails here.
    const src = readFileSync(join(__dirname, 'loyalty.ts'), 'utf8');
    const inList = src.slice(src.indexOf(".in('key'"), src.indexOf(']', src.indexOf(".in('key'")));
    const read = [...inList.matchAll(/'(loyalty_[a-z0-9_]+)'/g)].map(m => m[1]);
    expect(read.length).toBeGreaterThan(0);
    expect([...read].sort()).toEqual([...Object.values(LOYALTY_KEYS)].sort());
  });

  it('has one editable field per key, minus the on/off toggle', () => {
    const fieldKeys = LOYALTY_FIELDS.map(f => LOYALTY_KEYS[f.id]);
    expect(new Set(fieldKeys).size).toBe(fieldKeys.length);   // no duplicates
    expect(fieldKeys.length).toBe(Object.keys(LOYALTY_KEYS).length - 1);
  });

  it('puts every field in a group that exists', () => {
    const groups = new Set(LOYALTY_GROUPS.map(g => g.id));
    for (const f of LOYALTY_FIELDS) expect(groups.has(f.group), f.id).toBe(true);
  });

  it('describes what every field does, in words', () => {
    for (const f of LOYALTY_FIELDS) {
      expect(f.label.length, f.id).toBeGreaterThan(3);
      expect(f.help.length, f.id).toBeGreaterThan(20);
    }
  });
});

describe('reading stored rows', () => {
  it('reads what is actually stored', () => {
    const s = settingsFromRows({
      loyalty_enabled: '1', loyalty_earn_rate: '0.05', loyalty_redeem_rate: '0.25',
      loyalty_signup_bonus: '40', loyalty_max_redeem_pct: '30',
    });
    expect(s.earnRate).toBe(0.05);
    expect(s.redeemRate).toBe(0.25);
    expect(s.signupBonus).toBe(40);
    expect(s.maxRedeemPct).toBe(30);
  });

  it('shows the fallback for a row that was never written', () => {
    const s = settingsFromRows({});
    expect(s).toEqual(LOYALTY_FALLBACKS);
  });

  it('shows the rate the store is really charging, however odd it looks', () => {
    // getLoyaltyConfig parses with parseFloat, which reads '2%' as 2 — so a rate
    // stored that way really is 2 points per $1, a 100% return. Reading it back
    // as the fallback would hide the very thing the owner needs to see. Only a
    // value with no leading number at all falls back, matching parseFloat.
    const s = settingsFromRows({ loyalty_earn_rate: '2%', loyalty_redeem_rate: 'half a dollar' });
    expect(s.earnRate).toBe(2);
    expect(s.redeemRate).toBe(LOYALTY_FALLBACKS.redeemRate);
  });

  it('only reads enabled as on when the row says exactly 1', () => {
    expect(settingsFromRows({ loyalty_enabled: '1' }).enabled).toBe(true);
    expect(settingsFromRows({ loyalty_enabled: ' 1 ' }).enabled).toBe(true);
    expect(settingsFromRows({ loyalty_enabled: '0' }).enabled).toBe(false);
    expect(settingsFromRows({ loyalty_enabled: 'true' }).enabled).toBe(false);
    expect(settingsFromRows({ loyalty_enabled: '' }).enabled).toBe(false);
  });
});

describe('round trip', () => {
  it('writes back exactly what it read', () => {
    const rows = settingsToRows(LIVE);
    const map: Record<string, string> = {};
    for (const r of rows) map[r.key] = r.value;
    expect(settingsFromRows(map)).toEqual(LIVE);
  });

  it('writes every key, so a save cannot leave half the config behind', () => {
    expect(settingsToRows(LIVE).map(r => r.key).sort()).toEqual(Object.values(LOYALTY_KEYS).sort());
  });

  it('stores the toggle as the 1/0 the rest of the codebase reads', () => {
    const on = settingsToRows({ ...LIVE, enabled: true }).find(r => r.key === 'loyalty_enabled');
    const off = settingsToRows({ ...LIVE, enabled: false }).find(r => r.key === 'loyalty_enabled');
    expect(on?.value).toBe('1');
    expect(off?.value).toBe('0');
  });
});

describe('validation', () => {
  const submit = (over: Record<string, unknown> = {}) =>
    validateLoyaltySettings({ ...LIVE, ...over });

  it('accepts the live configuration', () => {
    const r = submit();
    expect(r.ok, r.ok ? '' : r.error).toBe(true);
  });

  it('accepts numbers sent as strings, which is what an <input> gives you', () => {
    const r = validateLoyaltySettings({ ...LIVE, earnRate: '0.05', signupBonus: '25' });
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.settings.earnRate).toBe(0.05); expect(r.settings.signupBonus).toBe(25); }
  });

  it('refuses a blank box instead of quietly storing an empty string', () => {
    // '' parses to NaN, getLoyaltyConfig falls back, and the screen shows blank
    // while the store charges the default. Silent divergence, exactly the bug.
    for (const bad of ['', null, undefined]) {
      const r = submit({ redeemRate: bad });
      expect(r.ok, String(bad)).toBe(false);
      if (!r.ok) expect(r.error).toContain('worth');
    }
  });

  it('refuses a number with anything stuck to it', () => {
    // The whole reason this screen exists. parseFloat would take the leading
    // number and run, turning "2%" into an earn rate of 2 — a 100% return, with
    // nothing anywhere saying so.
    for (const bad of ['2%', '0.5 dollars', '$0.50', '1,000', '0.02x', '', ' ']) {
      const r = submit({ earnRate: bad });
      expect(r.ok, bad).toBe(false);
    }
    // …while still accepting the shapes a real number arrives in.
    for (const good of ['0.02', '.5', '10', ' 0.25 ']) {
      const r = submit({ earnRate: good });
      expect(r.ok, good).toBe(true);
    }
  });

  it('refuses a zero or negative earn rate', () => {
    // quoteRedemption divides by redeemRate, and a zero earn rate is a programme
    // that awards nothing while still looking switched on.
    expect(submit({ earnRate: 0 }).ok).toBe(false);
    expect(submit({ earnRate: -1 }).ok).toBe(false);
    expect(submit({ redeemRate: 0 }).ok).toBe(false);
    expect(submit({ redeemRate: -0.5 }).ok).toBe(false);
  });

  it('refuses fractional points, because points are counted', () => {
    const r = submit({ signupBonus: 10.5 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/whole number/);
  });

  it('caps the redeemable share of an order at 100%', () => {
    expect(submit({ maxRedeemPct: 100 }).ok).toBe(true);
    expect(submit({ maxRedeemPct: 101 }).ok).toBe(false);
    expect(submit({ maxRedeemPct: -1 }).ok).toBe(false);
  });

  it('refuses a VIP multiplier below 1', () => {
    // Below 1 is a "reward" that earns less than the base rate. getLoyaltyConfig
    // clamps it to 1 anyway, so storing it would show a number the store ignores.
    expect(submit({ tier2Mult: 0.9 }).ok).toBe(false);
    expect(submit({ tier2Mult: 1 }).ok).toBe(true);
  });

  it('refuses a Gold tier nobody can reach', () => {
    // Tiers match highest-threshold-first, so a Gold threshold at or below
    // Silver's means every Gold customer matches Silver and earns the lower
    // multiplier — the tier exists on screen and does nothing.
    const r = submit({ tier2Threshold: 500, tier3Threshold: 500, tier2Mult: 1.25, tier3Mult: 1.5 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/Gold/);
    expect(submit({ tier2Threshold: 500, tier3Threshold: 1000 }).ok).toBe(true);
    // Both off is the live state and must stay valid.
    expect(submit({ tier2Threshold: 0, tier3Threshold: 0 }).ok).toBe(true);
  });

  it('names the field that is wrong', () => {
    const r = submit({ referralPoints: -5 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('Referral bonus');
  });

  it('reads the toggle from a boolean or the stored 1', () => {
    const a = validateLoyaltySettings({ ...LIVE, enabled: true });
    const b = validateLoyaltySettings({ ...LIVE, enabled: '1' });
    const c = validateLoyaltySettings({ ...LIVE, enabled: false });
    expect(a.ok && a.settings.enabled).toBe(true);
    expect(b.ok && b.settings.enabled).toBe(true);
    expect(c.ok && c.settings.enabled).toBe(false);
  });

  it('rejects a non-object outright', () => {
    for (const bad of [null, undefined, 'settings', 42]) {
      expect(validateLoyaltySettings(bad).ok, String(bad)).toBe(false);
    }
  });
});

describe('what the numbers mean', () => {
  it('states the return as the product of both rates, not either one', () => {
    // The live configuration is 1% back: 0.02 points per $1 × $0.50 a point.
    expect(returnPct(LIVE)).toBeCloseTo(1, 10);
    expect(returnPct({ earnRate: 0.1, redeemRate: 0.5 })).toBeCloseTo(5, 10);
  });

  it('converts the earn rate into the dollars a customer recognises', () => {
    expect(spendPerPoint({ earnRate: 0.02 })).toBe(50);
    expect(spendPerPoint({ earnRate: 1 })).toBe(1);
  });

  it('reports the smallest order that earns anything', () => {
    // awardOrderPoints floors, so at 0.02/$1 a $49 order earns zero. Known and
    // accepted (2026_08_loyalty_rates.sql) but invisible from the rate alone.
    expect(minSpendToEarn({ earnRate: 0.02 })).toBe(50);
    expect(minSpendToEarn({ earnRate: 0.03 })).toBeCloseTo(33.34, 2);
    // Rounded UP: at 0.03, $33.33 × 0.03 = 0.9999 → floors to zero points.
    expect(Math.floor(33.33 * 0.03)).toBe(0);
    expect(Math.floor(minSpendToEarn({ earnRate: 0.03 }) * 0.03)).toBe(1);
  });

  it('says plainly when the programme is off', () => {
    expect(describeScheme({ ...LIVE, enabled: false })).toMatch(/switched off/);
    expect(describeScheme(LIVE)).toMatch(/\$50\.00.*\$0\.50.*1%/);
  });
});

describe('ledger labels', () => {
  it('names every type the codebase writes', () => {
    // Straight from the check constraint — an unlabelled type shows the raw
    // string in the ledger, which is how 'reverse_referral' would read to
    // someone trying to work out why a balance went down.
    const src = readFileSync(
      join(__dirname, '..', '..', 'supabase', 'migrations', '2026_08_loyalty_review_clawback.sql'), 'utf8');
    const constraint = src.slice(src.indexOf('check (type in ('));
    const types = [...constraint.matchAll(/'([a-z_]+)'/g)].map(m => m[1]);
    expect(types).toContain('reverse_referral');
    for (const t of types) {
      expect(ledgerTypeLabel(t), t).not.toBe(t);
      expect(ledgerTypeLabel(t).length, t).toBeGreaterThan(4);
    }
  });

  it('falls back to the raw type rather than showing nothing', () => {
    expect(ledgerTypeLabel('something_new')).toBe('something_new');
  });
});
