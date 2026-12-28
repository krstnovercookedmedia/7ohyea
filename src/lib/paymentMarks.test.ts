// The payment marks in the home page's dispatch-timer box, and the footer's
// "We accept" row.
//
// Three things about them fail quietly, and each has already happened once:
// the flex rule going missing stacks the marks into a column and pushes the
// hero photo down the page; a mark for a method the store does not take is a
// promise nothing at checkout can keep; and a card-network logo creeping back
// in is a claim the owner has explicitly withdrawn, on surfaces that render on
// every page of the site.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

const marks = readFileSync(new URL('../components/PaymentMarks.tsx', import.meta.url), 'utf8');
const footer = readFileSync(new URL('../components/Footer.tsx', import.meta.url), 'utf8');
const countdown = readFileSync(new URL('../components/ShippingCountdown.tsx', import.meta.url), 'utf8');
const cart = readFileSync(new URL('../app/cart/page.tsx', import.meta.url), 'utf8');
const globals = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const code = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/** Every `margin-bottom` declared for a selector, base rule first. */
function margins(sel: string): number[] {
  return [...globals.matchAll(new RegExp(`\\${sel}\\s*\\{[^}]*margin-bottom: (\\d+)px`, 'g'))]
    .map(m => Number(m[1]));
}
/** The mobile override block, anchored on a rule only it contains. */
const mobile = globals.slice(globals.indexOf('  .ship-countdown      {'));

describe('the payment marks', () => {
  it('🔴 lays out as a flex row, with the svgs pinned', () => {
    // The base reset makes every <svg> `display: block`. Without the flex row
    // they stack one per line — which is what happened when this rule was
    // silently not inserted: the row measured 80px instead of 20 and the hero
    // photo moved 62px down the page. Nothing errored; the CSS was simply
    // absent, because a find-and-replace matched an anchor that no longer
    // existed and reported nothing.
    expect(globals).toMatch(/\.pay-marks\s+\{[^}]*display: flex/);
    expect(globals).toMatch(/\.pay-marks svg\s+\{[^}]*flex: none/);
  });

  it('🔴 costs no height on a phone', () => {
    // The client's constraint, verbatim: "I like the current positioning now
    // with where the girl's face is partially visible when you land on mobile,
    // I don't want to move her any lower." The row's height is therefore paid
    // for out of the gap below the box, so the photo lands where it did before
    // (measured: 509px → 508px at 390×844).
    //
    // BOTH margins have to be tightened. They collapse — the box is the
    // wrapper's last child with nothing between them — so the gap is max() of
    // the pair, and reducing one alone changes nothing at all.
    for (const sel of ['.ship-countdown', '.hero-timer-wrap']) {
      const [base, phone] = margins(sel);
      expect(base, `${sel} base`).toBeGreaterThan(0);
      expect(phone, `${sel} phone`).toBeLessThan(base);
    }
    expect(mobile).toMatch(/\.pay-marks\s+\{[^}]*margin-top/);
  });

  it('keeps the box spacing in CSS, not inline on the component', () => {
    // An inline style outranks a media query, so a margin written in the JSX
    // could not be brought down for a phone — and that spacing is exactly what
    // pays for the marks. Same trap as .buy-row and .nl-copy.
    expect(countdown).toContain('className="ship-countdown"');
    // Including the pre-mount placeholder — with its margin inline it stayed at
    // 26px while the box went to 6px, and the page jumped 20px on mount.
    expect(code(countdown)).not.toMatch(/marginBottom: 26/);
    expect(countdown.match(/className="ship-countdown"/g)?.length ?? 0).toBe(2);
    expect(code(countdown)).not.toMatch(/padding: '16px 20px 18px'/);
  });

  it('🔴 shows only methods the store actually takes', () => {
    // Checkout offers card, Interac e-Transfer and crypto — nothing else. A
    // mark for a method that is not on the payment screen is a promise made in
    // the hero that the cart then breaks, and it is the kind of thing that gets
    // added because a logo was to hand.
    //
    // ⚠️ One-way: every mark SHOWN must be real, but not every real method has
    // to be shown. The row deliberately under-claims — see the card-network
    // test below — and that direction costs nothing, because a visitor who
    // does not see a mark still finds the method on /cart.
    const labels = [...marks.matchAll(/aria-label="([^"]+)"/g)].map(m => m[1]);
    expect(labels.length).toBeGreaterThan(0);
    for (const bad of ['PayPal', 'Apple Pay', 'Google Pay', 'Klarna', 'Afterpay']) {
      expect(labels.join(' | '), bad).not.toContain(bad);
    }
    // And the two that are advertised are each represented.
    const all = labels.join(' | ');
    expect(all).toMatch(/Interac/);
    expect(all).toMatch(/crypto|USDC/i);
    // Cross-checked against the cart, which is where the methods really live.
    for (const m of ['e-Transfer', 'USDC']) expect(cart, m).toContain(m);
  });

  it('🔴 advertises NO card network, in the hero or the footer', () => {
    // Owner, 2026-12-28, of the hero row: *"we need to take the visa and
    // MasterCard logo off here asap as well, I dunno why I did this in the
    // first place lol I should not be advertising this"*.
    //
    // 🔑 Both surfaces, not just the one photographed. The footer's "We accept"
    // row carried Visa, Mastercard AND Amex and rendered on every page of the
    // site, so it was the larger half of the same claim — removing the hero's
    // two alone would have left ~130 pages still advertising it.
    //
    // ⚠️ The group `aria-label` counts. It read "We accept Visa, Mastercard,
    // Interac e-Transfer and crypto", so deleting the two marks while leaving
    // that sentence would have had a screen reader announce both networks on
    // every visit — the removal looking done while the claim survived. Hence
    // the whole file is checked, not just its JSX elements.
    //
    // ⚠️ Comments are stripped first: this change's own notes name all three
    // networks while explaining why they are gone, and a raw-source check
    // reports the explanation as the bug. `noComments()` for the umpteenth
    // time in this repo.
    for (const [name, src] of [['PaymentMarks.tsx', marks], ['Footer.tsx', footer]] as const) {
      const body = code(src);
      for (const network of [/\bvisa\b/i, /\bmastercard\b/i, /\bmaster\s?card\b/i, /\bamex\b/i, /american express/i]) {
        expect(body, `${name} must not name ${network}`).not.toMatch(network);
      }
      // The official-mark module the footer imported is gone with them; an
      // import creeping back is the whole row returning in one line.
      expect(body, `${name} must not import the network marks`).not.toMatch(/paymentMarks['"]|PAYMENT_MARKS/);
    }
    // The footer still says what IS taken — stripping the row entirely is a
    // different change, and an empty "We accept" heading reads as broken.
    expect(code(footer)).toMatch(/PAYMENT_TEXT\s*=\s*\[[^\]]*Interac/);
    expect(code(footer)).toMatch(/PAYMENT_TEXT\s*=\s*\[[^\]]*USDC/);
    expect(code(footer)).toMatch(/PAYMENT_TEXT\.map/);
  });

  it('draws them inline rather than loading image files', () => {
    // Three more requests at the top of the page, competing with the hero photo
    // for the largest paint, and soft edges at 20px on every phone.
    expect(code(marks)).not.toMatch(/<img|next\/image|\.png|\.svg['"]/);
    expect(marks).toMatch(/<svg/);
  });
});
