// 🔴 THE "NEW" BADGE ON THE E-TRANSFER ADDRESS.
//
// Owner, 2026-10-09: *"Put something in light yellow color maybe that says
// 'new' or existing customers are not going to notice. We can leave it like
// that for a couple weeks"* and *"Maybe could have this in bold too"*.
//
// 🔑 It is the ONLY mitigation. The announcement email was considered and
// deliberately NOT sent — *"it might actually be ok that some existing
// customers still send payments to my personal account to spread things out a
// bit"* — so if the badge stops rendering on one of the three surfaces, nothing
// else anywhere tells a returning customer the account moved, and the failure is
// an e-Transfer into an account the store has moved off with no row, no error
// and no screen saying so.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { SITE } from '../config/site';
import {
  ETRANSFER_ADDRESS_IS_NEW,
  ETRANSFER_CHANGED_ON,
  NEW_BADGE_DAYS,
  ETRANSFER_NEW_LABEL,
  NEW_CHIP,
} from './etransferNotice';

const SRC = new URL('../', import.meta.url);
const read = (rel: string) => readFileSync(new URL(rel, SRC), 'utf8');

/** The three surfaces that show the address to a customer. */
const SURFACES = [
  'app/cart/page.tsx',            // the payment picker AND the pay panel
  'app/account/orders/[id]/page.tsx', // the screen somebody returns to to pay
  'components/CopyField.tsx',     // where the chip is actually drawn
];

const noComments = (s: string) =>
  s.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** WCAG relative luminance, from a #rrggbb string. */
function luminance(hex: string) {
  const ch = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

describe('the badge reaches every surface that shows the address', () => {
  it('all three files read the switch', () => {
    // 🔴 One surface rendering it unconditionally makes "off" mean "off except
    // here" — the shape `storeCopy.test.ts` already records for the loyalty
    // flag, where the cart kept rendering a field after the programme was
    // switched off and the owner found it on the live site.
    for (const rel of SURFACES) {
      const src = noComments(read(rel));
      expect(src, `${rel} must gate on ETRANSFER_ADDRESS_IS_NEW or render the chip`)
        .toMatch(/ETRANSFER_ADDRESS_IS_NEW|NEW_CHIP/);
    }
  });

  it('CopyField actually RENDERS the prop it accepts', () => {
    // 🔑 This survived the first mutation run and it is the worst hole of the
    // set: every other assertion here reads a CALL SITE, so `CopyField` could
    // stop drawing the chip altogether and two of the three surfaces would go
    // blank with nothing failing. A prop that is accepted and ignored is the
    // same shape as the `site_content` row nothing ever read.
    const src = noComments(read('components/CopyField.tsx'));
    const i = src.search(/\{\s*badge\s*&&/);
    expect(i, 'the chip is no longer gated on the badge prop').toBeGreaterThan(-1);
    const block = src.slice(i, i + 600);
    expect(block, 'the chip must carry its own ground').toMatch(/NEW_CHIP/);
    expect(block, 'the prop must be what is printed').toMatch(/\{badge\}/);
  });

  it('the pay panel badges the Send to row', () => {
    const cart = noComments(read('app/cart/page.tsx'));
    const i = cart.indexOf('label="Send to"');
    expect(i, 'the Send to field is gone').toBeGreaterThan(-1);
    const field = cart.slice(i, cart.indexOf('/>', i));
    expect(field.length, 'window too wide to be one field').toBeLessThan(400);
    expect(field).toMatch(/badge=/);
  });

  it('the order page badges its Send to row too', () => {
    // The customer returning a day later is the one furthest from having read
    // anything at checkout, so this surface matters most.
    const page = noComments(read('app/account/orders/[id]/page.tsx'));
    const i = page.indexOf('label="Send to"');
    expect(i).toBeGreaterThan(-1);
    const field = page.slice(i, page.indexOf('/>', i));
    expect(field.length).toBeLessThan(400);
    expect(field).toMatch(/badge=/);
  });

  it('the payment picker bolds the address and badges it', () => {
    // Asked for directly. It is the earlier of the two moments a returning
    // customer could notice — by the pay panel they have already chosen.
    const cart = noComments(read('app/cart/page.tsx'));
    const i = cart.indexOf("id: 'etransfer' as PaymentMethod");
    expect(i).toBeGreaterThan(-1);
    const entry = cart.slice(i, cart.indexOf('Icon: IconTransfer', i));
    expect(entry.length, 'window too wide to be the picker entry').toBeLessThan(1500);
    expect(entry, 'the address must be bold').toMatch(/<strong[^>]*>\{SITE\.etransferEmail\}<\/strong>/);
    expect(entry).toMatch(/ETRANSFER_NEW_LABEL/);
  });
});

describe('the value is never truncated', () => {
  // 🔴 Found by the browser check, not by reading: the address went from 16
  // characters to 23 on 2026-10-09 and `CopyField` was `nowrap` + an ellipsis,
  // so the one value a customer retypes into their banking app was CUT OFF —
  // 88px short at 320px, 48px at 360, 18px at 390, fitting only from 412 up.
  // ~99% of this store's traffic is mobile, so that was most customers, and the
  // failure is silent: Copy still works, so only somebody typing it by hand
  // sends money to an address that does not exist.
  it('wraps rather than ellipsising', () => {
    const src = noComments(read('components/CopyField.tsx'));
    const i = src.indexOf('ref={valueRef}');
    expect(i, 'the value element moved').toBeGreaterThan(-1);
    const style = src.slice(i, src.indexOf('>{value}</div>', i));
    expect(style.length, 'window too wide to be the value style').toBeLessThan(700);
    expect(style, 'a payment value must never be ellipsised').not.toMatch(/textOverflow/);
    expect(style, 'nowrap is what truncated it').not.toMatch(/nowrap/);
    expect(style).toMatch(/overflowWrap:\s*'anywhere'/);
  });

  it('the address is long enough that this matters', () => {
    // If the address ever gets shorter this guard looks arbitrary. It is not:
    // 23 characters at 18px is 216px, against 128px of room at 320px.
    expect(SITE.etransferEmail.length).toBeGreaterThan(18);
  });
});

describe('the chip is legible wherever it lands', () => {
  it('carries its own opaque ground', () => {
    // That is what lets ONE style serve the dark red panel, the cream order
    // panel and the white picker. A translucent chip would need tuning per
    // background and would be unreadable on at least one of the three.
    expect(NEW_CHIP.background).toMatch(/^#[0-9a-f]{6}$/i);
    expect(NEW_CHIP.color).toMatch(/^#[0-9a-f]{6}$/i);
  });

  it('clears AA for small text', () => {
    // Measured from the tokens rather than eyeballed — the chip is 9.5px, so
    // it needs real headroom, not a figure somebody liked the look of.
    expect(contrast(NEW_CHIP.color, NEW_CHIP.background)).toBeGreaterThanOrEqual(4.5);
  });

  it('is a yellow, not the red or amber already in use here', () => {
    // 🔴 This storefront's palette is spoken for: red means stop, amber means
    // "expected, don't worry" (the card-statement note), green means fine. A
    // chip in any of those reads as one of those messages. Yellow is the one
    // hue left, and it is the owner's own word for it.
    const r = parseInt(NEW_CHIP.background.slice(1, 3), 16);
    const g = parseInt(NEW_CHIP.background.slice(3, 5), 16);
    const b = parseInt(NEW_CHIP.background.slice(5, 7), 16);
    expect(r, 'not a yellow').toBeGreaterThan(200);
    expect(g, 'not a yellow').toBeGreaterThan(200);
    expect(b, 'too pale to read as yellow').toBeLessThan(r - 40);
  });
});

describe('it cannot quietly become permanent', () => {
  it('is a plain boolean, never a clock read at render', () => {
    // 🔴 `/cart` is a client component that is ALSO server-rendered, so a
    // `Date.now()` in the render path is either baked in at build time or
    // differs between SSR and hydration — the `blogView.ts` trap. The clock
    // lives in this test instead.
    const mod = noComments(read('lib/etransferNotice.ts'));
    expect(mod).not.toMatch(/Date\.now|new Date/);
    expect(typeof ETRANSFER_ADDRESS_IS_NEW).toBe('boolean');
  });

  it('import-free, like every module three client components read', () => {
    const mod = read('lib/etransferNotice.ts');
    expect(mod).not.toMatch(/^\s*import\s/m);
  });

  // 🔴 THE TRIPWIRE. The owner said "a couple weeks". A badge left on for
  // months is a badge nobody sees — the same rule this repo records for a
  // permanently-red pipeline and for the ClickShip label row that reached 125
  // occurrences at the top of a screen headed "failures". Nothing can tell on
  // its own when the message has done its job, so this fails the BUILD and
  // forces somebody to decide. Same shape as `shippingHolidays.test.ts`'s
  // coverage floor. **Flip the switch; do not raise the number.**
  it('fails the build once the badge is stale', () => {
    const changed = Date.parse(`${ETRANSFER_CHANGED_ON}T00:00:00Z`);
    expect(Number.isFinite(changed), 'ETRANSFER_CHANGED_ON is not a date').toBe(true);
    const days = (Date.now() - changed) / 86_400_000;
    if (!ETRANSFER_ADDRESS_IS_NEW) return; // already retired — nothing to nag about
    expect(
      days,
      `The e-Transfer "NEW" badge has been up for ${Math.floor(days)} days.\n` +
        `The owner asked for "a couple weeks" (2026-10-09). Decide now:\n` +
        `  • set ETRANSFER_ADDRESS_IS_NEW = false in src/lib/etransferNotice.ts, or\n` +
        `  • if repeat customers are still paying the old address, keep it and\n` +
        `    move ETRANSFER_CHANGED_ON forward with a note saying why.\n` +
        `Do NOT raise NEW_BADGE_DAYS to silence this.`,
    ).toBeLessThan(NEW_BADGE_DAYS);
  });

  it('the label is short enough for the row it sits in', () => {
    // The value row already truncates a long address on a phone; a wordy chip
    // competes with the characters it exists to draw attention to.
    expect(ETRANSFER_NEW_LABEL.length).toBeLessThanOrEqual(6);
  });
});

describe('every "NEW" tag obeys the one switch', () => {
  // 🔴 Retiring the badge on 2026-11-14 found four question/answer tags and two
  // callout chips that ignored ETRANSFER_ADDRESS_IS_NEW — flipping it would have
  // left them up for ever. Each use of the label must sit within a short window
  // after the switch, so the next one cannot be added ungated.
  for (const rel of ['app/cart/page.tsx', 'app/account/orders/[id]/page.tsx']) {
    it(`${rel}: no ungated NEW tag`, () => {
      const src = noComments(read(rel)).replace(/^import .*$/gm, '');
      expect(src.match(/ETRANSFER_NEW_LABEL/g)?.length ?? 0, 'no NEW tag found at all — did the parse break?')
        .toBeGreaterThan(0);
      // Remove every gated use; whatever is left was rendered ungated.
      const rest = src
        .replace(/ETRANSFER_ADDRESS_IS_NEW \? ETRANSFER_NEW_LABEL : undefined/g, '')
        .replace(/\{ETRANSFER_ADDRESS_IS_NEW && \([\s\S]*?\n\s*\)\}/g, '');
      const at = rest.indexOf('ETRANSFER_NEW_LABEL');
      expect(at, `ungated NEW tag near: ${rest.slice(at - 120, at + 30)}`).toBe(-1);
    });
  }
});
