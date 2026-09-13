// Parsing a pasted blob of addresses into a subscriber list.
//
// Jasmin, 2026-09-13: "can you make a way on the 7ohyea admin panel so that we
// can add subscribers in manually? we have a word doc from kyle for the 2000
// extra subscribers but i couldnt seem to find a way to add those".
//
// ⚠️ **Import-free**, because `/admin` is a client component and renders the
// preview from these functions. Same rule as `upload.ts` / `loyaltyAdmin.ts` /
// `shippingRates.ts`: a `node:` import here either fails the build or ships a
// polyfill to every visitor.

/**
 * 🔴 THE ONE EMAIL SHAPE TEST, SHARED WITH THE PUBLIC SUBSCRIBE ROUTE.
 *
 * `/api/subscribe` applies exactly this after zod has trimmed and lowercased.
 * Two spellings of "is this an email" drift, and they drift in the direction
 * that matters here: an address this importer accepts but the signup route
 * rejects is a row on the list that can never be re-subscribed or matched
 * against a real signup. Deliberately permissive — it is a sanity check on a
 * paste, not an RFC 5322 parser, and the authority on whether an address exists
 * is whether mail to it bounces.
 */
export const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Matches the `max(254)` on the shared zod `email`. */
export const MAX_EMAIL_LENGTH = 254;

export type ParsedList = {
  /** Valid, normalised, de-duplicated — in first-seen order. */
  valid: string[];
  /**
   * Entries that did not parse, verbatim as typed, capped for display.
   *
   * 🔴 Reported, never silently dropped. This list comes out of somebody's Word
   * document; a swallowed line is a customer who quietly never hears from the
   * store again, and nobody would ever know to look for them.
   */
  invalid: string[];
  /** How many valid entries were repeats of one already seen in this paste. */
  duplicates: number;
};

/**
 * Split a pasted blob into candidate addresses, in two passes.
 *
 * 🔴 **A SPACE IS NOT A SEPARATOR AT THE TOP LEVEL, and this is the whole
 * design.** The first version split on `[\s,;]+` in one go, which is right for
 * `one@example.com two@example.com` and badly wrong for the shape a contacts export actually
 * produces: `Person 672 <p672@example.com>` became three candidates, so every display
 * name in the document was reported as a rejected address. Measured on a
 * 1,193-row export, that is hundreds of "not an email" lines beside a perfectly
 * good import — which reads as the feature being broken and is exactly the
 * noise that makes a preview worth ignoring.
 *
 * So: split into CHUNKS on the separators that really delimit records (line
 * breaks, commas, semicolons, tabs), then within a chunk:
 *   - tokens containing `@` are the candidates;
 *   - if the chunk has at least one such token, everything else in it is a
 *     LABEL and is dropped silently — a name is not a failed address;
 *   - if the chunk has no `@` at all, the whole chunk is reported once,
 *     verbatim, because that genuinely is a line that is not an address.
 * The last rule is why a stray sentence reports as one entry the owner can find
 * in their document rather than as one entry per word.
 */
function candidates(text: string): { token: string; label: string }[] {
  const out: { token: string; label: string }[] = [];
  for (const rawChunk of text.split(/[\n\r,;\t]+/)) {
    const c = rawChunk.trim();
    if (!c) continue;
    const parts = c.split(/\s+/).filter(Boolean);
    const withAt = parts.filter(p => p.includes('@'));
    if (withAt.length) {
      // `label` is the chunk as written, so a rejected candidate is reported in
      // the context the owner will recognise it by.
      for (const p of withAt) out.push({ token: p, label: c });
    } else {
      out.push({ token: c, label: c });
    }
  }
  return out;
}

/**
 * Pull the address out of one candidate.
 *
 * Handles the two shapes a copy-paste actually produces beyond a bare address:
 *   - `Name <someone@example.com>` — every mail client writes this, and a Word
 *     table of contacts often carries it;
 *   - angle brackets alone, or a trailing comma — stray punctuation clinging
 *     to the token.
 * `mailto:` too, since a pasted hyperlink carries it.
 */
function extract(raw: string): string {
  const angled = /<([^<>]+)>/.exec(raw);
  let s = (angled ? angled[1] : raw).trim();
  s = s.replace(/^mailto:/i, '');
  // Leading/trailing punctuation a sentence or a list leaves behind. The inner
  // characters are untouched — a dot or a dash inside an address is ordinary.
  s = s.replace(/^[<("'‘“]+/, '').replace(/[>)"'.,;:’”]+$/, '');
  return s;
}

/**
 * Parse a pasted blob into a subscriber list.
 *
 * 🔴 **Normalisation matches the public subscribe schema exactly** — trim, then
 * lowercase. That is not tidiness: `subscribers.email` is `unique`, and the
 * comparison is case-sensitive, so importing `BOB@example.com` beside an
 * existing `bob@example.com` creates a SECOND row for one person. They then get
 * every campaign twice, and unsubscribing removes only the copy they clicked
 * from. The DELETE route already carries a note about legacy rows stored as
 * typed for exactly this reason; nothing new should be adding to them.
 */
export function parseEmailList(text: string): ParsedList {
  const valid: string[] = [];
  const invalid: string[] = [];
  const seen = new Set<string>();
  let duplicates = 0;

  for (const { token, label } of candidates(text)) {
    const e = extract(token).toLowerCase();
    if (!e) continue;
    if (e.length > MAX_EMAIL_LENGTH || !EMAIL_SHAPE.test(e)) {
      // Verbatim as pasted, so the owner can find the line in their document.
      // Capped so one malformed paste cannot render ten thousand rows into the
      // admin panel and hang the tab.
      if (invalid.length < 200) invalid.push(label.slice(0, 120));
      continue;
    }
    if (seen.has(e)) { duplicates++; continue; }
    seen.add(e);
    valid.push(e);
  }

  return { valid, invalid, duplicates };
}

/**
 * 🔴 THE PER-REQUEST CAP, and it is a safety property rather than a limit.
 *
 * The UI sends a long paste in chunks of this size, so a 1,193-address import
 * is three requests rather than one 40 KB body against a route with a serverless
 * time budget. It also means a partial failure loses one chunk instead of
 * everything, and the screen can say how far it got — which for a list somebody
 * is pasting out of a Word document is the difference between "run it again"
 * and "work out which ones landed".
 *
 * Matches the DELETE route's 500 deliberately: one number for "how many
 * subscriber rows may one request touch", in either direction.
 */
export const IMPORT_CHUNK = 500;

/** Split a parsed list into request-sized chunks. */
export function chunk<T>(items: T[], size = IMPORT_CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
