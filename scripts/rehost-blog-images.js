/**
 * Re-host the imported blog images into 7OHYEA's own Supabase storage.
 *
 * ## Why this runs in the browser
 *
 * The 39 imported articles carry 105 images, and 101 of them live on
 * `csuxjmfbwmkxiegfpljm.supabase.co` — the Supabase project of whatever service
 * generated the content, not this store's (`gqyvpfdxczvzevughqkx`). The other 4
 * are on Wix's CDN and die with the Wix account. Either way the pictures on the
 * blog depend on infrastructure nobody here controls or pays for.
 *
 * The dev sandbox cannot reach either host, so it cannot fetch the originals or
 * push them anywhere. The owner's browser can reach both, and — logged into
 * /admin — already holds the credential needed to upload. So it does the work.
 *
 * ## Why it reuses /api/admin/upload rather than talking to Supabase directly
 *
 * That route is the tested path: it checks the `blog` permission, re-encodes
 * through sharp to WebP at quality 82, caps the longest edge at 1200, strips
 * metadata, creates the bucket if missing, and keys the object by a hash of the
 * final bytes — so two articles sharing an image collapse to one stored object
 * rather than two. Reimplementing any of that here would be a second copy of
 * rules that already exist, and a worse one.
 *
 * ## Order matters
 *
 * Run this AFTER the four `2026_08_blog_import_wix_*.sql` files. It reads the
 * posts out of the database and writes them back; with nothing imported there is
 * nothing to re-host, and it will say so rather than appear to succeed.
 *
 * ## How to run it
 *
 *  1. Open https://<your-site>/admin and sign in
 *  2. F12 (or Cmd-Option-I) → Console
 *  3. If Chrome asks, type `allow pasting` and press Enter
 *  4. Paste this whole file, press Enter, and leave the tab alone while it works
 *
 * Safe to re-run: an image already on this store's domain is skipped, so a
 * second pass only picks up whatever failed the first time.
 */

(async () => {
  const KEY = sessionStorage.getItem('7oh_admin_key');
  if (!KEY) {
    console.error('Not signed in to /admin in this tab. Sign in first, then re-run.');
    return;
  }

  // "Already ours" is decided by the BUCKET, not by the hostname.
  //
  // Both this store and the service that produced the articles are on Supabase,
  // so both URLs look like `<ref>.supabase.co/storage/v1/object/public/…` and a
  // host check needs to know this project's ref from somewhere. The bucket names
  // differ and are fixed by the code: uploads here land in `product-images`
  // (src/lib/upload.ts), theirs are in `blog-images`. So a URL carrying our
  // bucket has already been moved — which is what makes a re-run safe and cheap.
  const OURS = '/storage/v1/object/public/product-images/';

  const posts = await fetch('/api/admin/blog', { headers: { 'x-admin-key': KEY } })
    .then(r => r.json()).then(d => d.posts ?? []);

  if (!posts.length) {
    console.error('No blog posts in the database. Run the four import SQL files first.');
    return;
  }
  console.log(`${posts.length} posts. Scanning for images to re-host…`);

  const external = new Set();
  for (const p of posts) {
    for (const m of (p.body ?? '').matchAll(/src="(https?:\/\/[^"]+)"/g)) {
      const url = m[1];
      if (url.includes(OURS)) continue;                 // already moved
      if (url.split('/')[2] === location.host) continue; // served by this site
      external.add(url);
    }
  }
  if (!external.size) {
    console.log('Nothing to do — every image is already on this store.');
    return;
  }
  console.log(`${external.size} image(s) to move.`);

  // old URL → new URL. Built once and reused, because the same picture appears
  // in more than one article.
  const moved = new Map();
  let failed = 0;
  let i = 0;

  for (const url of external) {
    i++;
    const label = `${String(i).padStart(3)}/${external.size}`;
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();

      // The upload route validates on file.type, and a CDN can answer with
      // application/octet-stream. Fall back to the extension rather than let a
      // real image be rejected for a bad header.
      const ext = (url.split('?')[0].match(/\.(jpe?g|png|webp|avif)$/i) || [, 'jpeg'])[1].toLowerCase();
      const type = blob.type && blob.type.startsWith('image/')
        ? blob.type
        : `image/${ext === 'jpg' ? 'jpeg' : ext}`;

      const name = decodeURIComponent(url.split('/').pop().split('?')[0]) || 'image';
      const form = new FormData();
      form.append('file', new File([blob], name, { type }));
      form.append('scope', 'blog');
      // Names the stored object; the hash of the bytes is appended by the route.
      form.append('productId', name.replace(/\.[a-z0-9]+$/i, '').slice(0, 60));

      const up = await fetch('/api/admin/upload', {
        method: 'POST', headers: { 'x-admin-key': KEY }, body: form,
      });
      const out = await up.json();
      if (!up.ok || !out.url) throw new Error(out.error || `upload HTTP ${up.status}`);

      moved.set(url, out.url);
      console.log(`${label} ok    ${Math.round(blob.size / 1024)} KB → ${out.url.split('/').pop()}`);
    } catch (err) {
      failed++;
      // Left pointing at the original rather than broken. A failure here costs
      // nothing that was not already the case.
      console.warn(`${label} FAILED ${url}`, err);
    }
    await new Promise(r => setTimeout(r, 150));
  }

  console.log(`\nUploaded ${moved.size}, failed ${failed}. Rewriting articles…`);

  let changed = 0;
  for (const p of posts) {
    let body = p.body ?? '';
    const before = body;
    for (const [oldUrl, newUrl] of moved) body = body.split(oldUrl).join(newUrl);
    if (body === before) continue;

    const res = await fetch('/api/admin/blog', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json', 'x-admin-key': KEY },
      body: JSON.stringify({ id: p.id, body }),
    });
    if (res.ok) { changed++; console.log(`  updated ${p.id}`); }
    else console.warn(`  FAILED to update ${p.id}`, await res.text());
  }

  console.log(
    `\nDone. ${moved.size} image(s) re-hosted, ${changed} article(s) updated` +
    (failed ? `, ${failed} image(s) left on their original host — re-run to retry.` : '.'),
  );
})();
