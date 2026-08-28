/**
 * Grab every Wix blog post's page HTML, from the browser, into one file.
 *
 * ## Why this exists
 *
 * `scripts/import-wix-blog.mjs` turns the old blog into SQL, but it needs the
 * article text, and there is no way to get that from here:
 *
 *   - `blog-feed.xml` is set to summaries. Every `<item>` carries only the SEO
 *     meta description — one sentence — and no `<content:encoded>` at all. The
 *     importer refuses those rather than publishing stubs under the real
 *     articles' URLs.
 *   - The dev sandbox has no egress to `www.7ohyea.ca` (see CLAUDE.md), so
 *     nothing here can fetch the pages.
 *   - The feed caps at the 20 most recent posts anyway; there are 39.
 *
 * The owner's browser has none of those limits. Run this in its console on the
 * live site and it fetches all 39 pages same-origin, strips the parts that are
 * pure weight, and downloads one file.
 *
 * ## Why it saves raw page HTML rather than extracting the article here
 *
 * Wix's markup is generated and its class names are opaque, and this cannot be
 * tested from the sandbox — the first time anyone sees the real DOM is when the
 * file arrives. So the browser half is deliberately dumb: fetch, strip, save.
 * All the fragile parsing happens afterwards, where it can be iterated on
 * against the actual bytes instead of guessed at in a snippet the owner has to
 * re-run every time it is wrong.
 *
 * `<script>` and `<style>` are removed because a Wix page is mostly those —
 * without stripping, 39 pages is tens of megabytes. The article text is
 * server-rendered (it has to be, for Google to index it), so it survives.
 *
 * ## How to run it
 *
 *  1. Open https://www.7ohyea.ca in Chrome
 *  2. F12 (or Cmd-Option-I) → Console tab
 *  3. Chrome blocks pasting into the console the first time. If it asks, type
 *     `allow pasting`, press Enter, then paste.
 *  4. Paste this whole file, press Enter, wait — it logs each post as it goes.
 *  5. It downloads `7ohyea-blog-pages.txt`. Send that file back.
 *
 * The URL list comes from the site's own blog sitemap rather than being
 * hardcoded, so it stays right if posts are added, and there is no list to keep
 * in sync. To move only some posts, filter `urls` before the loop.
 */

(async () => {
  const SITEMAP = '/blog-posts-sitemap.xml';

  const sitemap = await fetch(SITEMAP).then(r => r.text());
  const urls = [...sitemap.matchAll(/<loc>([^<]*\/post\/[^<]*)<\/loc>/g)].map(m => m[1]);

  if (!urls.length) {
    console.error(`No post URLs in ${SITEMAP}. Is this running on www.7ohyea.ca?`);
    return;
  }
  console.log(`Found ${urls.length} posts. Fetching…`);

  const parts = [];
  let failed = 0;

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];
    const label = `${String(i + 1).padStart(2)}/${urls.length}`;
    try {
      const res = await fetch(url, { credentials: 'omit' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = (await res.text())
        .replace(/<script[\s\S]*?<\/script>/gi, '')
        .replace(/<style[\s\S]*?<\/style>/gi, '')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, '')
        .replace(/<svg[\s\S]*?<\/svg>/gi, '');
      parts.push(`<!--POST url="${url}" -->\n${html}\n<!--/POST-->`);
      console.log(`${label} ok      ${Math.round(html.length / 1024)} KB  ${url}`);
    } catch (err) {
      failed++;
      // Recorded rather than dropped, so a short file is explained by the file
      // itself instead of looking like the post never existed.
      parts.push(`<!--POST url="${url}" error="${String(err)}" -->\n<!--/POST-->`);
      console.warn(`${label} FAILED  ${url}`, err);
    }
    // Polite pacing. Wix will rate-limit a burst of 39, and a 429 would come
    // back as a page of error markup that looks like a successful fetch.
    await new Promise(r => setTimeout(r, 300));
  }

  const blob = new Blob([parts.join('\n\n')], { type: 'text/plain' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = '7ohyea-blog-pages.txt';
  document.body.appendChild(a);
  a.click();
  a.remove();

  console.log(
    `Done. ${urls.length - failed}/${urls.length} fetched, ` +
    `${(blob.size / 1024 / 1024).toFixed(1)} MB → 7ohyea-blog-pages.txt`,
  );
})();
