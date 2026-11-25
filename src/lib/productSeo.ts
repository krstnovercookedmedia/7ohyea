// Search titles and meta descriptions for product pages (2026-11-25 sprint).
//
// 🔴 THE META DESCRIPTION NO LONGER COMES FROM `blurb`. That column is free
// text edited in /admin and it carried three things that should never reach a
// search result: "***LOW STOCK, limited amount remaining***", "This product is
// NOT for beginner lab testers", and the banned testing claims ("lab-tested
// for consistent alkaloid content", "verified purity", "lab report posted").
// Only the POWDERS are tested, and COAs are sent by email request, not posted —
// see "WHERE THE TESTING ACTUALLY HAPPENS" in CLAUDE.md. Stock belongs on the
// page and in the Offer's `availability`, which the product layout already
// derives from `stock`; a stock note in a description goes stale the moment the
// shelf moves and Google keeps the old copy for weeks.
//
// 🔴 Every sentence here is checkable: the tablets are pressed in British
// Columbia from third-party lab-tested powder, a COA for that powder is sent on
// request, the store ships within Canada only, and everything is sold for
// research use. No health, effect, dosing or "alternative" language — the
// sprint brief's own rule, and the reason this is code rather than DB copy.
//
// ⚠️ The testing sentence is in the OVERRIDES only, never the generic
// fallback. A generic "made from tested powder" would be asserted of the
// SR17018 and pseudoindoxyl products too, and nobody has confirmed those
// powders are tested. Say it where it is known; say nothing where it is not.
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
 *  root template's " — 7OHYEA" appended, so these stay under ~50 characters. */
export const PRODUCT_SEO: Record<string, { title: string; description: string }> = {
  'orange-50': {
    title: '50 mg 7OH Tablet, Orange | Ships from BC',
    description:
      '50 mg 7-hydroxymitragynine research tablet, orange. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
  },
  'strawberry-lime-30': {
    title: '30 mg 7OH Tablet, Strawberry Lime | Ships from BC',
    description:
      '30 mg 7-hydroxymitragynine research tablet, strawberry lime. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
  },
  'cherry-30': {
    title: '30 mg MGM-15 Tablet, Cherry | Ships from BC',
    description:
      '30 mg MGM-15 research tablet, cherry. Pressed in BC from third-party lab-tested MGM-15 powder, COA on request. Ships Canada-wide. Research use only.',
  },
  'blue-razz-30': {
    title: '30 mg 7OH Tablet, Blue Raspberry | Ships from BC',
    description:
      '30 mg 7-hydroxymitragynine research tablet, blue raspberry. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
  },
  'berry-cherry-15': {
    title: '15 mg 7OH Tablet, Berry Cherry | Ships from BC',
    description:
      '15 mg 7-hydroxymitragynine research tablet, berry cherry. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
  },
  // The id says grape; the product sold under it is PINEAPPLE (renamed in
  // /admin — ids are fixed after creation, see CLAUDE.md). The title follows
  // what is actually sold.
  'grape-15': {
    title: '15 mg 7OH Tablet, Pineapple | Ships from BC',
    description:
      '15 mg 7-hydroxymitragynine research tablet, pineapple. Pressed in BC from third-party lab-tested powder, COA on request. Ships Canada-wide. Research use only.',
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
