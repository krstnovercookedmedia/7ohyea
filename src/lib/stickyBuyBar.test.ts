// The mobile sticky buy bar's "Add to cart" was rendering as "Add to car".
//
// Reported 2026-09-28 with a photograph of a 390px phone on /product/mojito-15.
//
// 🔑 **The cause was a flex BASIS, not a width.** The button was `flex: 1`,
// which is `1 1 0%` — basis zero. A flex item with basis 0 is only ever handed
// space that is SPARE after every other item has taken its natural width, so
// the product name took all of it and the button got the remainder. Measured
// at 320/360/390/412 before the fix:
//
//     name 116/156/186/190px, never ellipsised
//     button 50px, needing 87   ← the label did not fit
//
// `.btn` is `white-space: nowrap` and `.btn-primary` is `overflow: hidden`, so
// the label is CLIPPED rather than wrapped. That is why nothing reported an
// overflow, why the page measured clean, and why only a screenshot found it.
//
// After: button 127px for a 126px label at every width, name ellipsised.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const CSS = read('src/app/globals.css');
const BAR = read('src/components/StickyBuyBar.tsx');

/** The `.sticky-buy-*` rule with this selector, body only. */
function rule(selector: string): string {
  const i = CSS.indexOf(selector);
  expect(i, `${selector} is missing`).toBeGreaterThan(-1);
  return CSS.slice(i, CSS.indexOf('}', i));
}

describe('the action is sized first and never shrinks', () => {
  it('🔴 the button does NOT have a zero flex-basis', () => {
    // `flex: 1` / `flex: 1 1 0%` is the bug. Anything with an `auto` basis is
    // fine; what must never come back is the button competing for leftovers.
    const r = rule('.sticky-buy-add');
    expect(r).toMatch(/flex:\s*0\s+0\s+auto/);
    expect(r).not.toMatch(/flex:\s*1\b/);
  });

  it('🔴 and it cannot shrink', () => {
    // The load-bearing half. With any shrink factor the button gives ground
    // again the moment a longer label ("Out of stock") or a wider price
    // arrives — and it does so silently, because the label is clipped rather
    // than wrapped.
    expect(rule('.sticky-buy-add')).toMatch(/flex:\s*0\s+0/);
  });

  it('🔴 the NAME is what yields, and can shrink below its content', () => {
    // `min-width: 0` is required: a flex item defaults to `min-width: auto`
    // and refuses to go below its own content width, so the ellipsis would
    // never engage and the button would be squeezed anyway.
    const r = rule('.sticky-buy-name');
    expect(r).toMatch(/flex:\s*1\s+1\s+auto/);
    expect(r).toMatch(/min-width:\s*0/);
  });

  it('🔴 neither is sized INLINE, where a media query cannot reach it', () => {
    // The trap this codebase has recorded eight times, and the reason the
    // button could not be fixed from CSS at all: an inline style outranks a
    // media query, and `.sticky-buy` only exists inside one.
    const btn = BAR.slice(BAR.indexOf('sticky-buy-add'), BAR.indexOf('</button>', BAR.indexOf('sticky-buy-add')));
    expect(btn).not.toMatch(/flex:/);
    expect(btn).not.toMatch(/minWidth/);
    const name = BAR.slice(BAR.indexOf('sticky-buy-name'), BAR.indexOf('{name}'));
    expect(name).not.toMatch(/flex:/);
  });

  it('⚠️ the name still truncates rather than wrapping', () => {
    // A wrapped name makes the bar taller, and this is fixed chrome sitting
    // above the tab bar — it would eat the page it floats over.
    const name = BAR.slice(BAR.indexOf('sticky-buy-name'), BAR.indexOf('{name}'));
    expect(name).toMatch(/textOverflow:\s*'ellipsis'/);
    expect(name).toMatch(/whiteSpace:\s*'nowrap'/);
  });

  it('⚠️ the price is never truncated', () => {
    // It is the one value on this bar that is not redundant — it moves with
    // quantity and pack size, so it is what the customer is checking.
    const price = BAR.slice(BAR.indexOf('{name}'), BAR.indexOf('sticky-buy-qty'));
    expect(price).toMatch(/toFixed\(2\)/);
    expect(price).not.toMatch(/textOverflow/);
  });
});
