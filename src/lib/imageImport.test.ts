// Copying a picture that lives on somebody else's website onto ours.
//
// 🔴 **The fault this closes is SILENCE, not a missing feature.** `next/image`
// refuses a host outside `remotePatterns` BEFORE it fetches — `/_next/image`
// answers 400 `"url" parameter is not allowed` — so a foreign address renders a
// broken icon on an article and a blank tile on the shop. Meanwhile `/admin`'s
// own 56px preview is a plain `<img>` with no such rule, so it loads the
// picture perfectly. The editor therefore looked right while the site did not,
// and three published articles went without a cover until Andrew noticed
// (2026-09-28).
//
// So there are two halves here and the warning is the load-bearing one:
//   · the field SAYS the value will not render, at the moment it is looked at;
//   · a button copies it onto our storage, which is how the already-stored
//     articles get their real picture back — their original addresses are still
//     in `blog_posts.img`, untouched, because the repair that stopped the broken
//     icons only changed what is RENDERED.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { canRenderImage } from './upload';

const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');

/** Comments name every mistake below, so an absence check must not read them. */
const noComments = (s: string) => s
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/^\s*\/\/.*$/gm, '')
  .replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const ROUTE = read('src/app/api/admin/upload/route.ts');
const PANEL = read('src/app/admin/page.tsx');
const INGEST = read('src/app/api/blog/ingest/route.ts');

/** A named function's own body, stopping at the next top-level declaration. */
function fnBody(src: string, name: string): string {
  const i = src.indexOf(name);
  expect(i, `${name} is missing`).toBeGreaterThan(-1);
  const after = src.slice(i);
  const end = after.slice(1).search(/\n(?:export )?(?:async )?function /);
  // A helper that quietly matched the whole file would make every assertion
  // below pass against anything, so it says whether it really stopped.
  expect(end, `${name} has no following declaration to stop at`).toBeGreaterThan(-1);
  return after.slice(0, end + 1);
}

const IMPORT_FN = fnBody(ROUTE, 'async function importFromUrl');
const FIELD = (() => {
  const i = PANEL.indexOf('function ImageField(');
  const j = PANEL.indexOf('function Field(', i);
  expect(i).toBeGreaterThan(-1);
  expect(j).toBeGreaterThan(i);
  return PANEL.slice(i, j);
})();

describe('the field says a value will not render', () => {
  it('🔴 warns on exactly the values next/image refuses', () => {
    // The gate is `canRenderImage`, the one predicate — not a hand-written host
    // test standing beside it. A second copy is how the card and the editor end
    // up disagreeing about the same picture.
    expect(noComments(FIELD)).toMatch(/value\s*&&\s*!canRenderImage\(value\)/);
    expect(PANEL).toMatch(/import\s*\{[^}]*canRenderImage[^}]*\}\s*from\s*'@\/lib\/upload'/);
  });

  it('🔴 and the predicate really does separate the two cases', () => {
    // Pinned on values rather than only on the call, or the warning could be
    // wired to something that is true of everything (or nothing) and the field
    // would cry wolf on every product photo in the catalogue.
    expect(canRenderImage('/products/blue-razz-30.webp')).toBe(true);
    expect(canRenderImage('https://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/product-images/a-1234567890.webp')).toBe(true);
    expect(canRenderImage('https://cdn.babylovegrowth.ai/hero.png')).toBe(false);
    expect(canRenderImage('http://gqyvpfdxczvzevughqkx.supabase.co/storage/v1/object/public/x.webp')).toBe(false);
    expect(canRenderImage('')).toBe(false);
  });

  it('⚠️ the warning is announced, not merely coloured', () => {
    // ~Amber on its own is not a signal, and this sits in a panel whose other
    // amber text is ordinary help.
    const warn = FIELD.slice(FIELD.indexOf('!canRenderImage(value)'));
    expect(warn).toMatch(/role="status"/);
  });
});

describe('the button copies what is in the box', () => {
  it('🔴 sends the field’s own value, never a url from anywhere else', () => {
    // The mutation that matters: copying something other than the address the
    // warning is about. It would report success and change nothing visible.
    const fn = noComments(FIELD.slice(FIELD.indexOf('const importUrl')));
    expect(fn).toMatch(/body:\s*JSON\.stringify\(\{\s*url:\s*value\s*,/);
  });

  it('🔴 posts JSON, which is how the route tells it from an upload', () => {
    const fn = FIELD.slice(FIELD.indexOf('const importUrl'));
    expect(fn).toMatch(/'content-type':\s*'application\/json'/);
    expect(noComments(ROUTE)).toMatch(/headers\.get\('content-type'\)[\s\S]{0,20}\.includes\('application\/json'\)/);
  });

  it('🔴 checks the response — fetch does not throw on a 4xx', () => {
    // The rule this panel keeps relearning. Unchecked, a refusal leaves the
    // field unchanged with nothing said, which reads as the button being dead.
    const fn = noComments(FIELD.slice(FIELD.indexOf('const importUrl'), FIELD.indexOf('return (', FIELD.indexOf('const importUrl'))));
    expect(fn).toMatch(/if\s*\(!res\.ok\)/);
    // And the field is only replaced on success.
    expect(fn.indexOf('if (!res.ok)')).toBeLessThan(fn.indexOf('onChange(d.url)'));
  });

  it('🔴 the admin panel NEVER imports the rehost itself', () => {
    // It reads the service key and imports sharp. `/admin` is a client
    // component, so an import here either fails the build or ships a carrier of
    // a full-access credential to the browser. Same rule as upload.ts vs
    // uploadKey.ts, with a far worse failure.
    expect(PANEL).not.toMatch(/blogHero|rehostHeroImage/);
  });
});

describe('the route', () => {
  it('🔴 checks the permission for the scope BEFORE it fetches anything', () => {
    // It makes an outbound request to an address the caller supplies. Whatever
    // else bounds that, the first bound is that the caller is an admin for the
    // thing being edited.
    const perm = IMPORT_FN.indexOf('requirePerm(req, scope)');
    const fetchIt = IMPORT_FN.indexOf('rehostHeroImage(');
    expect(perm).toBeGreaterThan(-1);
    expect(fetchIt).toBeGreaterThan(-1);
    expect(perm).toBeLessThan(fetchIt);
  });

  it('🔴 and the scope comes off the fixed allowlist, never straight from the body', () => {
    // An unrecognised scope must not fall through to "allow". The multipart
    // half already does this; the two must not differ.
    expect(noComments(IMPORT_FN)).toMatch(/SCOPES as readonly string\[\]\)\.includes\(s\)/);
  });

  it('🔴 a failure is a REFUSAL, not an ok with the old value', () => {
    // `rehostHeroImage` is deliberately best-effort for the WEBHOOK — losing a
    // cover must never reject an article — and that is exactly the wrong
    // behaviour here, where a person pressed a button and is waiting to see the
    // picture change. Answering ok would look identical to the button doing
    // nothing, on the one control whose whole job is to fix a silent failure.
    const src = noComments(IMPORT_FN);
    expect(src).toMatch(/if\s*\(!stored\)/);
    const refuse = src.slice(src.indexOf('if (!stored)'));
    expect(refuse).toMatch(/status:\s*(4|5)\d\d/);
  });

  it('🔴 answers with OUR url — it never echoes the address it was given', () => {
    // The mutation that survives every other assertion here: call the copy,
    // ignore what it returned, hand back the foreign address. The field would
    // look saved and the site would still show nothing.
    const src = noComments(IMPORT_FN);
    expect(src).toMatch(/const stored\s*=\s*await rehostHeroImage\(/);
    expect(src).toMatch(/NextResponse\.json\(\{\s*url:\s*stored\s*\}\)/);
  });

  it('⚠️ names an article’s object apart from a product’s', () => {
    // One bucket holds both, and `storageKey` hashes the BYTES with the hint as
    // a prefix — so without the prefix an article called `orange-50` and the
    // product would be two files a character apart in one listing, and a person
    // clearing out old product photos would have no way to tell them apart.
    expect(noComments(IMPORT_FN)).toMatch(/scope === 'blog'\s*\?\s*`blog-\$\{/);
  });

  it('⚠️ still creates the bucket, exactly as the upload does', () => {
    // `rehostHeroImage` does not — it was written for the ingest, where the
    // bucket has always existed. On a fresh project this path would otherwise
    // fail with a storage error nobody could act on.
    const src = noComments(IMPORT_FN);
    expect(src.indexOf('ensureBucket')).toBeGreaterThan(-1);
    expect(src.indexOf('ensureBucket')).toBeLessThan(src.indexOf('rehostHeroImage('));
  });

  it('🔴 there is still only ONE permission check and ONE scope list', () => {
    // The reason this is a branch on the content type rather than a second
    // route: the guard, the allowlist and `ensureBucket` are three things that
    // must not drift between two ways of doing one job.
    const src = noComments(ROUTE);
    expect(src.match(/const SCOPES = /g)?.length).toBe(1);
    expect(src.match(/async function ensureBucket/g)?.length).toBe(1);
  });
});

describe('the ingest names its own object too', () => {
  it('🔴 passes a blog- prefixed key hint', () => {
    // `ref` is a storage-key hint the CALLER builds, not an id the function
    // interprets. Dropping the prefix here is silent: the cover still works,
    // and it lands in the bucket under a product-shaped name.
    expect(noComments(INGEST)).toMatch(/rehostHeroImage\(parsed\.post\.img,\s*`blog-\$\{parsed\.post\.id\}`\)/);
  });
});
