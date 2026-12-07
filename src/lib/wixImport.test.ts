import { describe, it, expect } from 'vitest';
import {
  parseWixFeed, postSlug, sanitizeBody, decodeEntities,
  readTime, excerptFrom, dateLabel, slugify, pickCategory, convertPosts,
  sqlString, toSql,
} from './wixImport';
import { KNOWN_BLOG_CATS } from './blogCats';

// A cut-down but structurally faithful Wix feed: CDATA bodies, a namespaced
// content:encoded, media:content for the cover, categories, and the span-soup
// Wix wraps every paragraph in.
const FEED = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/" xmlns:media="http://search.yahoo.com/mrss/">
<channel>
  <title>7OHYEA Blog</title>
  <link>https://www.7ohyea.ca/blog</link>
  <item>
    <title><![CDATA[Buy 7OH in Canada: what it is &#38; why potency matters]]></title>
    <link>https://www.7ohyea.ca/post/buy-7oh-canada-what-is-7-hydroxymitragynine</link>
    <pubDate>Mon, 12 May 2026 14:03:00 GMT</pubDate>
    <category><![CDATA[science]]></category>
    <media:content url="https://static.wixstatic.com/media/cover-one.jpg" medium="image"/>
    <content:encoded><![CDATA[<div class="post-body"><p><span style="font-family:wfont_x;color:#111">The alkaloid behind the name.</span></p><h1>What it is</h1><p>A <b>minor</b> alkaloid by quantity.</p><script>alert(1)</script><p>&nbsp;</p></div>]]></content:encoded>
  </item>
  <item>
    <title>Storing tablets</title>
    <link>https://www.7ohyea.ca/post/storing-tablets-guide</link>
    <pubDate>Tue, 03 Mar 2026 09:00:00 GMT</pubDate>
    <category>Practical</category>
    <description><![CDATA[<p>Light, heat and humidity.</p><p>Escaped markup: &lt;script&gt;</p>]]></description>
  </item>
</channel>
</rss>`;

describe('parseWixFeed', () => {
  const posts = parseWixFeed(FEED);

  it('finds every item', () => {
    expect(posts).toHaveLength(2);
  });

  it('decodes an entity Wix escaped inside a CDATA title', () => {
    // Straight from the real feed: Wix belt-and-braces escapes plain-text
    // fields even though CDATA already makes them literal. Skipping the decode
    // publishes "Canada Lab &#38; Forensic Guide" as the visible headline.
    expect(posts[0].title).toBe('Buy 7OH in Canada: what it is & why potency matters');
    expect(posts[0].title).not.toContain('&#38;');
  });

  it('decodes a category the same way', () => {
    expect(parseWixFeed(
      '<rss><channel><item><title>T</title><category><![CDATA[Lab &#38; QA]]></category>' +
      '<description>x</description></item></channel></rss>',
    )[0].categories).toEqual(['Lab & QA']);
  });

  it('does not decode entities a second time in an HTML body', () => {
    // The mirror case, and the reason the two field kinds are treated
    // differently: CDATA markup is already literal, so decoding it again turns
    // an article that *shows* `<script>` as text into one that *runs* it.
    expect(posts[1].html).toContain('&lt;script&gt;');
  });

  it('prefers content:encoded and falls back to description', () => {
    expect(posts[0].html).toContain('The alkaloid behind the name');
    expect(posts[1].html).toContain('<p>Light, heat and humidity.</p>');
  });

  it('keeps the old slug, which is what a redirect has to match', () => {
    expect(posts[0].slug).toBe('buy-7oh-canada-what-is-7-hydroxymitragynine');
  });

  it('reads categories and the cover image', () => {
    expect(posts[0].categories).toEqual(['science']);
    expect(posts[0].coverImage).toBe('https://static.wixstatic.com/media/cover-one.jpg');
  });

  it('falls back to the first body image when there is no media:content', () => {
    const xml = `<rss><channel><item><title>T</title><link>https://x/post/a</link>
      <description><![CDATA[<p>hi</p><img src="https://static.wixstatic.com/m/in-body.png"/>]]></description>
      </item></channel></rss>`;
    expect(parseWixFeed(xml)[0].coverImage).toBe('https://static.wixstatic.com/m/in-body.png');
  });

  it('ignores an item with neither title nor body', () => {
    expect(parseWixFeed('<rss><channel><item><link>https://x/post/a</link></item></channel></rss>')).toEqual([]);
  });

  it('returns nothing for a page that is not a feed', () => {
    expect(parseWixFeed('<html><body>Not a feed</body></html>')).toEqual([]);
  });
});

describe('postSlug', () => {
  it('takes the segment after /post/', () => {
    expect(postSlug('https://www.7ohyea.ca/post/my-article')).toBe('my-article');
  });
  it('ignores a query string and a trailing slash', () => {
    expect(postSlug('https://www.7ohyea.ca/post/my-article/?utm_source=x')).toBe('my-article');
  });
  it('decodes an escaped slug', () => {
    expect(postSlug('https://www.7ohyea.ca/post/caf%C3%A9-notes')).toBe('café-notes');
  });
  it('falls back to the last segment for a non-post URL', () => {
    expect(postSlug('https://www.7ohyea.ca/about-7oh')).toBe('about-7oh');
  });
  it('is empty for a bare host, so no redirect is invented', () => {
    expect(postSlug('https://www.7ohyea.ca/')).toBe('');
  });
});

describe('decodeEntities', () => {
  it('handles named, decimal and hex references', () => {
    expect(decodeEntities('a &amp; b &#233; c &#x2014; d')).toBe('a & b é c — d');
  });
  it('leaves an unknown or out-of-range reference visible rather than corrupting it', () => {
    expect(decodeEntities('&notareal; &#99999999;')).toBe('&notareal; &#99999999;');
  });
});

describe('sanitizeBody', () => {
  it('unwraps unknown tags but keeps their text', () => {
    // The whole point: Wix nests every paragraph in two or three styled spans,
    // and deleting an element with its children would delete the article.
    const { html } = sanitizeBody('<div class="x"><p><span style="color:red">Kept</span></p></div>');
    expect(html).toBe('<p>Kept</p>');
  });

  it('drops scripts and their contents', () => {
    const { html } = sanitizeBody('<p>a</p><script>alert("x")</script><p>b</p>');
    expect(html).toBe('<p>a</p><p>b</p>');
    expect(html).not.toContain('alert');
  });

  it('drops style and iframe blocks too', () => {
    const { html } = sanitizeBody('<style>p{color:red}</style><p>a</p><iframe src="//ads"></iframe>');
    expect(html).toBe('<p>a</p>');
  });

  it('strips every attribute the stylesheet does not use', () => {
    const { html } = sanitizeBody('<p class="font_8" style="font-size:19px" data-x="1">Text</p>');
    expect(html).toBe('<p>Text</p>');
  });

  it('renames h1 to h2, because the page already has an h1', () => {
    const { html } = sanitizeBody('<h1>Heading</h1><h4>Sub</h4>');
    expect(html).toBe('<h2>Heading</h2><h3>Sub</h3>');
  });

  it('renames b and i to the tags the six shipped articles use', () => {
    const { html } = sanitizeBody('<p><b>bold</b> and <i>italic</i></p>');
    expect(html).toBe('<p><strong>bold</strong> and <em>italic</em></p>');
  });

  it('keeps lists, blockquotes and the callout div', () => {
    const { html } = sanitizeBody('<ul><li>one</li></ul><blockquote>q</blockquote><div class="callout u">c</div>');
    expect(html).toBe('<ul><li>one</li></ul><blockquote>q</blockquote><div class="callout">c</div>');
  });

  it('keeps a link and its href', () => {
    const { html } = sanitizeBody('<p><a href="https://example.com" target="_blank" rel="x">here</a></p>');
    expect(html).toBe('<p><a href="https://example.com">here</a></p>');
  });

  it('demotes a javascript: link to plain text and says so', () => {
    const { html, warnings } = sanitizeBody('<p><a href="javascript:alert(1)">click</a></p>');
    expect(html).toBe('<p>click</p>');
    expect(warnings).toContain('unsafe-link');
  });

  it('keeps a relative link', () => {
    const { html } = sanitizeBody('<p><a href="/shop">shop</a></p>');
    expect(html).toBe('<p><a href="/shop">shop</a></p>');
  });

  it('keeps an image with its src and alt', () => {
    const { html } = sanitizeBody('<p><img src="https://static.wixstatic.com/a.jpg" alt="A tablet" width="900"></p>');
    expect(html).toBe('<p><img src="https://static.wixstatic.com/a.jpg" alt="A tablet"></p>');
  });

  it('removes the spacer paragraphs Wix puts between blocks', () => {
    const { html } = sanitizeBody('<p>a</p><p>&nbsp;</p><p><br></p><p>b</p>');
    expect(html).toBe('<p>a</p><p>b</p>');
  });

  it('closes a tag the author left open, so the layout below cannot break', () => {
    const { html } = sanitizeBody('<p>unterminated');
    expect(html).toBe('<p>unterminated</p>');
  });

  it('ignores a stray closing tag', () => {
    const { html } = sanitizeBody('<p>a</p></div>');
    expect(html).toBe('<p>a</p>');
  });

  it('keeps a table as a table, in its own scroll container', () => {
    // 36 of the 39 real posts carry one — 93 in all. Unwrapping them ran the
    // cells together into a paragraph of adjacent words ("Lead0.5"), and the
    // wrapper is what stops a wide grid making the whole page scroll sideways.
    const { html, warnings } = sanitizeBody('<table><tr><td>a</td><td>b</td></tr></table>');
    expect(html).toBe('<div class="table-scroll"><table><tr><td>a</td><td>b</td></tr></table></div>');
    expect(warnings).not.toContain('table');
  });

  it('keeps colspan but drops the styling attributes around it', () => {
    const { html } = sanitizeBody('<table><tr><td colspan="2" width="300" class="w">a</td></tr></table>');
    expect(html).toContain('<td colspan="2">a</td>');
    expect(html).not.toContain('width');
  });

  it('refuses a junk colspan rather than passing it to table layout', () => {
    const { html } = sanitizeBody('<table><tr><td colspan="abc">a</td><td colspan="1">b</td></tr></table>');
    // 1 is the default, so it is dropped too rather than written out.
    expect(html).toContain('<td>a</td><td>b</td>');
  });

  it('does not wrap a nested table twice', () => {
    const { html } = sanitizeBody('<table><tr><td><table><tr><td>x</td></tr></table></td></tr></table>');
    expect(html.match(/table-scroll/g) ?? []).toHaveLength(1);
  });

  it('wraps text left loose between blocks', () => {
    const { html } = sanitizeBody('<p>a</p>stray sentence<p>b</p>');
    expect(html).toBe('<p>a</p><p>stray sentence</p><p>b</p>');
  });

  it('leaves text that is already inside a block alone', () => {
    const { html } = sanitizeBody('<blockquote>quoted</blockquote>');
    expect(html).toBe('<blockquote>quoted</blockquote>');
  });

  it('folds an absolute link to the old site back to a path', () => {
    // Wix writes internal links absolutely. Left as-is every in-article click
    // would leave the app and come back through a redirect hop.
    const { html } = sanitizeBody('<p><a href="https://www.7ohyea.ca/product-page/buy-7oh-tablets-canada">lime</a></p>');
    expect(html).toBe('<p><a href="/product-page/buy-7oh-tablets-canada">lime</a></p>');
  });

  it('leaves a genuinely external link absolute', () => {
    const { html } = sanitizeBody('<p><a href="https://example.com/7ohyea.ca">x</a></p>');
    expect(html).toBe('<p><a href="https://example.com/7ohyea.ca">x</a></p>');
  });

  it('turns a link to the old homepage into /', () => {
    const { html } = sanitizeBody('<p><a href="https://7ohyea.ca">home</a></p>');
    expect(html).toBe('<p><a href="/">home</a></p>');
  });

  it('escapes a quote inside an href instead of breaking out of the attribute', () => {
    const { html } = sanitizeBody(`<p><a href='https://x.test/?a=1&b="2"'>l</a></p>`);
    expect(html).toBe('<p><a href="https://x.test/?a=1&amp;b=&quot;2&quot;">l</a></p>');
  });
});

describe('readTime', () => {
  it('rounds to whole minutes at 200 words a minute', () => {
    expect(readTime(`<p>${'word '.repeat(600)}</p>`)).toBe('3 min');
  });
  it('never reports zero for a short post', () => {
    expect(readTime('<p>Three words here.</p>')).toBe('1 min');
  });
  it('counts words, not markup', () => {
    expect(readTime(`<p><strong>${'a '.repeat(200)}</strong></p>`)).toBe('1 min');
  });
});

describe('excerptFrom', () => {
  it('uses the opening text with the tags removed', () => {
    expect(excerptFrom('<p>The alkaloid <b>behind</b> the name.</p>'))
      .toBe('The alkaloid behind the name.');
  });
  it('cuts on a word boundary, never mid-word', () => {
    const out = excerptFrom(`<p>${'alkaloid '.repeat(40)}</p>`, 50);
    expect(out.endsWith('…')).toBe(true);
    expect(out.slice(0, -1).trim().split(' ').pop()).toBe('alkaloid');
    expect(out.length).toBeLessThanOrEqual(51);
  });
  it('leaves a short excerpt unmarked', () => {
    expect(excerptFrom('<p>Short.</p>')).toBe('Short.');
  });

  it('does not leave a gap where an inline tag met punctuation', () => {
    // Tags become spaces, so a link before a comma read "Regulations , and" in
    // every excerpt taken from a paragraph containing one — which was most.
    expect(excerptFrom('<p>Complying with the <a href="/x">Regulations</a>, and the rest.</p>'))
      .toBe('Complying with the Regulations, and the rest.');
  });
});

describe('dateLabel', () => {
  it('matches the "Mon YYYY" the shipped posts use', () => {
    expect(dateLabel('Mon, 12 May 2026 14:03:00 GMT')).toBe('May 2026');
  });
  it('is empty for an unreadable date, so the report can flag it', () => {
    expect(dateLabel('sometime last spring')).toBe('');
    expect(dateLabel('')).toBe('');
  });
});

describe('slugify', () => {
  it('makes a clean URL out of a keyword-stuffed title', () => {
    expect(slugify('Buy 7OH in Canada: what it is & why potency matters'))
      .toBe('buy-7oh-in-canada-what-it-is-why-potency-matters');
  });
  it('drops apostrophes rather than turning them into dashes', () => {
    expect(slugify("A beginner's first week")).toBe('a-beginners-first-week');
  });
  it('folds accents', () => {
    expect(slugify('Café notes')).toBe('cafe-notes');
  });
  it('truncates on a word boundary', () => {
    const out = slugify('one two three four five six seven eight nine ten eleven twelve', 30);
    expect(out.length).toBeLessThanOrEqual(30);
    expect(out.endsWith('-')).toBe(false);
    expect(out).toBe('one-two-three-four-five-six');
  });
  it('never returns an empty slug', () => {
    expect(slugify('!!! ???')).toBe('post');
  });
});

describe('pickCategory', () => {
  it('folds a case mismatch onto our spelling so the chips do not split', () => {
    expect(pickCategory(['science'], KNOWN_BLOG_CATS)).toBe('Science');
  });
  it('prefers a known category over an unknown one', () => {
    expect(pickCategory(['7OH News', 'Practical'], KNOWN_BLOG_CATS)).toBe('Practical');
  });
  it('keeps an unfamiliar category verbatim rather than guessing', () => {
    // blogCategories() derives the chip row from the posts, so a new category
    // earns its own chip. A keyword guess would be worse than a new chip.
    expect(pickCategory(['7OH News'], KNOWN_BLOG_CATS)).toBe('7OH News');
  });
  it('falls back to General when the post has none', () => {
    expect(pickCategory([], KNOWN_BLOG_CATS)).toBe('General');
    expect(pickCategory(['  '], KNOWN_BLOG_CATS)).toBe('General');
  });
});

describe('convertPosts', () => {
  const out = convertPosts(parseWixFeed(FEED), { known: KNOWN_BLOG_CATS, startOrder: 100 });

  it('builds a complete row for each post', () => {
    expect(out).toHaveLength(2);
    expect(out[0].post).toMatchObject({
      id: 'buy-7oh-in-canada-what-it-is-why-potency-matters',
      title: 'Buy 7OH in Canada: what it is & why potency matters',
      cat: 'Science',
      date_label: 'May 2026',
      featured: false,
      published: true,
      sort_order: 100,
    });
    expect(out[1].post.sort_order).toBe(101);
  });

  it('sanitizes the body it stores', () => {
    expect(out[0].post.body).toBe('<p>The alkaloid behind the name.</p><h2>What it is</h2><p>A <strong>minor</strong> alkaloid by quantity.</p>');
  });

  it('leaves img null so the Wix CDN is never depended on', () => {
    // next/image refuses a host missing from remotePatterns, and the CDN stops
    // being ours when the old site goes. NULL falls back to a site photo.
    expect(out[0].post.img).toBeNull();
    expect(out[0].coverImage).toBe('https://static.wixstatic.com/media/cover-one.jpg');
  });

  it('emits the redirect that carries the article ranking over', () => {
    expect(out[0].redirect).toEqual({
      source: '/post/buy-7oh-canada-what-is-7-hydroxymitragynine',
      destination: '/blog/buy-7oh-in-canada-what-it-is-why-potency-matters',
      permanent: true,
    });
  });

  it('gives every post a different tone class', () => {
    expect(out[0].post.tone).not.toBe(out[1].post.tone);
  });

  it('will not take a slug an existing post already uses', () => {
    // Otherwise `on conflict (id) do update` would overwrite the shipped
    // article with the imported one rather than adding it.
    const posts = parseWixFeed(FEED);
    posts[0].title = 'Storing botanicals so they actually last';
    const [first] = convertPosts(posts, { taken: ['storing-botanicals-so-they-actually-last'] });
    expect(first.post.id).toBe('storing-botanicals-so-they-actually-last-2');
  });

  it('does not let two imported posts collide with each other either', () => {
    const posts = parseWixFeed(FEED);
    posts[1].title = posts[0].title;
    const two = convertPosts(posts);
    expect(two[1].post.id).toBe(`${two[0].post.id}-2`);
  });

  it('omits the redirect when the feed carries no old URL', () => {
    const posts = parseWixFeed(FEED);
    posts[0].slug = '';
    expect(convertPosts(posts)[0].redirect).toBeNull();
  });

  it('repoints links between imported posts at their new paths', () => {
    // The real export cross-links 143 times. Left as /post/… every one takes a
    // redirect hop to reach a page sitting beside it in the same import, and
    // redirects.ts forbids building chains on purpose.
    const posts = parseWixFeed(FEED);
    posts[0].html = `<p>See <a href="/post/${posts[1].slug}">the other one</a>.</p>`;
    const out = convertPosts(posts, { keepSlugs: true });
    expect(out[0].post.body).toContain(`href="/blog/${out[1].post.id}"`);
    expect(out[0].post.body).not.toContain('/post/');
  });

  it('keeps a link to a post that was not imported', () => {
    // The pattern rule is the right answer for a page that does not exist here;
    // rewriting it would point at a /blog/ URL that 404s.
    const posts = parseWixFeed(FEED);
    posts[0].html = '<p><a href="/post/left-behind">gone</a></p>';
    expect(convertPosts(posts)[0].post.body).toContain('href="/post/left-behind"');
  });

  it('preserves a fragment when repointing', () => {
    const posts = parseWixFeed(FEED);
    posts[0].html = `<p><a href="/post/${posts[1].slug}#section">x</a></p>`;
    const out = convertPosts(posts, { keepSlugs: true });
    expect(out[0].post.body).toContain(`href="/blog/${out[1].post.id}#section"`);
  });

  it('honours --draft', () => {
    expect(convertPosts(parseWixFeed(FEED), { published: false })[0].post.published).toBe(false);
  });

  it('flags a post whose body is only the meta description', () => {
    // The live 7ohyea.ca feed is entirely like this: no content:encoded on any
    // item. Unflagged, the import looks successful and publishes one-sentence
    // stubs wearing the real articles' URLs and rankings.
    expect(out[0].bodyIsStub).toBe(false);
    expect(out[1].bodyIsStub).toBe(true);
  });

  it('lists body images still hosted elsewhere', () => {
    const posts = parseWixFeed(FEED);
    // Not first in the body — a leading image is the duplicated hero and is
    // dropped, so it is legitimately absent from this list.
    posts[0].html = '<p>Text.</p><p><img src="https://static.wixstatic.com/a.jpg"></p><p><img src="/local.png"></p>';
    expect(convertPosts(posts)[0].remoteImages).toEqual(['https://static.wixstatic.com/a.jpg']);
  });

  it('drops the hero image the article page already shows above the headline', () => {
    // 35 of the 39 real posts open with the same picture the page renders as
    // its cover, so importing verbatim showed it twice.
    const posts = parseWixFeed(FEED);
    posts[0].html = '<br><img src="https://x.test/hero.jpg" alt="Hero"><br><p>The article.</p>';
    const body = convertPosts(posts)[0].post.body;
    expect(body).toBe('<p>The article.</p>');
  });

  it('keeps an image that is part of the article', () => {
    const posts = parseWixFeed(FEED);
    posts[0].html = '<p>Intro.</p><img src="https://x.test/figure.jpg" alt="Figure"><p>More.</p>';
    expect(convertPosts(posts)[0].post.body).toContain('figure.jpg');
  });
});

describe('toSql', () => {
  const rows = convertPosts(parseWixFeed(FEED), { known: KNOWN_BLOG_CATS }).map(p => p.post);
  const sql = toSql(rows);

  it('escapes a quote in the content instead of ending the string early', () => {
    expect(sqlString("it's")).toBe("'it''s'");
    expect(sqlString(null)).toBe('null');
  });

  it('emits an idempotent upsert, so a half-finished paste is safe to re-run', () => {
    expect(sql).toContain('on conflict (id) do update set');
    expect(sql).toContain('updated_at = now()');
  });

  it('never overwrites img on a re-run', () => {
    // The picture is uploaded by hand after the import; a second run must not
    // put it back to null.
    expect(sql).not.toMatch(/img = excluded\.img/);
    expect(sql).toContain('body = excluded.body');
  });

  it('writes booleans and numbers unquoted so the column types match', () => {
    expect(sql).toMatch(/, false, true, 0\)/);
  });

  it('quotes a title containing an apostrophe', () => {
    const one = toSql([{ ...rows[0], title: "A beginner's week" }]);
    expect(one).toContain("'A beginner''s week'");
  });
});

// ---------------------------------------------------------------------------
// 🔴 Stored XSS: a tag TAG cannot parse is TEXT, and text must be escaped
// ---------------------------------------------------------------------------
describe('sanitizeBody escapes text it did not write itself', () => {
  // The walk's TAG regex cannot match a tag carrying an ODD NUMBER OF QUOTES.
  // Such a tag is therefore text to it — and both `src.slice` calls used to
  // emit that text RAW, so it reached `dangerouslySetInnerHTML` verbatim. The
  // dangling attribute closed against the next quoted attribute on the page,
  // the already-parsed handler survived, and it fired. Verified executing in
  // real Chromium before the fix, and refusing to after.
  const ODD_QUOTE = '<img src="x" onerror=alert(1) title="';

  /** Would a browser find an element with an inline event handler in here? */
  const hasLiveHandler = (html: string) => /<[a-zA-Z][^>]*\son[a-z]+\s*=/i.test(html);

  it('renders the odd-quote payload inert', () => {
    const { html } = sanitizeBody(ODD_QUOTE);
    expect(hasLiveHandler(html)).toBe(false);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('escapes it in the TAIL as well as between tags', () => {
    // Two separate `src.slice` calls, and the tail is the one a test that only
    // ever puts the payload first would never reach.
    const { html } = sanitizeBody(`<p>Real paragraph.</p>${ODD_QUOTE}`);
    expect(hasLiveHandler(html)).toBe(false);
    expect(html).toContain('Real paragraph.');
    expect(html).toContain('&lt;img');
  });

  it.each([
    ['single quotes', "<img src='x' onerror=alert(1) title='"],
    ['one bare quote', '<img onerror=alert(1) "'],
    ['svg onload', '<svg onload=alert(1) title="'],
    ['anchor handler', '<a href="x" onmouseover=alert(1) title="'],
  ])('neutralises %s', (_name, payload) => {
    expect(hasLiveHandler(sanitizeBody(payload).html)).toBe(false);
  });

  it('reports a malformed tag rather than swallowing it', () => {
    // Inert, but it renders as visible markup mid-article, and the ingest route
    // is the only thing that could ever tell anybody.
    expect(sanitizeBody(ODD_QUOTE).warnings).toContain('malformed-tag');
  });

  it('does NOT warn about ordinary prose containing a less-than', () => {
    // `a < b` is not a tag anybody wrote. Warning on it would make the signal
    // worthless on a site that sells things measured in milligrams.
    const { html, warnings } = sanitizeBody('<p>true when a < b holds</p>');
    expect(warnings).not.toContain('malformed-tag');
    expect(html).toContain('a &lt; b');
  });

  // ⚠️ The other two characters are deliberately NOT escaped. Both of these
  // fail loudly if somebody "completes" the escape later.
  it('leaves real entities alone — & is not escaped', () => {
    // 39 imported articles are full of these. Escaping `&` renders the literal
    // text `&amp;nbsp;` to every reader.
    const { html } = sanitizeBody('<p>Tom&#8217;s &amp; Jerry&nbsp;here</p>');
    expect(html).toContain('&#8217;');
    expect(html).toContain('&amp;');
    expect(html).toContain('&nbsp;');
    expect(html).not.toContain('&amp;amp;');
    expect(html).not.toContain('&amp;nbsp;');
  });

  it('still unwraps, keeps tables, and strips handlers from tags it CAN parse', () => {
    // The escape must not be mistaken for the whole defence: these are the
    // paths that were already correct and have to stay that way.
    expect(sanitizeBody('<div><span><span>Real text</span></span></div>').html)
      .toBe('<p>Real text</p>');
    expect(sanitizeBody('<table><tr><td>a</td></tr></table>').html)
      .toContain('<div class="table-scroll">');
    expect(sanitizeBody('<img src="x" onerror="alert(1)">').html)
      .toBe('<img src="x">');
    expect(sanitizeBody('<script>alert(1)</script>').html).toBe('');
  });

  it('leaves no raw < in the output of a hostile body at all', () => {
    // The property, stated directly: every `<` in the output was written by
    // this function. Widening TAG only moves the boundary; this is the rule.
    const hostile = [
      ODD_QUOTE,
      '<p>ok</p>',
      '<iframe src="javascript:alert(1)" title="',
      '<a href="javascript:alert(1)">t</a>',
      '<" onload=alert(1)>',
    ].join('');
    const { html } = sanitizeBody(hostile);
    for (const m of html.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9]*)/g)) {
      expect(['p', 'div', 'table', 'a', 'img', 'br', 'strong', 'em', 'h2', 'h3'])
        .toContain(m[1].toLowerCase());
    }
    expect(hasLiveHandler(html)).toBe(false);
  });
});
