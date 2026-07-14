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

  /** Primary public contact address (support, COA requests, wholesale). */
  contactEmail: 'marketing7ohyea@gmail.com',

  /**
   * Interac e-Transfer recipient shown to customers on the payment screen.
   * Server order/confirmation emails prefer process.env.ADMIN_EMAIL when set.
   */
  etransferEmail: 'marketing7ohyea@gmail.com',

  /** Social handles (empty string = hidden). */
  social: {
    instagram: '',
    x: '',
    tiktok: '',
  },
} as const;

export type SiteConfig = typeof SITE;
