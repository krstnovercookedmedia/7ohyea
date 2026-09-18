// A plain-text part for every email.
//
// 🔴 **Every email the store sends was HTML-only**, and that is a real spam
// signal rather than a cosmetic gap. A message with no `text/plain` alternative
// is the shape a lazy bulk sender produces, so SpamAssassin scores it
// (`MIME_HTML_ONLY`) and several corporate gateways weight it harder. It is not
// the whole answer to "delivered but not seen" — domain age and the receiver's
// own classifier matter more — but it is free, it is entirely ours, and it is
// the ONLY thing in this codebase that affects where an accepted message lands.
//
// 🔑 It is also the part a watch, a screen reader and a notification preview
// read, and the part shown by a client configured to refuse HTML.
//
// ⚠️ **Import-free**, and deliberately no HTML parser. The input is our own
// `emailWrapper()` output plus admin-authored campaign bodies — not arbitrary
// web pages — so a dependency here would be 40 KB in a serverless function to
// do worse than fifty lines. Same reasoning as `shippingRates.ts` / `fx.ts`.

/** Named and numeric entities that actually appear in what this store sends. */
const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'",
  nbsp: ' ', mdash: '—', ndash: '–', hellip: '…',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  middot: '·', bull: '•', times: '×', copy: '©', reg: '®', trade: '™',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const n = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      // An unreadable code point is left as written rather than turned into a
      // replacement character — the raw entity at least says what was meant.
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
    }
    return ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/** Elements whose *contents* are not text at all and must not survive. */
const DROP_WHOLE = /<(script|style|head|title|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi;

/** Elements that end a line. */
const BLOCK = /<\/?(p|div|br|hr|h[1-6]|tr|li|ul|ol|table|thead|tbody|section|header|footer|blockquote)\b[^>]*>/gi;

/**
 * 🔴 A cell boundary is a SPACE, not nothing and not a newline.
 *
 * Every order line is a `<tr>` of `<td>`s, so with the general tag strip alone
 * the receipt read `15 mg 7OH Tablet — Pineapple (100-pack)$238.13` — the name
 * welded to the price, on the one line a receipt exists for. A newline instead
 * would break each row into two, which loses which price belongs to which item.
 * Found by rendering a real order email rather than by reading this.
 */
const CELL = /<\/(td|th)\s*>/gi;

/**
 * Turn one of our HTML emails into a readable plain-text alternative.
 *
 * 🔴 **Link targets are kept.** The order-received email's only route to paying
 * is its "Pay by card" button, and a text part that reduced it to the words
 * `Pay by card` would leave a customer reading that version with no way to pay
 * at all. `text (https://…)` is the convention every mail client renders
 * sensibly.
 * ⚠️ …but NOT when the label already *is* the URL, which is how the copyable
 * plain link in the auth templates is written — that would print it twice.
 *
 * Never throws: it is called on every send, and a conversion fault must not be
 * able to turn a working email into a failure.
 */
export function htmlToText(html: string): string {
  try {
    let s = String(html ?? '');
    if (!s) return '';

    s = s.replace(DROP_WHOLE, ' ');
    s = s.replace(/<!--[\s\S]*?-->/g, ' ');

    // Anchors, before the general tag strip, so the href is still in scope.
    s = s.replace(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, inner: string) => {
      const label = decodeEntities(inner.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
      const url = decodeEntities(String(href)).trim();
      if (!url || url.startsWith('mailto:') || url.startsWith('tel:')) return label || url;
      if (!label) return url;
      // `startsWith` rather than equality: the label is often the URL without
      // its scheme or with a trailing slash trimmed.
      if (url.includes(label) || label.includes(url)) return label;
      return `${label} (${url})`;
    });

    s = s.replace(CELL, ' ');
    s = s.replace(BLOCK, '\n');
    s = s.replace(/<[^>]*>/g, '');
    s = decodeEntities(s);

    // Whitespace last, so entity-decoded &nbsp; collapses with the rest.
    s = s.replace(/[ \t ]+/g, ' ');
    s = s.replace(/ *\n */g, '\n');
    s = s.replace(/\n{3,}/g, '\n\n');
    return s.trim();
  } catch {
    // The HTML still goes out; only the alternative is lost.
    return '';
  }
}
