/**
 * Turn the old Wix blog's RSS feed into rows for `blog_posts`.
 *
 * ## Why a feed and not a crawl
 *
 * Wix Blog publishes every post at `/blog-feed.xml`, and each `<item>` carries
 * the article's **full HTML body** in `<content:encoded>` — not the excerpt most
 * feeds ship. So one file, saved from a browser, contains every post's title,
 * date, categories, cover image, body and — critically — its **old URL**. That
 * last one is what makes the redirects possible; a copy-paste of the visible
 * text would lose it, and with it every article's accumulated search ranking.
 *
 * The dev sandbox has no egress to the live site (see CLAUDE.md), so the file
 * has to be saved by hand. That's the only manual step.
 *
 * ## Why the body is rewritten rather than copied
 *
 * `blog_posts.body` is injected with `dangerouslySetInnerHTML`, so whatever is
 * in it renders as-is. Wix's HTML is not safe to hand over untouched: it is
 * built from `<span>`s carrying inline styles that reference Wix's own CSS
 * variables and font stack, wrapped in `<div>`s with generated class names, and
 * it can contain `<script>`. Pasted straight in, an article would arrive with
 * broken typography at best and executing third-party script at worst.
 *
 * `sanitizeBody` rewrites it to the small tag set the article stylesheet
 * actually styles — the same set the six shipped articles use. Unknown tags are
 * **unwrapped, never deleted**: the goal is to lose formatting, not sentences.
 *
 * ## Slugs and redirects
 *
 * Posts are given clean slugs derived from their titles, and every one gets an
 * exact `/post/<wix-slug>` → `/blog/<new-slug>` redirect. Reusing Wix's own
 * keyword-stuffed slug would make the redirect unnecessary, but it would also
 * put `/blog/buy-7oh-canada-what-is-7-hydroxymitragynine-guide` in the address
 * bar forever. Since the redirect is generated mechanically here, the clean slug
 * costs nothing.
 */

export interface WixPost {
  title: string;
  /** Absolute URL as it appeared on Wix. */
  link: string;
  /** The `/post/<slug>` segment, which is what a redirect has to match. */
  slug: string;
  pubDate: string;
  categories: string[];
  /** Raw article HTML, straight out of the feed. */
  html: string;
  /**
   * Whether `html` is the real article (`<content:encoded>`) or only the
   * `<description>` — which on a Wix feed is the SEO meta description, a single
   * marketing sentence.
   *
   * This is not hypothetical: the live 7ohyea.ca feed ships **no**
   * `content:encoded` at all. Without this flag the import looks like it worked
   * and quietly publishes twenty one-sentence stubs, each one wearing the URL
   * and the search ranking of a real article — strictly worse than leaving the
   * posts where they are.
   */
  hasFullBody: boolean;
  /** Cover image URL, or '' when the feed carries none. */
  coverImage: string;
}

export interface DbBlogPost {
  id: string;
  title: string;
  cat: string;
  read_time: string;
  date_label: string;
  tone: string;
  excerpt: string;
  body: string;
  img: string | null;
  featured: boolean;
  published: boolean;
  sort_order: number;
}

export interface ImportedPost {
  post: DbBlogPost;
  /** `/post/<wix-slug>` → `/blog/<id>`. Null when the old URL wasn't a post URL. */
  redirect: { source: string; destination: string; permanent: boolean } | null;
  /** The Wix cover image, for re-uploading by hand. Not written to `img`. */
  coverImage: string;
  /** Images left pointing at Wix's CDN inside the body. */
  remoteImages: string[];
  /** Tags that were unwrapped and may have carried structure worth checking. */
  warnings: string[];
  /**
   * True when the feed carried no article text and `body` is only the meta
   * description. The caller must not import these — see `WixPost.hasFullBody`.
   */
  bodyIsStub: boolean;
}

// ---------------------------------------------------------------------------
// XML
// ---------------------------------------------------------------------------

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      // An out-of-range or unparseable reference is left alone rather than
      // turned into a replacement character — better a visible `&#99999999;`
      // than a silent corruption of the sentence around it.
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : whole;
    }
    return NAMED_ENTITIES[body] ?? whole;
  });
}

/** Strip a CDATA wrapper if there is one. Wix wraps titles and bodies in it. */
function unwrapCdata(s: string): string {
  const m = s.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return m ? m[1] : s;
}

/**
 * Read one child element out of an `<item>` block.
 *
 * Namespaced tags like `content:encoded` are matched literally, so the colon has
 * to be escaped for the regex. Only the FIRST occurrence is returned, which is
 * what every field here wants except `<category>` — that has its own reader.
 *
 * `html` decides how CDATA is treated, and the two cases genuinely differ:
 *
 * - **HTML fields** (`content:encoded`) must NOT be decoded again. Inside CDATA
 *   the markup is already literal, so a second pass would turn an article that
 *   *shows* `&lt;script&gt;` as text into one that *runs* it.
 * - **Plain-text fields** (`title`, `category`) must be. Wix escapes them even
 *   inside CDATA — the real feed has
 *   `<![CDATA[Sample Chain of Custody: Canada Lab &#38; Forensic Guide]]>` —
 *   so skipping the decode publishes the entity as visible text in the headline.
 */
function childText(item: string, tag: string, html = false): string {
  const re = new RegExp(`<${tag.replace(':', '\\:')}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag.replace(':', '\\:')}\\s*>`, 'i');
  const m = item.match(re);
  if (!m) return '';
  const raw = unwrapCdata(m[1]);
  const wasCdata = raw !== m[1];
  return (html && wasCdata ? raw : decodeEntities(raw)).trim();
}

function childList(item: string, tag: string): string[] {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}\\s*>`, 'gi');
  const out: string[] = [];
  for (const m of item.matchAll(re)) {
    // A category is plain text, so it decodes unconditionally — same reasoning
    // as the title above.
    const v = decodeEntities(unwrapCdata(m[1])).trim();
    if (v) out.push(v);
  }
  return out;
}

function attr(tagHtml: string, name: string): string {
  const m = tagHtml.match(new RegExp(`${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? decodeEntities(m[2] ?? m[3] ?? '') : '';
}

/** The `<slug>` in `/post/<slug>`, or the last path segment as a fallback. */
export function postSlug(link: string): string {
  const path = link.replace(/^[a-z]+:\/\/[^/]+/i, '').split(/[?#]/)[0];
  const m = path.match(/\/post\/([^/]+)\/?$/);
  if (m) return decodeURIComponent(m[1]);
  const segs = path.split('/').filter(Boolean);
  return segs.length ? decodeURIComponent(segs[segs.length - 1]) : '';
}

/**
 * Read the balanced element that starts at `open`, including its own tags.
 *
 * Wix nests the same tag inside itself constantly — sections within sections,
 * a table inside a table cell — so a lazy `[\s\S]*?</section>` stops at the
 * first inner close and truncates the article mid-sentence. This counts depth.
 */
function balancedFrom(html: string, openEnd: number, tag: string): string {
  let depth = 1;
  for (const t of html.slice(openEnd).matchAll(new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g'))) {
    depth += t[1] ? -1 : 1;
    if (depth === 0) return html.slice(openEnd, openEnd + t.index);
  }
  // Unbalanced: take the rest rather than nothing. Losing the article because
  // its container was never closed is the worse failure.
  return html.slice(openEnd);
}

/**
 * The inner HTML of the element carrying a given `data-hook`.
 *
 * **The tag name is read off the match, never assumed.** Wix puts the same hook
 * on more than one element — `post-title` is on both a `<div>` wrapper and the
 * `<h1>` inside it — so hardcoding the tag meant matching the `div`'s opening
 * tag and then counting `</h1>` from there. That never balances, so it returned
 * the entire rest of the page as the title, and the first real run produced a
 * 14-minute "title" containing the whole article.
 *
 * `prefer` picks between duplicates; without it the first is used.
 */
function elementByHook(html: string, hook: string, prefer?: string): string | null {
  const re = new RegExp(`<([a-z0-9-]+)[^>]*\\sdata-hook="${hook}"[^>]*>`, 'gi');
  let first: string | null = null;
  for (const m of html.matchAll(re)) {
    const tag = m[1].toLowerCase();
    const inner = balancedFrom(html, m.index + m[0].length, tag);
    if (!prefer || tag === prefer) return inner;
    if (first === null) first = inner;
  }
  return first;
}

function metaContent(html: string, prop: string): string {
  const m = html.match(new RegExp(`<meta[^>]*(?:property|name)="${prop}"[^>]*content="([^"]*)"`, 'i'));
  return m ? decodeEntities(m[1]) : '';
}

/**
 * Parse the file produced by `scripts/wix-blog-fetch.js` — the saved page HTML
 * of every post, collected by the owner's browser.
 *
 * This is the path that actually works for 7ohyea.ca. The RSS feed is set to
 * summaries, so it carries a one-sentence meta description per post and no
 * article text at all, and it caps at the 20 most recent of 39. The pages have
 * everything, because Wix server-renders them for Google.
 *
 * Wix's class names are generated and change without warning, so nothing here
 * keys on them. `data-hook` attributes are Wix's own stable handles and are
 * what the markup is addressed by:
 *   - `post-title`       the headline
 *   - `post-description` the rich-content body
 * with the date and cover image taken from the Open Graph tags, which are
 * standard rather than Wix-specific.
 */
export function parseWixPages(text: string): WixPost[] {
  const posts: WixPost[] = [];
  for (const m of text.matchAll(/<!--POST url="([^"]+)"([^>]*)-->([\s\S]*?)<!--\/POST-->/g)) {
    const [, link, attrs, html] = m;
    // The fetch script records a failure inline rather than dropping the post,
    // so a short file explains itself. Nothing to import from those.
    if (/\berror="/.test(attrs) || !html.trim()) continue;

    const body = elementByHook(html, 'post-description');
    // og:title first: it is a standard tag holding exactly the headline, where
    // the on-page element is wrapped in Wix's byline and read-time furniture.
    const title = metaContent(html, 'og:title')
      || stripTags(elementByHook(html, 'post-title', 'h1') ?? '');

    if (!body) continue;

    posts.push({
      title,
      link,
      slug: postSlug(link),
      pubDate: metaContent(html, 'article:published_time'),
      // Wix exposes no category on the post page — no article:section, no
      // /categories/ link in the markup. Left empty so pickCategory falls back
      // rather than inventing one from the words in the title.
      categories: [],
      html: body,
      hasFullBody: true,
      coverImage: metaContent(html, 'og:image'),
    });
  }
  return posts;
}

/** Parse a Wix blog RSS feed into its posts, in feed order (newest first). */
export function parseWixFeed(xml: string): WixPost[] {
  const posts: WixPost[] = [];
  for (const m of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item\s*>/gi)) {
    const item = m[1];
    const link = childText(item, 'link');
    const full = childText(item, 'content:encoded', true);
    const html = full || childText(item, 'description', true);
    const title = childText(item, 'title');
    // A feed item with neither a title nor a body is scaffolding, not a post.
    if (!title && !html) continue;
    posts.push({
      title,
      link,
      slug: postSlug(link),
      pubDate: childText(item, 'pubDate'),
      categories: childList(item, 'category'),
      html,
      hasFullBody: Boolean(full),
      coverImage: coverFrom(item, html),
    });
  }
  return posts;
}

function coverFrom(item: string, html: string): string {
  for (const tag of ['media:content', 'media:thumbnail', 'enclosure']) {
    const m = item.match(new RegExp(`<${tag.replace(':', '\\:')}[^>]*>`, 'i'));
    if (m) {
      const url = attr(m[0], 'url');
      if (url) return url;
    }
  }
  const img = html.match(/<img[^>]*>/i);
  return img ? attr(img[0], 'src') : '';
}

// ---------------------------------------------------------------------------
// HTML
// ---------------------------------------------------------------------------

/** Elements whose *contents* go too — markup, not prose. */
const DROP = ['script', 'style', 'iframe', 'noscript', 'svg', 'form', 'video', 'audio', 'object', 'embed', 'head', 'button', 'select', 'textarea'];

/** Wix's tags renamed to ones the article stylesheet knows about. */
const RENAME: Record<string, string> = {
  h1: 'h2', h4: 'h3', h5: 'h3', h6: 'h3',
  b: 'strong', i: 'em', figcaption: 'p',
};

// Tables are kept rather than unwrapped. 36 of the 39 posts in the real export
// carry at least one — 93 in total — and unwrapping ran their cells together
// into a paragraph of adjacent words. `wrapTables` puts each one in a scroll
// container afterwards; see the .article-body table rules in globals.css.
const ALLOWED = new Set(['p', 'h2', 'h3', 'strong', 'em', 'ul', 'ol', 'li', 'blockquote', 'br', 'a', 'img', 'hr', 'div',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption']);
const VOID = new Set(['br', 'img', 'hr']);
const ATTRS: Record<string, string[]> = {
  a: ['href'], img: ['src', 'alt'], div: ['class'],
  // Cells merged across columns lose their meaning without these; every other
  // table attribute (width, bgcolor, Wix's classes) is styling and is dropped.
  td: ['colspan', 'rowspan'], th: ['colspan', 'rowspan', 'scope'],
};

/** Unwrapping these loses structure a reader would notice. Worth reporting. */
const STRUCTURAL = new Set(['dl', 'dt', 'dd', 'pre', 'code']);

/**
 * Hosts the old site served itself on. An in-article link to one of these is a
 * link to *this* site, written absolutely because Wix's editor writes them that
 * way — so it is folded back to a path.
 *
 * Left as an absolute URL it would still work, via HOST_REDIRECTS and the
 * `/product-page/:slug` rule, but every internal click would take a redirect hop
 * and leave and re-enter the app. Making it relative keeps navigation client-side
 * and means the article survives the redirect map being pruned later.
 */
const OLD_HOSTS = /^https?:\/\/(www\.)?7ohyea\.(ca|com)(?=\/|$)/i;

function safeHref(href: string): string | null {
  const v = href.trim();
  // Anything that isn't plainly a link. `javascript:` is the reason this exists;
  // `data:` is excluded for the same reason it is on uploads.
  if (/^[a-z][a-z0-9+.-]*:/i.test(v) && !/^(https?|mailto|tel):/i.test(v)) return null;
  const local = v.replace(OLD_HOSTS, '');
  return local === '' ? '/' : local;
}

function renderAttrs(tag: string, raw: string): string | null {
  const keep = ATTRS[tag];
  if (!keep) return '';
  const out: string[] = [];
  for (const m of raw.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)')/g)) {
    const name = m[1].toLowerCase();
    if (!keep.includes(name)) continue;
    let value = decodeEntities(m[3] ?? m[4] ?? '');
    if (name === 'href') {
      const safe = safeHref(value);
      // A link with a hostile scheme keeps its text and loses its href, rather
      // than losing the sentence it sits in.
      if (safe === null) return null;
      value = safe;
    }
    if (name === 'class') {
      // The one class the stylesheet defines. Everything else is Wix's.
      if (!/\bcallout\b/.test(value)) continue;
      value = 'callout';
    }
    if (name === 'colspan' || name === 'rowspan') {
      // Digits only. These reach the browser's table layout algorithm, and a
      // junk value there does more than look wrong — it reflows the grid.
      // A span of 1 is the default, so it is dropped rather than written out.
      const n = parseInt(value, 10);
      if (!Number.isFinite(n) || n < 2 || n > 100) continue;
      value = String(n);
    }
    out.push(`${name}="${value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"`);
  }
  return out.length ? ' ' + out.join(' ') : '';
}

/**
 * 🔴 Text between tags is ESCAPED, and that is the whole XSS boundary.
 *
 * `TAG` cannot match a tag carrying an ODD NUMBER OF QUOTES — its `"[^"]*"`
 * alternative needs a closing quote and `[^>"']` cannot consume one — so
 * `<img src="x" onerror=… title="` is not a tag to this walk, it is text. Both
 * `src.slice` calls emitted that text RAW, so it reached the article's
 * `dangerouslySetInnerHTML` verbatim: the dangling attribute closed against the
 * next quoted attribute on the page (`class="wrap"` on the sibling div), the
 * already-parsed `onerror` survived, `src="x"` 404'd and the handler fired.
 * Confirmed executing in real Chromium, 2026-12-07.
 *
 * 🔑 The property is *no `<` reaches the output that this function did not
 * write itself*, which is why escaping one character is the entire fix rather
 * than a patch on one regex. Widening `TAG` only moves the boundary to the next
 * shape it cannot parse; a parser this walk is not.
 *
 * ⚠️ Only `<` is escaped, and the other two are deliberate, not an oversight:
 *   `&` — the input is HTML and is full of real entities (`&nbsp;`, `&#8217;`,
 *         `&amp;`). Escaping it renders `&amp;nbsp;` as visible text in all 39
 *         imported articles.
 *   `>` — cannot open anything. A bare `>` is text to every parser, and leaving
 *         it keeps `wrapTables` / `wrapOrphanText` / `tidy` matching the tags
 *         they are written against.
 */
function escapeText(text: string): string {
  return text.replace(/</g, '&lt;');
}

/** A `<` that was about to open an element — prose like `a < b` is not this. */
const TAG_SHAPED = /<[a-zA-Z/]/;

/**
 * Rewrite arbitrary HTML to the tag set the article body styles.
 *
 * Unknown tags are unwrapped — their children survive. That is the whole point:
 * Wix nests every paragraph inside two or three `<span>`s, and deleting an
 * element's contents along with it would delete the article.
 */
export function sanitizeBody(html: string): { html: string; warnings: string[] } {
  const warnings = new Set<string>();

  let src = html.replace(/<!--[\s\S]*?-->/g, '');
  for (const t of DROP) {
    src = src.replace(new RegExp(`<${t}\\b[^>]*>[\\s\\S]*?</${t}\\s*>`, 'gi'), '');
    src = src.replace(new RegExp(`<${t}\\b[^>]*/?>`, 'gi'), '');
  }

  const stack: { name: string; kept: string | null }[] = [];
  let out = '';
  let last = 0;
  const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;

  const text = (run: string) => {
    // A tag-shaped `<` surviving to here is a tag TAG could not parse, which is
    // the only way the escape above is load-bearing. Worth a warning: it is
    // inert now, but it renders as visible markup in the middle of an article.
    if (TAG_SHAPED.test(run)) warnings.add('malformed-tag');
    out += escapeText(run);
  };

  for (const m of src.matchAll(TAG)) {
    text(src.slice(last, m.index));
    last = m.index + m[0].length;

    const closing = m[1] === '/';
    const name = m[2].toLowerCase();
    const mapped = RENAME[name] ?? name;

    if (closing) {
      // Find the matching open tag. Anything still open above it was never
      // closed, so it is closed here — malformed input must not leak tags.
      const at = stack.map(f => f.name).lastIndexOf(name);
      if (at < 0) continue;
      for (let i = stack.length - 1; i >= at; i--) {
        const f = stack[i];
        if (f.kept) out += `</${f.kept}>`;
      }
      stack.length = at;
      continue;
    }

    if (!ALLOWED.has(mapped)) {
      if (STRUCTURAL.has(name)) warnings.add(name);
      if (!VOID.has(name) && m[4] !== '/') stack.push({ name, kept: null });
      continue;
    }

    const attrs = renderAttrs(mapped, m[3]);
    // renderAttrs returns null only for an unsafe href, which demotes the <a>
    // to an unwrap rather than dropping its text.
    if (attrs === null) {
      warnings.add('unsafe-link');
      if (!VOID.has(mapped) && m[4] !== '/') stack.push({ name, kept: null });
      continue;
    }
    // A <div> is only a real element here when it is the callout; every other
    // div is Wix layout scaffolding and gets unwrapped.
    if (mapped === 'div' && !attrs.includes('callout')) {
      stack.push({ name, kept: null });
      continue;
    }

    if (VOID.has(mapped)) { out += `<${mapped}${attrs}>`; continue; }
    out += `<${mapped}${attrs}>`;
    if (m[4] !== '/') stack.push({ name, kept: mapped });
  }
  text(src.slice(last));
  for (let i = stack.length - 1; i >= 0; i--) if (stack[i].kept) out += `</${stack[i].kept}>`;

  return { html: wrapTables(wrapOrphanText(tidy(out))), warnings: [...warnings] };
}

/**
 * Put every table in its own horizontal scroller.
 *
 * A five-column comparison table does not fit a 360px phone. Left bare it makes
 * the whole document scroll sideways, which is the one thing the rest of the
 * site's layout rules forbid — wide content scrolls inside its own container.
 *
 * Applied as a post-pass rather than during the walk because the walk emits
 * tags as it meets them and has nowhere to hang a wrapper, and because a table
 * nested inside another table must not be wrapped twice.
 */
function wrapTables(html: string): string {
  let out = '';
  let last = 0;
  let depth = 0;
  for (const m of html.matchAll(/<(\/?)table\b[^>]*>/g)) {
    const closing = m[1] === '/';
    if (!closing && depth === 0) {
      out += html.slice(last, m.index) + '<div class="table-scroll">';
      last = m.index;
    }
    depth += closing ? -1 : 1;
    if (closing && depth === 0) {
      out += html.slice(last, m.index + m[0].length) + '</div>';
      last = m.index + m[0].length;
    }
    // A stray </table> would drive depth negative and wrap the rest of the
    // article; the walk above already balances tags, but this stays honest.
    if (depth < 0) depth = 0;
  }
  return out + html.slice(last);
}

/**
 * Put loose top-level text into a paragraph.
 *
 * Unwrapping is what keeps sentences when a tag isn't recognised, but it can
 * leave text with no block around it — a table's cells are the common case, and
 * Wix bodies also carry stray text between blocks. The article stylesheet styles
 * `p`, not bare text nodes, so those sentences render at the wrong size with no
 * spacing, which reads as a broken import rather than a lost table.
 */
function wrapOrphanText(html: string): string {
  const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/?)>/g;
  let out = '';
  let last = 0;
  let depth = 0;
  const flush = (text: string) => {
    out += depth === 0 && text.trim() ? `<p>${text.trim()}</p>` : text;
  };
  for (const m of html.matchAll(TAG)) {
    flush(html.slice(last, m.index));
    last = m.index + m[0].length;
    out += m[0];
    const name = m[2].toLowerCase();
    if (VOID.has(name) || m[4] === '/') continue;
    if (m[1] === '/') depth = Math.max(0, depth - 1); else depth++;
  }
  flush(html.slice(last));
  return out;
}

function tidy(html: string): string {
  return html
    .replace(/\s+/g, ' ')
    // Wix ends most paragraphs with a spacer paragraph holding one nbsp.
    .replace(/<p>(?:\s|&nbsp;|<br>)*<\/p>/gi, '')
    .replace(/<(h2|h3|blockquote|li|div)>\s+/gi, '<$1>')
    .replace(/\s+<\/(h2|h3|blockquote|li|div|p)>/gi, '</$1>')
    .replace(/>\s+</g, '><')
    .trim();
}

export function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    // Tags become spaces, so an inline link before a comma left "Regulations ,
    // and" in every excerpt built from a paragraph containing one.
    .replace(/\s+([,.;:!?%)\]])/g, '$1')
    .replace(/([([])\s+/g, '$1')
    .trim();
}

/**
 * Drop a leading hero image from an imported body.
 *
 * 35 of the 39 real posts open with the same picture the article page already
 * renders above the headline, so importing it verbatim showed it twice — once
 * as the page's hero and again as the first thing in the text. Wix wraps it in
 * line breaks, which are also stripped.
 *
 * Only a leading image goes. Pictures further down are part of the article and
 * are left exactly where the author put them.
 */
export function dropLeadHero(html: string): string {
  return html
    .replace(/^(?:\s|<br\s*\/?>)*(?:<p>\s*)?<img\b[^>]*>(?:\s*<\/p>)?/i, '')
    .replace(/^(?:\s|<br\s*\/?>)+/i, '')
    .replace(/(?:\s|<br\s*\/?>)+$/i, '')
    .trim();
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------

const WORDS_PER_MIN = 200;

export function readTime(bodyHtml: string): string {
  const words = stripTags(bodyHtml).split(/\s+/).filter(Boolean).length;
  return `${Math.max(1, Math.round(words / WORDS_PER_MIN))} min`;
}

/**
 * The card blurb.
 *
 * Taken from the opening paragraphs rather than a Wix `<description>`, which is
 * often the same body truncated mid-tag. Cut on a word boundary — a blurb that
 * ends "…the alkaloid conte…" reads as a bug.
 */
export function excerptFrom(bodyHtml: string, max = 190): string {
  const text = stripTags(bodyHtml);
  if (text.length <= max) return text;
  const cut = text.slice(0, max);
  const at = cut.lastIndexOf(' ');
  return (at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[,;:.\s]+$/, '') + '…';
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mon YYYY", matching the six shipped posts. Empty when the date is unusable. */
export function dateLabel(pubDate: string): string {
  const d = new Date(pubDate);
  if (Number.isNaN(d.getTime())) return '';
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export function slugify(title: string, max = 60): string {
  const base = title
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (base.length <= max) return base || 'post';
  const cut = base.slice(0, max);
  const at = cut.lastIndexOf('-');
  return (at > 20 ? cut.slice(0, at) : cut).replace(/-+$/, '') || 'post';
}

/**
 * Pick the category.
 *
 * A Wix category that matches one of ours (ignoring case) is folded onto our
 * spelling so the chips don't split into "Science" and "science". Anything else
 * is kept **verbatim** rather than guessed at from keywords — `blogCategories`
 * derives the chip row from the posts, so an unfamiliar category gets its own
 * chip and nothing is lost. A wrong guess would be worse than a new chip.
 */
export function pickCategory(categories: string[], known: readonly string[]): string {
  for (const c of categories) {
    const hit = known.find(k => k.toLowerCase() === c.trim().toLowerCase());
    if (hit) return hit;
  }
  const first = categories.map(c => c.trim()).find(Boolean);
  return first || 'General';
}

const TONES = ['t1', 't2', 't3', 't4', 't5', 't6'];

export interface ConvertOptions {
  /**
   * Reuse Wix's own slug as the post id instead of deriving one from the title.
   *
   * The original reasoning for deriving was that Wix slugs are keyword-stuffed.
   * Against the real export that turned out to be backwards: Wix's
   * `hazardous-materials-shipping-canada` is shorter and cleaner than the
   * derived `hazardous-materials-shipping-in-canada-tdg-compliance-guide`,
   * because Wix slugs come from a hand-set SEO field while the derived ones come
   * from full titles that were themselves written for search.
   *
   * It also removes the redirect map entirely when every post is imported: the
   * old and new paths differ only in `/post/` vs `/blog/`, so one pattern rule
   * covers all of them and there is no per-post list to drift out of sync.
   */
  keepSlugs?: boolean;
  /** Slugs already in use — the six shipped posts, plus anything in /admin. */
  taken?: Iterable<string>;
  known?: readonly string[];
  /** First `sort_order` to assign; posts count up from here. */
  startOrder?: number;
  /**
   * Whether the imported posts go live immediately. Defaults to true: each one
   * has a redirect pointing at it from a URL Google already indexed, and a
   * redirect that lands on a 404 is worse than the 404 it replaced.
   */
  published?: boolean;
}

export function convertPosts(posts: WixPost[], opts: ConvertOptions = {}): ImportedPost[] {
  const taken = new Set(opts.taken ?? []);
  const known = opts.known ?? [];
  const startOrder = opts.startOrder ?? 0;
  const published = opts.published !== false;

  const converted = posts.map((w, i) => {
    let id = opts.keepSlugs && w.slug ? slugify(w.slug, 80) : slugify(w.title || w.slug);
    // A collision here would have the second post silently overwrite the first
    // on `on conflict do update`.
    if (taken.has(id)) {
      let n = 2;
      while (taken.has(`${id}-${n}`)) n++;
      id = `${id}-${n}`;
    }
    taken.add(id);

    const { html: sanitized, warnings } = sanitizeBody(w.html);
    const html = dropLeadHero(sanitized);
    const remoteImages = [...html.matchAll(/<img[^>]*>/gi)]
      .map(m => attr(m[0], 'src'))
      .filter(src => /^https?:\/\//i.test(src));

    return {
      post: {
        id,
        title: w.title || id,
        cat: pickCategory(w.categories, known),
        read_time: readTime(html),
        date_label: dateLabel(w.pubDate),
        tone: TONES[i % TONES.length],
        excerpt: excerptFrom(html),
        body: html,
        // Left unset on purpose. The cover lives on Wix's CDN, which stops being
        // ours the moment the old site goes, and next/image would refuse the
        // host anyway (next.config.ts scopes remotePatterns to Supabase). NULL
        // falls back to BLOG_IMAGES / the default photo, so the card still looks
        // right while the real picture is re-uploaded through /admin.
        img: null,
        featured: false,
        published,
        sort_order: startOrder + i,
      },
      redirect: w.slug
        ? { source: `/post/${w.slug}`, destination: `/blog/${id}`, permanent: true }
        : null,
      coverImage: w.coverImage,
      remoteImages,
      warnings,
      bodyIsStub: !w.hasFullBody,
    };
  });

  // Repoint the articles' links at each other.
  //
  // The posts cross-link heavily — 143 links in the real export — and Wix wrote
  // them as absolute URLs on its own domain, which `safeHref` folds to `/post/…`
  // paths. Left that way every in-article link takes a redirect hop to reach the
  // very page sitting beside it in the same import, and redirects.ts is explicit
  // that chains lose signal at each hop and must not be built deliberately.
  //
  // Only slugs that were actually imported are rewritten. A link to a post left
  // behind still points at `/post/…` and is caught by the pattern rule, which is
  // the right answer for a page that does not exist here.
  const bySlug = new Map(posts.map((w, i) => [w.slug, converted[i].post.id]));
  for (const item of converted) {
    item.post.body = item.post.body.replace(
      /href="\/post\/([^"#?]+)((?:[#?][^"]*)?)"/g,
      (whole, slug: string, suffix: string) => {
        const id = bySlug.get(decodeURIComponent(slug));
        return id ? `href="/blog/${id}${suffix}"` : whole;
      },
    );
  }

  return converted;
}

// ---------------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------------

export function sqlString(v: string | null): string {
  return v === null ? 'null' : `'${v.replace(/'/g, "''")}'`;
}

/**
 * One idempotent upsert per post.
 *
 * `on conflict (id) do update` rather than a plain insert so a half-finished
 * paste can be re-run, and so a re-import after fixing the feed corrects the
 * rows instead of erroring on the first one.
 *
 * `img` is excluded from the update list deliberately: once a picture has been
 * uploaded through /admin, re-running the import must not blank it back to null.
 */
export function toSql(rows: DbBlogPost[], batchSize = 0): string {
  // One statement per `batchSize` rows. The real import is 39 articles at
  // roughly 20 KB of body each — a single INSERT is 840 KB, which is painful to
  // paste into a browser SQL editor and rolls the whole lot back if one row
  // trips. Batched, the file can be run in pieces and a failure is contained.
  if (batchSize > 0 && rows.length > batchSize) {
    const out: string[] = [];
    for (let i = 0; i < rows.length; i += batchSize) out.push(toSql(rows.slice(i, i + batchSize)));
    return out.join('\n');
  }
  const cols = ['id', 'title', 'cat', 'read_time', 'date_label', 'tone', 'excerpt', 'body', 'img', 'featured', 'published', 'sort_order'];
  const values = rows.map(r => '  (' + cols.map(c => {
    const v = (r as unknown as Record<string, unknown>)[c];
    if (typeof v === 'boolean') return String(v);
    if (typeof v === 'number') return String(v);
    return sqlString(v as string | null);
  }).join(', ') + ')').join(',\n');

  const updates = cols.filter(c => c !== 'id' && c !== 'img')
    .map(c => `    ${c} = excluded.${c}`).join(',\n');

  return `insert into public.blog_posts (${cols.join(', ')})\nvalues\n${values}\non conflict (id) do update set\n${updates},\n    updated_at = now();\n`;
}
