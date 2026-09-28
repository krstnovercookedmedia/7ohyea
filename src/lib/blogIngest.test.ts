import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeIngest, unwrapArticle, markdownToHtml, bannedClaims } from './blogIngest';
import { SHOP_ALERT_SCOPES, alertRecipients } from './adminAddresses';

// `/api/blog/ingest` accepts an article from an outside writing tool
// (BabyLoveGrowth) and writes it to `blog_posts`. Two things make it the most
// dangerous route on the site and both are pinned below: it is authorised by a
// bearer token alone, and its content goes on a public page under our name.
//
// ⚠️ Nothing here has ever seen a real payload from that tool — the sandbox has
// no egress to their docs — so the parser is deliberately forgiving and these
// tests cover every spelling it accepts rather than one blessed shape.

const ROUTE = readFileSync(join(process.cwd(), 'src/app/api/blog/ingest/route.ts'), 'utf8');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const CODE = noComments(ROUTE);
// ⚠️ Comment-stripped too. This file's own prose names `bannedClaims(body)`
// more than once, so a raw-source check passes against a mutant that deleted
// the call and left the paragraph explaining it. The `noComments()` rule.
const SOURCE = noComments(readFileSync(join(process.cwd(), 'src/lib/blogIngest.ts'), 'utf8'));

const article = { title: 'What 7OH actually is', content_html: '<p>Some body text about the compound.</p>' };

describe('reading the payload', () => {
  it('takes an article at the top level', () => {
    const r = normalizeIngest(article);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.post.title).toBe('What 7OH actually is');
  });

  it('takes one wrapped in an envelope', () => {
    for (const key of ['article', 'post', 'data', 'payload']) {
      const r = normalizeIngest({ [key]: article });
      expect(r.ok, key).toBe(true);
      if (r.ok) expect(r.post.title, key).toBe('What 7OH actually is');
    }
  });

  it('🔑 does not mistake a `content` STRING for an envelope', () => {
    // `content` is both a plausible wrapper name and a plausible name for the
    // body itself. Descending into a string would throw the article away and
    // report it as having no title — a confusing failure for a valid payload.
    const r = normalizeIngest({ title: 'T', content: '<p>the body</p>' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.post.body).toContain('the body');
  });

  it('accepts every plausible spelling of the body field', () => {
    for (const key of ['content_html', 'contentHtml', 'html', 'body_html', 'bodyHtml', 'content', 'body']) {
      const r = normalizeIngest({ title: 'T', [key]: '<p>hello there</p>' });
      expect(r.ok, key).toBe(true);
    }
  });

  it('prefers HTML when both HTML and markdown arrive', () => {
    // The stylesheet is written for the HTML tag set; the markdown converter is
    // a fallback, not a second renderer.
    const r = normalizeIngest({ title: 'T', content_html: '<p>from html</p>', content_markdown: 'from markdown' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.post.body).toContain('from html');
  });

  it('🔑 refuses an unreadable body by NAMING the keys it got', () => {
    // One deploy per guess at a field name is the alternative, and nothing here
    // can look the real shape up. Same reasoning as extractPaymentMethods()
    // showing the raw body rather than pretending.
    const r = normalizeIngest({ title: 'T', theBodyGoesHere: '<p>x</p>' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.sawKeys).toContain('theBodyGoesHere');
  });

  it('refuses a payload with no title, and says so', () => {
    const r = normalizeIngest({ content_html: '<p>x</p>' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/title/i);
  });

  it('refuses a body that is empty once the markup is cleaned up', () => {
    const r = normalizeIngest({ title: 'T', content_html: '<script>alert(1)</script>' });
    expect(r.ok).toBe(false);
  });
});

describe('the row it builds', () => {
  it('slugs the title when no slug is sent', () => {
    const r = normalizeIngest(article);
    if (!r.ok) throw new Error(r.error);
    expect(r.post.id).toBe('what-7oh-actually-is');
  });

  it('takes the last segment of a slug sent as a path or a URL', () => {
    for (const slug of ['my-post', '/blog/my-post', 'https://example.com/blog/my-post/', '/blog/my-post?utm=x']) {
      const r = normalizeIngest({ ...article, slug });
      if (!r.ok) throw new Error(r.error);
      expect(r.post.id, slug).toBe('my-post');
    }
  });

  it('🔴 sets img to NULL, never an empty string, when no image is sent', () => {
    // `blogImage()` reads '' as a deliberate "no picture" and renders a broken
    // one; NULL falls through to the default photo. The distinction is already
    // load-bearing in blogImages.ts.
    const r = normalizeIngest(article);
    if (!r.ok) throw new Error(r.error);
    expect(r.post.img).toBeNull();
  });

  it('strips script out of the body', () => {
    const r = normalizeIngest({ title: 'T', content_html: '<p>ok</p><script>steal()</script>' });
    if (!r.ok) throw new Error(r.error);
    expect(r.post.body).not.toMatch(/<script/i);
    expect(r.post.body).toContain('ok');
  });

  it('falls back to an excerpt drawn from the body', () => {
    const r = normalizeIngest(article);
    if (!r.ok) throw new Error(r.error);
    expect(r.post.excerpt).toContain('Some body text');
  });

  it('uses the supplied meta description when there is one', () => {
    const r = normalizeIngest({ ...article, metaDescription: 'The short version.' });
    if (!r.ok) throw new Error(r.error);
    expect(r.post.excerpt).toBe('The short version.');
  });
});

// ⚠️ **Rewritten TWICE in one day, both times in the change that made it
// false**, per the standing rule — a test asserting removed behaviour goes red
// and then goes unread. It began as "an ingested article is never published
// automatically" (`published === false` unconditionally); then became "a clean
// article publishes itself, a flagged one is held" ("1. Published itself"); and
// is now this, after "No need for filter". Both owner decisions, hours apart.
//
// 🔑 What survived every rewrite is the property that actually matters, and it
// moved rather than disappearing: a banned claim is still DETECTED, and the
// route still alerts on it. Only its power to withhold the article is gone.
describe('🔴 every article publishes itself', () => {
  it('publishes a clean article', () => {
    const r = normalizeIngest(article);
    if (!r.ok) throw new Error(r.error);
    expect(r.post.published).toBe(true);
    expect(r.claims).toEqual([]);
  });

  it('🔴 publishes one that makes a banned claim, AND still reports it', () => {
    // Owner's call: "No need for filter". The detection is kept because it is
    // the only thing that can catch a false testing claim arriving over HTTP —
    // `testingCopy.test.ts` guards the repo and this never touches the repo —
    // and because the route alerts on `claims`. Losing the detection would
    // leave nothing at all.
    const r = normalizeIngest({ title: 'T', content_html: '<p>Our lab-tested tablets arrive fast.</p>' });
    if (!r.ok) throw new Error(r.error);
    expect(r.post.published).toBe(true);
    expect(r.claims.length).toBeGreaterThan(0);
  });

  it('⚠️ a SANITISER warning is not a claim', () => {
    // The two lists stay separate now for the ALERT rather than for the gate:
    // emailing about every unwrapped <pre> would bury the one row that means
    // something under a stream of rows that do not, and then neither is read.
    const r = normalizeIngest({ title: 'T', content_html: '<p>Fine copy.</p><pre>a code sample</pre>' });
    if (!r.ok) throw new Error(r.error);
    expect(r.warnings.length).toBeGreaterThan(0);
    expect(r.claims).toEqual([]);
    expect(r.post.published).toBe(true);
  });

  it('🔴 honours the payload asking for a draft — the ONE thing that withholds', () => {
    // It can only ever withhold publication, never grant it. This is now the
    // only route to an unpublished row, so losing it would mean a tool marking
    // an article unfinished is overruled by us.
    for (const status of ['draft', 'Draft', 'pending', 'scheduled', 'unpublished', 'in review']) {
      const r = normalizeIngest({ ...article, status });
      if (!r.ok) throw new Error(r.error);
      expect(r.post.published, status).toBe(false);
      expect(r.askedDraft, status).toBe(true);
      // ⚠️ Reported separately from a claim, because the two need opposite
      // answers: one is a sentence to reword, the other is one click.
      expect(r.claims, status).toEqual([]);
    }
  });

  it('is not featured, so it cannot take over the blog index', () => {
    const r = normalizeIngest({ ...article, featured: true });
    if (!r.ok) throw new Error(r.error);
    expect(r.post.featured).toBe(false);
  });
});

describe('claims an article may not make', () => {
  it('flags the tablet testing claim', () => {
    expect(bannedClaims('<p>Our lab-tested tablets arrive fast.</p>')).not.toEqual([]);
    expect(bannedClaims('<p>The tablets are lab-tested before shipping.</p>')).not.toEqual([]);
  });

  it('flags pharmaceutical-grade, GMP and Health Canada approval', () => {
    expect(bannedClaims('<p>Pharmaceutical grade product.</p>')).not.toEqual([]);
    expect(bannedClaims('<p>Made in a GMP facility.</p>')).not.toEqual([]);
    expect(bannedClaims('<p>Health Canada-approved.</p>')).not.toEqual([]);
  });

  it('⚠️ leaves the TRUE claim alone', () => {
    // "the powders are lab-tested before a tablet is pressed" is what the store
    // may say, and a check that flagged it would train the reader to ignore
    // the warnings. Same budget as testingCopy.test.ts, measured there.
    expect(bannedClaims('<p>The powders are third-party lab-tested for purity before they go into a tablet.</p>')).toEqual([]);
  });

  it('surfaces the warning through normalizeIngest', () => {
    const r = normalizeIngest({ title: 'T', content_html: '<p>Our lab-tested tablets are great.</p>' });
    if (!r.ok) throw new Error(r.error);
    expect(r.warnings.join(' ')).toMatch(/lab-tested/i);
  });
});

describe('markdown fallback', () => {
  it('converts the tags an article actually uses', () => {
    const html = markdownToHtml([
      '## A heading',
      '',
      'A paragraph with **bold** and [a link](https://example.com).',
      '',
      '- one',
      '- two',
      '',
      '> a quote',
    ].join('\n'));
    expect(html).toContain('<h2>A heading</h2>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).toContain('<a href="https://example.com">a link</a>');
    expect(html).toContain('<ul>');
    expect(html).toContain('<li>one</li>');
    expect(html).toContain('<blockquote>a quote</blockquote>');
  });

  it('⚠️ never emits an h1', () => {
    // The page renders the post title as its own h1; a second one competes with
    // it in the document outline.
    expect(markdownToHtml('# Title\n\nbody')).not.toMatch(/<h1/);
  });

  it('escapes HTML that appears inside the markdown', () => {
    expect(markdownToHtml('a <script>x</script> b')).not.toMatch(/<script>/);
  });

  it('closes a list before the next paragraph', () => {
    const html = markdownToHtml('- one\n\nafter');
    expect(html.indexOf('</ul>')).toBeLessThan(html.indexOf('<p>after</p>'));
  });
});

describe('the route', () => {
  it('🔴 fails CLOSED when the secret is unset', () => {
    // The cronAuthorized() rule. Five cron routes are in this codebase because
    // they once treated a missing secret as "allow", and this one writes to a
    // public page.
    expect(CODE).toMatch(/if \(!expected\)/);
    expect(CODE).toMatch(/status: 503/);
    expect(CODE).not.toMatch(/if \(!expected\) return true/);
  });

  it('🔴 compares the secret in constant time', () => {
    // ⚠️ This asserted `not.toMatch(/presentedSecret\(req\) === expected/)` and
    // a mutation to `!==` walked straight through it — a check narrowed to one
    // spelling of a mistake catches one spelling of a mistake, the lesson
    // `orderLine.test.ts` already recorded. Pin the GUARD's shape instead, and
    // forbid any direct comparison of the two values however it is written.
    expect(CODE).toMatch(/if \(!secretMatches\(presentedSecret\(req\), expected\)\)/);
    expect(CODE).not.toMatch(/presentedSecret\([^)]*\)\s*[!=]==?\s*expected/);
    expect(CODE).not.toMatch(/expected\s*[!=]==?\s*presentedSecret/);
  });

  it('🔴 checks the secret BEFORE writing anything', () => {
    expect(CODE.indexOf('secretMatches(')).toBeLessThan(CODE.indexOf('createServiceClient()'));
  });

  it('is rate limited, because a bearer check is guessable without one', () => {
    expect(CODE).toMatch(/enforce\(req, LIMIT\)/);
    expect(CODE.indexOf('enforce(req, LIMIT)')).toBeLessThan(CODE.indexOf('createServiceClient()'));
  });

  it('🔴 writes whatever normalizeIngest returns, never the raw body', () => {
    // The row is built by the normaliser — which is where the publish gate
    // lives — so the route cannot be talked into publishing by a field in the
    // payload. ⚠️ It must also not set `published` for itself afterwards:
    // that would be a second copy of the rule, and the one the database ends
    // up with.
    expect(CODE).toMatch(/upsert\(parsed\.post/);
    expect(CODE).not.toMatch(/upsert\(raw/);
    expect(CODE).not.toMatch(/insert\(body\)/);
    expect(CODE).not.toMatch(/post\.published\s*=/);
  });

  it('upserts on the slug so a re-send updates rather than duplicating', () => {
    expect(CODE).toMatch(/onConflict: 'id'/);
  });

  it('⚠️ checks the write error instead of assuming it worked', () => {
    // supabase-js RETURNS { error } rather than throwing. Answering ok here
    // would tell the tool the article published while nothing was written, and
    // it would never re-send.
    expect(CODE).toMatch(/if \(error\)/);
    expect(CODE).toMatch(/status: 500/);
  });

  it('tells the caller plainly WHICH of the two happened', () => {
    // ⚠️ Rewritten in the change that made auto-publish possible; it used to
    // assert a literal `status: 'draft'`. A publishing tool reporting
    // "published" over a draft is how a month of articles sat unnoticed in
    // /admin, so the answer still has to name the outcome — it just has two
    // outcomes now.
    expect(CODE).toMatch(/status: live \? 'published' : 'draft'/);
    expect(CODE).toMatch(/DRAFT/);
  });

  it("🔴 reads the status back from the WRITE, not from what it meant to write", () => {
    // Reporting our own intent would tell the tool an article is live when the
    // stored row says otherwise — the same failure as the old unconditional
    // 'draft', in the other direction.
    expect(CODE).toMatch(/const live = data\?\.published/);
    expect(CODE).toMatch(/\.select\('id,title,published'\)/);
  });

  it('🔴 ALERTS on a banned claim, and only then', () => {
    // 🔴 Since the owner asked for no filter, this mail is the ENTIRE
    // safeguard: the article is live by the time anyone reads it, nothing on
    // any screen distinguishes it from a good one, and the tool will not say
    // it again. That is the `shipping.delivery.problem` shape, so it alerts —
    // while the sanitiser note beside it must not, or the mail stops being
    // read and the one row that means something is buried.
    const claim = CODE.slice(CODE.indexOf("reportError('blog.ingest.claim'"));
    expect(claim.slice(0, 400)).not.toMatch(/alert: false/);
    const review = CODE.slice(CODE.indexOf("reportError('blog.ingest.review'"));
    expect(review.slice(0, 400)).toMatch(/alert: false/);
    // Gated on the CLAIMS, never on `warnings` — which also carries sanitiser
    // notes, so alerting on those would email about every stray tag.
    expect(CODE).toMatch(/if \(parsed\.claims\.length\)/);
  });

  it('🔴 the claim alert reaches the SHOP, whatever ERROR_ALERT_EMAIL says', () => {
    // ⚠️ This survived its first mutation run: `adminRecipients.test.ts`
    // checks the list FORWARDS (every scope on it is a real alerting call) and
    // nothing checked it backwards, so deleting this entry passed. Off the
    // list it is an ordinary developer row — `ERROR_ALERT_EMAIL` can send it
    // elsewhere or to `off` — and the one safeguard left on this route then
    // reaches nobody who can act on it, silently. Fixing the words is a job
    // for whoever works /admin, not for a developer.
    expect(SHOP_ALERT_SCOPES).toContain('blog.ingest.claim');
    expect(alertRecipients('blog.ingest.claim', { ADMIN_EMAIL: 'shop@example.com', ERROR_ALERT_EMAIL: 'off' }))
      .toEqual(['shop@example.com']);
  });

  it('🔴 keeps running the claim check although it no longer blocks', () => {
    // ⚠️ The mutation this exists for is DELETING the check as now-pointless.
    // It is not pointless: it is the only thing that can see a false testing
    // claim on a row arriving over HTTP, and removing it leaves nothing at
    // all — the failure would be a live page nobody ever hears about.
    expect(SOURCE).toMatch(/const claims = bannedClaims\(body\)/);
    expect(CODE).toMatch(/parsed\.claims/);
  });

  it('🔴 a FAILED hero copy keeps the original address', () => {
    // Writing null destroys the only thing that makes the real picture
    // recoverable, and turns a fixable article into a permanent brand photo.
    // `canRenderImage()` still refuses the foreign host, so the page looks
    // exactly the same either way — the whole difference is whether /admin can
    // still finish the copy.
    expect(CODE).toMatch(/const stored = await rehostHeroImage\(/);
    expect(CODE).toMatch(/if \(stored\) parsed\.post\.img = stored/);
    expect(CODE).not.toMatch(/parsed\.post\.img = await rehostHeroImage/);
  });
});
