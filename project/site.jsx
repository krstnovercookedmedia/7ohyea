/* ============================================================
   7OHYEA — Editable site content store
   Holds every major piece of site copy as a DEFAULT. A teammate
   edits these in the "Site content" tab; overrides are saved to
   the browser and deep-merged over the defaults on load, so the
   site looks identical until someone changes something.
   ============================================================ */

const SITE_KEY = "7oh_site";

const SITE_DEFAULTS = {
  banner: {
    enabled: false,
    text: "For laboratory & analytical research only — not for human consumption. Ships from British Columbia.",
  },
  home: {
    eyebrow: "Research-grade · made & shipped in British Columbia",
    headline: "7OH tablets for\nclinical research.",
    sub: "Research-grade, lab-tested 7-hydroxymitragynine in calibrated strengths for controlled studies and analytical work. Not intended for human consumption. Fast, domestic shipping from British Columbia.",
    ctaPrimary: "Shop the catalog",
    ctaSecondary: "About our 7OH",
    badgeTitle: "Lab-tested batches",
    badgeSub: "Verified purity · reference material",
    stats: [
      { n: "100%", l: "batches lab-tested" },
      { n: "15–50 mg", l: "calibrated tablet strengths" },
      { n: "BC", l: "shipped domestically in Canada" },
    ],
    posEyebrow: "Research use only",
    posTitle: "Reference material, not a product for people.",
    posBody: "Our 7OH is supplied strictly for controlled laboratory environments — calibrated strengths, verified purity, and consistent reproducibility for method development and comparative studies. It is not for human consumption.",
    posTags: ["Research-grade purity", "Lab-tested batches"],
    dosingEyebrow: "Handling reference",
    dosingTitle: "Built for reproducible lab work.",
    dosingBody: "Calibrated 15 mg, 30 mg, and 50 mg tablets give labs stable, reproducible alkaloid measurements across comparative studies and method development. Always follow your institution's handling and safety protocols.",
    dosingCta: "Read handling & purity notes",
  },
  reassurance: [
    { k: "Third-party lab tested", v: "Each batch verified for purity and alkaloid content before it ships" },
    { k: "Calibrated strengths", v: "15 / 30 / 50 mg tablets for reproducible reference measurements" },
    { k: "Ships from British Columbia", v: "Fast domestic delivery within Canada — no border fees or USD exchange" },
    { k: "Research use only", v: "Supplied for analytical and laboratory work — not for human consumption" },
  ],
  about: {
    heroTitle: "Premium-grade 7OH for research purposes, supplied from Canada.",
    paras: [
      "7OHYEA supplies research-grade 7-hydroxymitragynine (7OH) to teams across Canada for analytical and structured study environments. All materials are intended strictly for research and laboratory purposes — not for human consumption.",
      "7-hydroxymitragynine is a naturally occurring alkaloid found in the leaves of Mitragyna speciosa (kratom) and one of its most potent compounds. It is widely studied, but remains under research and is not approved for human consumption or medical use.",
      "We offer calibrated 15 mg, 30 mg, and 50 mg tablets, plus Mitragynine and high-purity 7OH reference powders, so labs have consistent material for comparative studies, method development, and reproducible alkaloid measurements. All orders are processed and shipped from British Columbia.",
    ],
    values: [
      { t: "Research-grade quality", d: "Superior purity, reliability, and consistency — the qualities accurate testing and analysis depend on." },
      { t: "Verified before it ships", d: "Each batch is rigorously tested for purity so your reference material is dependable, batch after batch." },
      { t: "Domestic, no border friction", d: "Processed and shipped from British Columbia for fast, dependable delivery within Canada." },
      { t: "Transparent & compliant", d: "Clear handling guidance and a research-only sale model that stays within Canadian regulations." },
    ],
    stats: [
      { n: "BC", l: "Processed & shipped in Canada" },
      { n: "100%", l: "Batches lab-tested for purity" },
      { n: "Research", l: "Use only — not for consumption" },
    ],
  },
  shipping: {
    heroTitle: "Ships fast from within Canada.",
    heroSub: "All orders are processed and shipped from British Columbia for fast, dependable domestic delivery — no border fees, no USD exchange, no month-long customs waits.",
    options: [
      { t: "Standard", d: "Canada-wide · 2–4 business days", p: "Calculated at checkout" },
      { t: "Express", d: "Canada-wide · 1–2 business days", p: "Calculated at checkout" },
      { t: "Local — British Columbia", d: "Often next-day within BC", p: "Calculated at checkout" },
    ],
    faqs: [
      { q: "Where do you ship from and to?", a: "All orders are processed and shipped domestically from British Columbia, within Canada. Domestic fulfillment keeps delivery fast and avoids border fees and USD exchange." },
      { q: "How is my order packaged?", a: "Materials are packaged discreetly and labelled with batch information for your records. An itemized receipt is included." },
      { q: "When does it ship?", a: "Orders placed on a business day are typically processed the same or next business day from British Columbia. Tracking is emailed once your order ships." },
      { q: "What is your return policy?", a: "Because these are research materials, opened items can't be returned. Unopened items in original packaging may be returned within 30 days, less shipping. Damaged or incorrect orders are replaced — contact us within 7 days." },
      { q: "Who can order?", a: "Products are sold for laboratory and research use only. By ordering you confirm the material is for research purposes, will be handled appropriately, and is legal to possess where you are." },
    ],
  },
  contact: {
    heroTitle: "Questions about an order or a batch? Get in touch.",
    heroSub: "Reach our team for questions about products, lab data, or your order. We answer every message — usually within one business day.",
    blocks: [
      { h: "Email", lines: ["7ohyea@gmail.com"] },
      { h: "Support", lines: ["Mon–Fri · business hours PT", "Replies within 1 business day"] },
      { h: "Based in", lines: ["British Columbia, Canada", "Shipping Canada-wide"] },
    ],
    supportTitle: "Research use only",
    supportBody: "Our products are supplied strictly for laboratory and analytical research, and are not intended for human consumption. Always follow local regulations and your lab's safety protocols.",
    supportLine: "7ohyea@gmail.com",
  },
  learn: {
    heroEyebrow: "Handling & purity",
    heroTitle: "What 7OH is, and how to handle it responsibly.",
    heroSub: "7-hydroxymitragynine is a potent alkaloid from Mitragyna speciosa, studied for its interaction with opioid receptors. It remains under research and is supplied here strictly for laboratory use — never for human consumption.",
    dosing: [
      { range: "PPE", label: "Always", note: "Handle with gloves and eye protection in a ventilated space, following your lab's standard operating procedures." },
      { range: "Store", label: "Cool & dark", note: "Keep sealed and away from light and moisture. Label with batch number and date for traceability." },
      { range: "Measure", label: "By mass", note: "Use a calibrated analytical balance. Never estimate research-grade material by eye." },
      { range: "Not for", label: "Consumption", note: "All materials are for analytical and laboratory use only — never for human or animal use." },
    ],
    rules: [
      { t: "Research use only", d: "Our 7OH is supplied for controlled laboratory environments and analytical study. It is not a supplement, food, or drug, and is not for human consumption." },
      { t: "Higher purity, cleaner results", d: "Higher-purity material leads to more predictable, reproducible results. Match the grade to your protocol's requirements." },
      { t: "Follow institutional protocols", d: "Quantities and procedures depend on your study design. Always follow your institution's safety and handling guidelines." },
      { t: "Use protective equipment", d: "Standard PPE, proper ventilation, and your lab's health and safety procedures apply when handling any research chemical." },
      { t: "Know the legal status", d: "7OH is not listed under Canada's Controlled Drugs and Substances Act, but laws vary by province and change over time. Confirm the rules where you are." },
      { t: "Effects remain under study", d: "7OH's full range of effects is still being investigated. Findings are relevant only in controlled research, not as evidence of safety for consumption." },
    ],
    alkaloids: [
      { name: "7-hydroxymitragynine", pct: "up to 93%", role: "The primary research compound. Available as calibrated tablets and high-purity reference powders." },
      { name: "Mitragynine", pct: "43–95%", role: "Offered as full-spectrum and high-purity powders, plus a 100 mg reference tablet, for comparative work." },
      { name: "Verified before shipping", pct: "100%", role: "Every batch is lab-tested for purity so reference material stays consistent batch to batch." },
    ],
    coa: [
      { batch: "50mg-OR", product: "50 mg 7OH Tablet — Orange", mit: "50 mg", metals: "Pass", micro: "Pass" },
      { batch: "30mg-BR", product: "30 mg 7OH Tablet — Blue Raspberry", mit: "30 mg", metals: "Pass", micro: "Pass" },
      { batch: "P93", product: "93% Pure 7OH Powder", mit: "93%", metals: "Pass", micro: "Pass" },
      { batch: "MIT95", product: "95% Mitragynine Powder", mit: "95%", metals: "Pass", micro: "Pass" },
    ],
  },
  faq: [
    { q: "Is 7OH legal in Canada?", a: "7-hydroxymitragynine is not listed as a controlled substance under Canada's Controlled Drugs and Substances Act (CDSA), so it is not illegal to purchase or possess for research purposes. It is not approved for human consumption. Provincial laws vary and can change — confirm the rules where you are." },
    { q: "What are these products for?", a: "They are research-grade reference materials for analytical and laboratory use only. They are not food, drugs, or supplements, and are not intended for human consumption." },
    { q: "What does 'lab tested' mean here?", a: "Each batch is tested for purity before it ships, so the alkaloid content is verified and consistent — essential for accurate, reproducible research results." },
    { q: "What strengths and formats do you offer?", a: "Calibrated 15, 30, and 50 mg 7OH tablets in several flavors, a 100 mg Mitragynine tablet, full-spectrum and high-purity Mitragynine powders, and 77–93% pure 7OH reference powders." },
    { q: "Where do you ship from?", a: "All orders are processed and shipped domestically from British Columbia, within Canada, for fast and dependable delivery without border fees or USD exchange." },
    { q: "How should material be stored?", a: "Keep sealed, cool, dark, and away from moisture, labelled with batch and date. Follow your lab's standard handling and safety procedures." },
  ],
  footer: {
    tagline: "Research-grade, lab-tested 7-hydroxymitragynine, supplied from British Columbia for analytical and laboratory use only. Not for human consumption.",
    legal: "© 2026 7OHYEA · British Columbia, Canada. Products are for laboratory and research use only and are not intended for human consumption, nor to diagnose, treat, cure, or prevent any disease.",
    notice: "Research use only · Ships within Canada",
  },
  terms: {
    lastUpdated: "2026",
    sections: [
      { h: "1. Eligibility & age", b: "You must be of legal age in your province of residence to purchase. By placing an order you confirm you meet this requirement and that the products are legal to possess where you live. We may decline or cancel orders that cannot be lawfully fulfilled." },
      { h: "2. Intended use — research only", b: "Products are sold strictly for laboratory, research, and analytical use. They are not food, drugs, or dietary supplements, are not approved by Health Canada or the FDA, are not intended for human or animal consumption, and are not intended to diagnose, treat, cure, or prevent any disease. You are responsible for handling and using products lawfully and safely." },
      { h: "3. No medical claims", b: "Nothing on this site constitutes medical advice or a representation that the products are safe for consumption. Educational and handling content is provided as a general reference for research use only." },
      { h: "4. Orders & pricing", b: "All prices are in Canadian dollars and may change without notice. We reserve the right to limit quantities, correct pricing errors, and refuse service. Title and risk of loss pass to you on delivery to the carrier." },
      { h: "5. Shipping", b: "We ship within Canada only. Delivery estimates are not guarantees. Carriers may require proof of age on delivery." },
      { h: "6. Returns", b: "Opened research materials are non-returnable for safety reasons. Unopened items may be returned within 30 days as described in our Shipping & Returns policy, which forms part of these terms." },
      { h: "7. Assumption of risk", b: "You acknowledge the products are research chemicals that carry inherent risks and must be handled only by appropriately equipped parties for research purposes. You assume full responsibility for their lawful and safe handling. To the maximum extent permitted by law, 7OHYEA's liability is limited to the amount you paid for the product at issue." },
      { h: "8. Governing law & disputes", b: "These terms are governed by the laws of British Columbia and the applicable laws of Canada. Disputes will be resolved in the courts of British Columbia, or by binding arbitration where permitted." },
      { h: "9. Changes", b: "We may update these terms at any time. Continued use of the site after changes constitutes acceptance of the revised terms." },
    ],
  },
};

/* deep merge: overrides win; arrays are taken wholesale from override if present */
function deepMerge(base, over) {
  if (Array.isArray(base)) return Array.isArray(over) ? over : base;
  if (base && typeof base === "object") {
    const out = { ...base };
    if (over && typeof over === "object") {
      for (const k of Object.keys(over)) out[k] = deepMerge(base[k], over[k]);
    }
    return out;
  }
  return over === undefined ? base : over;
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }

function loadSiteOverride() {
  try { return JSON.parse(localStorage.getItem(SITE_KEY) || "{}"); } catch { return {}; }
}
function buildSite() { return deepMerge(SITE_DEFAULTS, loadSiteOverride()); }

/* live, globally-readable content object */
window.SITE = buildSite();

/* save a full edited copy of the site content */
function saveSite(fullDraft) {
  try { localStorage.setItem(SITE_KEY, JSON.stringify(fullDraft)); }
  catch (e) { alert("Couldn't save — browser storage may be full."); return false; }
  window.SITE = deepMerge(SITE_DEFAULTS, fullDraft);
  window.dispatchEvent(new Event("content-changed"));
  return true;
}
function resetSite() {
  localStorage.removeItem(SITE_KEY);
  window.SITE = buildSite();
  window.dispatchEvent(new Event("content-changed"));
}

Object.assign(window, { SITE_DEFAULTS, buildSite, saveSite, resetSite, siteClone: clone });
