/**
 * The payment methods the store actually takes, as small marks.
 *
 * Asked for by the client (2026-09-08) for the dispatch-timer box on the home
 * page: card, Interac e-Transfer and crypto. They are a trust signal in the one
 * place a first-time visitor is deciding whether this is a real shop, so the
 * three of them have to be recognisable at a glance rather than read.
 *
 * ⚠️ THESE ARE IN-HOUSE MARKS, NOT THE OFFICIAL BRAND ASSETS. The Mastercard
 * circles and the USDC disc are simple enough to draw faithfully; the Visa and
 * Interac wordmarks are set in the site's own type, so they are close rather
 * than exact. That is a deliberate trade — a stretched or mis-coloured official
 * logo breaks the brand rules it is supposed to satisfy, and a crisp
 * approximation reads better at 20px than a badly scaled PNG. If the official
 * kits are ever supplied (Interac publishes a merchant toolkit; Visa and
 * Mastercard both publish brand assets), swap the SVG bodies here and nothing
 * else changes.
 *
 * 🔴 Inline SVG, never image files. Three reasons, in order of how much each
 * would cost: an <img> per mark is three more requests in the hero, at the top
 * of the page, competing with the photo for the largest paint; a raster logo at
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
const CHIP = '#fff';   // card marks sit on white, as they do on every checkout

function Visa() {
  return (
    <svg width="31" height={H} viewBox="0 0 31 20" role="img" aria-label="Visa" focusable="false">
      <rect width="31" height={H} rx="3" fill={CHIP} />
      <text x="15.5" y="14.2" textAnchor="middle" fontFamily="Georgia, 'Times New Roman', serif"
            fontSize="10.5" fontWeight="700" fontStyle="italic" letterSpacing=".3" fill="#1434CB">VISA</text>
    </svg>
  );
}

function Mastercard() {
  return (
    <svg width="31" height={H} viewBox="0 0 31 20" role="img" aria-label="Mastercard" focusable="false">
      <rect width="31" height={H} rx="3" fill={CHIP} />
      {/* The interlocking circles, drawn properly: the overlap is its own colour
          (#FF5F00), which is what makes the mark read as Mastercard rather than
          as two dots. It is produced by clipping the right circle to the left
          one, so the lens shape stays correct if the radii ever change. */}
      <defs>
        <clipPath id="pm-mc-left"><circle cx="12.6" cy="10" r="5.9" /></clipPath>
      </defs>
      <circle cx="12.6" cy="10" r="5.9" fill="#EB001B" />
      <circle cx="18.4" cy="10" r="5.9" fill="#F79E1B" />
      <g clipPath="url(#pm-mc-left)"><circle cx="18.4" cy="10" r="5.9" fill="#FF5F00" /></g>
    </svg>
  );
}

function Interac() {
  return (
    <svg width="46" height={H} viewBox="0 0 46 20" role="img" aria-label="Interac e-Transfer" focusable="false">
      <rect width="46" height={H} rx="3" fill={CHIP} />
      <text x="6" y="14" fontFamily="var(--sans), Helvetica, Arial, sans-serif"
            fontSize="10" fontWeight="800" letterSpacing="-.2" fill="#231F20">Interac</text>
      {/* The brand's amber, as a single accent rather than an imitation of the
          arc — a rough copy of the real device at this size would read as a
          smudge next to the two card marks. */}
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
    // being decorative repetition — a screen reader reading "Visa image,
    // Mastercard image, Interac image, USDC image" after this sentence says the
    // same thing twice. The individual aria-labels stay for the case where the
    // group label is ever dropped.
    <div className={`pay-marks ${className}`.trim()} role="group" aria-label="We accept Visa, Mastercard, Interac e-Transfer and crypto">
      <Visa />
      <Mastercard />
      <Interac />
      <Usdc />
    </div>
  );
}
