// Search-title overrides for blog articles, keyed by slug (2026-12-06, extended 2026-12-12).
//
// The article title is a database row and doubles as the on-page H1, so a
// title that is too long for search results is shortened HERE rather than in
// /admin, which would also rename the headline. Titles are BARE: the root
// layout's template appends ' — 7OHYEA', so keep each one at 51 characters or
// fewer to land at 45-60 in search (Babylovegrowth / OpenSEO site health).
//
// A NEW article whose title is longer than 51 characters needs an entry here
// (or a shorter title); the audit flags it as "Title too long" otherwise.
//
// Import-free, so the metadata route can read it without pulling in a client.
export const BLOG_SEO_TITLES: Readonly<Record<string, string>> = {
  "7-hydroxymitragynine-cost": "7-Hydroxymitragynine Cost: Lab Buyer's Guide",
  "7-hydroxymitragynine-degradation": "7-OH Half-Life of 98.7 Minutes: Artifact Risk",
  "7-hydroxymitragynine-impurities": "7-Hydroxymitragynine Impurities: Latest Studies",
  "7-hydroxymitragynine-pharmacology": "7-Hydroxymitragynine Pharmacology for Researchers",
  "7-hydroxymitragynine-purity-levels": "7-Hydroxymitragynine Purity Levels for Labs",
  "7-hydroxymitragynine-stability": "7-Hydroxymitragynine Stability: What Labs Need",
  "7-hydroxymitragynine-tablet-testing": "3 Must-Haves for 7-OH Tablet Testing in Labs",
  "7oh-ban-status-usa-canada-november-2026": "Is 7-OH Banned? US and Canada Status (Nov 2026)",
  "7oh-comparator-standards": "7-OH Comparator Standards: What to Check First",
  "7oh-cyp-metabolism": "7OH and CYP Metabolism: What Research Shows",
  "7oh-handling-procedures": "7OH Handling Procedures for Canadian Labs",
  "7oh-politics-hhs-senate-60-minutes": "Why 7-OH Became a Fight: HHS, Senate, 60 Minutes",
  "7oh-powder-vs-tablets": "7OH Powder vs Tablets: Researcher's Protocol",
  "7oh-solvent-selection": "7OH Solvent Selection for Canadian Labs",
  "7oh-spiking-solutions": "7OH Spiking Solutions: A Practical Lab Guide",
  "7oh-tablet-dosages": "7OH Tablet Strengths for Calibration and QC",
  "7oh-tablet-excipients": "7OH Tablet Excipients: What Else Is in a Tablet",
  "7oh-vs-7-hydroxymitragynine": "7-OH vs 7-Hydroxymitragynine: Same Compound",
  "alkaloid-lab-ppe": "Alkaloid Lab PPE in Canada: Rules for Your Bench",
  "analytical-balance-calibration": "Analytical Balance Calibration: Technician SOP",
  "analytical-use-only-alkaloids": "Analytical Alkaloid Orders: Avoid a 70 Day Reset",
  "analytical-use-only-labeling": "Analytical Use Only Labeling: Canada Guide",
  "atr-ftir-alkaloids": "ATR-FTIR for Alkaloids: What It Can and Can't Tell",
  "best-7oh-tablets": "Best 7OH Tablets for Canadian Labs (2026)",
  "blend-uniformity-tablets": "Tablet Blend Uniformity: PQRI 20x3 and NIR PAT",
  "bulk-7-hydroxymitragynine-purchasing": "Bulk 7-Hydroxymitragynine for Canadian Labs",
  "bulk-alkaloid-standards-canada": "Bulk Alkaloid Standards in Canada: NRC CRMs",
  "buy-7oh-in-canada-a-complete-guide-to-research-grade7-hydroxymitragynine": "Buy 7OH in Canada: Research-Grade Guide",
  "can-you-order-7oh-online-in-canada-right-now-a-2026-legal-and-safety-guide": "Can You Order 7OH Online in Canada? 2026 Guide",
  "canadian-research-chemical-suppliers": "Canadian Research Chemical Suppliers Guide",
  "custom-7oh-dosage": "Custom 7OH Tablet Formats: Specs and Ordering",
  "custom-documentation-requests-canada": "Custom Documentation Requests in Canada",
  "custom-purity-7oh": "Custom Purity 7OH: Verify the Batch COA First",
  "desiccants-for-alkaloids": "Desiccants for Alkaloids: What Dry Storage Takes",
  "dissolution-apparatus-selection": "Dissolution Apparatus: Choose by Failure Mode",
  "dissolution-media-selection": "Dissolution Media Selection: Start at pH 1.2",
  "dissolution-testing-tablets": "Dissolution Testing Tablets: 2026 Lab Guide",
  "filter-selection-7oh-solutions": "7OH Filter Selection: What Labs Get Wrong",
  "forced-degradation-studies": "How to Perform Forced Degradation Studies",
  "hazardous-materials-shipping-canada": "Shipping Dangerous Goods in Canada: TDG Guide",
  "health-canada-glp": "Health Canada GLP: 5 Must-Have Documents",
  "how-to-store-7oh-tablets": "How to Store 7OH Tablets: Canada Lab Guide",
  "how-to-tell-if-7oh-is-real-or-fake": "Real or Fake 7-OH? What a Lab Report Proves",
  "interlaboratory-comparison-7oh": "7OH Lab Comparisons: Fewer False Positives",
  "internal-standard-selection-7oh": "Internal Standard Selection for 7OH Analysis",
  "isopaynantheine-reference-standard": "Isopaynantheine Reference Standard: MS/MS Limits",
  "kratom-alkaloid-panel-standards": "Kratom Alkaloid Panel Standards Labs Use",
  "kratom-alkaloid-tablet-blends": "Kratom Alkaloid Tablet Blends and the 7-OH Debate",
  "kratom-panel-cost-canada": "Kratom Panel Costs in Canada: $6.75 to $50",
  "kratom-research-trends-2026": "Kratom Research Trends in 2026: What to Know",
  "laboratory-detection-methods-for-7-hydroxymitragynine-in-canada": "7-Hydroxymitragynine Detection Methods in Canada",
  "lead-times-7oh-canada": "Lead Times for 7OH in Canada: What Delays Orders",
  "matrix-matched-7oh-standards": "Matrix-Matched 7OH Standards: Practical Guide",
  "method-validation-7-hydroxymitragynine": "Method Validation for 7-Hydroxymitragynine",
  "mgm-15": "MGM-15 in Canada: Potency, Legal Status, Sourcing",
  "minimum-order-quantity-7oh": "Minimum Order Quantity for 7OH in Canada",
  "mitragynine-pseudoindoxyl-reference": "Mitragynine Pseudoindoxyl: Reference Guide",
  "mitragynine-pseudoindoxyl-vs-7oh": "Mitragynine Pseudoindoxyl vs 7OH: Lab Guide",
  "mitragynine-reference-standards": "Mitragynine Reference Standards Labs Should Require",
  "mitragynine-tablet-standards": "Mitragynine Tablet Standards for Canadian Labs",
  "mitragynine-to-7oh-conversion": "Convert Mitragynine to 7OH: Lab Methods",
  "mitragynine-vs-7-hydroxymitragynine": "Mitragynine vs 7-Hydroxymitragynine for Labs",
  "order-documentation-requirements-canada": "Research Order Documentation in Canada (2026)",
  "oxygen-scavengers-packaging": "Oxygen Scavengers: Cut O2 to 0.01% in Packaging",
  "packaging-inspection-checklist": "Packaging Inspection Checklist for Canadian Labs",
  "paynantheine-reference-standard": "Paynantheine Reference Standard for Canadian Labs",
  "pesee-petite-quantite": "Pesée de petites quantités de poudre : méthode",
  "purity-assessment-hplc": "Purity Assessment by HPLC: Practical Workflow",
  "reactif-7-hydroxymitragynine": "Réactif 7-hydroxymitragynine : analyse et sources",
  "reference-material-certification": "Reference Material Certification: Canadian Guide",
  "reference-material-commutability": "Reference Material Commutability: IFCC and ISO",
  "reference-material-traceability": "Reference Material Traceability: 2026 Guide",
  "reference-tablet-homogeneity": "Reference Tablet Homogeneity and 7-OH Headlines",
  "remote-lab-shipping-canada": "Remote Lab Shipping in Canada: 7-OH Headlines",
  "research-chemical-compliance-canada": "Research Chemical Compliance in Canada: Playbook",
  "salt-vs-freebase-7oh": "Salt vs Freebase 7OH: What Labels Don't Say",
  "sample-chain-of-custody": "Sample Chain of Custody: Canada Lab Guide",
  "shipping-documentation-canada": "Shipping Docs and Bilingual WHMIS for Canadian Labs",
  "sigma-aldrich-alternatives": "Sigma-Aldrich Alternatives in Canada (2026)",
  "speciociliatine-reference-standard": "Speciociliatine Reference Standard: What to Require",
  "speciogynine-reference-standard": "Speciogynine Reference Standard: What to Check",
  "sr-17018": "SR-17018: Research Background and Canadian Supply",
  "stability-indicating-methods": "Stability Indicating Methods: Validated Workflow",
  "standard-addition-7oh": "Standard Addition for 7-OH: Accurate Measurement",
  "tablet-breakage-prevention": "Tablet Breakage Prevention for Research Labs",
  "tablet-calibration-standards": "Tablet Calibration Standards for Canadian Labs",
  "tablet-content-uniformity": "Tablet Content Uniformity: QC and Formulation",
  "tablet-formulation-basics": "Tablet Formulation Basics for 7OH Labs",
  "tablet-friability-testing": "Tablet Friability Testing: Research Lab Protocol",
  "tablet-hardness-testing": "Tablet Hardness Testing: Set Specs at 20 N/s",
  "temperature-controlled-shipping-canada": "Temperature Controlled Shipping in Canada",
  "university-procurement-7oh-canada": "University Procurement of 7OH in Canada",
  "vendor-qualification-checklist": "Vendor Qualification Checklist for QA Teams",
  "what-is7-hydroxymitragynine-7oh-a-complete-research-guide-for-canada": "What Is 7-Hydroxymitragynine (7OH)? Canada Guide",
  "winter-shipping-research-chemicals-canada": "Winter Shipping of Research Chemicals in Canada",
  "mgm-15-vs-7oh": "MGM-15 vs 7-OH: Differences, US Ban & Canada (2026)",
};

export function blogSeoTitle(slug: string, title: string): string {
  return BLOG_SEO_TITLES[slug] ?? title;
}

const DESC_MAX = 160;
const DESC_MIN = 70;

/**
 * Search-snippet description for an article, kept to 160 characters.
 *
 * `excerpt` is the card text on the blog index and runs long, so it is clipped
 * HERE rather than in /admin. Prefers the last full sentence that fits; failing
 * that, the last whole word, with an ellipsis. Short excerpts pass untouched.
 */
export function blogSeoDescription(excerpt: string | null | undefined): string | undefined {
  const text = (excerpt ?? '').replace(/^TL;DR:\s*/i, '').replace(/\s+/g, ' ').trim();
  if (!text) return undefined;
  if (text.length <= DESC_MAX) return text;
  const window = text.slice(0, DESC_MAX);
  const sentenceEnd = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '));
  if (sentenceEnd + 1 >= DESC_MIN) return window.slice(0, sentenceEnd + 1);
  const cut = text.slice(0, DESC_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return cut.slice(0, space > DESC_MIN ? space : cut.length).replace(/[\s,;:\-–—(]+$/, '') + '…';
}
