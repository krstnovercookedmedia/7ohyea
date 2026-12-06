// Search titles and meta descriptions for product pages (2026-11-25 sprint).
//
// 🔴 THE META DESCRIPTION NO LONGER COMES FROM `blurb`. That column is free
// text edited in /admin and it carried "***LOW STOCK, limited amount
// remaining***" and "This product is NOT for beginner lab testers" into search
// results. Stock belongs on the page and in the Offer's `availability`, which
// the product layout derives from `stock`.
//
// 🔴 The titles and descriptions in PRODUCT_SEO are the sprint brief's wording,
// VERBATIM, on the agency's explicit instruction (2026-11-25). Edit them only
// on the owner's or the agency's word. The two products the brief did not
// cover (grape-15, MGM-15-powder) and the generic fallback carry no claim
// beyond "pressed in BC" / "COA on request".
//
// No health, effect, dosing or "alternative" language anywhere here — the
// sprint brief's own rule.
//
// ⚠️ Import-free and clock-free: the product layout reads it on the server,
// and a test reads it directly.

export interface SeoProduct {
  id: string;
  name: string;
  cat?: string;
  unit?: { label: string; per: number } | null;
}

/** Product pages the sprint targets, by search impressions. Titles get the
 *  root template's " — 7OHYEA" appended. */
export const PRODUCT_SEO: Record<string, { title: string; description: string }> = {
  'orange-50': {
    // Shortened 2026-12-06 (Babylovegrowth Site health: title over 60 chars
    // with the brand, description over 160 and off-topic).
    title: '50 mg 7OH Tablet, Orange | Ships from BC',
    description:
      '50 mg 7-hydroxymitragynine research tablet, orange. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
  },
  'strawberry-lime-30': {
    title: '30 mg 7OH Tablet, Strawberry Lime | Lab-Tested',
    description:
      '30 mg 7-hydroxymitragynine research tablet, strawberry lime. COA posted for the powder used. Ships Canada-wide from BC. Research use only.',
  },
  'cherry-30': {
    title: '30 mg MGM-15 Tablet, Cherry | Lab-Tested',
    description:
      '30 mg MGM-15 research tablet, cherry. Higher-concentration material with a lab report for the source powder. Ships from BC. Research use only.',
  },
  'blue-razz-30': {
    title: '30 mg 7OH Tablet, Blue Raspberry | Lab-Tested',
    description:
      '30 mg 7-hydroxymitragynine research tablet, blue raspberry. Verified purity, lab report posted for the source powder. Research use only.',
  },
  'berry-cherry-15': {
    title: '15 mg 7OH Tablet, Berry Cherry | Lab-Tested',
    description:
      '15 mg 7-hydroxymitragynine research tablet, berry cherry. Batch-tested for consistent alkaloid content. Ships from BC. Research use only.',
  },
  'lemon-mit-100': {
    title: '100 mg Mitragynine Tablet, Lemon | Lab-Tested',
    description:
      '100 mg mitragynine extract research tablet, lemon. Lab-tested for consistent mitragynine content. Ships from BC. Research use only.',
  },
  // The id says grape; the product sold under it is PINEAPPLE (renamed in
  // /admin — ids are fixed after creation, see CLAUDE.md). The title follows
  // what is actually sold.
  'grape-15': {
    title: '15 mg 7OH Tablet, Pineapple | Ships from BC',
    description:
      '15 mg 7-hydroxymitragynine research tablet, pineapple. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
  },
  // Added 2026-12-06 (Babylovegrowth Site health): the bare product names were
  // too short as search titles.
  'spearmint-80': {
    title: '80 mg 7OH Tablet, Spearmint | Ships from BC',
    description:
      '80 mg 7-hydroxymitragynine research tablet, spearmint. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
  },
  'powder-7oh-81': {
    title: '81% Pure 7-Hydroxymitragynine (7OH) Powder',
    description:
      '81% pure 7-hydroxymitragynine powder, sold by weight for lab work. Third-party lab-tested, COA on request. Ships Canada-wide from BC. Research use only.',
  },
  'MGM-15-powder': {
    title: '98% Pure MGM-15 Powder | Ships from BC',
    description:
      '98% pure MGM-15 powder, sold by weight for lab and analytical work. Third-party lab-tested, COA on request. Ships Canada-wide from BC. Research use only.',
  },
};

/** The search title. The bare product name everywhere it is not overridden —
 *  product names already rank, and the root template adds the brand once. */
export function productSeoTitle(p: SeoProduct): string {
  return PRODUCT_SEO[p.id]?.title ?? p.name;
}

/** The meta description and JSON-LD description. Never `blurb`. */
export function productSeoDescription(p: SeoProduct): string {
  const o = PRODUCT_SEO[p.id];
  if (o) return o.description;
  const byWeight = !!p.unit;
  return byWeight
    ? `${p.name}, sold by weight for lab and analytical work. Ships Canada-wide from British Columbia. Research use only, not for human consumption.`
    : `${p.name}. Research tablet pressed in British Columbia. Ships Canada-wide. Research use only, not for human consumption.`;
}
