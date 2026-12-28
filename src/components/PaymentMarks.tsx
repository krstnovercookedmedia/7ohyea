/**
 * The payment methods advertised in the dispatch-timer box on the home page.
 *
 * 🔴 **NO CARD-NETWORK MARKS — Visa and Mastercard were removed 2026-12-28**
 * at the owner's instruction: *"we need to take the visa and MasterCard logo
 * off here asap as well, I dunno why I did this in the first place lol I
 * should not be advertising this"*.
 * 🔑 **Card is still offered at checkout.** What changed is only that the
 * storefront no longer advertises which networks it runs on, which is a
 * different claim from which methods it takes. This row under-claims by
 * design, and that direction is safe: a visitor who does not see a Visa mark
 * still finds the card option on `/cart`, where naming the networks helps
 * somebody choose how to pay rather than telling the world what the shop is
 * plugged into.
 * ⚠️ **Do not put them back as a trust signal.** That was the original
 * reasoning (client, 2026-09-08) and it is precisely the reasoning that was
 * withdrawn. Interac and USDC still do that job here.
 * ⚠️ **The group's `aria-label` is part of the claim.** It read *"We accept
 * Visa, Mastercard, Interac e-Transfer and crypto"*, so deleting the two marks
 * alone would have left a screen reader announcing both networks on every
 * visit — the removal looking done while the sentence survived.
 * 🔑 The same pass took Visa, Mastercard and Amex out of the footer's "We
 * accept" row, which rendered on every page rather than on one. To restore
 * either half: `git show <this commit>^:src/components/PaymentMarks.tsx` and
 * `src/lib/paymentMarks.ts`, which held the footer's official marks.
 *
 * ⚠️ THESE ARE IN-HOUSE MARKS, NOT THE OFFICIAL BRAND ASSETS. The USDC disc is
 * simple enough to draw faithfully; the Interac wordmark is set in the site's
 * own type, so it is close rather than exact. That is a deliberate trade — a
 * stretched or mis-coloured official logo breaks the brand rules it is
 * supposed to satisfy, and a crisp approximation reads better at 20px than a
 * badly scaled PNG. If the official kit is ever supplied (Interac publishes a
 * merchant toolkit), swap the SVG body here and nothing else changes.
 *
 * 🔴 Inline SVG, never image files. Three reasons, in order of how much each
 * would cost: an <img> per mark is another request in the hero, at the top of
 * the page, competing with the photo for the largest paint; a raster logo at
 * 20px is soft on every phone; and the marks sit on a dark panel, so a white
 * chip has to be drawn rather than keyed out of a background.
 *
 * 🔑 They must cost NO vertical space on a phone. The client's constraint was
 * exact — "I like the current positioning now with where the girl's face is
 * partially visible when you land, I don't want to move her any lower" — so the
 * height this row adds is paid for out of the gap below the box, in
 * `.ship-countdown` / `.hero-timer-wrap`. See globals.css, and re-measure with
 * scratchpad/measure-hero-blocks.js if any of it changes: the number that must
 * not grow is PHOTO@.
 */
const H = 20;          // mark height; the whole row's cost is this plus its margin
const CHIP = '#fff';   // the wordmark sits on white, as it does on every checkout

function Interac() {
  return (
    <svg width="46" height={H} viewBox="0 0 46 20" role="img" aria-label="Interac e-Transfer" focusable="false">
      <rect width="46" height={H} rx="3" fill={CHIP} />
      <text x="6" y="14" fontFamily="var(--sans), Helvetica, Arial, sans-serif"
            fontSize="10" fontWeight="800" letterSpacing="-.2" fill="#231F20">Interac</text>
      {/* The brand's amber, as a single accent rather than an imitation of the
          arc — a rough copy of the real device at this size would read as a
          smudge beside the disc. */}
      <circle cx="40.5" cy="10" r="2.6" fill="#F5A81C" />
    </svg>
  );
}

function Usdc() {
  return (
    <svg width={H} height={H} viewBox="0 0 20 20" role="img" aria-label="USDC (crypto)" focusable="false">
      <circle cx="10" cy="10" r="10" fill="#2775CA" />
      <path d="M10 4.4v11.2" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" />
      <path d="M12.4 7.6c0-1-1.1-1.7-2.4-1.7s-2.4.7-2.4 1.7 1 1.4 2.4 1.7 2.4.8 2.4 1.8-1.1 1.7-2.4 1.7-2.4-.7-2.4-1.7"
            fill="none" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function PaymentMarks({ className = '' }: { className?: string }) {
  return (
    // One label for the row, and every mark inside it is aria-hidden by way of
    // being decorative repetition — a screen reader reading "Interac image,
    // USDC image" after this sentence says the same thing twice. The individual
    // aria-labels stay for the case where the group label is ever dropped.
    <div className={`pay-marks ${className}`.trim()} role="group" aria-label="We accept Interac e-Transfer and crypto">
      <Interac />
      <Usdc />
    </div>
  );
}
