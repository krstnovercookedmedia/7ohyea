/* ============================================================
   7OHYEA — Product catalog, types, and constants
   Canadian (BC) · for laboratory & research use
   ============================================================ */

export interface Product {
  id: string;
  name: string;
  sub: string;
  cat: 'tab7oh' | 'mit' | 'powder';
  strength: 's15' | 's30' | 's50' | 'pure';
  tone: string;
  price: number;
  compareAt?: number;
  count: string;
  mg: string;
  purity: string;
  form: string;
  rating: number;
  reviews: number;
  badge?: string;
  blurb: string;
  use: string;
  serving: string;
  img?: string;
  gallery?: string[]; // additional real photos shown alongside img in the product gallery
  batch: string;
  stock?: number; // undefined = unlimited, 0 = out of stock
}

export const CATEGORIES = [
  { id: 'all',    label: 'All products' },
  { id: 'tab7oh', label: '7OH tablets' },
  { id: 'mit',    label: 'Mitragynine' },
  { id: 'powder', label: '7OH powder' },
];

export const STRENGTHS: Record<string, { label: string; mg: number; dot: string; note: string }> = {
  s15:  { label: '15 mg', mg: 15, dot: 'vein-green', note: 'lowest' },
  s30:  { label: '30 mg', mg: 30, dot: 'vein-gold',  note: 'mid' },
  s50:  { label: '50 mg', mg: 50, dot: 'vein-red',   note: 'highest' },
  pure: { label: 'Powder', mg: 0, dot: 'vein-gold',  note: 'research grade' },
};

export const PRODUCTS: Product[] = [
  {
    id: 'berry-cherry-15', img: '/products/berry-cherry-15.webp', batch: '7OH-2501-BC',
    name: '15 mg 7OH Tablet — Berry Cherry',
    sub: 'Lowest strength · flavored',
    cat: 'tab7oh', strength: 's15', tone: 't6',
    price: 3, compareAt: 3.5, count: 'Single tablet · 15 mg 7OH',
    mg: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.9, reviews: 34,
    badge: 'On sale',
    blurb: 'A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Berry Cherry profile. Research-grade and lab-tested for consistent, reproducible alkaloid content batch to batch.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'grape-15', img: '/products/grape-15.webp', batch: '7OH-2501-GP',
    name: '15 mg 7OH Tablet — Grape',
    sub: 'Lowest strength · flavored',
    cat: 'tab7oh', strength: 's15', tone: 't3',
    price: 3, compareAt: 3.5, count: 'Single tablet · 15 mg 7OH',
    mg: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 28,
    badge: 'On sale',
    blurb: 'A calibrated 15 mg 7OH reference tablet in a Grape profile. Lab-tested for purity and consistent strength, made for controlled study workflows.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'mojito-15', img: '/products/mojito-15.webp', batch: '7OH-2505-MJ',
    name: '15 mg 7OH Tablet — Mojito (Mint/Lime)',
    sub: 'Lowest strength · flavored',
    cat: 'tab7oh', strength: 's15', tone: 't3',
    price: 3, compareAt: 3.5, count: 'Single tablet · 15 mg 7OH',
    mg: '15 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 9,
    badge: 'New',
    blurb: 'A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Mojito (Mint/Lime) profile. Research-grade and lab-tested for consistent, reproducible alkaloid content.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'fullspectrum-mint-15', img: '/products/fullspectrum-mint-15.webp', batch: '7OH-2505-FM',
    name: '15 mg 7OH / 40 mg Mitragynine "Full Spectrum" Tablet — Mint',
    sub: 'Full spectrum · flavored',
    cat: 'tab7oh', strength: 's15', tone: 't5',
    price: 3.5, compareAt: 4, count: 'Single tablet · 15 mg 7OH + 40 mg MIT',
    mg: '15 mg 7OH', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 4,
    badge: 'Full spectrum',
    blurb: 'A full-spectrum reference tablet in a Mint profile, combining 15 mg 7-hydroxymitragynine, 40 mg mitragynine, and 40 mg of minor alkaloids (7 mg paynantheine, 29 mg speciociliatine, 4 mg speciogynine) — roughly 95 mg total alkaloid content. Made from a blend of our 77% 7OH powder and full-spectrum mitragynine powder, and lab-tested for consistent, reproducible alkaloid content batch to batch.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'blue-razz-30', img: '/products/blue-razz-30.webp', batch: '7OH-2502-BR',
    name: '30 mg 7OH Tablet — Blue Raspberry',
    sub: 'Mid strength · flavored',
    cat: 'tab7oh', strength: 's30', tone: 't2',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.9, reviews: 41,
    badge: '10% off',
    blurb: 'Our 30 mg 7OH reference tablet in a Blue Raspberry profile. Calibrated strength and verified purity for reproducible analytical work.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'strawberry-lime-30', img: '/products/strawberry-lime-30.webp', gallery: ['/products/strawberry-lime-30-pile.webp'], batch: '7OH-2502-SL',
    name: '30 mg 7OH Tablet — Strawberry Lime',
    sub: 'Mid strength · flavored',
    cat: 'tab7oh', strength: 's30', tone: 't1',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 22,
    badge: 'On sale',
    blurb: 'A 30 mg 7OH reference tablet in a Strawberry Lime profile. Lab-tested, consistent, and made for controlled research environments.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'lime-30', img: '/products/lime-30.webp', batch: '7OH-2503-LM',
    name: '30 mg 7OH Tablet — Lime',
    sub: 'Mid strength · flavored',
    cat: 'tab7oh', strength: 's30', tone: 't4',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.7, reviews: 19,
    badge: 'On sale',
    blurb: 'A 30 mg 7OH reference tablet in a Lime profile. Standardized strength and verified alkaloid content for reproducible study results.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'ice-berry-30', img: '/products/ice-berry-30.webp', batch: '7OH-2505-IB',
    name: '30 mg 7OH Tablet — Ice Berry',
    sub: 'Mid strength · flavored',
    cat: 'tab7oh', strength: 's30', tone: 't2',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 7,
    badge: 'New',
    blurb: 'A 30 mg 7OH reference tablet in an Ice Berry profile. Standardized strength and verified alkaloid content for reproducible study results.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'cherry-30', img: '/products/cherry-30.webp', batch: '7OH-2505-CH',
    name: '30 mg 7OH Tablet — Cherry',
    sub: 'Mid strength · flavored',
    cat: 'tab7oh', strength: 's30', tone: 't6',
    price: 6, compareAt: 7, count: 'Single tablet · 30 mg 7OH',
    mg: '30 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 6,
    badge: 'New',
    blurb: 'A 30 mg 7OH reference tablet in a Cherry profile. Standardized strength and verified alkaloid content for reproducible study results.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'orange-50', img: '/products/orange-50.webp', batch: '7OH-2504-OR',
    name: '50 mg 7OH Tablet — Orange',
    sub: 'Highest strength · flavored',
    cat: 'tab7oh', strength: 's50', tone: 't5',
    price: 9, compareAt: 10, count: 'Single tablet · 50 mg 7OH',
    mg: '50 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 47,
    badge: 'Highest strength',
    blurb: 'Our highest-strength 50 mg 7OH reference tablet in an Orange profile. Calibrated for protocols that require a larger, consistent reference dose.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'fruit-punch-50', img: '/products/fruit-punch-50.webp', batch: '7OH-2504-FP',
    name: '50 mg 7OH Tablet — Fruit Punch',
    sub: 'Highest strength · flavored',
    cat: 'tab7oh', strength: 's50', tone: 't6',
    price: 9, compareAt: 10, count: 'Single tablet · 50 mg 7OH',
    mg: '50 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.8, reviews: 31,
    badge: 'Highest strength',
    blurb: 'A 50 mg 7OH reference tablet in a Fruit Punch profile. Verified purity and reproducible strength for demanding analytical workflows.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'lemon-mit-100', img: '/products/lemon-mit-100.webp', batch: 'MIT-2501-LM',
    name: '100 mg Mitragynine Tablet — Lemon',
    sub: 'Mitragynine reference · flavored',
    cat: 'mit', strength: 'pure', tone: 't4',
    price: 2.4, compareAt: 3.5, count: 'Single tablet · 100 mg mitragynine',
    mg: '100 mg', purity: 'Lab-tested', form: 'Pressed tablet',
    rating: 4.7, reviews: 16,
    badge: 'On sale',
    blurb: 'A 100 mg mitragynine extract reference tablet in a Lemon profile. Lab-tested for consistent mitragynine content in comparative studies.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'mit-fullspectrum-43', img: '/products/mit-fullspectrum-43.webp', batch: 'MIT-2502-FS',
    name: '43% Mitragynine "Full Spectrum" Powder',
    sub: 'Full-spectrum reference material',
    cat: 'mit', strength: 'pure', tone: 't3',
    price: 6.75, count: 'Sold per gram',
    mg: '43% MIT', purity: 'Lab-tested', form: 'Loose powder',
    rating: 4.8, reviews: 12,
    badge: 'New',
    blurb: 'A 43% mitragynine full-spectrum powder for method development and comparative analysis. Domestic, lab-verified reference material.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'mit-95', img: '/products/mit-95.webp', batch: 'MIT-2503-HP',
    name: '95% Mitragynine Powder',
    sub: 'High-purity reference material',
    cat: 'mit', strength: 'pure', tone: 't2',
    price: 13.5, count: 'Sold per gram',
    mg: '95% MIT', purity: 'Lab-tested', form: 'Loose powder',
    stock: 0,
    rating: 4.9, reviews: 18,
    blurb: 'A 95% pure mitragynine powder for analytical reference and method validation. Rigorously tested for purity and consistency.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'powder-7oh-77', img: '/products/powder-7oh-77.webp', batch: 'POW-2501-77',
    name: '77% Pure 7OH Powder',
    sub: '7OH reference material',
    cat: 'powder', strength: 'pure', tone: 't1',
    price: 50, count: 'Sold per gram',
    mg: '77% 7OH', purity: 'Lab-tested', form: 'Loose powder',
    rating: 4.8, reviews: 9,
    blurb: 'A 77% pure 7-hydroxymitragynine powder for laboratory reference and analytical study. Verified purity, shipped domestically from BC.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'powder-7oh-83', img: '/products/powder-7oh-83.webp', batch: 'POW-2502-83',
    name: '83% Pure 7OH Powder',
    sub: '7OH reference material',
    cat: 'powder', strength: 'pure', tone: 't5',
    price: 55, count: 'Sold per gram',
    mg: '83% 7OH', purity: 'Lab-tested', form: 'Loose powder',
    rating: 4.8, reviews: 11,
    blurb: 'An 83% pure 7OH powder for reproducible analytical reference work. Independently tested for purity and alkaloid content.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
  {
    id: 'powder-7oh-93', img: '/products/powder-7oh-93.webp', batch: 'POW-2503-93',
    name: '93% Pure 7OH Powder',
    sub: 'Highest-purity 7OH reference',
    cat: 'powder', strength: 'pure', tone: 't6',
    price: 65, count: 'Sold per gram',
    mg: '93% 7OH', purity: 'Lab-tested', form: 'Loose powder',
    stock: 0,
    rating: 4.9, reviews: 23,
    badge: 'Highest purity',
    blurb: 'Our highest-purity 93% 7OH powder, for analytical reference requiring the most consistent and reproducible material. Lab-verified, made in Canada.',
    use: 'Analytical & research use only',
    serving: 'Not for human consumption',
  },
];

export const FAQ = [
  {
    q: 'Is 7OH legal in Canada?',
    a: "7-hydroxymitragynine is not listed as a controlled substance under Canada's Controlled Drugs and Substances Act (CDSA), so it is not illegal to purchase or possess for research purposes. It is not approved for human consumption. Provincial laws vary and can change — confirm the rules where you are.",
  },
  {
    q: 'What are these products for?',
    a: 'They are research-grade reference materials for analytical and laboratory use only. They are not food, drugs, or supplements, and are not intended for human consumption.',
  },
  {
    q: "What does 'lab tested' mean here?",
    a: 'Each batch is tested for purity before it ships, so the alkaloid content is verified and consistent — essential for accurate, reproducible research results.',
  },
  {
    q: 'What strengths and formats do you offer?',
    a: 'Calibrated 15, 30, and 50 mg 7OH tablets in several flavors, a 100 mg Mitragynine tablet, full-spectrum and high-purity Mitragynine powders, and 77–93% pure 7OH reference powders.',
  },
  {
    q: 'Where do you ship from?',
    a: 'All orders are processed and shipped domestically from British Columbia, within Canada, for fast and dependable delivery without border fees or USD exchange.',
  },
  {
    q: 'How should material be stored?',
    a: "Keep sealed, cool, dark, and away from moisture, labelled with batch and date. Follow your lab's standard handling and safety procedures.",
  },
];

export const EDU = {
  dosing: [
    { range: 'PPE',   label: 'Always',      note: "Handle with gloves and eye protection in a ventilated space, following your lab's standard operating procedures." },
    { range: 'Store', label: 'Cool & dark',  note: 'Keep sealed and away from light and moisture. Label with batch number and date for traceability.' },
    { range: 'Measure', label: 'By mass',    note: 'Use a calibrated analytical balance. Never estimate research-grade material by eye.' },
    { range: 'Not for', label: 'Consumption', note: 'All materials are for analytical and laboratory use only — never for human or animal use.' },
  ],
  rules: [
    { t: 'Research use only',           d: 'Our 7OH is supplied for controlled laboratory environments and analytical study. It is not a supplement, food, or drug, and is not for human consumption.' },
    { t: 'Higher purity, cleaner results', d: "Higher-purity material leads to more predictable, reproducible results. Match the grade to your protocol's requirements." },
    { t: 'Follow institutional protocols', d: "Quantities and procedures depend on your study design. Always follow your institution's safety and handling guidelines." },
    { t: 'Use protective equipment',    d: "Standard PPE, proper ventilation, and your lab's health and safety procedures apply when handling any research chemical." },
    { t: 'Know the legal status',       d: "7OH is not listed under Canada's Controlled Drugs and Substances Act, but laws vary by province and change over time. Confirm the rules where you are." },
    { t: 'Effects remain under study',  d: "7OH's full range of effects is still being investigated. Findings are relevant only in controlled research, not as evidence of safety for consumption." },
  ],
  alkaloids: [
    { name: '7-hydroxymitragynine', pct: 'up to 93%', role: 'The primary research compound. Available as calibrated tablets and high-purity reference powders.' },
    { name: 'Mitragynine',          pct: '43–95%',     role: 'Offered as full-spectrum and high-purity powders, plus a 100 mg reference tablet, for comparative work.' },
    { name: 'Verified before shipping', pct: '100%',   role: 'Every batch is lab-tested for purity so reference material stays consistent batch to batch.' },
  ],
  coa: [
    { batch: '50mg-OR', product: '50 mg 7OH Tablet — Orange',        mit: '50 mg', metals: 'Pass', micro: 'Pass' },
    { batch: '30mg-BR', product: '30 mg 7OH Tablet — Blue Raspberry', mit: '30 mg', metals: 'Pass', micro: 'Pass' },
    { batch: 'P93',     product: '93% Pure 7OH Powder',               mit: '93%',   metals: 'Pass', micro: 'Pass' },
    { batch: 'MIT95',   product: '95% Mitragynine Powder',             mit: '95%',   metals: 'Pass', micro: 'Pass' },
  ],
};

export const FEATURED_IDS = ['berry-cherry-15', 'blue-razz-30', 'orange-50', 'powder-7oh-77'];

// Best sellers only — cap the storefront at 10 (top by review volume).
// Data for the others is kept so existing links/pages don't break; they're
// just not surfaced in the catalog grid.
// Curated storefront catalog — the products shown in the shop (10 SKUs:
// 6 tablets + 2 powders + Full-Spectrum Mint + Lemon 100mg). Everything else
// stays in PRODUCTS so its /product page and existing links keep working, but
// it's hidden from the grid. To show/hide a product, just edit this list —
// no other changes needed.
export const CATALOG_IDS = [
  'berry-cherry-15', 'grape-15', 'fullspectrum-mint-15',
  'blue-razz-30', 'strawberry-lime-30',
  'orange-50', 'fruit-punch-50',
  'lemon-mit-100',
  'mit-fullspectrum-43', 'powder-7oh-77',
];

// Back-compat alias; isBestSeller now means "surfaced in the catalog".
export const BESTSELLER_IDS = CATALOG_IDS;
export const isBestSeller = (id: string) => CATALOG_IDS.includes(id);
export const isInCatalog = (id: string) => CATALOG_IDS.includes(id);

// ── Multi-pack pricing ───────────────────────────────────────────────
// Bulk-discount tiers applied to tablet products, shown as clickable blocks
// (no dropdowns). Server-authoritative: BOTH the cart total and the Stripe
// checkout line items are computed from packPrice(), so customers can never
// be charged a client-forged amount.
export interface PackTier { qty: number; label: string; off: number; }

export const PACK_TIERS: PackTier[] = [
  { qty: 1,  label: 'Single',  off: 0 },
  { qty: 10, label: '10-pack', off: 0.07 },
  { qty: 30, label: '30-pack', off: 0.17 },
  { qty: 60, label: '60-pack', off: 0.22 },
];

// Which products offer packs (tablets). Powders are sold per gram — no packs.
export function productSupportsPacks(p: Product): boolean {
  return p.cat === 'tab7oh';
}

// Total price (to the cent) for one pack of `tierQty` units at per-unit `base`.
export function packPrice(base: number, tierQty: number): number {
  const tier = PACK_TIERS.find(t => t.qty === tierQty) ?? PACK_TIERS[0];
  return Math.round(base * tier.qty * (1 - tier.off) * 100) / 100;
}

export function packTierLabel(tierQty: number): string {
  return PACK_TIERS.find(t => t.qty === tierQty)?.label ?? `${tierQty}-pack`;
}
