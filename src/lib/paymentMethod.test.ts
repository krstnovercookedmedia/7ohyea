import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { paymentMethodChip } from './paymentMethod';

/**
 * Comments are stripped before every source assertion. The cell's own comment
 * quotes `admin-td-detail` — the class it must no longer carry — and the
 * module's prose names `Badge`, `uppercase` and every colour below, so a
 * raw-source check passes against a mutant that pasted the bug back and left
 * the paragraph explaining it. `noComments()` for the tenth time in this repo.
 */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const admin = () => noComments(readFileSync(new URL('../app/admin/page.tsx', import.meta.url), 'utf8'));

/**
 * One top-level function's body, ending at the next top-level declaration.
 *
 * ⚠️ Written as a helper because naming "the function that follows" is a
 * spelling, not a boundary, and this file got it wrong twice on its first run:
 * `MoneyRow` sits ABOVE `OrderDetail` and `ImageField` is 500 lines below
 * `MethodChip`, so both windows ran to -1 or to the end of a 7,600-line panel.
 * "Slice to the boundary you mean, and check you found it", for the fifth time
 * in this repo — hence the self-check on the window's own size.
 */
function fnBody(name: string, maxLen: number): string {
  const src = admin();
  const at = src.indexOf(`function ${name}`);
  expect(at, `${name} not found in the admin panel`).toBeGreaterThan(-1);
  const after = src.slice(at + 1);
  const rel = after.search(/\n(?:function |const |export |\/\*\*)/);
  expect(rel, `no declaration follows ${name}`).toBeGreaterThan(-1);
  const block = after.slice(0, rel);
  // A window that silently ran past its function would make every assertion
  // below pass against anything.
  expect(block.length, `the ${name} window is ${block.length} chars — re-anchor it`).toBeLessThan(maxLen);
  return block;
}
const css = () => readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');

/** The CSS token's real value, so a moved token moves these assertions with it. */
function token(name: string): string {
  const m = css().match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  expect(m, `${name} not found in globals.css`).toBeTruthy();
  return m![1].toLowerCase();
}

function luminance(hex: string): number {
  const ch = [0, 2, 4]
    .map(i => parseInt(hex.slice(1 + i, 3 + i), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('paymentMethodChip', () => {
  it('names the three methods the order column may hold', () => {
    expect(paymentMethodChip('card').label).toBe('Card');
    expect(paymentMethodChip('etransfer').label).toBe('e-Transfer');
    expect(paymentMethodChip('crypto').label).toBe('Crypto');
  });

  it('🔴 e-Transfer and crypto are each a different colour from card', () => {
    // The whole request: "make the etransfer orders a bit different color than
    // the credit card orders".
    const card = paymentMethodChip('card');
    const et = paymentMethodChip('etransfer');
    const crypto = paymentMethodChip('crypto');
    expect(et.bg).not.toBe(card.bg);
    expect(et.color).not.toBe(card.color);
    // And from each other, or crypto reads as an e-Transfer — which is the one
    // confusion that costs something, since the two are reconciled in different
    // places and only one of them has money sitting in a bank waiting to be
    // accepted.
    expect(crypto.bg).not.toBe(et.bg);
    expect(crypto.color).not.toBe(et.color);
  });

  it('card is deliberately unchanged — the common case stays quiet', () => {
    // A table where every row is coloured says as little as one where none is.
    // Card is also the method that needs nothing from anybody: Square takes the
    // money on its own.
    expect(paymentMethodChip('card')).toEqual({
      label: 'Card', bg: 'var(--paper-2)', color: 'var(--ink-3)',
    });
  });

  it('🔴 clears AA on the chip\'s OWN ground, not on the card behind it', () => {
    // A tinted pill is its own background, so measuring the text against white
    // would overstate every one of these. The card chip is measured against the
    // real `--paper-2` / `--ink-3` tokens so that moving either one fails here
    // rather than quietly dropping the cell under the floor.
    const grounds: Record<string, string> = {
      'var(--paper-2)': token('--paper-2'),
      'var(--ink-3)': token('--ink-3'),
    };
    const hex = (v: string) => grounds[v] ?? v;
    for (const m of ['card', 'etransfer', 'crypto']) {
      const c = paymentMethodChip(m);
      expect(contrast(hex(c.color), hex(c.bg)), `${m} chip is under AA`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('🔴 an unrecognised method is printed, never filed under Card', () => {
    // `payment_method` is a stored column and this is a display map, so they
    // can disagree — a legacy `stripe` row, or a fourth method added to the DB
    // constraint first. Falling back to "Card" would hide it under the one
    // method that needs no attention.
    expect(paymentMethodChip('stripe').label).toBe('Stripe');
    expect(paymentMethodChip('debit').label).toBe('Debit');
  });

  it('an empty or missing method renders a dash, not an empty pill', () => {
    for (const v of ['', '   ', null, undefined]) {
      expect(paymentMethodChip(v).label).toBe('—');
    }
  });

  it('is forgiving about case and whitespace', () => {
    expect(paymentMethodChip(' Etransfer ').label).toBe('e-Transfer');
    expect(paymentMethodChip('CARD').label).toBe('Card');
  });

  it('is import-free — /admin is a client component', () => {
    const src = readFileSync(new URL('./paymentMethod.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/^\s*import\s/m);
  });

  // ⚠️ There is deliberately NO "neither colour is red" assertion here.
  // `brand.test.ts` already sweeps every .ts/.tsx/.css under src/ for a
  // red-ish hex and fails on an unrecognised one, so these two are covered by
  // the guard that exists for exactly that — and a second copy of its `isRed`
  // predicate is the duplication that file was written to end.
});

describe('the Method cell in /admin → Orders', () => {
  /** The cell's own grid item, sliced to it and checked that it was found. */
  function cell(): string {
    const src = admin();
    const at = src.indexOf('data-l="Method"');
    expect(at, 'the Method cell was not found').toBeGreaterThan(-1);
    const end = src.indexOf('</span>', at);
    expect(end, 'no end to the Method cell').toBeGreaterThan(at);
    const block = src.slice(at, end);
    // A window that silently ran past its cell would make every assertion below
    // pass against anything.
    expect(block.length).toBeLessThan(300);
    return block;
  }

  it('🔴 renders the chip rather than the raw column value', () => {
    // The mutation this catches: dropping back to
    // `<span …>{o.payment_method}</span>`, which is the grey-for-everything
    // state being replaced. The colours would then exist and reach no screen.
    expect(cell()).toMatch(/<MethodChip m=\{o\.payment_method\}/);
  });

  it('🔴 is NOT hidden on a phone', () => {
    // `.admin-td-detail` drops a cell below 760px. Its rule is justified by
    // "the row's own ▶ expander shows every one of them in full" — true of
    // subtotal, shipping and tax, and NOT of the method, which the expanded
    // panel has never named. So on the surface the owner reads this admin on,
    // the thing being coloured would not render at all.
    expect(cell()).not.toMatch(/admin-td-detail/);
  });

  it('🔴 the label is on the WRAPPER, never on the chip itself', () => {
    // The chip is `display: inline-block`, which beats the phone rule, so a
    // `::before` on it renders the label INSIDE the coloured pill. Same trap,
    // same fix, as the Payment badge beside it.
    expect(cell()).not.toMatch(/MethodChip[^>]*data-l/);
  });

  it('the expanded panel is NOT where this lives', () => {
    // Stated as an assertion because the opposite fix — leaving the cell hidden
    // and adding a line to the expander — answers "what did this one pay with"
    // and not "which of these are e-Transfers", which is the question a table
    // is scanned for. One tap per order is not a scan.
    expect(fnBody('OrderDetail', 40000)).not.toMatch(/MethodChip/);
  });
});

describe('the chip does not look like a status badge', () => {
  const chip = () => fnBody('MethodChip', 1200);

  it('🔴 is sentence case and proportional, where a Badge is uppercase mono', () => {
    // Payment and Fulfilment sit two columns along on desktop and as the very
    // next lines of the same card on a phone. Three pills that look identical a
    // few pixels apart read as three of the same kind of decision — the trap
    // the Ship modal already paid for. The method is a PROPERTY; those are
    // STATES somebody acts on.
    const block = chip();
    expect(block).not.toMatch(/textTransform:\s*'uppercase'/);
    expect(block).not.toMatch(/fontFamily:\s*'var\(--mono\)'/);
    expect(block).not.toMatch(/letterSpacing/);
  });

  it('🔴 takes its colours from paymentMethodChip, not from literals here', () => {
    // A second copy of the map would eventually disagree with the one the test
    // above measures, and the screen would follow the copy.
    const block = chip();
    expect(block).toMatch(/paymentMethodChip\(m\)/);
    expect(block).not.toMatch(/#[0-9a-fA-F]{6}/);
  });

  it('truncates rather than pushing into the next column', () => {
    // The Method track is `minmax(84px, 0.7fr)`, and an unrecognised value is
    // printed verbatim, so the label is not bounded by this file's own list.
    expect(chip()).toMatch(/textOverflow:\s*'ellipsis'/);
  });
});
