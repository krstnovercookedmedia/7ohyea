// Page metadata that only ever fails somewhere else.
//
// 🔴 Next's metadata does NOT deep-merge `openGraph`. A page that declares its
// own block REPLACES the root layout's entire object — images included. Ten
// pages did that without re-declaring `images`, so /shop, /blog, every blog
// article, /learn, /shipping, /contact, /wholesale, /partner, /terms and all
// thirteen city pages shared to Facebook, Slack, iMessage and WhatsApp as a
// bare text link with no card, while the home page and the product pages (which
// do set `images`) looked perfect.
//
// The reason it survived to launch week is the reason this test exists: nothing
// renders wrong on the site. You cannot see it by opening the page, only by
// pasting the URL into someone else's app. A static check is the only kind that
// catches it before a customer does.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { OG_IMAGE, absoluteImageUrl } from './seo';

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx$/.test(full) && !full.includes('.test.')) out.push(full);
  }
  return out;
}

const APP = join(process.cwd(), 'src/app');
// Comments stripped: this file's own prose and the notes added beside each fix
// quote the very shapes being searched for. Line comments first — see the header
// of testingCopy.test.ts for the stray `/*` that makes the other order swallow
// whole regions of a file.
const strip = (s: string) =>
  s.replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '');

const FILES = walk(APP).map(f => ({ f: f.replace(process.cwd() + '/', ''), src: strip(readFileSync(f, 'utf8')) }));

/** The body of a `<key>: { … }` object literal, brace-matched. */
function ogBlock(src: string, key = 'openGraph:'): string | null {
  const at = src.indexOf(key);
  if (at < 0) return null;
  const open = src.indexOf('{', at);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') { depth--; if (depth === 0) return src.slice(open, i + 1); }
  }
  return null;
}

describe('every page-level openGraph declares its own images', () => {
  const withOg = FILES.filter(({ src }) => /openGraph:/.test(src));

  it('found the pages that set openGraph at all', () => {
    // Guards against the sweep passing vacuously if the metadata moves or the
    // brace matcher stops finding blocks.
    expect(withOg.length).toBeGreaterThanOrEqual(10);
    for (const { f, src } of withOg) expect(ogBlock(src), `${f}: unparsed openGraph`).toBeTruthy();
  });

  it('🔴 none of them omits images', () => {
    const bad = withOg
      .filter(({ src }) => !/images\s*:/.test(ogBlock(src) || ''))
      .map(({ f }) => f);
    expect(bad, `these share with no image card:\n${bad.join('\n')}`).toEqual([]);
  });

  it('🔴 and none of them makes images CONDITIONAL', () => {
    // Mutation testing is what earned this one. The check above passes on
    //   ...(image ? { images: [{ url: image }] } : {})
    // because the string `images:` is right there — while the page still shares
    // with no card whenever the condition is false. That was the real state of
    // the product pages: eleven of the twelve products imported from Wix have
    // no photograph, so `image` was undefined and the spread collapsed to
    // nothing. A conditional image is the bug wearing the fix's clothes.
    const bad = withOg
      // No `s` flag — the project's TS target predates it, and `[^)]` already
      // matches newlines, so the character class does the job on its own.
      .filter(({ src }) => /\.\.\.\([^)]*\?[^)]*images/.test(ogBlock(src) || ''))
      .map(({ f }) => f);
    expect(bad, `images is conditional here — falsy means no card:\n${bad.join('\n')}`).toEqual([]);
  });

  it('the brand card is a real file the repo ships', () => {
    // A path that 404s is worse than no tag: the scraper shows a broken card.
    expect(OG_IMAGE.url).toBe('/og-image.png');
    expect(() => statSync(join(process.cwd(), 'public', 'og-image.png'))).not.toThrow();
    // 1200×630 is what every scraper crops to; a wrong ratio letterboxes.
    expect(OG_IMAGE.width).toBe(1200);
    expect(OG_IMAGE.height).toBe(630);
  });

  it('⚠️ a blog article shares its OWN cover, with the brand card only as a floor', () => {
    // The 39 imported posts exist to be found and passed around, so the picture
    // matters more here than anywhere. The fallback must stay: `blogImage()` can
    // resolve to a value `absoluteImageUrl()` rejects (anything that is not a
    // plain site-relative path or an https URL), and an empty og:image tag is
    // worse than the brand card.
    const a = FILES.find(({ f }) => f.endsWith('blog/[slug]/layout.tsx'))!;
    expect(a.src).toMatch(/images:\s*\[absoluteImageUrl\(blogImage\(post\.id, post\.img\)\) \?\? OG_IMAGE\]/);
    // …and the helper really does reject those, which is what makes the ?? live.
    expect(absoluteImageUrl('//evil.example/x.png')).toBeUndefined();
    expect(absoluteImageUrl('data:image/png;base64,AAA')).toBeUndefined();
    expect(absoluteImageUrl('')).toBeUndefined();
    expect(absoluteImageUrl('/photos/x.webp')).toBe('https://7ohyea.ca/photos/x.webp');
    expect(absoluteImageUrl('https://x.supabase.co/a.webp')).toBe('https://x.supabase.co/a.webp');
  });

  it('the title template is not applied twice', () => {
    // The root layout sets `template: '%s — 7OHYEA'`, so a page returning a
    // title that already carries the brand renders "X — 7OHYEA — 7OHYEA" —
    // which is exactly what all 17 product pages once did.
    //
    // ⚠️ `openGraph.title` and `twitter.title` are EXEMPT and must stay so:
    // neither is templated, so both carry the brand deliberately. Excluding
    // them is not a loophole — including them made this test fail on the root
    // layout's own Twitter card, which is correct as written. The root layout
    // is skipped for the same reason: `title.default` IS the brand, by a
    // documented decision.
    const bad: string[] = [];
    for (const { f, src } of FILES) {
      if (f === 'src/app/layout.tsx') continue;
      let outside = src;
      for (const key of ['openGraph:', 'twitter:']) {
        const block = ogBlock(outside, key);
        if (block) outside = outside.split(block).join('');
      }
      for (const m of outside.matchAll(/title:\s*(['`])(.*?)\1/g)) {
        if (/7OHYEA/.test(m[2])) bad.push(`${f}: ${m[2]}`);
      }
    }
    expect(bad, bad.join('\n')).toEqual([]);
  });
});
