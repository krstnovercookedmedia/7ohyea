/**
 * Turning an outside publishing tool's article into a `blog_posts` row.
 *
 * Asked for 2026-09-16: *"I been trying to use babylovegrowth to post the
 * articles for the blog but it's connecting to the old wix site for some
 * reason"*.
 *
 * 🔑 **It was not a DNS problem, and that is worth stating because it is the
 * obvious wrong answer.** BabyLoveGrowth publishes into Wix through the WIX
 * ACCOUNT — an authorised app connection — not by looking up `7ohyea.ca`. So
 * moving the domain to Vercel could never have changed where it posted, and it
 * will keep filling the old site until the integration itself is repointed.
 * Every article written since the cutover went somewhere no visitor can reach.
 *
 * This storefront is not one of the platforms it publishes to natively (Wix,
 * WordPress, Shopify, Webflow, Ghost…), so the route in is their **Webhook**
 * integration, and that needs an endpoint here. `/api/blog/ingest` is it.
 *
 * ## Why this file is deliberately forgiving
 *
 * ⚠️ **Nothing here has ever seen a real payload from them.** The sandbox has no
 * egress to their docs, so the field names below come from their published
 * description (`title`, `slug`, `content_html` or `content_markdown`,
 * `metaDescription`, `heroImageUrl`, `status`) and not from an observed request.
 * Guessing ONE spelling and 400ing on the rest would turn "your articles publish
 * now" into "something went wrong" for the one person who needs it — exactly the
 * reasoning `extractPaymentMethods()` is written from, and it was right there.
 * So: the article may arrive at the top level or wrapped, every field has its
 * plausible aliases, and an unreadable body comes back **naming the keys it did
 * receive** so the mapping can be fixed in one round trip instead of one deploy
 * per guess.
 */
import { sanitizeBody, slugify, readTime, excerptFrom, stripTags } from './wixImport';

export interface IngestPost {
  id: string;
  title: string;
  body: string;
  excerpt: string;
  img: string | null;
  cat: string;
  read_time: string;
  date_label: string;
  published: boolean;
  tone: string;
  featured: boolean;
  sort_order: number;
}

export type IngestResult =
  | {
      ok: true;
      post: IngestPost;
      warnings: string[];
      /**
       * The subset of `warnings` that are BANNED CLAIMS — a false statement
       * about this shop's testing, which nothing else in the codebase can catch
       * once it arrives over HTTP.
       *
       * 🔴 **These no longer hold the article back** (owner, 2026-09-28: *"No
       * need for filter"*). They are reported instead, and the caller ALERTS on
       * them, because the article is live by the time anyone reads the mail.
       *
       * ⚠️ Still kept separate from `warnings`, which also carries sanitiser
       * notes ("an unknown tag was unwrapped"). Those are housekeeping and
       * nobody has to act on them; emailing about both would bury the one that
       * matters in a stream of the ones that don't, and then neither gets read.
       */
      claims: string[];
      /** True when the payload's own `status` asked for a draft. */
      askedDraft: boolean;
    }
  | { ok: false; error: string; sawKeys?: string[] };

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

type Bag = Record<string, unknown>;

function isBag(v: unknown): v is Bag {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/**
 * The article object, wherever it turns out to live.
 *
 * A webhook that wraps its payload (`{ article: {...} }`, `{ data: {...} }`) and
 * one that does not are equally likely, and which of the two this is cannot be
 * looked up from here.
 */
export function unwrapArticle(raw: unknown): Bag {
  if (!isBag(raw)) return {};
  for (const key of ['article', 'post', 'data', 'payload', 'content']) {
    const inner = raw[key];
    // Only descend if the inner object looks like the article — otherwise a
    // `content` field holding the body STRING would be mistaken for a wrapper
    // and the whole article thrown away.
    if (isBag(inner) && ['title', 'slug', 'content_html', 'contentHtml', 'html'].some(k => k in inner)) {
      return inner;
    }
  }
  return raw;
}

/** First non-empty string among the aliases. */
function str(o: Bag, ...keys: string[]): string {
  for (const k of keys) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

/**
 * Markdown to the tag set `.article-body` styles.
 *
 * ⚠️ **Deliberately small, and only a fallback.** `content_html` is preferred
 * whenever it is sent; this exists so an integration configured to emit
 * markdown is not simply refused. It covers what an article actually uses —
 * headings, paragraphs, lists, quotes, rules, bold, italic, links, images — and
 * nothing else. Anything it does not recognise survives as paragraph text
 * rather than being dropped, the same rule `sanitizeBody` follows: losing a
 * paragraph is worse than leaving a stray asterisk in one.
 */
export function markdownToHtml(md: string): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s: string) => esc(s)
    .replace(/!\[([^\]]*)\]\(([^)\s]+)[^)]*\)/g, (_m, a, u) => `<img src="${u}" alt="${a}" />`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_m, t, u) => `<a href="${u}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|\W)_([^_\n]+)_(?=\W|$)/g, '$1<em>$2</em>');

  const out: string[] = [];
  let list: 'ul' | 'ol' | null = null;
  const closeList = () => { if (list) { out.push(`</${list}>`); list = null; } };

  for (const rawLine of md.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) { closeList(); continue; }

    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      // h1 is the page's own title, already rendered above the body — a second
      // one in the article competes with it for the document outline.
      const level = Math.min(3, Math.max(2, h[1].length));
      out.push(`<h${level}>${inline(h[2])}</h${level}>`);
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line)) { closeList(); out.push('<hr />'); continue; }
    if (/^>\s?/.test(line)) { closeList(); out.push(`<blockquote>${inline(line.replace(/^>\s?/, ''))}</blockquote>`); continue; }

    const ul = /^[-*+]\s+(.*)$/.exec(line);
    const ol = /^\d+[.)]\s+(.*)$/.exec(line);
    if (ul || ol) {
      const want = ul ? 'ul' : 'ol';
      if (list !== want) { closeList(); out.push(`<${want}>`); list = want; }
      out.push(`<li>${inline((ul || ol)![1])}</li>`);
      continue;
    }

    closeList();
    out.push(`<p>${inline(line)}</p>`);
  }
  closeList();
  return out.join('\n');
}

/**
 * 🔴 Claims this store may not make, checked on the way IN.
 *
 * An SEO writing tool generating copy about 7-hydroxymitragynine tablets will
 * reach for "lab-tested" as a matter of course — it is the single most natural
 * thing to write, and it is FALSE here: only the powders are tested, never the
 * pressed tablet (see WHERE THE TESTING ACTUALLY HAPPENS). The 2026-09-06 sweep
 * removed that claim from about fifty places by hand, and `testingCopy.test.ts`
 * keeps it out of the repo — but a test cannot see an article that arrives over
 * HTTP and goes straight into the database.
 *
 * 🔴 **This list NO LONGER BLOCKS ANYTHING — it is a smoke alarm, not a lock.**
 * The question has been answered twice in one day and both answers are the
 * owner's: *"1. Published itself"*, then *"No need for filter"*. Every article
 * now publishes on arrival, and a match here sends an email naming the article
 * and the sentence so it can be fixed on a page that is already live.
 *
 * ⚠️ **Read before reinstating the block.** Holding flagged articles was built,
 * shipped, and withdrawn within a day — not because the risk is imaginary, but
 * because this shop's whole problem was articles nobody knew to look at, and a
 * hold recreates that for the exact articles most worth reading. If a bad claim
 * ever does reach a live page, the cheap fix is a new pattern here plus one
 * edit in /admin, and the mail is what makes that possible at all.
 *
 * ⚠️ It catches phrasings that have actually occurred; a paraphrase nobody has
 * seen walks straight past it. Adding a pattern is cheap — do it the moment a
 * bad sentence gets through.
 */
const BANNED: { re: RegExp; why: string }[] = [
  { re: /\blab[- ]tested[\w\s-]{0,30}\btablets?\b/i, why: 'says the TABLETS are lab-tested — only the powders are' },
  { re: /\btablets?\b[^.!?]{0,40}\bare lab[- ]tested\b/i, why: 'says the TABLETS are lab-tested — only the powders are' },
  { re: /\b(every|each)\s+batch\s+is\s+(lab[- ])?tested\b/i, why: 'claims every batch is tested' },
  { re: /\bpharmaceutical[- ](grade|standards?)\b/i, why: 'claims pharmaceutical grade/standards' },
  { re: /\bGMP\b/, why: 'claims GMP' },
  { re: /\bhealth canada[- ]approved\b/i, why: 'claims Health Canada approval' },
];

export function bannedClaims(html: string): string[] {
  const text = stripTags(html);
  return BANNED.filter(b => b.re.test(text)).map(b => b.why);
}

/**
 * Words in a `status`-ish field that mean the TOOL itself does not want this
 * live yet.
 *
 * ⚠️ Matched permissively, and that asymmetry is on purpose: this list can only
 * ever move an article towards *not* publishing, so a false positive costs one
 * click in /admin while a false negative puts an unfinished article on a public
 * page. `schedul` is in because a scheduled post is one whose author has named a
 * later time — publishing it now is the one thing they asked not to happen.
 */
const DRAFT_WORDS = /draft|pending|unpublish|schedul|review|hold/i;

/**
 * Normalise one incoming article into a row.
 *
 * 🔴 **Every article publishes itself.** Owner, 2026-09-28: *"1. Published
 * itself"* — the tool auto-published into Wix and stopped doing so here, so
 * every article needed a click nobody knew to make and they piled up unread —
 * and then, of the claim check built alongside it, *"No need for filter"*.
 *
 * **One thing withholds publication, and it can never grant it:** the payload's
 * own status asking for a draft. A tool that says `draft` is not asking to be
 * second-guessed. Nothing else holds an article — not a sanitiser warning, and
 * since the second decision above, not a banned claim either.
 *
 * ⚠️ **`claims` is returned so the caller can ALERT.** It is now the only thing
 * standing between an outside writing tool and a false statement about this
 * shop's testing on a live page — and since it no longer stops the page going
 * up, the mail is the entire mechanism rather than a courtesy beside one.
 */
export function normalizeIngest(raw: unknown): IngestResult {
  const a = unwrapArticle(raw);

  const title = str(a, 'title', 'name', 'headline');
  if (!title) {
    return { ok: false, error: 'No title in the payload.', sawKeys: Object.keys(a).slice(0, 40) };
  }

  const html = str(a, 'content_html', 'contentHtml', 'html', 'body_html', 'bodyHtml', 'content', 'body');
  const markdown = str(a, 'content_markdown', 'contentMarkdown', 'markdown', 'body_markdown', 'md');
  // HTML wins when both arrive: it is what the article stylesheet is written
  // for, and the markdown converter above is a fallback, not a second renderer.
  const source = html || (markdown ? markdownToHtml(markdown) : '');
  if (!source) {
    return {
      ok: false,
      error: 'No article body. Expected content_html (preferred) or content_markdown.',
      sawKeys: Object.keys(a).slice(0, 40),
    };
  }

  // Run through the same rewriter the Wix import used: it reduces arbitrary
  // markup to the tags `.article-body` styles, unwraps rather than deletes what
  // it does not know, and strips <script>. An article arriving over HTTP from a
  // third party is exactly the input that rule was written for.
  const { html: body, warnings: sanitizeWarnings } = sanitizeBody(source);
  if (!stripTags(body).trim()) {
    return { ok: false, error: 'The article body was empty once the markup was cleaned up.' };
  }

  const slugRaw = str(a, 'slug', 'handle', 'permalink', 'path');
  // Their slug may arrive as a path or a whole URL; the id is the last segment.
  const slugTail = slugRaw.replace(/[?#].*$/, '').replace(/\/+$/, '').split('/').filter(Boolean).pop() || '';
  const id = slugify(slugTail || title);

  const now = new Date();
  const claims = bannedClaims(body);
  const warnings = [...sanitizeWarnings, ...claims];
  const askedDraft = DRAFT_WORDS.test(str(a, 'status', 'state', 'post_status', 'publish_status'));

  return {
    ok: true,
    warnings,
    claims,
    askedDraft,
    post: {
      id,
      title,
      body,
      excerpt: str(a, 'metaDescription', 'meta_description', 'excerpt', 'description', 'summary')
        || excerptFrom(body),
      // Null, not '', when there is no image: `blogImage()` treats a blank
      // string as a deliberate "no picture" and would render a broken one,
      // while NULL falls through to the default photo. The distinction is
      // already load-bearing in blogImages.ts.
      img: str(a, 'heroImageUrl', 'hero_image_url', 'heroImage', 'image', 'featured_image', 'cover_image', 'image_url') || null,
      cat: str(a, 'category', 'cat', 'topic') || 'General',
      read_time: readTime(body),
      date_label: `${MONTHS[now.getUTCMonth()]} ${now.getUTCFullYear()}`,
      // 🔴 **A banned claim does NOT hold the article** (owner, 2026-09-28:
      // *"No need for filter"*, asked directly after the gate shipped). It goes
      // live and `claims` is REPORTED instead — see the route. The only thing
      // that withholds publication now is the tool's own status asking for a
      // draft, which can never grant it either.
      published: !askedDraft,
      tone: 't1',
      featured: false,
      sort_order: 0,
    },
  };
}
