import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { LIMITS } from './rateLimitPublic';
import { sanitizeBody } from './wixImport';

/*
 * What a PUBLIC endpoint may hand back, and what it must not write.
 *
 * Four findings from the December audit, each verified against the live site
 * before it was fixed:
 *
 *  1. `/api/content` served every `site_content` row to anyone who asked —
 *     including `etransfer_security_answer`, the password a customer types
 *     into their bank. No caller anywhere in the codebase.
 *  2. `/api/admin/blog` wrote the whole request body into a table whose
 *     `body` column renders through `dangerouslySetInnerHTML`.
 *  3. Three public routes returned PostgREST's own error text.
 *  4. `/api/reviews/helpful` had no rate limit — only a cookie it sets itself.
 */

const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const here = (p: string) => existsSync(join(process.cwd(), p));

// ── 1. The public site_content dump ────────────────────────────────────────

describe('no public route dumps site_content', () => {
  it('🔴 /api/content is gone', () => {
    // It answered 200 with the e-Transfer bank security answer in the body,
    // measured on the live site 2026-12-21. `/api/payment-info` is the
    // sanctioned route for those three keys and is scoped to them, so nothing
    // legitimate was lost by deleting this.
    expect(here('src/app/api/content/route.ts')).toBe(false);
  });

  it('🔴 and no OTHER public route selects the whole table', () => {
    // The rule, not the one file: `site_content` holds the loyalty rates, the
    // chat settings and the payment password together, so any unscoped read
    // of it on a public path leaks all three at once.
    const offenders = publicRoutes().filter((f) => {
      const src = noComments(read(f));
      return /from\(['"]site_content['"]\)/.test(src) && !/\.eq\(|\.in\(/.test(src);
    });
    expect(offenders).toEqual([]);
  });

  it('the sanctioned endpoint still only answers the payment keys', () => {
    const src = noComments(read('src/app/api/payment-info/route.ts'));
    expect(src).toMatch(/getEtransferPayment/);
    expect(src).not.toMatch(/from\(['"]site_content['"]\)/);
  });
});

// ── 2. The admin blog writer ───────────────────────────────────────────────

describe('nothing reaches blog_posts.body unsanitised', () => {
  it('🔴 the admin route sanitises the body', () => {
    // `/api/blog/ingest` has sanitised since it was built and this door never
    // did — so whether the storefront was protected from stored XSS depended
    // on which route an article arrived by. The `blog` permission is
    // grantable to staff and is part of the Marketing role.
    const src = noComments(read('src/app/api/admin/blog/route.ts'));
    expect(src).toMatch(/sanitizeBody\(/);
  });

  it('🔴 EVERY writer to blog_posts sanitises — the invariant, not one route', () => {
    const writers = allSrcFiles().filter((f) => {
      if (f.endsWith('.test.ts')) return false;
      const src = noComments(read(f));
      return /from\(['"]blog_posts['"]\)[\s\S]{0,400}?\.(insert|update|upsert)\(/.test(src);
    });
    // The guard is worth nothing if it found nothing.
    expect(writers.length).toBeGreaterThan(0);
    for (const f of writers) {
      const src = noComments(read(f));
      // Either it sanitises, or it writes no body at all (the publish toggle
      // and the cover-image repair both legitimately touch other columns).
      const touchesBody = /\bbody\b/.test(src);
      if (touchesBody) expect(src, `${f} writes blog_posts without sanitizing`).toMatch(/sanitizeBody/);
    }
  });

  it('🔴 only the panel’s own columns are writable', () => {
    // `.insert(body)` made the shape of a write the caller's decision. The
    // allow-list mirrors `DbPost` in the admin panel — pinned below, because
    // a field in one and not the other fails silently in both directions.
    const src = noComments(read('src/app/api/admin/blog/route.ts'));
    expect(src).not.toMatch(/\.insert\(body\)/);
    expect(src).not.toMatch(/\.update\(fields\)\s*$/m);
    expect(src).toMatch(/const WRITABLE/);
  });

  it('the allow-list matches the admin panel’s DbPost', () => {
    const route = read('src/app/api/admin/blog/route.ts');
    const listed = (route.match(/const WRITABLE = \[([\s\S]*?)\]/)?.[1] ?? '')
      .match(/'([a-z_]+)'/g)?.map((s) => s.replace(/'/g, '')) ?? [];
    expect(listed.length).toBeGreaterThan(5);

    const panel = read('src/app/admin/page.tsx');
    const iface = panel.slice(panel.indexOf('interface DbPost'));
    const fields = (iface.slice(0, iface.indexOf('}')).match(/([a-z_]+)\??:/g) || [])
      .map((s) => s.replace(/\??:/, ''))
      // `id` is the slug: settable on create, never by PATCH.
      .filter((f) => f !== 'id');
    expect(listed.sort()).toEqual(fields.sort());
  });

  it('🔴 the id is never writable by PATCH', () => {
    // It is the post's public URL and the key every ranking is attached to —
    // the same reasoning that makes a product id fixed after creation.
    const route = read('src/app/api/admin/blog/route.ts');
    const patch = route.slice(route.indexOf('export async function PATCH'));
    expect(patch).not.toMatch(/WRITABLE[\s\S]*'id'/);
    expect(route).toMatch(/const WRITABLE = \[\s*'title'/);
  });

  it('sanitising a stored article does not rewrite it', () => {
    // If re-saving an existing post reformatted its markup, opening one in the
    // editor would quietly damage it — a far quieter bug than the one being
    // fixed. The tag set below is what the 39 imported posts and the SEO
    // rewrites actually use.
    const body = '<h2>Heading</h2><p>Some <strong>bold</strong> text and a '
      + '<a href="/blog/x">link</a>.</p><ul><li><p>One</p></li></ul>';
    const once = sanitizeBody(body).html;
    const twice = sanitizeBody(once).html;
    expect(twice).toBe(once);
  });
});

// ── 3. Database errors on public routes ────────────────────────────────────

describe('a public route never returns the database’s own message', () => {
  const PUBLIC_WRITE_ROUTES = [
    'src/app/api/reviews/route.ts',
    'src/app/api/reviews/helpful/route.ts',
  ];

  for (const f of PUBLIC_WRITE_ROUTES) {
    it(`🔴 ${f.split('/api/')[1]} reports instead of echoing`, () => {
      const src = noComments(read(f));
      // PostgREST names the table, the column and the constraint that refused.
      //
      // ⚠️ **The pattern must reach a DOTTED PATH.** It read
      // `/error:\s*\w*[Ee]rror\.message/`, which cannot match
      // `error: cur.error.message` — `\w` does not match the dot — so pasting
      // that exact line back SURVIVED the first mutation run. A guard that
      // catches one spelling of a mistake catches one spelling of a mistake.
      expect(src).not.toMatch(/error:\s*[^,}\n]*\.message/);
      expect(src).toMatch(/reportError\(/);
    });
  }

  it('🔴 the public checkout POST does too', () => {
    // The whole orders route cannot be swept — GET/PATCH/DELETE are admin and
    // their messages are a debugging aid the owner uses. Only POST is public.
    const src = noComments(read('src/app/api/orders/route.ts'));
    const post = src.slice(
      src.indexOf('export async function POST'),
      src.indexOf('export async function GET'),
    );
    expect(post.length).toBeGreaterThan(500);
    expect(post).not.toMatch(/error:\s*[^,}\n]*\.message/);
    expect(post).toMatch(/reportError\('order\.insert'/);
  });

  it('🔴 EVERY refused checkout says nothing was charged', () => {
    // The customer's next move depends on it: told only "something went
    // wrong", they reasonably assume the money may have left and do not try
    // again.
    //
    // ⚠️ This asserted the sentence appeared ANYWHERE in the file, and POST
    // has two 500 exits — so deleting it from one left the other satisfying
    // the match, and the mutation SURVIVED the first run. *Slice to the
    // boundary you mean*: each exit is checked on its own.
    const src = noComments(read('src/app/api/orders/route.ts'));
    const post = src.slice(
      src.indexOf('export async function POST'),
      src.indexOf('export async function GET'),
    );
    const failures = post.match(/NextResponse\.json\([\s\S]{0,300}?status:\s*500[\s\S]{0,20}?\)/g) || [];
    expect(failures.length).toBeGreaterThanOrEqual(2);
    for (const f of failures) expect(f).toMatch(/Nothing has been charged/);
  });
});

// ── 4. The unthrottled public write ────────────────────────────────────────

describe('every public write is rate limited', () => {
  it('🔴 /api/reviews/helpful enforces a limit', () => {
    // Its only friction was a cookie IT sets, so anything that does not keep
    // cookies was never slowed for a moment.
    const src = noComments(read('src/app/api/reviews/helpful/route.ts'));
    expect(src).toMatch(/enforce\(req,\s*LIMITS\.helpful\)/);
  });

  it('🔴 on its OWN bucket, not the review budget', () => {
    // Sharing `review` would let tapping "helpful" spend the allowance needed
    // to actually post a review.
    expect(LIMITS.helpful.key).toBe('helpful');
    expect(LIMITS.helpful.key).not.toBe(LIMITS.review.key);
    expect(LIMITS.helpful.max).toBeGreaterThan(0);
  });

  it('the cookie dedup is kept as well', () => {
    // The two do different jobs: the cookie stops an honest double-tap, the
    // limit stops a loop. Removing either is a real loss.
    expect(noComments(read('src/app/api/reviews/helpful/route.ts')))
      .toMatch(/7oh_helpful_votes/);
  });
});

// ── Helpers ────────────────────────────────────────────────────────────────

/** Every `.ts`/`.tsx` under src/, repo-relative. */
function allSrcFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name)) out.push(p);
    }
  };
  walk('src');
  return out;
}

/** Route handlers reachable without an admin session. */
function publicRoutes(): string[] {
  return allSrcFiles().filter(
    (f) => f.endsWith('/route.ts') && f.startsWith('src/app/api/') && !f.startsWith('src/app/api/admin/'),
  );
}
