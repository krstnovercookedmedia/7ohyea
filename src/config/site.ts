// -----------------------------------------------------------------------------
// SITE / BRAND CONFIG — single source of truth for owner- and brand-specific
// values. To rebrand this storefront for a new product line, or to hand it to a
// new owner, edit THIS file (plus swap the logo, product data, and images).
//
// Nothing here is a secret — secrets live in environment variables (see
// .env.local.example and HANDOFF.md). This file is safe to commit.
// -----------------------------------------------------------------------------

export const SITE = {
  /** Brand / store name shown across the UI. */
  brandName: '7OHYEA',

  /** Where the business operates (used in copy). */
  region: 'British Columbia, Canada',

  /** Display currency for prices. */
  currency: 'CAD',

  /**
   * Primary public contact address (support, COA requests, wholesale).
   *
   * ⚠️ This is NOT the address mail is sent *from*. That one is
   * `RESEND_FROM_EMAIL`, set in Vercel, and it has to sit on a domain we can
   * DKIM-sign — you cannot send as `@gmail.com`, because Google's DMARC policy
   * makes receivers reject it. The two are deliberately different: this address
   * is where customers write to, and `replyTo` puts it on outgoing mail so
   * hitting reply still reaches it.
   */
  contactEmail: '7ohyea@gmail.com',

  /**
   * Interac e-Transfer recipient shown to customers on the payment screen.
   * Server order/confirmation emails prefer process.env.ADMIN_EMAIL when set.
   */
  etransferEmail: '7ohyea@gmail.com',

  /**
   * Optional full-bleed hero banner background image (wide, ~2000px+).
   * Empty string = use the designed red/black/platinum gradient banner.
   * Drop a file in /public and set its path here, e.g. '/banner.jpg'.
   */
  bannerImage: '/banner.jpg',

  /** Social handles (empty string = hidden). */
  social: {
    instagram: '',
    x: '',
    tiktok: '',
  },

  /**
   * Daily shipping cutoff. The hero countdown ticks down to this instant, so it
   * is automatically correct for every visitor's timezone (same time-remaining
   * everywhere). Set the hour/minute in the STORE's timezone.
   */
  shipping: {
    cutoffHour: 14,                 // 24-hour clock, in `timeZone`
    cutoffMinute: 0,
    timeZone: 'America/Vancouver',  // BC / Pacific
    cutoffLabel: '2:00 PM PT',      // shown to customers
    promise: 'same-day shipping',
  },

  /**
   * Site-wide tracking / analytics install code (LeadJourney, Meta Pixel, GA…).
   * Paste from the tool's dashboard, then redeploy. Both are optional:
   *   src    = an external script URL   → <script src="…" async>
   *   inline = the inline JS body only  → runs in a <script> tag (no <script> tags here)
   * Leave empty to disable.
   */
  tracking: {
    src: '',
    inline: '',
  },
} as const;

export type SiteConfig = typeof SITE;
