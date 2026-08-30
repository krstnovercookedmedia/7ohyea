import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The cover-image backfill (2026_08_blog_cover_images.sql).
 *
 * All 39 imported Wix posts landed with `img` NULL — the Wix covers lived on
 * static.wixstatic.com, which dies with the account, so nothing was stored.
 * `blogImage()` then fell through to DEFAULT_BLOG_IMAGE for every one of them,
 * and the index rendered 39 copies of the same photograph. The fix takes each
 * post's own first in-article image, which now lives in our own bucket.
 *
 * These tests are static — they read the migration and the import files, no
 * database. What they prove is that the pattern picks out one distinct image
 * per post, and that re-running the migration can't overwrite a cover the owner
 * later chose in /admin.
 */

const MIGRATIONS = join(process.cwd(), 'supabase/migrations');
const sql = readFileSync(join(MIGRATIONS, '2026_08_blog_cover_images.sql'), 'utf8');

describe('the backfill migration', () => {
  it('only touches rows with no cover', () => {
    // Not `img is null`: /admin's Remove button writes '', and a row the owner
    // deliberately blanked should stay blank rather than be re-filled.
    expect(sql).toContain("coalesce(img, '') = ''");
  });

  it('is safe to run twice', () => {
    // The guard above is also what makes a re-run a no-op. Pastes into the
    // Supabase editor get repeated more often than you'd think.
    expect(sql).toMatch(/where[\s\S]*coalesce\(img, ''\) = ''/);
  });

  it('prefers an image already on our own project', () => {
    // Some bodies may still reference the old third-party bucket if the rehost
    // pass missed one. Both hosts are *.supabase.co so next/image accepts
    // either, but only ours survives that account going away.
    expect(sql).toContain('gqyvpfdxczvzevughqkx');
    expect(sql).toContain('coalesce(');
  });

  it('carries no comments, so a paste can only be SQL', () => {
    // A `--` line explaining how to run the file was itself pasted into the
    // editor once and produced `relation "this" does not exist`. The commentary
    // lives in CLAUDE.md instead.
    expect(sql).not.toContain('--');
    expect(sql).not.toContain('/*');
  });

  it('bumps updated_at, so the sitemap reflects the change', () => {
    // sitemap.ts reads blog_posts.updated_at for lastModified.
    expect(sql).toContain('updated_at = now()');
  });
});

/**
 * The same extraction the migration performs, in JS.
 *
 * The pattern uses only syntax POSIX and JS agree on (literals, a negated
 * class, one capture), so running it here is a fair stand-in for what Postgres
 * will do to the same bytes.
 *
 * Scoped to Supabase public storage rather than any `https://` src, and that
 * narrowing is load-bearing: four posts carry a single 147×147 blurred
 * static.wixstatic.com thumbnail — Wix's author avatar, not an illustration —
 * and stretching one of those across a 3:2 card looks worse than the shared
 * default it replaced. Those four are named explicitly in the migration
 * instead, with brand photography from public/.
 */
const FIRST_IMAGE = /src="(https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/[^"]+)"/;

/** The four posts the migration names one by one, and what it gives them. */
const NAMED: Record<string, string> = {
  'what-is7-hydroxymitragynine-7oh-a-complete-research-guide-for-canada': '/photos/car-red-pouch.webp',
  'buy-7oh-in-canada-a-complete-guide-to-research-grade7-hydroxymitragynine': '/photos/resting-blue-raspberry.webp',
  'can-you-order-7oh-online-in-canada-right-now-a-2026-legal-and-safety-guide': '/photos/car-green-pouch.webp',
  'laboratory-detection-methods-for-7-hydroxymitragynine-in-canada': '/products/powder-7oh-93.webp',
};

/** Each post's row text from the four import migrations, keyed by slug. */
function importedRows(): Map<string, string> {
  const files = readdirSync(MIGRATIONS)
    .filter(f => /^2026_08_blog_import_wix_\d+\.sql$/.test(f))
    .sort();
  expect(files.length, 'the wix import migrations are missing').toBe(4);

  const rows = new Map<string, string>();
  for (const f of files) {
    const text = readFileSync(join(MIGRATIONS, f), 'utf8');
    // Every tuple starts a line as `  ('<slug>', `. Splitting on that keeps each
    // row whole without needing a real SQL parser.
    const starts = [...text.matchAll(/\n {2}\('([a-z0-9-]+)', /g)];
    for (let i = 0; i < starts.length; i++) {
      const from = starts[i].index!;
      const to = i + 1 < starts.length ? starts[i + 1].index! : text.length;
      rows.set(starts[i][1], text.slice(from, to));
    }
  }
  return rows;
}

describe('what the backfill will produce', () => {
  const rows = importedRows();

  it('covers all 39 imported posts', () => {
    expect(rows.size).toBe(39);
  });

  /** What each post ends up with once the whole migration has run. */
  const covers = new Map(
    [...rows].map(([id, body]) => [id, NAMED[id] ?? FIRST_IMAGE.exec(body)?.[1]] as const),
  );

  it('names exactly the posts that have no usable body image', () => {
    // If a later edit adds a real illustration to one of these four, this fails
    // and the hand-written row should go — the article's own picture beats a
    // stock brand photo every time.
    const noBodyImage = [...rows].filter(([, body]) => !FIRST_IMAGE.test(body)).map(([id]) => id);
    expect(noBodyImage.sort()).toEqual(Object.keys(NAMED).sort());
  });

  it('leaves no post on the shared default', () => {
    const missing = [...covers].filter(([, url]) => !url).map(([id]) => id);
    expect(missing, 'these posts would still show DEFAULT_BLOG_IMAGE').toEqual([]);
  });

  it('gives every post a different image', () => {
    // The whole complaint was 39 identical cards. Two posts sharing a picture
    // would reproduce it on a smaller scale.
    const picks = [...covers.values()];
    expect(new Set(picks).size).toBe(picks.length);
  });

  it('picks something next/image is configured to accept', () => {
    // next.config.ts scopes remotePatterns to *.supabase.co under the public
    // storage path. A remote host outside that makes next/image throw, which on
    // the index takes the whole page down rather than showing one broken image.
    // A local /path needs no pattern at all.
    for (const [id, url] of covers) {
      expect(url!, `${id} points somewhere next/image will refuse`)
        .toMatch(/^(\/|https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/)/);
    }
  });

  it('ships every local file it names', () => {
    for (const [id, rel] of Object.entries(NAMED)) {
      expect(existsSync(join(process.cwd(), 'public', rel)), `${id}: public${rel} is missing`).toBe(true);
    }
  });

  it('names each hand-written post in the migration', () => {
    for (const [id, rel] of Object.entries(NAMED)) {
      expect(sql).toContain(`'${id}'`);
      expect(sql).toContain(`'${rel}'`);
    }
  });

  it('skips the wix thumbnails in the generic pass', () => {
    // Without the storage-path scope the generic update would match those four
    // avatars first and quietly undo the hand-written rows' purpose.
    expect(sql).toContain('storage/v1/object/public/');
    expect(sql).not.toContain('wixstatic');
  });
});
