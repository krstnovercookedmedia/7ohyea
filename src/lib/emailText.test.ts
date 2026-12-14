// 🔴 Every email the store sends was HTML-only, which is a spam signal in its
// own right (`MIME_HTML_ONLY`) and is the ONLY thing in this codebase that can
// change where an *accepted* message lands. Reported 2026-09-18: "some
// customers don't receive emails but Resend's log says delivered" — delivered
// means the receiving server took it and then filed it somewhere unread.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { htmlToText } from './emailText';

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const src = (p: string) => strip(readFileSync(join(__dirname, p), 'utf8'));

describe('htmlToText', () => {
  it('🔴 keeps a link TARGET, not just its words', () => {
    // A text part that reduces a link to its words leaves a customer reading
    // that version unable to act on it — the shipped email's tracking link,
    // the auth templates' reset link, an unsubscribe.
    //
    // ⚠️ This comment named the order-received email's "Pay by card" button
    // until 2026-12-14, when that link was removed at the owner's instruction
    // (see `orderEmails.ts`). The INPUT here is synthetic and the rule is
    // general, so the test is unchanged — only the example it cited had
    // stopped being true, which is exactly the sort of stale justification
    // that gets a live guard deleted by a later reader.
    expect(htmlToText('<p><a href="https://7ohyea.ca/pay" style="color:#fff">Pay by card</a></p>'))
      .toBe('Pay by card (https://7ohyea.ca/pay)');
  });

  it('⚠️ does NOT print the URL twice when the label already is the URL', () => {
    // The auth templates render every link a second time as copyable plain
    // text, precisely so a client that strips the href still has one.
    expect(htmlToText('<p><a href="https://7ohyea.ca/pay">https://7ohyea.ca/pay</a></p>'))
      .toBe('https://7ohyea.ca/pay');
    // …and a label that is the URL without its scheme is the same case.
    expect(htmlToText('<a href="https://7ohyea.ca/pay">7ohyea.ca/pay</a>')).toBe('7ohyea.ca/pay');
  });

  it('a mailto keeps the words, not the scheme', () => {
    expect(htmlToText('<a href="mailto:x@example.com">Email us</a>')).toBe('Email us');
  });

  it('🔴 a table CELL boundary is a space', () => {
    // Every order line is a <tr> of <td>s. Without this the receipt read
    // "…Pineapple (100-pack)$238.13" — the name welded to the price, on the one
    // line a receipt exists for. Found by rendering a real order email.
    const out = htmlToText('<table><tr><td>Pineapple (100-pack)</td><td>$238.13</td></tr>'
      + '<tr><td>Shipping</td><td>$18.85</td></tr></table>');
    expect(out).toContain('Pineapple (100-pack) $238.13');
    // ⚠️ And a NEWLINE there would be just as wrong: it splits each row in two
    // and loses which price belongs to which item.
    expect(out).not.toMatch(/\(100-pack\)\s*\n/);
    expect(out).toContain('Shipping $18.85');
  });

  it('🔴 drops the CONTENTS of script and style, not just the tags', () => {
    // Stripping tags alone leaves the CSS or the JavaScript as body text, which
    // is both unreadable and exactly what a spam classifier is looking at.
    const out = htmlToText('<style>.x{color:red}</style><script>alert(1)</script><p>Hello</p>');
    expect(out).toBe('Hello');
    expect(out).not.toContain('color');
    expect(out).not.toContain('alert');
  });

  it('decodes the entities this store actually emits', () => {
    expect(htmlToText('<p>Order &mdash; 15&nbsp;mg &middot; we&rsquo;ve got it</p>'))
      .toBe('Order — 15 mg · we’ve got it');
    expect(htmlToText('<p>Tom &amp; Jerry &lt;3 &#39;quotes&#39;</p>'))
      .toBe("Tom & Jerry <3 'quotes'");
  });

  it('⚠️ leaves an entity it cannot resolve as written', () => {
    // Inventing a replacement character would be a worse answer than the raw
    // text, which at least says what was meant.
    expect(htmlToText('<p>&notareal; &#999999999;</p>')).toBe('&notareal; &#999999999;');
  });

  it('block elements end a line, and blank runs collapse', () => {
    // A closing tag and the next opening one each end a line, so paragraphs are
    // separated by a blank one — which is what a plain-text email should look
    // like. ⚠️ This test first asserted single newlines and was wrong, not the
    // code; what actually matters is the CAP, since a column of blank lines is
    // the shape the collapse exists to prevent.
    const out = htmlToText('<h2>Title</h2><p>One</p><p>Two</p><br><br><br><br><p>Three</p>');
    expect(out).toBe('Title\n\nOne\n\nTwo\n\nThree');
    expect(out).not.toMatch(/\n{3}/);
  });

  it('🔴 NEVER throws, whatever it is handed', () => {
    // It runs on every send. A conversion fault must not be able to turn a
    // working email into a failure.
    for (const bad of ['', '<<<>>>', '<a href=>x</a>', '<p'.repeat(5000), '&#;']) {
      expect(() => htmlToText(bad)).not.toThrow();
    }
    expect(htmlToText(undefined as unknown as string)).toBe('');
    expect(htmlToText('   <div>  </div> ')).toBe('');
  });
});

describe('sendEmail attaches it', () => {
  const code = src('./email.ts');

  it('🔴 every send carries a text/plain alternative', () => {
    expect(code).toMatch(/text: plainText/);
    expect(code).toMatch(/htmlToText\(html\)/);
  });

  it('🔴 it is DERIVED from the html, never a parameter', () => {
    // A per-call-site text body would drift from what the customer is actually
    // sent — the `trackingUrl()` failure in a new place, and invisible, because
    // most clients render the HTML and nobody would ever read the other one.
    expect(code).not.toMatch(/\btext\?:/);
    expect(code).not.toMatch(/meta\?\.text|opts\?\.text/);
  });

  it('⚠️ the conversion sits OUTSIDE the try that reports a send failure', () => {
    // Inside it, a fault in building the alternative would be caught and
    // reported as `email.failed` — a working send recorded as broken.
    //
    // 🔑 Anchored on the `try {` itself, not on the fetch inside it. The first
    // version compared against `const res = await fetch(` and a mutation that
    // moved the conversion to the first line of the try block sailed through,
    // because that is still *before* the fetch. A position test has to name the
    // boundary it cares about.
    const fn = code.indexOf('export async function sendEmail');
    const convert = code.indexOf('htmlToText(html)', fn);
    const tryBlock = code.indexOf('try {', fn);
    expect(fn).toBeGreaterThan(-1);
    expect(convert).toBeGreaterThan(-1);
    expect(tryBlock).toBeGreaterThan(-1);
    expect(convert).toBeLessThan(tryBlock);
  });

  it('⚠️ emailText.ts stays import-free', () => {
    // A 40 KB HTML parser in a serverless function to do worse than fifty lines
    // over our own markup. Same rule as shippingRates.ts / fx.ts.
    expect(src('./emailText.ts')).not.toMatch(/^\s*import\s/m);
  });
});
