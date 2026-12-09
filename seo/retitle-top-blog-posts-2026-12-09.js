/**
 * Retitle 12 of the top-20 blog posts by Search Console impressions
 * (Sep 9 - Dec 7 2026). TITLES ONLY: body, excerpt and slug are untouched, so
 * URLs and rankings keep their content. Posts that already perform
 * (mitragynine-to-7oh-conversion, bulk purchasing, mgm-15, cost, best tablets,
 * suppliers, chain of custody, biosynthesis) are deliberately left alone.
 *
 * Each row only applies if the live title still equals OLD (skip if edited).
 * Paste into the console on a signed-in https://7ohyea.ca/admin tab; dry run
 * first, then change APPLY to true and paste again.
 */
const APPLY = false;
const CHANGES = [
  ['mgm-15-vs-7oh', 'MGM-15 vs 7-OH (2026): Differences and What the US Ban Means for Canada', 'MGM-15 vs 7-OH: Differences and Canadian Status (2026)'],
  ['buy-7oh-in-canada-a-complete-guide-to-research-grade7-hydroxymitragynine', 'Buy 7OH in Canada: A Complete Guide to Research-Grade 7-Hydroxymitragynine', "Buy 7-OH in Canada: A Research-Grade Buyer's Guide"],
  ['custom-7oh-dosage', 'Custom 7OH Tablet Formats for Canadian Labs: Specs, COAs and Ordering', 'Custom 7-OH Tablet Formats in Canada: Specs and COAs'],
  ['lod-and-loq', 'LOD and LOQ in Analytical Chemistry: A Lab Guide', 'LOD and LOQ: Definitions and How Labs Calculate Them'],
  ['reference-material-certification', 'Reference Material Certification: A Canadian Lab Guide', 'Certified Reference Materials: How Certification Works'],
  ['7oh-vs-7-hydroxymitragynine', '7OH vs 7-Hydroxymitragynine: Potency, Risks, and Canadian Law', '7-OH vs 7-Hydroxymitragynine: Are They the Same?'],
  ['7-hydroxymitragynine-degradation', 'Labs: 98.7 Minute Half Life Means 7-OH Artifact Risk', '7-OH Half-Life: Degradation and Lab Artifact Risk'],
  ['what-is7-hydroxymitragynine-7oh-a-complete-research-guide-for-canada', 'What Is 7-Hydroxymitragynine (7OH)? A Complete Research Guide for Canada', 'What Is 7-Hydroxymitragynine (7-OH)? A Research Guide'],
  ['can-you-order-7oh-online-in-canada-right-now-a-2026-legal-and-safety-guide', 'Can You Order 7OH Online in Canada Right Now? A 2026 Legal and Safety Guide', 'Can You Order 7-OH Online in Canada? 2026 Legal Guide'],
  ['analytical-balance-calibration', 'Analytical Balance Calibration: A Complete Lab Technician SOP', 'Analytical Balance Calibration: A Step-by-Step SOP'],
  ['7-hydroxymitragynine-pharmacology', 'Clinicians & researchers: 7-hydroxymitragynine pharmacology', '7-Hydroxymitragynine Pharmacology: A Research Overview'],
  ['7oh-tablet-dosages', '7OH Tablet Strengths for Labs: Choosing a Format for Calibration and QC', '7-OH Tablet Strengths for Labs: Choosing a Format'],
];

(async () => {
  const key = sessionStorage.getItem('7oh_admin_key');
  if (!key) return console.error('Not signed in to /admin in this tab.');
  const res = await fetch('/api/admin/blog', { headers: { 'x-admin-key': key } });
  if (!res.ok) return console.error('GET /api/admin/blog failed:', res.status);
  const { posts } = await res.json();
  const rows = [], todo = [];
  for (const [slug, oldT, newT] of CHANGES) {
    const p = posts.find(x => (x.slug ?? x.id) === slug);
    let status = 'will update';
    if (!p) status = 'SKIP: not found';
    else if (p.title === newT) status = 'already applied';
    else if (p.title !== oldT) status = 'SKIP: title edited since (live: ' + p.title + ')';
    else todo.push(p);
    rows.push({ slug, status, from: p?.title, to: newT, chars: newT.length });
  }
  console.table(rows);
  if (!APPLY) return console.log('%cDRY RUN - nothing written. Set APPLY = true to apply.', 'color:#b45309;font-weight:bold');
  for (const p of todo) {
    const newT = CHANGES.find(c => c[0] === (p.slug ?? p.id))[2];
    const r = await fetch('/api/admin/blog', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', 'x-admin-key': key },
      body: JSON.stringify({ id: p.id, title: newT }),
    });
    console.log((p.slug ?? p.id) + ': ' + (r.ok ? 'updated' : 'FAILED ' + r.status));
  }
})();
