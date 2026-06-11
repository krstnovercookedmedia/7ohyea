/* ============================================================
   7OHYEA — Data: 7OH tablet products, strengths, education
   Canadian (BC) · for laboratory & research use
   ============================================================ */

const CATEGORIES = [
  { id: "all",     label: "All products" },
  { id: "tab7oh",  label: "7OH tablets" },
  { id: "mit",     label: "Mitragynine" },
  { id: "powder",  label: "7OH powder" },
];

/* Products are differentiated by 7OH strength per tablet, not by leaf vein.
   Colour escalates with potency as a built-in caution cue. */
const STRENGTHS = {
  s15:  { label: "15 mg", mg: 15, dot: "vein-green", note: "lowest" },
  s30:  { label: "30 mg", mg: 30, dot: "vein-gold",  note: "mid" },
  s50:  { label: "50 mg", mg: 50, dot: "vein-red",   note: "highest" },
  pure: { label: "Powder", mg: 0, dot: "vein-gold",  note: "research grade" },
};

const PRODUCTS = [
  {
    id: "berry-cherry-15",
    name: "15 mg 7OH Tablet — Berry Cherry",
    sub: "Lowest strength · flavored",
    cat: "tab7oh", strength: "s15", tone: "t6",
    price: 3, compareAt: 3.5, count: "Single tablet · 15 mg 7OH",
    mg: "15 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.9, reviews: 0,
    badge: "On sale",
    blurb: "A calibrated 15 mg 7-hydroxymitragynine reference tablet in a Berry Cherry profile. Research-grade and lab-tested for consistent, reproducible alkaloid content batch to batch.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "grape-15",
    name: "15 mg 7OH Tablet — Grape",
    sub: "Lowest strength · flavored",
    cat: "tab7oh", strength: "s15", tone: "t3",
    price: 3, compareAt: 3.5, count: "Single tablet · 15 mg 7OH",
    mg: "15 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.8, reviews: 0,
    badge: "On sale",
    blurb: "A calibrated 15 mg 7OH reference tablet in a Grape profile. Lab-tested for purity and consistent strength, made for controlled study workflows.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "blue-razz-30",
    name: "30 mg 7OH Tablet — Blue Raspberry",
    sub: "Mid strength · flavored",
    cat: "tab7oh", strength: "s30", tone: "t2",
    price: 6, compareAt: 7, count: "Single tablet · 30 mg 7OH",
    mg: "30 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.9, reviews: 0,
    badge: "10% off",
    blurb: "Our 30 mg 7OH reference tablet in a Blue Raspberry profile. Calibrated strength and verified purity for reproducible analytical work.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "strawberry-lime-30",
    name: "30 mg 7OH Tablet — Strawberry Lime",
    sub: "Mid strength · flavored",
    cat: "tab7oh", strength: "s30", tone: "t1",
    price: 6, compareAt: 7, count: "Single tablet · 30 mg 7OH",
    mg: "30 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.8, reviews: 0,
    badge: "On sale",
    blurb: "A 30 mg 7OH reference tablet in a Strawberry Lime profile. Lab-tested, consistent, and made for controlled research environments.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "lime-30",
    name: "30 mg 7OH Tablet — Lime",
    sub: "Mid strength · flavored",
    cat: "tab7oh", strength: "s30", tone: "t4",
    price: 6, compareAt: 7, count: "Single tablet · 30 mg 7OH",
    mg: "30 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.7, reviews: 0,
    badge: "On sale",
    blurb: "A 30 mg 7OH reference tablet in a Lime profile. Standardized strength and verified alkaloid content for reproducible study results.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "orange-50",
    name: "50 mg 7OH Tablet — Orange",
    sub: "Highest strength · flavored",
    cat: "tab7oh", strength: "s50", tone: "t5",
    price: 9, compareAt: 10, count: "Single tablet · 50 mg 7OH",
    mg: "50 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.8, reviews: 0,
    badge: "Highest strength",
    blurb: "Our highest-strength 50 mg 7OH reference tablet in an Orange profile. Calibrated for protocols that require a larger, consistent reference dose.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "fruit-punch-50",
    name: "50 mg 7OH Tablet — Fruit Punch",
    sub: "Highest strength · flavored",
    cat: "tab7oh", strength: "s50", tone: "t6",
    price: 9, compareAt: 10, count: "Single tablet · 50 mg 7OH",
    mg: "50 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.8, reviews: 0,
    badge: "Highest strength",
    blurb: "A 50 mg 7OH reference tablet in a Fruit Punch profile. Verified purity and reproducible strength for demanding analytical workflows.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "lemon-mit-100",
    name: "100 mg Mitragynine Tablet — Lemon",
    sub: "Mitragynine reference · flavored",
    cat: "mit", strength: "pure", tone: "t4",
    price: 2.4, compareAt: 3.5, count: "Single tablet · 100 mg mitragynine",
    mg: "100 mg", purity: "Lab-tested", form: "Pressed tablet",
    rating: 4.7, reviews: 0,
    badge: "On sale",
    blurb: "A 100 mg mitragynine extract reference tablet in a Lemon profile. Lab-tested for consistent mitragynine content in comparative studies.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "mit-fullspectrum-43",
    name: "43% Mitragynine \"Full Spectrum\" Powder",
    sub: "Full-spectrum reference material",
    cat: "mit", strength: "pure", tone: "t3",
    price: 6.75, count: "Sold per gram",
    mg: "43% MIT", purity: "Lab-tested", form: "Loose powder",
    rating: 4.8, reviews: 0,
    badge: "New",
    blurb: "A 43% mitragynine full-spectrum powder for method development and comparative analysis. Domestic, lab-verified reference material.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "mit-95",
    name: "95% Mitragynine Powder",
    sub: "High-purity reference material",
    cat: "mit", strength: "pure", tone: "t2",
    price: 13.5, count: "Sold per gram",
    mg: "95% MIT", purity: "Lab-tested", form: "Loose powder",
    rating: 4.9, reviews: 0,
    blurb: "A 95% pure mitragynine powder for analytical reference and method validation. Rigorously tested for purity and consistency.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "powder-7oh-77",
    name: "77% Pure 7OH Powder",
    sub: "7OH reference material",
    cat: "powder", strength: "pure", tone: "t1",
    price: 50, count: "Sold per gram",
    mg: "77% 7OH", purity: "Lab-tested", form: "Loose powder",
    rating: 4.8, reviews: 0,
    blurb: "A 77% pure 7-hydroxymitragynine powder for laboratory reference and analytical study. Verified purity, shipped domestically from BC.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "powder-7oh-83",
    name: "83% Pure 7OH Powder",
    sub: "7OH reference material",
    cat: "powder", strength: "pure", tone: "t5",
    price: 55, count: "Sold per gram",
    mg: "83% 7OH", purity: "Lab-tested", form: "Loose powder",
    rating: 4.8, reviews: 0,
    blurb: "An 83% pure 7OH powder for reproducible analytical reference work. Independently tested for purity and alkaloid content.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
  {
    id: "powder-7oh-93",
    name: "93% Pure 7OH Powder",
    sub: "Highest-purity 7OH reference",
    cat: "powder", strength: "pure", tone: "t6",
    price: 65, count: "Sold per gram",
    mg: "93% 7OH", purity: "Lab-tested", form: "Loose powder",
    rating: 4.9, reviews: 0,
    badge: "Highest purity",
    blurb: "Our highest-purity 93% 7OH powder, for analytical reference requiring the most consistent and reproducible material. Lab-verified, made in Canada.",
    use: "Analytical & research use only",
    serving: "Not for human consumption",
  },
];

const REASSURANCE = [
  { k: "Third-party lab tested", v: "Every batch screened for 7OH content, heavy metals & microbials" },
  { k: "Potency on the label", v: "Exact milligrams per tablet, linked to its certificate" },
  { k: "Ships fast from Canada", v: "Plain packaging · domestic delivery, no border fees" },
  { k: "No medical claims", v: "We share information, not promises — your clinician knows you best" },
];

/* Education / harm-reduction — dosing in mg for concentrated 7OH */
const EDU = {
  dosing: [
    { range: "1–3 mg", label: "Threshold", note: "Where first-timers should begin — often half a tablet. Wait 45 minutes before deciding anything." },
    { range: "3–6 mg", label: "Low / common", note: "Typical comfort range for daytime discomfort once you know how you respond." },
    { range: "6–10 mg", label: "Moderate", note: "More noticeable. Reserve for experience, never to start." },
    { range: "10 mg +", label: "Caution", note: "Sharply higher risk of dependence & tolerance. We don't recommend it." },
  ],
  rules: [
    { t: "Start low, go slow", d: "Begin at the lowest strength — half a 5 mg tablet for many people — and wait a full 45 minutes before more. With concentrated 7OH, potency is a reason to slow down, not speed up." },
    { t: "Respect the concentration", d: "These are purified 7OH tablets, not raw leaf. A milligram is meaningful. Never assume a powder dose translates to a tablet." },
    { t: "Not every day", d: "Daily use is how dependence starts, and 7OH builds tolerance fast. Build in rest days to keep your baseline honest." },
    { t: "Never mix downers", d: "Avoid combining with alcohol, opioids, or benzodiazepines. Most serious reports involve another substance." },
    { t: "Talk to your clinician", d: "Especially if you're pregnant, on medication, or managing a health condition. Bring our lab reports to the conversation." },
    { t: "Know the signs", d: "Cravings, using more to feel the same, or withdrawal between doses are signals to pause and seek support." },
  ],
  /* What's actually in the tablet (reframed from whole-leaf alkaloids) */
  alkaloids: [
    { name: "7-hydroxymitragynine", pct: "≥98%", role: "The purified, standardized active. Every tablet states its milligrams so the dose is exact and repeatable." },
    { name: "Pressing agents", pct: "~2%", role: "Pharma-grade binders that hold the tablet together — inert and non-psychoactive." },
    { name: "Added fillers", pct: "0%", role: "No dyes, no mystery powders, no spiking. What's on the label is what's in the tablet." },
  ],
};

const FAQ = [
  { q: "Is this legal where I live?", a: "Legality varies across Canada by province and municipality. We ship within Canada only and can't ship where these products are restricted. It's your responsibility to confirm the rules where you live before ordering." },
  { q: "Will you tell me what dose to take?", a: "No — and be wary of anyone who does. We share general milligram ranges and our lab data so you can make an informed choice with your clinician. Everyone's response differs, and 7OH is potent." },
  { q: "What does 'lab tested' actually mean?", a: "Each batch goes to an independent lab for 7OH quantification, purity, heavy metals, and microbial screening. The certificate (COA) is linked on every product and matched to your batch number." },
  { q: "Why tablets instead of powder?", a: "A pressed tablet is a known, repeatable dose. With something as concentrated as 7OH, a fixed milligram amount is far safer than eyeballing a potent powder." },
  { q: "Can this help me get off opioids?", a: "We can't make that claim, and we won't. Some people explore 7OH as part of harm reduction, but that's a decision for you and a medical professional. We've linked Canadian support resources below." },
  { q: "How should I store it?", a: "Cool, dark, sealed, and away from children. Keep tablets in their original light-blocking packaging to preserve potency." },
];

/* ============================================================
   CONTENT STORE
   Lets a non-technical teammate add products & blog posts through
   the built-in "Manage content" screen — no code required.
   Custom items are saved in the browser (localStorage) and merged
   with the built-in catalog above when the site loads.
   ============================================================ */
const CUSTOM_PRODUCTS_KEY = "7oh_custom_products";
const CUSTOM_POSTS_KEY    = "7oh_custom_posts";

function slugify(s) {
  return (s || "").toString().toLowerCase().trim()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || ("item-" + Date.now());
}
function loadCustom(key) {
  try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; }
}
function saveCustom(key, arr) {
  try { localStorage.setItem(key, JSON.stringify(arr)); return true; }
  catch (e) { alert("Couldn't save — the browser's storage may be full. Try a smaller image."); return false; }
}
function notifyContentChanged() { window.dispatchEvent(new Event("content-changed")); }

/* ---- products ---- */
function customProducts() { return loadCustom(CUSTOM_PRODUCTS_KEY); }
function uniqueProductId(name, keepId) {
  if (keepId) return keepId;
  let base = slugify(name), id = base, n = 2;
  while (PRODUCTS.some(p => p.id === id)) id = base + "-" + n++;
  return id;
}
function saveProduct(prod) {
  const list = loadCustom(CUSTOM_PRODUCTS_KEY);
  const i = list.findIndex(p => p.id === prod.id);
  if (i >= 0) list[i] = prod; else list.push(prod);
  if (!saveCustom(CUSTOM_PRODUCTS_KEY, list)) return false;
  const j = PRODUCTS.findIndex(p => p.id === prod.id);
  if (j >= 0) PRODUCTS[j] = { ...prod, _custom: true }; else PRODUCTS.push({ ...prod, _custom: true });
  notifyContentChanged();
  return true;
}
function deleteProduct(id) {
  saveCustom(CUSTOM_PRODUCTS_KEY, loadCustom(CUSTOM_PRODUCTS_KEY).filter(p => p.id !== id));
  const j = PRODUCTS.findIndex(p => p.id === id);
  if (j >= 0) PRODUCTS.splice(j, 1);
  notifyContentChanged();
}

/* ---- blog posts (POSTS array lives in pages-blog.jsx; mutate it live if present) ---- */
function customPosts() { return loadCustom(CUSTOM_POSTS_KEY); }
function uniquePostId(title, keepId) {
  if (keepId) return keepId;
  const taken = id => (window.POSTS || []).some(p => p.id === id) || customPosts().some(p => p.id === id);
  let base = slugify(title), id = base, n = 2;
  while (taken(id)) id = base + "-" + n++;
  return id;
}
function savePost(post) {
  const list = loadCustom(CUSTOM_POSTS_KEY);
  const i = list.findIndex(p => p.id === post.id);
  if (i >= 0) list[i] = post; else list.push(post);
  if (!saveCustom(CUSTOM_POSTS_KEY, list)) return false;
  if (window.POSTS) {
    const j = window.POSTS.findIndex(p => p.id === post.id);
    if (j >= 0) window.POSTS[j] = { ...post, _custom: true }; else window.POSTS.push({ ...post, _custom: true });
  }
  notifyContentChanged();
  return true;
}
function deletePost(id) {
  saveCustom(CUSTOM_POSTS_KEY, loadCustom(CUSTOM_POSTS_KEY).filter(p => p.id !== id));
  if (window.POSTS) {
    const j = window.POSTS.findIndex(p => p.id === id);
    if (j >= 0) window.POSTS.splice(j, 1);
  }
  notifyContentChanged();
}

/* merge saved custom products into the live catalog now */
customProducts().forEach(p => { if (!PRODUCTS.some(x => x.id === p.id)) PRODUCTS.push({ ...p, _custom: true }); });

Object.assign(window, {
  CATEGORIES, STRENGTHS, PRODUCTS, REASSURANCE, EDU, FAQ,
  slugify, customProducts, uniqueProductId, saveProduct, deleteProduct,
  customPosts, uniquePostId, savePost, deletePost, CUSTOM_POSTS_KEY,
});
