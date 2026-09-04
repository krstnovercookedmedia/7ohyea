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
 * Drawn rather than photographed on purpose: it is inline SVG, so it costs no
 * request, stays sharp at any size, and can't be mistaken for a photograph of a
 * specific parcel. Replace it with a real photo of the actual mailer when one
 * exists — a photo is more convincing, and this must never depict packaging
 * that differs from what is really sent.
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
        width="52" height="42" viewBox="0 0 64 52" fill="none"
        role="img"
        aria-label="A plain black mailing box with no labels or branding on the outside"
        style={{ flexShrink: 0 }}
      >
        {/* Plain mailer: no marks, no logo, nothing to read from the outside —
            the whole point of the illustration. */}
        <path d="M4 16 L32 5 L60 16 L32 27 Z" fill="#2b2b2f" />
        <path d="M4 16 L32 27 L32 48 L4 37 Z" fill="#1b1b1e" />
        <path d="M60 16 L32 27 L32 48 L60 37 Z" fill="#242428" />
        {/* Tape strip, so it reads as sealed rather than as a solid block. */}
        <path d="M32 5 L38 7.4 L38 29 L32 27 Z" fill="#3a3a40" />
        <path d="M32 27 L38 29 L38 50 L32 48 Z" fill="#333338" opacity="0.85" />
      </svg>

      {/* Headline only. The sub-line — "No branding, no product names, nothing
          readable from the outside." — was removed at the owner's request
          (2026-09-03, via Andrew).
          ⚠️ **The promise is narrowed, not withdrawn**, and the distinction
          matters downstream: `SHIP_FROM_NAME` is `Ember Peaks Inc.` rather than
          the brand *because* checkout promises plain packaging, and a parcel
          from "7OHYEA" would contradict it. That reasoning rests on the
          headline, which stays — so do not read this removal as licence to put
          the brand back on the label. See CLAUDE.md → Shipping. */}
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 13.5, fontWeight: 700 }}>
          Arrives in plain packaging
        </div>
      </div>
    </div>
  );
}
