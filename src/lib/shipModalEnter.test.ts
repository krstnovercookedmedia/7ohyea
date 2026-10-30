// Enter buys the label in the Ship modal.
//
// Owner via Kristine, 2026-10-30: *"when I hit the ship button and the window
// pops up, is it possible to make it so that when I hit the enter button on my
// keyboard it clicks the 'buy label' button?"*
//
// 🔴 Buying a label spends real money, cannot be undone by pressing Escape,
// and is now reachable from a keypress — so most of this file is about the
// states in which it must NOT fire. The rule is "exactly one buy on screen":
// counting what is actually rendered covers every arrangement the modal has
// and the ones it grows later, where a list of named cases only covers the
// ones somebody remembered.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { shipModalEnterAction, isPlainEnter, focusConsumesEnter, type ShipModalState } from './shipModalEnter';

const state = (o: Partial<ShipModalState> = {}): ShipModalState => ({
  busy: false, shortcut: false, visibleRates: 0, addressEditing: false, ...o,
});

describe('it fires only where there is nothing left to decide', () => {
  it('🔴 buys the customer’s own service from the shortcut', () => {
    // The owner's own case: Ship, then Enter, before any rates are loaded.
    expect(shipModalEnterAction(state({ shortcut: true }))).toBe('buy-chosen');
  });

  it('🔴 buys the single visible rate once the list has collapsed to it', () => {
    expect(shipModalEnterAction(state({ visibleRates: 1 }))).toBe('buy-rate');
  });

  it('🔴 does NOTHING when several rates are on screen', () => {
    // "Ship a different service" expanded. A choice is being made; answering
    // it with a keystroke ships something other than what was sold, at a
    // different price and a different delivery estimate.
    expect(shipModalEnterAction(state({ visibleRates: 4 }))).toBeNull();
    expect(shipModalEnterAction(state({ visibleRates: 2 }))).toBeNull();
  });

  it('🔴 does NOTHING when the shortcut sits beside a rate list', () => {
    // The customer's service is not being quoted, so the shortcut is still
    // rendered AND every alternative is listed. The screen is asking which to
    // ship instead; `buyChosen` would re-quote and fail to find it anyway.
    expect(shipModalEnterAction(state({ shortcut: true, visibleRates: 3 }))).toBeNull();
    expect(shipModalEnterAction(state({ shortcut: true, visibleRates: 1 }))).toBeNull();
  });

  it('🔴 does NOTHING with nothing on screen', () => {
    // No chosen service and no rates — the state where the only control is
    // "Get rates", which Enter deliberately never fires.
    expect(shipModalEnterAction(state())).toBeNull();
  });

  it('🔴 does NOTHING while anything is in flight', () => {
    // A second Enter during the ~10s a ClickShip purchase takes is a second
    // label on the same order, paid for twice: `buyingChosen` is React state
    // and cannot be set between two synchronous calls in one tick.
    expect(shipModalEnterAction(state({ shortcut: true, busy: true }))).toBeNull();
    expect(shipModalEnterAction(state({ visibleRates: 1, busy: true }))).toBeNull();
  });

  it('🔴 does NOTHING while the delivery address is being edited', () => {
    // Somebody is mid-correction; a label bought now prints the address the
    // correction exists to fix — the parcel routed exactly where it must not
    // go, with nothing failing anywhere.
    expect(shipModalEnterAction(state({ shortcut: true, addressEditing: true }))).toBeNull();
    expect(shipModalEnterAction(state({ visibleRates: 1, addressEditing: true }))).toBeNull();
  });

  it('⚠️ treats a nonsense count as none rather than as one', () => {
    expect(shipModalEnterAction(state({ visibleRates: -1 }))).toBeNull();
    expect(shipModalEnterAction(state({ visibleRates: NaN }))).toBeNull();
    expect(shipModalEnterAction(state({ shortcut: true, visibleRates: -1 }))).toBe('buy-chosen');
  });
});

describe('which keypress counts', () => {
  const key = (o: Record<string, unknown> = {}) => ({ key: 'Enter', ...o });

  it('fires on a bare Enter', () => {
    expect(isPlainEnter(key())).toBe(true);
  });

  it('🔴 ignores a key held down', () => {
    // Autorepeat arrives faster than React re-renders, so `busy` has not been
    // set yet when the second one lands.
    expect(isPlainEnter(key({ repeat: true }))).toBe(false);
  });

  it('🔴 ignores Enter that is committing an IME candidate', () => {
    // On a Japanese, Chinese or Korean keyboard this keystroke finishes a
    // word. Buying a label on it is indefensible.
    expect(isPlainEnter(key({ isComposing: true }))).toBe(false);
  });

  it('🔴 ignores every modifier', () => {
    // ⌘⏎ and Ctrl+⏎ mean "submit" elsewhere and ⌥⏎/⇧⏎ mean "newline", so a
    // habit from another app must not land on a purchase here.
    for (const m of ['ctrlKey', 'metaKey', 'altKey', 'shiftKey']) {
      expect(isPlainEnter(key({ [m]: true })), m).toBe(false);
    }
  });

  it('ignores any other key', () => {
    for (const k of [' ', 'Escape', 'Return', 'NumpadEnter', 'a']) {
      expect(isPlainEnter({ key: k }), k).toBe(false);
    }
  });
});

describe('what is focused decides whether the key is ours', () => {
  it('🔴 keeps out of every text field', () => {
    // The tracking box, the carrier select, and five address inputs. A text
    // field that silently buys a label on Enter is the worst control here.
    for (const t of ['input', 'INPUT', 'textarea', 'select']) {
      expect(focusConsumesEnter(t), t).toBe(true);
    }
    expect(focusConsumesEnter('div', true)).toBe(true);
  });

  it('🔴 keeps out of a focused button or link', () => {
    // The browser activates a focused button as the keydown's OWN default
    // action — after this listener has run — so without this the key fires
    // both: two purchases on the shortcut, or "Mark as shipped" AND a label.
    expect(focusConsumesEnter('button')).toBe(true);
    expect(focusConsumesEnter('a')).toBe(true);
  });

  it('fires with the dialog itself focused', () => {
    expect(focusConsumesEnter('div')).toBe(false);
    expect(focusConsumesEnter('body')).toBe(false);
    expect(focusConsumesEnter(null)).toBe(false);
    expect(focusConsumesEnter(undefined)).toBe(false);
  });
});

// Comments stripped first: this file's prose and the panel's both name the
// things these look for, so a raw-source check reads the explanation as the
// code and passes against a mutant that deleted it.
const panel = () => readFileSync(join(process.cwd(), 'src/app/admin/page.tsx'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const lib = () => readFileSync(join(process.cwd(), 'src/lib/shipModalEnter.ts'), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * The shortcut's DECIDING lines — its IIFE from the opening brace to the
 * `return (` that starts the markup.
 *
 * ⚠️ Two anchoring lessons, both paid for here. A whole-file match for
 * `shipModal.shortcut` is satisfied by the KEY HANDLER's own reference while
 * this block quietly recomputes the condition — a mutation doing exactly that
 * survived the first run. And running the window on to `buyChosen(` swallows
 * the markup, where `o.shipping_method` is legitimately PRINTED, so the
 * tightened version then failed against correct code. *Slice to the boundary
 * you mean, and check you found it.*
 */
function shortcutBlock(): string {
  const src = panel();
  const at = src.indexOf('Customer chose and paid for');
  expect(at, 'the shortcut block moved — re-anchor this').toBeGreaterThan(-1);
  const start = src.lastIndexOf('{(() => {', at);
  expect(start, 'the shortcut IIFE moved').toBeGreaterThan(-1);
  const end = src.indexOf('return (', start);
  expect(end, 'the shortcut IIFE returns no markup').toBeGreaterThan(start);
  const block = src.slice(start, end);
  expect(block.length, `the shortcut window is ${block.length} chars — re-anchor it`).toBeLessThan(500);
  return block;
}

/**
 * The latest-ref effect: its body, and the characters immediately after the
 * `useEffect` call's closing brace — which is where a dependency array would
 * appear.
 */
function refEffect(): { body: string; after: string } {
  const src = panel();
  const at = src.indexOf('fireShipEnter.current = (action)');
  expect(at, 'the ref assignment moved — re-anchor this').toBeGreaterThan(-1);
  const CLOSE = '\n    };\n  }';
  const close = src.indexOf(CLOSE, at);
  expect(close, 'the ref effect has no closing brace where expected').toBeGreaterThan(at);
  const body = src.slice(at, close);
  expect(body.length, `the ref window is ${body.length} chars — re-anchor it`).toBeLessThan(500);
  return { body, after: src.slice(close + CLOSE.length, close + CLOSE.length + 20) };
}

/** The keydown effect's body, anchored on its own call and stopped at the listener. */
function handler(): string {
  const src = panel();
  const at = src.indexOf('shipModalEnterAction({');
  expect(at, 'the Enter handler moved — re-anchor this').toBeGreaterThan(-1);
  const end = src.indexOf("window.addEventListener('keydown'", at);
  expect(end, 'the keydown listener moved — re-anchor this').toBeGreaterThan(at);
  const block = src.slice(src.lastIndexOf('const onKey', at), end);
  expect(block.length, `the handler window is ${block.length} chars — re-anchor it`).toBeLessThan(1400);
  return block;
}

describe('the panel is wired to it', () => {
  it('🔴 the key handler never reaches submitFulfill', () => {
    // "Mark as shipped" fulfils the order and emails the customer that it has
    // shipped, with no parcel behind it — the 2026-09-13 report, where the
    // manual form was the only red button on screen and somebody who came to
    // buy a label pressed it. A keyboard shortcut onto it is that accident
    // with no click to regret.
    expect(handler()).not.toContain('submitFulfill');
  });

  it('🔴 the key handler never reaches fetchRates', () => {
    // Enter would load the rates, the list would collapse to one Buy row, and
    // a second Enter would buy a label. Nothing may chain a read into a
    // purchase.
    expect(handler()).not.toContain('fetchRates');
  });

  it('🔴 it buys through a REF, never a captured closure', () => {
    // `buyChosen` / `buyRate` read values this effect does not list, and one is
    // reachable: `autoPrint`'s tickbox is INSIDE the modal, so ticking it and
    // pressing Enter bought the label and then did the opposite of what the box
    // said about the print dialog. A dep array fixes that one value and must be
    // re-audited whenever either function grows another; a ref cannot go stale.
    const h = handler();
    expect(h).toMatch(/fireShipEnter\.current\(action\)/);
    expect(h, 'the handler closes over a buy function again').not.toMatch(/buyChosen\(|buyRate\(/);
  });

  it('🔴 the ref re-points after EVERY render', () => {
    // A dependency array on this effect is exactly what makes the ref stale,
    // i.e. the bug it exists to prevent — so it must have none at all.
    //
    // ⚠️ Anchored on the effect's OWN closing brace, never on a `});` found by
    // searching forward: the mutation that adds a dep array is the mutation
    // that deletes that token, so `indexOf('});')` skips to an unrelated one
    // and the guard passes against the very edit it is written for. It did,
    // on the first run. *Slice to the boundary you mean, and check you found it.*
    const { after } = refEffect();
    expect(after.startsWith(');'), `the latest-ref effect grew a dependency array: ${after}`).toBe(true);
  });

  it('🔴 it still buys through the same two functions the buttons use', () => {
    const { body } = refEffect();
    expect(body).toMatch(/buyChosen\(/);
    expect(body).toMatch(/buyRate\(/);
  });

  it('🔴 it reports every busy flag', () => {
    // A missing one is a second purchase on the same order, and the flag that
    // is easiest to forget is `updating`, which belongs to the order rather
    // than to the modal.
    const h = handler();
    for (const f of ['buyingChosen', 'buyingRate', 'ratesLoading', 'updating']) {
      expect(h, `${f} is not in the busy test`).toContain(f);
    }
    expect(h).toMatch(/addressEditing/);
  });

  it('🔴 it checks the key and the focus before anything else', () => {
    const src = panel();
    const at = src.indexOf('shipModalEnterAction({');
    const before = src.slice(src.lastIndexOf('const onKey', at), at);
    expect(before).toMatch(/isPlainEnter\(e\)/);
    expect(before).toMatch(/focusConsumesEnter\(/);
  });
});

describe('the screen and the shortcut read ONE computation', () => {
  it('🔴 the shortcut and the rate list come from shipModal', () => {
    // Three copies of "collapse to what the customer paid for" would
    // eventually disagree, and the one that mattered would be whichever the
    // key handler read — the `trackingUrl()` failure, on a control that spends
    // money.
    const src = panel();
    expect(src).toMatch(/const shipModal = useMemo\(/);
    expect(src).toMatch(/shipModal\.visible\.map\(/);
  });

  it('🔴 the shortcut renders on shipModal.shortcut and recomputes nothing', () => {
    // The key handler fires `buyChosen` on exactly this button, so a condition
    // worked out twice is a keystroke that buys against a button nobody can
    // see — or that stays silent beside one they can.
    const b = shortcutBlock();
    expect(b).toMatch(/shipModal\.shortcut/);
    expect(b).not.toMatch(/ratesLoaded/);
    expect(b).not.toMatch(/shipRates\./);
    expect(b).not.toMatch(/shipping_method/);
  });

  it('🔴 nothing re-filters the rates beside it', () => {
    // The old inline `shipRates.filter(...)` in the JSX is the copy this
    // replaced. One `filter` survives — inside the memo itself.
    const src = panel();
    expect((src.match(/shipRates\s*\.?\s*filter\(/g) ?? []).length).toBe(1);
    expect(src).not.toMatch(/\{shipRates\s*$/m);
  });

  it('🔴 the dialog takes focus when it opens', () => {
    // Clicking Ship leaves that BUTTON focused in Chrome and Firefox, and
    // `focusConsumesEnter` would then suppress the shortcut on exactly the
    // browsers it is used in — doing nothing, with nothing to say why.
    const src = panel();
    expect(src).toMatch(/ref=\{fulfillCardRef\}/);
    expect(src).toMatch(/tabIndex=\{-1\}/);
    expect(src).toMatch(/fulfillCardRef\.current\?\.focus\(\)/);
  });

  it('🔴 the address editor reports its open state up', () => {
    // Every `setOpen` in AddressEditor must go through `show()`, or the
    // parent's copy silently stops matching and Enter fires mid-correction.
    const src = panel();
    const at = src.indexOf('function AddressEditor');
    const end = src.indexOf('\nfunction ', at + 1);
    const body = src.slice(at, end);
    expect(body.length, `the AddressEditor window is ${body.length} chars`).toBeLessThan(6000);
    // `show()` is the one place allowed to call it; every other call is a
    // state change the parent never hears about.
    const show = body.match(/const show = .*;/);
    expect(show, 'show() moved — re-anchor this').not.toBeNull();
    expect(show![0]).toMatch(/setOpen\(v\)/);
    expect(show![0]).toMatch(/onOpenChange\?\.\(v\)/);
    expect(body.replace(show![0], '')).not.toMatch(/\bsetOpen\(/);
    expect(src).toMatch(/onOpenChange=\{setAddressEditing\}/);
  });

  it('🔴 opening the modal clears the editing flag', () => {
    // The editor remounts per order, so ITS state resets — this copy is the
    // parent's and would otherwise carry a previous order's editor forward and
    // suppress Enter for ever.
    const src = panel();
    const at = src.indexOf('const openFulfill');
    const body = src.slice(at, src.indexOf('};', at));
    expect(body).toMatch(/setAddressEditing\(false\)/);
  });
});

describe('the module stays where it can be read', () => {
  it('⚠️ is import-free', () => {
    // `/admin` is a client component; same rule as shippingRates.ts / fx.ts /
    // numericField.ts / paymentMethod.ts.
    expect(lib()).not.toMatch(/^\s*import\s/m);
  });
});
