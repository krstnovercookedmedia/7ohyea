/**
 * Retitle /blog/sigma-aldrich-alternatives (title + excerpt only; body untouched).
 *
 * Why: GSC (Sep 9 - Dec 7 2026) shows "sigma-aldrich alternatives" at 3,801
 * impressions, average position 2.2, ZERO clicks. Ranking is not the problem; the
 * snippet is. The old excerpt opened with a question and was cut off mid-sentence
 * with an ellipsis. The new title leads with the exact query, states the count
 * (four alternatives; the fifth table row is Sigma-Aldrich itself) and the year.
 * The excerpt is the meta description and also the lead paragraph on the page.
 *
 * Sign in at https://7ohyea.ca/admin, open the console on that page, paste, review
 * the dry run, then re-paste with APPLY = true. Token is read from sessionStorage
 * and never leaves the browser. Skips if the live title was edited since.
 */
const APPLY = false;
const SLUG = 'sigma-aldrich-alternatives';
const OLD_TITLE = 'Best Sigma-Aldrich Alternatives for Canadian Research Labs';
const NEW = { title: 'Sigma-Aldrich Alternatives in Canada: 4 Suppliers Compared (2026)', excerpt: 'Four Sigma-Aldrich alternatives that serve Canadian labs directly: Promega, Repligen, Bayer and PerkinElmer, compared by specialty, location and support.' };

(async () => {
  const key = sessionStorage.getItem('7oh_admin_key');
  if (!key) return console.error('Not signed in to /admin in this tab.');
  const res = await fetch('/api/admin/blog', { headers: { 'x-admin-key': key } });
  if (!res.ok) return console.error('GET /api/admin/blog failed:', res.status);
  const { posts } = await res.json();
  const post = posts.find(p => (p.slug ?? p.id) === SLUG);
  if (!post) return console.error('No such post live.');
  if (post.title === NEW.title && post.excerpt === NEW.excerpt) return console.log('Already applied.');
  if (post.title !== OLD_TITLE) return console.error('Title edited since this was built; live:', post.title);
  console.table([{ field: 'title', from: post.title, to: NEW.title, chars: NEW.title.length },
                 { field: 'excerpt', from: post.excerpt, to: NEW.excerpt, chars: NEW.excerpt.length }]);
  if (!APPLY) return console.log('%cDRY RUN - nothing written. Set APPLY = true to apply.', 'color:#b45309;font-weight:bold');
  const r = await fetch('/api/admin/blog', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', 'x-admin-key': key },
    body: JSON.stringify({ id: post.id, ...NEW }),
  });
  console.log(r.ok ? '%cUpdated.' : '%cFAILED ' + r.status, 'font-weight:bold');
})();
