'use client';

/**
 * A small illustration of the mailer an order arrives in.
 *
 * Rendered at the top of the order summary, so it is visible on both layouts
 * without a second placement: the summary is a sticky sidebar on desktop and
 * stacks above the form on mobile.
 *
 * The site already tells people orders ship "in plain, unmarked packaging with
 * no product information visible on the exterior", but that is a sentence in a
 * FAQ most buyers never open. At checkout — the moment the worry actually
 * surfaces — a picture answers it without asking anyone to read.
 *
 * 🔴 IT DEPICTS THE REAL PARCEL, and that is the point rather than a detail.
 * Redrawn 2026-09-06 from a photograph of an actual shipment: a black poly
 * bubble mailer with a single white 4x6 carrier label and nothing else on it.
 * It used to draw a cardboard BOX, which is not what anyone receives — and an
 * illustration at checkout that shows different packaging from what turns up is
 * a promise the parcel then breaks, on the one worry this panel exists to
 * settle. If the packaging ever changes, this changes with it.
 *
 * Drawn rather than photographed on purpose: inline SVG costs no request, stays
 * sharp at any size, and cannot be mistaken for a photograph of one specific
 * customer's parcel — the label here is deliberately unreadable rather than
 * showing a plausible name and address, which a photograph would.
 */
export default function DiscreetPackaging() {
  return (
    // No `card` class: this sits INSIDE the order-summary card, and a bordered
    // box within a bordered box reads as a mistake. A tinted panel instead.
    <div
      style={{
        display: 'flex', alignItems: 'center', gap: 14,
        padding: '12px 14px', marginBottom: 18,
        background: 'var(--paper-2)', borderRadius: 'var(--r-sm)',
      }}
    >
      <svg
        width="46" height="60" viewBox="0 0 46 60" fill="none"
        role="img"
        aria-label="A plain black bubble mailer with a single white shipping label and no branding"
        style={{ flexShrink: 0 }}
      >
        {/* The mailer. 6x9 proportions, portrait, like the real one. */}
        <rect x="1.5" y="1.5" width="43" height="57" rx="2.5" fill="#17171a" stroke="#2e2e34" strokeWidth="1" />

        {/* Bubble-wrap sheen, at low opacity so it reads as texture rather than
            as pattern. Only down the sides — the label covers the middle. */}
        <g fill="#ffffff" opacity="0.055">
          {[8, 15, 22, 29, 36, 43, 50].map(y => (
            <circle key={`l${y}`} cx="6.5" cy={y} r="2.4" />
          ))}
          {[8, 15, 22, 29, 36, 43, 50].map(y => (
            <circle key={`r${y}`} cx="39.5" cy={y} r="2.4" />
          ))}
        </g>

        {/* Sealed flap across the top, so it reads as closed rather than as a
            flat black rectangle. */}
        <path d="M1.5 7 H44.5" stroke="#33333a" strokeWidth="1.4" />

        {/* The 4x6 label — the only thing on the outside. Proportioned 2:3 like
            a real one, and set slightly high on the mailer, where it sits. */}
        <rect x="10" y="12" width="26" height="36" rx="1" fill="#f7f7f5" />

        {/* Address block: short grey rules, deliberately illegible. A real name
            and address here would look like a leaked shipment. */}
        <g fill="#b9b9bd">
          <rect x="13" y="15.5" width="12" height="1.6" rx="0.8" />
          <rect x="13" y="18.5" width="16" height="1.6" rx="0.8" />
          <rect x="13" y="21.5" width="10" height="1.6" rx="0.8" />
        </g>

        {/* Barcode. Varying bar widths, or it reads as a hatch pattern. */}
        <g fill="#2a2a2e">
          {[
            [13, 1.4], [15, 0.7], [16.4, 1.8], [19, 0.7], [20.4, 1.1],
            [22.2, 0.7], [23.6, 1.8], [26.2, 0.7], [27.6, 1.4], [29.7, 0.9],
            [31.2, 1.8],
          ].map(([x, w]) => (
            <rect key={x} x={x} y="26" width={w} height="10" />
          ))}
        </g>

        {/* Service band and tracking rule — the two dark marks a carrier label
            always carries, and what makes this read as a label rather than as a
            white sticker. */}
        <rect x="13" y="38.5" width="8" height="4" rx="0.6" fill="#2a2a2e" />
        <rect x="13" y="44.5" width="20" height="1.4" rx="0.7" fill="#b9b9bd" />
      </svg>

      {/* Headline only. The sub-line — "No branding, no product names, nothing
          readable from the outside." — was removed at the owner's request
          (2026-09-03, via Andrew).
          ⚠️ **The promise is narrowed, not withdrawn**, and the distinction
          matters downstream: `SHIP_FROM_NAME` carries no company name at all —
          a bare `.` since 2026-10-08 — *because* checkout promises plain
          packaging, and a parcel from "7OHYEA" would contradict it. It was the
          legal entity before that for the same reason; the owner took the
          entity off too. That reasoning rests on the headline, which stays — so
          do not read this removal as licence to put any name back on the label.
          See CLAUDE.md → Shipping. */}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>
          Arrives in discreet plain packaging
        </div>
      </div>
    </div>
  );
}
