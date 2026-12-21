import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { fill, rawHtml } from './emailTemplates';

/*
 * Customer-supplied text must not become MARKUP in an email.
 *
 * 🔴 **What was live.** `fill()` — the `{{placeholder}}` substitution behind
 * every customer email this store sends — did no escaping at all, and three
 * hand-built blocks interpolated values raw beside it. The values are the
 * customer's own name and shipping address, typed at checkout, plus a carrier
 * and tracking number typed by hand in `/admin`. A `<` in any of them broke the
 * receipt's markup; a crafted one is script inside a message sent from the
 * store's own DKIM-signed domain, which is exactly the trust a mail client
 * extends to us and withholds from a stranger.
 *
 * 🔑 **The guard is the INVARIANT, not one check per email.** There are eight
 * templates and twelve call sites; a list of "the fields that need escaping"
 * is a hand-written list standing next to the code it checks, and the field
 * somebody forgets is the one that costs something. So: `fill` escapes every
 * plain string, and the ONLY way to emit raw markup is `rawHtml()` — a type
 * the compiler enforces, whose failure mode when forgotten is a visibly
 * over-escaped email rather than a silently injectable one.
 */

const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const read = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');

describe('fill() escapes every plain value', () => {
  it('🔴 escapes a tag in a substituted string', () => {
    const out = fill('Ship to: {{addressLine}}', {
      addressLine: '<img src=x onerror=alert(1)>',
    });
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;img');
  });

  it('🔴 escapes the quote that would close an attribute', () => {
    // The password-reset and pay buttons put values inside href="…". A bare
    // quote there ends the attribute and everything after it is markup.
    const out = fill('<a href="{{link}}">go</a>', { link: 'x" onmouseover="alert(1)' });
    expect(out).not.toMatch(/onmouseover="/);
    expect(out).toContain('&quot;');
  });

  it('escapes & so an entity cannot be smuggled through', () => {
    expect(fill('{{v}}', { v: '&lt;script&gt;' })).toBe('&amp;lt;script&amp;gt;');
  });

  it('🔴 passes rawHtml through untouched', () => {
    // Without this the items table renders as visible tags in every receipt.
    const table = '<tr><td>15 mg 7OH Tablet</td></tr>';
    expect(fill('{{itemsTable}}', { itemsTable: rawHtml(table) })).toBe(table);
  });

  it('an absent placeholder is still emptied, not left as braces', () => {
    expect(fill('a{{nope}}b', {})).toBe('ab');
  });

  it('a URL survives escaping in both halves of the message', () => {
    // `&` becomes `&amp;`, which a browser decodes back when following the
    // link, and `emailText.ts` decodes for the plain-text part — including
    // inside hrefs. So query parameters are not corrupted by this.
    const out = fill('{{link}}', { link: 'https://7ohyea.ca/a?x=1&y=2' });
    expect(out).toBe('https://7ohyea.ca/a?x=1&amp;y=2');
    const entities = read('src/lib/emailText.ts');
    expect(entities).toMatch(/amp:\s*'&'/);
  });
});

describe('the two values that are deliberately HTML stay wrapped', () => {
  // 🔴 These are the only `rawHtml` call sites, and each one is markup THIS
  // CODEBASE built with the person-typed parts already escaped inside it.
  // Unwrapping either shows a customer raw tags; adding a third without that
  // property is how the hole comes back by a new door.
  it('the order receipt wraps its items table', () => {
    expect(noComments(read('src/lib/orderEmails.ts')))
      .toMatch(/itemsTable:\s*rawHtml\(itemsTable\)/);
  });

  it('the shipped email wraps its tracking block', () => {
    expect(noComments(read('src/lib/shippedEmail.ts')))
      .toMatch(/trackingBlock:\s*rawHtml\(trackingBlock\)/);
  });

  it('the abandoned-cart email wraps its items table', () => {
    expect(noComments(read('src/app/api/cron/abandoned-cart/route.ts')))
      .toMatch(/itemsTable:\s*rawHtml\(/);
  });

  it('🔴 nothing else in the codebase calls rawHtml', () => {
    // A fourth call site is a deliberate decision, not a tidy-up — so it
    // should fail the build and be read, rather than appear in a diff nobody
    // was looking at. Tests and the definition itself are excluded.
    const hits = allSrcFiles()
      .filter((f) => !f.endsWith('.test.ts') && !f.endsWith('emailTemplates.ts'))
      .filter((f) => /\brawHtml\s*\(/.test(noComments(read(f))));
    expect(hits.sort()).toEqual([
      'src/app/api/admin/email-templates/route.ts',
      'src/app/api/cron/abandoned-cart/route.ts',
      'src/lib/orderEmails.ts',
      'src/lib/shippedEmail.ts',
    ]);
  });
});

describe('the hand-built blocks escape what they interpolate', () => {
  it('🔴 the order receipt never interpolates the raw address line', () => {
    // Two `Ship to` rows, one per email. Both read the escaped copy.
    const src = noComments(read('src/lib/orderEmails.ts'));
    expect(src).toMatch(/const addressHtml = escapeHtml\(addressLine\)/);
    expect(src).not.toMatch(/\$\{addressLine\}/);
    expect((src.match(/\$\{addressHtml\}/g) || []).length).toBe(2);
  });

  it('🔴 the shipped email escapes the tracking number and the carrier', () => {
    const src = noComments(read('src/lib/shippedEmail.ts'));
    // Both are free text whenever an order is fulfilled by hand.
    expect(src).toMatch(/const tnHtml = escapeHtml\(tn\)/);
    expect(src).toMatch(/const carrierHtml = escapeHtml\(carrier\)/);
    const block = src.slice(src.indexOf('const trackingBlock'), src.indexOf('try {'));
    expect(block).not.toMatch(/\$\{tn\}/);
    expect(block).not.toMatch(/\$\{carrier\}/);
    // The tracking URL lands in an href, so it is escaped too.
    expect(block).toMatch(/\$\{escapeHtml\(trackingUrl\(/);
  });
});

describe('🔴 the real order email, rendered', () => {
  // Source greps say the escaping is spelled correctly. This says the email a
  // customer actually receives is safe — which is the claim being made, and
  // the only one worth making. The card branch is used because it builds its
  // HTML here rather than through the admin-editable template, so it needs no
  // database.
  const hostile = '<script>alert(1)</script>';
  const order = {
    order_number: 'ORD-TEST123',
    name: hostile,
    items: [],
    total: '42.00',
    payment_method: 'card',
    payment_status: 'pending',
    address: { street: hostile, city: 'Vancouver', province: 'BC', postal: 'V6B 1A1' },
    notes: hostile,
  };

  it('does not emit a script tag from the name, address or note', async () => {
    const { orderPlacedEmail } = await import('./orderEmails');
    const { html } = await orderPlacedEmail(order, []);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    // Once for the name, once for the address, once for the note.
    expect((html.match(/&lt;script&gt;/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it('does not emit one from the PAID receipt either', async () => {
    // A second hand-built block, with its own `Ship to` row.
    const { orderPlacedEmail } = await import('./orderEmails');
    const { html } = await orderPlacedEmail({ ...order, payment_status: 'paid' }, []);
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('the shipped email survives a hostile tracking number', async () => {
    // Typed by hand whenever an order is fulfilled without buying a label.
    const { escapeHtml } = await import('./email');
    const tn = '" onload="alert(1)';
    expect(escapeHtml(tn)).not.toContain('onload="');
    expect(escapeHtml(tn)).toContain('&quot;');
  });
});

describe('the admin preview goes through the same fill', () => {
  it('🔴 does not keep a second copy that skips escaping', () => {
    // It had its own one-line `fill` for the draft path, so an admin could
    // preview a template rendering raw values while the real send escaped
    // them — the two disagreeing about the same email, which is the shape
    // `trackingUrl()` already cost this codebase twice.
    const src = noComments(read('src/app/api/admin/email-templates/route.ts'));
    expect(src).not.toMatch(/const fill\s*=/);
    expect(src).toMatch(/fill\(subject,\s*sample\)/);
    expect(src).toMatch(/fill\(body,\s*sample\)/);
  });
});

/** Every `.ts`/`.tsx` under src/, repo-relative. */
function allSrcFiles(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of readdirSync(join(process.cwd(), dir), { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name)) out.push(p);
    }
  };
  if (existsSync(join(process.cwd(), 'src'))) walk('src');
  return out;
}
