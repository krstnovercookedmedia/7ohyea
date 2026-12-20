import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NOINDEX_BLOG_SLUGS, isNoindexBlogSlug, FRENCH_BLOG_SLUGS, isHiddenFromBlogList } from './blogNoindex';
import { STATIC_LASTMOD } from './sitemapDates';

const root = join(__dirname, '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
// Comments name the old `new Date()` and the old list; strip them so the
// prose explaining a bug is not read as the bug (the noComments() rule).
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const BRIEF = [
  'hazardous-materials-shipping-canada', 'temperature-controlled-shipping-canada',
  'remote-lab-shipping-canada', 'shipping-documentation-canada',
  'dissolution-apparatus-selection', 'assay-recovery-7oh', '7oh-handling-procedures',
  'standardiser-protocole-laboratoire', 'recuperation-echantillon-chimique',
  'repetabilite-reproductibilite-laboratoire', 'erreur-dilution-analytique',
  'validation-methode-analytique', 'contamination-etalon-analytique',
  'forced-degradation-studies', 'sigma-aldrich-alternatives',
];
const ENGLISH_BRIEF = [
  'hazardous-materials-shipping-canada', 'temperature-controlled-shipping-canada',
  'remote-lab-shipping-canada', 'shipping-documentation-canada',
  'dissolution-apparatus-selection', 'assay-recovery-7oh', '7oh-handling-procedures',
  'forced-degradation-studies', 'sigma-aldrich-alternatives',
];
// The French-language posts, hidden on the owner's word 2026-12-08.
const FRENCH = [
  'rendement-extraction-alcaloides',
  'resoudre-defaut-homogeneite-lot',
  'securite-etalon-alcaloide',
  'methode-des-ajouts-doses',
  'comprimes-de-mitragynine-recherche',
  'approvisionnement-etalons-laboratoire',
  'livraison-discrete-7oh-canada',
  'analyse-7-hydroxymitragynine',
  'signal-analytique-faible',
  'solvant-mitragynine',
  'conditionnement-7oh-laboratoire',
  'resultats-test-lot-chimique',
  'humidite-poudre-laboratoire',
  'livraison-rapide-7oh-canada',
  'standard-analytique-indisponible',
  'dosage-des-alcaloides',
  'materiaux-reference-certifies',
  'conformite-achat-chimique-canada',
  'poudre-mitragynine-analytique',
  'etalon-interne-chromatographie',
  'chromatographie-phase-inverse',
  'quantite-standard-necessaire',
  '7oh-produit-canadien',
  'certificat-analyse-7oh',
  '7oh-qualite-laboratoire',
  'conversion-concentration-molaire',
  'concentration-massique-definition',
  'reference-pour-etude-kratom',
  'poudre-7oh-laboratoire',
  'pic-chromatographique-deforme',
  'choisir-format-dosage-recherche',
  'preuve-test-laboratoire-tiers',
  'matiere-premiere-mitragynine',
  'valider-dosage-7oh',
  'erreur-de-pesee-poudre',
  'commande-7oh-laboratoire',
  'commande-mitragynine-laboratoire',
  'gestion-stock-etalons',
  // The eleven the 2026-12-08 sweep missed (found indexed 2026-12-21).
  'standardiser-dosage-alcaloides',
  'conditionnement-mitragynine-analytique',
  'formats-poudre-alcaloides',
  'protocole-etude-7oh',
  'remplacement-lot-etalon',
  'signal-chromatographique-instable',
  'ecart-controle-qualite-labo',
  'purete-7-hydroxymitragynine',
  'pesee-petite-quantite',
  'reactif-7-hydroxymitragynine',
  'choisir-etalon-7oh',
];
const KEEP_INDEXED = [
  'how-to-store-7oh-tablets', 'analytical-use-only-alkaloids',
  'laboratory-detection-methods-for-7-hydroxymitragynine-in-canada',
];

describe('blog noindex list (owner-approved 2026-11-28 brief)', () => {
  it('is exactly the thirteen brief slugs, forced-degradation-studies (2026-12-11), sigma-aldrich-alternatives (2026-12-18), plus the French posts', () => {
    expect([...NOINDEX_BLOG_SLUGS].sort()).toEqual([...BRIEF, ...FRENCH].sort());
    for (const s of [...BRIEF, ...FRENCH]) expect(isNoindexBlogSlug(s)).toBe(true);
    // The French list must not swallow an English post the brief keeps.
    for (const s of KEEP_INDEXED) expect(FRENCH).not.toContain(s);
  });

  it('never noindexes the three articles the brief keeps', () => {
    for (const s of KEEP_INDEXED) expect(isNoindexBlogSlug(s)).toBe(false);
  });

  it('the article metadata reads the shared list and sets index:false, follow:true', () => {
    const src = noComments(read('src/app/blog/[slug]/layout.tsx'));
    expect(src).toMatch(/from '@\/lib\/blogNoindex'/);
    expect(src).toMatch(/isNoindexBlogSlug\(slug\)\s*\?\s*\{\s*robots:\s*\{\s*index:\s*false,\s*follow:\s*true\s*\}\s*\}/);
    // The canonical stays — the page is unlisted, not moved.
    expect(src).toMatch(/alternates:\s*\{\s*canonical:\s*url\s*\}/);
  });

  it('the sitemap filters blog posts through the same list', () => {
    const src = noComments(read('src/app/sitemap.ts'));
    expect(src).toMatch(/from '@\/lib\/blogNoindex'/);
    expect(src).toMatch(/blogSlugs\.filter\(slug => !isNoindexBlogSlug\(slug\)( && !isRemovedBlogSlug\(slug\))?\)/);
    // No second hand-written copy of any slug.
    for (const s of BRIEF) expect(src).not.toContain(s);
  });
});

describe('sitemap static lastmod', () => {
  const src = noComments(read('src/app/sitemap.ts'));

  it('no static or city page uses a build/request timestamp', () => {
    expect(src).not.toMatch(/\bconst now\s*=\s*new Date\(\)/);
    expect(src).not.toMatch(/lastModified:\s*now\b/);
    const staticBlock = src.slice(src.indexOf('const staticPages'), src.indexOf('];', src.indexOf('const staticPages')));
    expect(staticBlock.length).toBeGreaterThan(200);
    expect(staticBlock).not.toMatch(/new Date\(/);
    const cityBlock = src.slice(src.indexOf('const cityPages'), src.indexOf('}));', src.indexOf('const cityPages')));
    expect(cityBlock).toMatch(/STATIC_LASTMOD\.cities/);
    expect(cityBlock).not.toMatch(/new Date\(/);
  });

  it('every static url has its own entry in STATIC_LASTMOD', () => {
    const paths = [...src.matchAll(/url: `\$\{BASE\}(\/[a-z0-9-]+)`, [^\n]*lastModified: STATIC_LASTMOD\['([^']+)'\]/g)];
    expect(paths.length).toBeGreaterThanOrEqual(14);
    for (const [, url, key] of paths) expect(key).toBe(url);
    expect(src).toMatch(/url: BASE, [^\n]*lastModified: STATIC_LASTMOD\['\/'\]/);
  });

  it('every date is a real past ISO calendar date', () => {
    for (const [k, v] of Object.entries(STATIC_LASTMOD)) {
      expect(v, k).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const d = new Date(`${v}T00:00:00Z`);
      expect(Number.isNaN(d.getTime()), k).toBe(false);
      expect(d.toISOString().slice(0, 10), k).toBe(v);
      expect(d.getTime(), k).toBeLessThanOrEqual(Date.now());
    }
  });
});

describe('2026_11_coa_post_wording.sql', () => {
  const sql = read('supabase/migrations/2026_11_coa_post_wording.sql');
  it('targets only how-to-read-coa and replaces both phrases', () => {
    expect(sql).toMatch(/where id = 'how-to-read-coa'/);
    expect(sql).toContain("replace(body, 'relaxation-associated strains', 'earthy, herbal profiles')");
    expect(sql).toContain("'citrusy, mood-lifting profiles', 'citrusy profiles'");
  });
  it('reports the row count and refuses to commit a partial fix', () => {
    expect(sql).toMatch(/get diagnostics changed = row_count/);
    expect(sql).toMatch(/raise notice/i);
    expect(sql).toMatch(/raise exception/i);
  });
  it('carries no -- comments (it is pasted into the Supabase editor)', () => {
    expect(sql).not.toMatch(/^\s*--/m);
  });
});

describe('French posts are off the blog list, not just out of the index (owner 2026-12-08)', () => {
  const FRENCH_FROM_BRIEF = BRIEF.filter(s => !ENGLISH_BRIEF.includes(s));
  it('hides every French post: the 6 from the brief plus the 38 added later', () => {
    expect([...FRENCH_BLOG_SLUGS].sort()).toEqual([...FRENCH_FROM_BRIEF, ...FRENCH].sort());
    for (const s of [...FRENCH_FROM_BRIEF, ...FRENCH]) expect(isHiddenFromBlogList(s)).toBe(true);
  });
  it('keeps the English posts on the list, including the noindexed ones', () => {
    for (const s of [...ENGLISH_BRIEF, ...KEEP_INDEXED]) expect(isHiddenFromBlogList(s)).toBe(false);
  });
  it('is applied on both list paths, and not on the single-article path', () => {
    expect(noComments(read('src/lib/blogPost.ts'))).toMatch(/isHiddenFromBlogList\(p\.id\)/);
    expect(noComments(read('src/app/api/blog/route.ts'))).toMatch(/isHiddenFromBlogList\(p\.id\)/);
    expect(noComments(read('src/app/api/blog/[slug]/route.ts'))).not.toMatch(/isHiddenFromBlogList/);
  });
});
