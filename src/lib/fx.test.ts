// CAD → USD for the crypto payment screen, and the network warning beside it.
//
// Every assertion here guards money or a customer's funds. The conversion is a
// number sitting next to a wallet address, so a wrong one is an underpayment to
// chase; the warning is the only thing standing between a customer and sending
// USDC on Polygon to an Ethereum address, which does not come back.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseBocRate, usdFromCad, fxDateLabel } from './fx';

const fx = readFileSync(new URL('./fx.ts', import.meta.url), 'utf8');
const cart = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');
const route = readFileSync(new URL('../app/api/fx/route.ts', import.meta.url), 'utf8');
/** These files carry prose about the failures below; matching raw text would
 *  read the explanation as the bug. Same guard as cron.test.ts. */
const code = (s: string) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** A real Bank of Canada `recent=1` response. */
const boc = (v: string, d = '2026-09-08') => ({
  terms: { url: 'https://www.bankofcanada.ca/terms/' },
  seriesDetail: { FXUSDCAD: { label: 'USD/CAD', description: 'US dollar to Canadian dollar' } },
  observations: [{ d, FXUSDCAD: { v } }],
});

describe('usdFromCad', () => {
  it('🔴 rounds UP, never to nearest', () => {
    // A cent short on every crypto order is a systematic leak that nothing
    // reconciles, and the store cannot chase one cent. Up, the customer
    // overpays by at most a cent.
    // 36 / 1.3542 = 26.5840...  → 26.59, not 26.58
    expect(usdFromCad(36, 1.3542)).toBe(26.59);
    // An exact figure must NOT be pushed up a cent — ceil on an already-exact
    // value is the bug that would make every round total look wrong.
    expect(usdFromCad(27.084, 1.3542)).toBe(20);
    expect(usdFromCad(13.542, 1.3542)).toBe(10);
  });

  it('never returns 0, NaN or a negative for junk input', () => {
    // Every caller falls back to "convert it yourself" on null. A 0.00 beside a
    // wallet address is worse than no figure at all.
    for (const [cad, rate] of [[0, 1.35], [-5, 1.35], [36, 0], [36, -1], [NaN, 1.35], [36, NaN], [Infinity, 1.35]]) {
      expect(usdFromCad(cad as number, rate as number), `${cad} @ ${rate}`).toBeNull();
    }
  });

  it('handles a large order without losing cents', () => {
    expect(usdFromCad(2800, 1.3542)).toBe(2067.65);
  });

  it('🔴 float noise does not add a spurious cent to an exact conversion', () => {
    // `359.04 / 1.2` is 299.20000000000005, so `Math.ceil(29920.000000005)` is
    // 29921 and the screen quotes 299.21 for a true 299.20. Found by sweeping
    // rates 1.2000–1.6000 against 164,041 totals: 18 offenders, these among
    // them. Same class as defaultParcel's weight rounding, which sent
    // 0.30000000000000004 to the carriers and got back zero rates.
    expect(usdFromCad(359.04, 1.2)).toBe(299.20);
    expect(usdFromCad(2752.56, 1.2)).toBe(2293.80);
    expect(usdFromCad(3949.32, 1.2)).toBe(3291.10);
    expect(usdFromCad(2867.25, 1.25)).toBe(2293.80);
  });

  it('🔴 is never SHORT and never more than a cent over, across a rate sweep', () => {
    // The two properties that matter, checked together rather than reasoned
    // about: short means the store is underpaid on every affected order, and
    // more than a cent over means we are quietly overcharging. Coarse grid so it
    // stays fast in CI; the full 164k sweep is in the commit that added this.
    let short = 0, over = 0, bumped = 0;
    for (let r = 12000; r <= 16000; r += 61) {
      const rate = r / 10000;
      for (let usdCents = 1; usdCents <= 400000; usdCents += 17_777) {
        const cad = Math.round(usdCents * rate) / 100;
        const truth = cad / rate;
        const got = usdFromCad(cad, rate)!;
        if (got < truth - 1e-9) short++;
        if (got > truth + 0.01 + 1e-9) over++;
        // An exact conversion must land exactly.
        const exact = usdCents / 100;
        if (Math.abs(cad - exact * rate) < 1e-9 && got !== exact) bumped++;
      }
    }
    expect(short, 'the store would be underpaid').toBe(0);
    expect(over, 'the customer would be overcharged by more than a cent').toBe(0);
    expect(bumped, 'an exact conversion was not exact').toBe(0);
  });
});

describe('parseBocRate', () => {
  it('reads the rate and the date', () => {
    expect(parseBocRate(boc('1.3542'))).toEqual({ cadPerUsd: 1.3542, date: '2026-09-08' });
  });

  it('🔴 refuses a rate outside the plausible CAD/USD band', () => {
    // This is the guard against a parse landing on the wrong field, or the
    // series changing meaning — either of which would put a confident, wrong
    // number next to a wallet address. CAD/USD has never left 0.9–1.7 in the
    // floating era, so anything outside it is a bug, not a rate.
    expect(parseBocRate(boc('0.0001'))).toBeNull();
    expect(parseBocRate(boc('135.42'))).toBeNull();
    expect(parseBocRate(boc('0'))).toBeNull();
    // …and the edges of the band still work.
    expect(parseBocRate(boc('1.6999'))?.cadPerUsd).toBe(1.6999);
  });

  it('🔴 returns null for a shape it does not recognise, rather than guessing', () => {
    // A renamed field must read as "no rate" so the screen falls back to asking
    // the customer to convert — not as a wrong number.
    for (const bad of [
      null, undefined, 42, 'nope', {}, { observations: [] }, { observations: 'x' },
      { observations: [{ d: '2026-09-08' }] },                       // no rate cell
      { observations: [{ d: '2026-09-08', FXUSDCAD: {} }] },         // cell, no value
      { observations: [{ FXUSDCAD: { v: '1.3542' } }] },             // no date
      { observations: [{ d: 20260908, FXUSDCAD: { v: '1.3542' } }] },// date not a string
      { observations: [{ d: '2026-09-08', FXUSDCAD: { v: 1.3542 } }] }, // value not a string
      { observations: [{ d: '2026-09-08', FXUSDCAD: { v: 'abc' } }] },
    ]) {
      expect(parseBocRate(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('takes the most recent observation when several come back', () => {
    // `recent=1` returns one, but a wider query must not silently use a stale row.
    const many = { observations: [
      { d: '2026-09-04', FXUSDCAD: { v: '1.4000' } },
      { d: '2026-09-08', FXUSDCAD: { v: '1.3542' } },
    ] };
    expect(parseBocRate(many)).toEqual({ cadPerUsd: 1.3542, date: '2026-09-08' });
  });
});

describe('fxDateLabel', () => {
  it('🔴 does not shift the date into the reader’s timezone', () => {
    // `new Date('2026-09-08')` parses as UTC midnight and then formats in the
    // visitor's zone, so everyone west of Greenwich would see 7 Sep. The date
    // labels a published figure, not an instant — it must not move with who is
    // reading it.
    expect(fxDateLabel('2026-09-08')).toBe('8 Sep 2026');
    expect(fxDateLabel('2026-01-01')).toBe('1 Jan 2026');
    expect(fxDateLabel('2026-12-31')).toBe('31 Dec 2026');
    expect(code(fx)).not.toMatch(/new Date\(/);
  });

  it('passes an unexpected string through rather than inventing a date', () => {
    expect(fxDateLabel('whenever')).toBe('whenever');
    expect(fxDateLabel('2026-13-01')).toBe('2026-13-01');
  });
});

describe('fx.ts stays import-free', () => {
  it('🔴 imports nothing, because the CART reads it', () => {
    // `cart/page.tsx` is a client component, so anything reachable from here
    // ships to every visitor. The network call lives in /api/fx for exactly this
    // reason. Same rule as shippingRates.ts, shipServices.ts and uploadKey.ts.
    expect(code(fx)).not.toMatch(/^\s*import\s/m);
    expect(code(fx)).not.toMatch(/require\(/);
  });
});

describe('/api/fx fails open', () => {
  it('🔴 answers { ok: false } and never throws to the caller', () => {
    // A payment screen that breaks, blanks, or shows $0.00 because a central
    // bank's website is down costs a real order. A screen missing one
    // convenience line costs nothing.
    expect(route).toMatch(/catch \(e\)/);
    expect(code(route)).toMatch(/ok: false/);
    // Three separate misses: rejected, unparseable, thrown.
    expect((code(route).match(/return miss\(\)/g) ?? []).length).toBeGreaterThanOrEqual(3);
  });

  it('reports the failure rather than going quiet', () => {
    // Fail-open is designed to look like nothing is wrong, which is exactly why
    // it needs a durable row — otherwise "the USD amount stopped showing" is
    // invisible until a customer mentions it.
    expect(code(route)).toMatch(/reportError\('fx\.rate'/);
    expect(code(route)).toMatch(/reportError\('fx\.parse'/);
  });

  it('carries a timeout, so a slow rate cannot hold the screen', () => {
    expect(code(route)).toMatch(/AbortSignal\.timeout/);
  });
});

describe('the crypto block', () => {
  /** From the crypto card's heading to the wallet rows. */
  const block = (() => {
    const src = code(cart);
    const from = src.indexOf('Pay by crypto');
    const to = src.indexOf('CryptoRow key', from);
    expect(from, 'the crypto block moved — this slice measures nothing').toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    return src.slice(from, to);
  })();

  it('🔴 says ERC-20 ONLY, loudly, and names the wrong networks', () => {
    // Client, 2026-09-09: "needs to make it really clear that USDC must be sent
    // using the ERC-20 network only." USDC is issued on a dozen chains and the
    // address format is identical across every EVM one, so a wallet will send
    // Polygon USDC to an Ethereum address without a word of warning.
    expect(block).toMatch(/Ethereum \(ERC-20\) network only/i);
    // Naming them is what makes it land: "use ERC-20" means nothing to someone
    // who does not know their exchange defaults to TRC-20.
    for (const chain of ['Tron', 'TRC-20', 'BNB', 'BEP-20', 'Solana', 'Polygon', 'Arbitrum', 'Base']) {
      expect(block, `wrong network not named: ${chain}`).toContain(chain);
    }
    // …and it must say what happens, or it is a preference rather than a warning.
    expect(block).toMatch(/not reach us/i);
    expect(block).toMatch(/recover/i);
  });

  it('🔴 states the consequence WITHOUT claiming we can reverse it', () => {
    // Accuracy matters both ways here. USDC at this address on another EVM chain
    // may in fact be reachable by the wallet's owner, so "gone forever" would be
    // false; but it does not arrive and cannot be credited, which is the part
    // that is always true. Don't strengthen this into a guarantee either way.
    expect(block).not.toMatch(/we can recover|we will recover|refunded automatically/i);
    expect(block).toMatch(/cannot be credited/i);
  });

  it('tells them the actionable thing: check the network before sending', () => {
    // The warning is only useful if it names the control they have to look at.
    expect(block).toMatch(/network your wallet or exchange is set to/i);
  });

  it('🔴 renders the USD amount only when a rate actually arrived', () => {
    // `usdc` is null whenever /api/fx could not answer or the arithmetic could
    // not produce a sane figure. A blank or a $0.00 beside a wallet address is
    // worse than the old "convert your order total" copy.
    expect(block).toMatch(/usdc !== null && \(/);
    expect(block).toMatch(/usdc !== null\s*\n?\s*\?/);
    // The CAD total stays on screen regardless — it is the amount owed.
    expect(block).toMatch(/label="Order total" value=\{`\$\$\{etransferOrder\.total\.toFixed\(2\)\} CAD`\}/);
  });

  it('🔴 calls the figure approximate and cites the rate and its date', () => {
    // Without this the number reads as a price we are committing to, and "your
    // site said 26.58" is an argument with no answer. Bank of Canada publishes
    // once per business day, so on a Sunday this is Friday's rate — naming the
    // day is what keeps it honest.
    expect(block).toMatch(/Approximate/);
    expect(block).toMatch(/Bank of Canada rate for \{fxDateLabel\(fx\.date\)\}/);
    expect(block).toMatch(/fx\.cadPerUsd\.toFixed\(4\)/);
    // And it must restate which number is actually owed.
    expect(block).toMatch(/is the amount owed/i);
  });

  it('does not store the quoted rate on the order', () => {
    // Quoting at order time would make the store carry the movement until the
    // customer pays, which can be days. The screen converts at read time.
    expect(code(cart)).not.toMatch(/crypto_usd|usdQuoted|quotedRate/);
  });
});
