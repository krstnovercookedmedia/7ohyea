// The one-click repair for article covers that live on somebody else's site.
//
// 🔑 **This is the BACKLOG, and that framing is the whole design.** The ingest
// already copies a hero image onto our storage before it writes the row, so
// every article published from now on is correct with nobody pressing
// anything. What this button reaches is the ones stored before that shipped.
//
// 🔴 **The original address is what makes them recoverable at all.** The repair
// that stopped the broken icons changed only what is *drawn* — nothing
// overwrote `blog_posts.img` — which is why a real picture is still one fetch
// away, and why a FAILED copy here must leave the row exactly as it found it.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { postsNeedingCover, describeCoverRun } from './blogCoverFix';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const noComments = (s: string) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const ROUTE = read('src/app/api/admin/blog/covers/route.ts');
const PANEL = read('src/app/admin/page.tsx');
const BLOG_ROUTE = read('src/app/api/admin/blog/route.ts');

const OURS = 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/blog-x-1234567890.webp';
const FOREIGN = 'https://cdn.babylovegrowth.ai/covers/what-is-7oh.png';

describe('which articles it touches', () => {
  it('🔴 an EMPTY cover is not broken and is never picked up', () => {
    // Null or '' means "no cover chosen" — the field's own Remove button
    // writes '' — and `blogImage()` answers with the id-keyed map or the
    // default photo. That is the designed behaviour for the six shipped
    // articles and for anything blanked on purpose; repairing it would invent
    // a cover for a post meant not to have one.
    expect(postsNeedingCover([
      { id: 'a', img: null },
      { id: 'b', img: '' },
      { id: 'c', img: '   ' },
    ])).toEqual([]);
  });

  it('🔴 a LOCAL path is fine and is never picked up', () => {
    // `2026_08_blog_cover_images.sql` gave four imported articles brand
    // photography from `public/`, and those render perfectly.
    expect(postsNeedingCover([{ id: 'a', img: '/photos/car-red-pouch.webp' }])).toEqual([]);
  });

  it('🔴 one already on OUR storage is never re-copied', () => {
    // The property that makes the button safe to press twice — and that makes
    // the route re-entrant with no cursor, since a repaired post simply stops
    // matching.
    expect(postsNeedingCover([{ id: 'a', img: OURS }])).toEqual([]);
  });

  it('🔴 a foreign host IS picked up', () => {
    const out = postsNeedingCover([{ id: 'a', img: FOREIGN }, { id: 'b', img: OURS }]);
    expect(out.map(p => p.id)).toEqual(['a']);
  });

  it('⚠️ and so is an http:// or malformed one', () => {
    // `canRenderImage` is the single predicate `blogImage()` and `ProductCard`
    // read, so anything it refuses is showing a brand photo right now.
    const out = postsNeedingCover([
      { id: 'insecure', img: 'http://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/x.webp' },
      { id: 'junk', img: 'not-a-url' },
      { id: 'protocolless', img: '//evil.test/x.png' },
    ]);
    expect(out.map(p => p.id)).toEqual(['insecure', 'junk', 'protocolless']);
  });
});

describe('what it tells the owner', () => {
  it('🔴 states what was CHECKED, not just what was fixed', () => {
    // "Fixed 0" alone reads the same on a healthy blog and on a failed read.
    // The route refuses to answer at all in the second case; this sentence is
    // the half the owner sees.
    expect(describeCoverRun(39, [])).toMatch(/Checked 39 articles/);
    expect(describeCoverRun(39, [])).toMatch(/already on our storage/);
  });

  it('⚠️ counts failures separately from successes', () => {
    const s = describeCoverRun(39, [
      { id: 'a', title: 'A', ok: true, url: OURS },
      { id: 'b', title: 'B', ok: false, reason: 'gone' },
    ]);
    expect(s).toMatch(/Copied 1 cover\b/);
    expect(s).toMatch(/1 could not be copied/);
  });

  it('⚠️ singular and plural both read properly', () => {
    expect(describeCoverRun(1, [])).toMatch(/1 article —/);
    expect(describeCoverRun(2, [{ id: 'a', title: 'A', ok: true }])).toMatch(/Copied 1 cover /);
    expect(describeCoverRun(3, [
      { id: 'a', title: 'A', ok: true }, { id: 'b', title: 'B', ok: true },
    ])).toMatch(/Copied 2 covers/);
  });
});

describe('the route', () => {
  const src = noComments(ROUTE);

  it('🔴 checks the blog permission BEFORE it touches the service client', () => {
    // It bypasses RLS entirely — the `inquiries.test.ts` sweep's rule.
    const perm = src.indexOf("hasPerm(");
    const svc = src.indexOf('createServiceClient()');
    expect(perm).toBeGreaterThan(-1);
    expect(svc).toBeGreaterThan(perm);
  });

  it('🔴 a failed read is a 500, never an empty "nothing needed fixing"', () => {
    // The worst wrong answer this button can give: a clean bill of health
    // nobody earned, which is the one that gets believed. `dbFallback.ts`.
    expect(src).toMatch(/if \(error\)/);
    const onError = src.slice(src.indexOf('if (error)'));
    expect(onError).toMatch(/status:\s*500/);
    // And it must refuse before deciding anything.
    expect(src.indexOf('if (error)')).toBeLessThan(src.indexOf('postsNeedingCover('));
  });

  it('🔴 reads the table PAGED', () => {
    // A plain select is silently capped at 1000 rows, and a cap here reports
    // "every cover is fine" about articles it never looked at.
    expect(src).toMatch(/fetchAllRows</);
    expect(src).not.toMatch(/from\('blog_posts'\)\.select\([^)]*\)\.order\([^)]*\)\s*;/);
  });

  it('🔴 a FAILED copy leaves the row alone', () => {
    // Blanking `img` would destroy the original address — the only thing that
    // makes the picture recoverable — and turn a fixable article into a
    // permanent brand photo.
    const fail = src.slice(src.indexOf('if (!stored)'), src.indexOf('const { error: saveError }'));
    expect(fail).toMatch(/continue/);
    expect(fail).not.toMatch(/update\(/);
  });

  it('🔴 it never writes an empty img at all', () => {
    // The mutation that matters and that the slice above cannot see on its
    // own: the only update in this route sets the stored url.
    const updates = src.match(/\.update\(\{[^}]*\}\)/g) || [];
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatch(/img:\s*stored/);
  });

  it('🔴 the SAVE is checked — supabase-js returns an error, it does not throw', () => {
    // Unchecked, a copied image whose url never reached the row reads as a
    // success while the article keeps showing the brand photo, with the button
    // insisting it worked.
    expect(src).toMatch(/const \{ error: saveError \}\s*=\s*await sb/);
    const onSave = src.slice(src.indexOf('if (saveError)'));
    expect(onSave.slice(0, 400)).toMatch(/ok:\s*false/);
  });

  it('🔴 one article failing does not stop the rest', () => {
    // A backlog is repaired in one press or not at all, from the owner's side.
    //
    // ⚠️ Sliced to the LOOP'S OWN END, not to the end of the file: the route's
    // final `return NextResponse.json(...)` is its ordinary answer, and a
    // whole-file slice reported it as an early exit — this assertion failed
    // against perfectly correct code on its first run. Slice to the boundary
    // you mean.
    const from = src.indexOf('for (const post of needing)');
    const loop = src.slice(from, src.indexOf('\n  }', from) + 4);
    expect(loop).toMatch(/^for \(const post of needing\)/);
    expect((loop.match(/continue;/g) || []).length).toBeGreaterThanOrEqual(2);
    expect(loop).not.toMatch(/\breturn NextResponse/);
  });

  it('🔴 the budget is checked BEFORE each copy', () => {
    // Bounding the request rather than noticing it has already overrun. Each
    // copy is a fetch plus a re-encode plus an upload.
    const loop = src.slice(src.indexOf('for (const post of needing)'));
    const budget = loop.indexOf('BUDGET_MS');
    const copy = loop.indexOf('rehostHeroImage(');
    expect(budget).toBeGreaterThan(-1);
    expect(copy).toBeGreaterThan(budget);
    expect(src).toMatch(/maxDuration\s*=\s*60/);
  });

  it('⚠️ it names its own object with the blog prefix', () => {
    // One bucket holds covers and product photos; `ref` is the key hint the
    // caller builds, not an id the function reads.
    // ⚠️ Not `[^)]*` — the first argument is `(post.img || '').trim()`, which
    // contains a `)`, so that spelling matched nothing and failed against
    // correct code.
    expect(src).toMatch(/rehostHeroImage\([\s\S]{0,60}?`blog-\$\{post\.id\}`\)/);
  });

  it('🔴 it is its OWN route, not an action on /api/admin/blog', () => {
    // POST there inserts the request body straight into `blog_posts`, so a
    // flag distinguishing "make a post" from "repair the covers" is one
    // mis-shaped request from being the wrong operation.
    expect(noComments(BLOG_ROUTE)).not.toMatch(/cover|rehost/i);
  });
});

describe('the panel', () => {
  const section = (() => {
    const i = PANEL.indexOf('function BlogSection(');
    expect(i).toBeGreaterThan(-1);
    const j = PANEL.indexOf('\nfunction ', i + 1);
    expect(j, 'BlogSection has no following declaration to stop at').toBeGreaterThan(i);
    return PANEL.slice(i, j);
  })();
  const code = noComments(section);

  it('🔴 loops until the route says it is done', () => {
    // The route spends a budget and hands back `remaining`; stopping after one
    // call would leave a long backlog half repaired while reporting success.
    expect(code).toMatch(/d\.done/);
    expect(code).toMatch(/for \(let pass/);
  });

  it('🔴 checks res.ok — aFetch does not throw on a 4xx', () => {
    // Unchecked, a 500 from a failed read would be reported as "every cover is
    // already fine", the one answer that must never be invented.
    const fn = code.slice(code.indexOf('const fixCovers'));
    expect(fn).toMatch(/if \(!res\.ok\)/);
    expect(fn.indexOf('if (!res.ok)')).toBeLessThan(fn.indexOf('describeCoverRun('));
  });

  it('🔴 reloads the list afterwards', () => {
    // The thumbnails are drawn from `img`, so a repaired article keeps showing
    // the brand photo until the table is re-read — which reads as the button
    // having done nothing.
    const fn = code.slice(code.indexOf('const fixCovers'), code.indexOf('const set ='));
    expect(fn).toMatch(/await load\(\)/);
  });

  it('⚠️ a failure NAMES its article', () => {
    // "2 could not be copied" sends the owner through the whole list one at a
    // time. Each one is still openable, because a failed copy leaves the
    // original address on the row.
    expect(code).toMatch(/coverFails\.map/);
    expect(code).toMatch(/\{f\.title\}/);
  });

  it('⚠️ the button is disabled while it runs', () => {
    // Each press starts a fresh multi-pass run; two in flight would double
    // every count on screen.
    expect(code).toMatch(/onClick=\{\(\) => void fixCovers\(\)\}\s*disabled=\{fixing\}/);
  });

  it('🔴 the panel never imports the rehost itself', () => {
    // It reads the service key and imports sharp, and /admin is a client
    // component. Same rule as upload.ts vs uploadKey.ts.
    expect(PANEL).not.toMatch(/blogHero|rehostHeroImage/);
  });
});

describe('the shared module stays client-safe', () => {
  it('🔴 imports nothing but the one predicate', () => {
    // The admin panel renders `describeCoverRun`, so a `node:` import here
    // either fails the build or ships a polyfill to every visitor.
    const src = read('src/lib/blogCoverFix.ts');
    expect(src).not.toMatch(/from 'node:/);
    const imports = src.match(/^import .*$/gm) || [];
    expect(imports).toHaveLength(1);
    expect(imports[0]).toMatch(/from '\.\/upload'/);
  });
});
