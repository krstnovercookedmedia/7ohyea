// An ingested article's cover photo must end up on OUR storage.
//
// Andrew, 2026-09-28: *"none of the article cover photos are showing up for
// some reason"* — every post written by the publishing tool rendered a
// broken-image icon on the blog index and on the article itself, while the
// Wix-imported posts beside them were fine.
//
// 🔑 **The mechanism, measured rather than reasoned about.** `next/image`
// refuses a host missing from `images.remotePatterns` BEFORE it fetches
// anything: against a real `next start`, `/_next/image?url=<foreign host>`
// answers **400 `"url" parameter is not allowed`**, while a URL on our own
// bucket gets past the allow-list (`"url" parameter is valid`). So the `<img>`
// rendered fine and pointed at a 400 — which is a broken icon, on a page whose
// whole value is search traffic.
//
// `/api/blog/ingest` wrote the tool's `heroImageUrl` straight into
// `blog_posts.img` with no rehost and no host check, so the fault was
// guaranteed for every article it published.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canRenderImage } from './upload';
import { blogImage, DEFAULT_BLOG_IMAGE, BLOG_IMAGES } from './blogImages';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const OURS = 'https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/x-abc123.webp';

describe('canRenderImage', () => {
  it('🔴 refuses a foreign host, however well-formed', () => {
    // The exact shape the publishing tool sends. It is a perfectly good URL —
    // which is why `isUsableImageRef` passes it and why this had to be a
    // second, stricter predicate rather than a fix to that one.
    for (const url of [
      'https://cdn.babylovegrowth.ai/hero.png',
      'https://images.unsplash.com/photo-123',
      'https://static.wixstatic.com/media/abc.jpg',
      // A look-alike host. `endsWith('.supabase.co')` is what refuses it; a
      // bare `includes('supabase.co')` would wave it straight through.
      'https://supabase.co.evil.test/storage/v1/object/public/x.webp',
    ]) {
      expect(canRenderImage(url), url).toBe(false);
    }
  });

  it('accepts our own bucket', () => {
    expect(canRenderImage(OURS)).toBe(true);
    // Any project ref, because a fresh project has a different one.
    expect(canRenderImage('https://abcdefgh.supabase.co/storage/v1/object/public/product-images/y.webp')).toBe(true);
  });

  it('⚠️ refuses a supabase host outside the PUBLIC object path', () => {
    // `remotePatterns` pins the pathname too. A signed or authenticated URL is
    // refused by the optimizer just as a foreign host is.
    expect(canRenderImage('https://abc.supabase.co/storage/v1/object/sign/product-images/y.webp')).toBe(false);
    expect(canRenderImage('https://abc.supabase.co/rest/v1/products')).toBe(false);
  });

  it('accepts local paths, which never reach the allow-list', () => {
    expect(canRenderImage('/photos/grass-blue-raspberry.webp')).toBe(true);
    expect(canRenderImage('/products/lime-30.webp')).toBe(true);
  });

  it('🔴 refuses a protocol-relative URL', () => {
    // `//evil.test/x.png` starts with a slash and is NOT local — the browser
    // resolves it against the current scheme and fetches somebody else's host.
    expect(canRenderImage('//evil.test/x.png')).toBe(false);
  });

  it('refuses the things that are not references at all', () => {
    for (const v of ['', '   ', 'hero.png', 'javascript:alert(1)', 'data:image/png;base64,AAAA',
      'http://insecure.test/x.png']) {
      expect(canRenderImage(v), JSON.stringify(v)).toBe(false);
    }
  });

  it('🔴 agrees with next.config.ts, which is the real allow-list', () => {
    // Two hand-written copies of one rule is the `trackingUrl()` failure. This
    // cannot be an import — `upload.ts` is read by the admin panel (a client
    // component) and the config pulls in the whole redirect map — so the test
    // is what ties them together. It fails the day somebody adds a host to one
    // and not the other, which would otherwise be silent in BOTH directions:
    // a widened config that this still refuses, or a widened predicate that
    // the optimizer still 400s.
    const cfg = read('next.config.ts');
    const block = cfg.slice(cfg.indexOf('remotePatterns'), cfg.indexOf('formats'));
    expect(block, 'remotePatterns moved — re-anchor this').toMatch(/hostname/);
    const hosts = [...block.matchAll(/hostname:\s*["']([^"']+)["']/g)].map(m => m[1]);
    const paths = [...block.matchAll(/pathname:\s*["']([^"']+)["']/g)].map(m => m[1]);
    expect(hosts, 'exactly one remote host is expected here').toEqual(['*.supabase.co']);
    expect(paths).toEqual(['/storage/v1/object/public/**']);
  });
});

describe('blogImage falls back rather than rendering a broken icon', () => {
  it('🔴 a stored URL the optimizer refuses falls through to a brand photo', () => {
    // This is what fixes the posts ALREADY in the database, with no re-ingest
    // and no backfill: they stop being broken the moment this deploys.
    expect(blogImage('some-agency-post', 'https://cdn.babylovegrowth.ai/hero.png'))
      .toBe(DEFAULT_BLOG_IMAGE);
  });

  it('a post that has a built-in picture keeps it', () => {
    expect(blogImage('what-is-7oh', 'https://cdn.babylovegrowth.ai/hero.png'))
      .toBe(BLOG_IMAGES['what-is-7oh']);
  });

  it('a rehosted URL is used as-is', () => {
    expect(blogImage('some-agency-post', OURS)).toBe(OURS);
  });
});

describe('the ingest rehosts before it writes', () => {
  const route = read('src/app/api/blog/ingest/route.ts');

  it('🔴 copies the hero onto our storage', () => {
    expect(route).toMatch(/rehostHeroImage\(/);
  });

  it('🔴 does it BEFORE the row is written', () => {
    // Writing first and rehosting after would leave the broken URL live for
    // however long the copy takes, and leave it permanently if the copy failed.
    const rehost = route.indexOf('rehostHeroImage(');
    const write = route.indexOf(".from('blog_posts')");
    expect(rehost).toBeGreaterThan(-1);
    expect(write).toBeGreaterThan(-1);
    expect(rehost).toBeLessThan(write);
  });

  it('🔴 stores the RESULT when the copy worked', () => {
    // The mutation that matters is unchanged: calling the rehost and then
    // ignoring what it returned. The post would look correct in the diff and
    // be broken on screen.
    //
    // ⚠️ Rewritten 2026-09-28 in the change that made it false. It required
    // the literal `parsed.post.img = await rehostHeroImage(…)`, i.e. it
    // **pinned the mechanism** — and that exact spelling is the bug fixed
    // below, since it also writes `null` back on a failure. The property is
    // the same and is still checked, one level up: whatever the copy returns
    // is what lands on the row.
    expect(route).toMatch(/const stored = await rehostHeroImage\(/);
    expect(route).toMatch(/parsed\.post\.img = stored/);
  });

  it('🔴 a FAILED copy leaves the original address on the row', () => {
    // Blanking it destroys the only thing that makes the real picture
    // recoverable, so a fixable article becomes a permanent brand photo with
    // nothing on any screen able to say what it should have been. The page
    // renders identically either way — `canRenderImage()` refuses the foreign
    // host — so the whole difference is whether /admin → Blog → Edit can still
    // finish the copy. This is what made the bulk repair button removable.
    expect(route).toMatch(/if \(stored\) parsed\.post\.img = stored/);
    expect(route).not.toMatch(/parsed\.post\.img\s*=\s*await rehostHeroImage\(/);
    expect(route).not.toMatch(/parsed\.post\.img\s*=\s*null/);
  });

  it('⚠️ never widens remotePatterns instead', () => {
    // The smaller diff and the wrong answer: it hotlinks a third party for
    // ever. All 80 Wix blog images had to be rehosted off static.wixstatic.com
    // for exactly this reason.
    const cfg = read('next.config.ts');
    expect(cfg).not.toMatch(/babylovegrowth|unsplash|wixstatic|cloudfront|cdn\./i);
  });
});

describe('rehostHeroImage is server-only and cannot fail an ingest', () => {
  const src = read('src/lib/blogHero.ts');

  it('🔴 returns null on every failure path rather than throwing', () => {
    // An article is the thing being published. Losing its cover costs a brand
    // photo in its place; throwing costs the article.
    expect(src).not.toMatch(/\bthrow\b/);
    const returns = [...src.matchAll(/return\s+([^;]+);/g)].map(m => m[1].trim());
    expect(returns.length).toBeGreaterThan(3);
    for (const r of returns) {
      expect(r === 'null' || r.startsWith('publicUrl('), `unexpected return: ${r}`).toBe(true);
    }
  });

  it('🔴 refuses anything but https', () => {
    // This server makes a request on behalf of whoever can reach the ingest
    // endpoint, so `file:`, `http:` and the rest are an SSRF shape.
    expect(src).toMatch(/protocol !== 'https:'/);
  });

  it('🔴 bounds both the wait and the size', () => {
    // A hung CDN otherwise holds the request until the platform kills it, and
    // a mistakenly-linked huge file is an out-of-memory kill rather than an
    // error anybody can read.
    expect(src).toMatch(/AbortController/);
    expect(src).toMatch(/MAX_BYTES/);
    expect(src).toMatch(/setTimeout\(/);
  });

  it('⚠️ re-encodes rather than storing the bytes as received', () => {
    // The same sharp pipeline the uploader runs: it is what proves the bytes
    // are really an image (a CDN serving an HTML error page with an image
    // content-type is caught here and nowhere else) and what strips metadata.
    expect(src).toMatch(/sharp\(/);
    expect(src).toMatch(/\.webp\(/);
  });

  it('🔴 is never imported by anything the browser loads', () => {
    // It reads the service key and imports sharp. `blogImages.ts` is read by
    // the admin panel, so an import there would drag both into the bundle —
    // the `upload.ts` / `uploadKey.ts` rule, with a far worse failure.
    expect(read('src/lib/blogImages.ts')).not.toMatch(/blogHero/);
    expect(read('src/components/BlogIndex.tsx')).not.toMatch(/blogHero/);
  });
});
