// Printing a shipping label from the admin panel.
//
// Client, 2026-09-13: "I'm not sure if it's possible to have it sent to the
// printer automatically when you hit 'buy label' in the backend, that would be
// sweet". What ships is the honest version of that — the print dialog opens with
// the PDF already loaded — and the guards below are mostly about the two ways it
// could quietly become something worse: a leaked admin credential, or a claim
// that a label printed when it did not.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { labelProxyUrl, autoPrintEnabled, AUTOPRINT_KEY } from './labelPrint';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const LIB = src('src/lib/labelPrint.ts');
const ROUTE = src('src/app/api/admin/label/route.ts');
const ADMIN = src('src/app/admin/page.tsx');
const noComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

describe('the proxy route', () => {
  it('🔴 takes the label URL from the DATABASE, never from the request', () => {
    // Otherwise this is a general-purpose fetcher running with the service key:
    // anyone holding an admin session could read any URL, including internal
    // ones, from the store's own network position.
    const r = noComments(ROUTE);
    expect(r).toMatch(/from\('orders'\)\.select\('label_url/);
    expect(r).toMatch(/const url = \(data as \{ label_url\?: string \| null \}\)\.label_url/);
    // The only thing read off the query string is which order.
    const params = [...r.matchAll(/searchParams\.get\('([^']+)'\)/g)].map(m => m[1]);
    expect(params).toEqual(['orderId']);
  });

  it('🔴 the session key is never accepted in the query string', () => {
    // The shortcut this forbids is real and tempting: an `<iframe src>` cannot
    // send the `x-admin-key` header, so `?key=…` looks like the obvious fix —
    // and it drops a live admin credential into browser history, the Referer
    // header and every access log that records a URL.
    const r = noComments(ROUTE);
    expect(r).not.toMatch(/searchParams\.get\('(key|token|admin|auth)/i);
    expect(r).toMatch(/requirePerm\(req, 'orders'\)/);
  });

  it('🔴 it is guarded BEFORE it reaches the service client', () => {
    // The rule `inquiries.test.ts` sweeps for on every admin route. Stated here
    // too because this one fetches an external URL as a side effect, so an
    // unguarded version is worse than a data leak.
    const r = noComments(ROUTE);
    expect(r.indexOf('requirePerm')).toBeLessThan(r.indexOf('createServiceClient()'));
  });

  it('🔴 uses maybeSingle, so "no such order" and "database down" differ', () => {
    // `.single()` reports no rows as an error, which would turn a missing order
    // into a 500 and a real outage into something indistinguishable from it.
    // Same rule as /api/blog/[slug] and the products PATCH.
    const r = noComments(ROUTE);
    expect(r).toMatch(/\.maybeSingle\(\)/);
    expect(r).not.toMatch(/\.single\(\)/);
  });

  it('serves it INLINE, not as an attachment', () => {
    // An attachment disposition makes the browser save the file instead of
    // rendering it, and the print path then has nothing to print.
    expect(noComments(ROUTE)).toMatch(/Content-Disposition': `inline;/);
  });

  it('records an expired or unreachable label rather than shrugging', () => {
    // A label URL that has stopped resolving is not discovered until somebody
    // tries to re-print a parcel that has already gone.
    const r = noComments(ROUTE);
    expect(r).toMatch(/reportError\('shipping\.label\.proxy'/);
    expect((r.match(/shipping\.label\.proxy/g) || []).length).toBeGreaterThanOrEqual(3);
  });
});

describe('printing in the browser', () => {
  it('the proxy URL names only the order, and escapes it', () => {
    expect(labelProxyUrl('abc-123')).toBe('/api/admin/label?orderId=abc-123');
    expect(labelProxyUrl('a b&c=d')).toBe('/api/admin/label?orderId=a%20b%26c%3Dd');
  });

  it('🔴 prints from a blob: URL, never the carrier URL', () => {
    // Three reasons, and all three have to hold at once: the carrier's URL is
    // cross-origin with no CORS, so script cannot read it and `print()` on a
    // cross-origin frame is refused; the proxy that CAN read it is
    // header-authenticated, which an iframe cannot do; and a blob: URL is
    // same-origin by construction and carries no credential.
    const l = noComments(LIB);
    expect(l).toMatch(/URL\.createObjectURL\(blob\)/);
    expect(l).toMatch(/frame\.src = url/);
    expect(l).toMatch(/contentWindow\?\.print\(\)/);
  });

  it('🔴 "printed" and "opened" are different outcomes', () => {
    // Safari is unreliable about printing a PDF in an iframe. A browser that
    // refuses must not leave the admin told the label went to the printer —
    // that is how a parcel ships with no label on it.
    const l = noComments(LIB);
    expect(l).toMatch(/return 'printed'/);
    // 'opened' and 'failed' are the two halves of the fallback: the tab opened,
    // or a popup blocker refused even that.
    expect(l).toMatch(/return win \? 'opened' : 'failed'/);
    // And the caller has to act on the difference, not just receive it.
    const a = noComments(ADMIN);
    expect(a).toMatch(/outcome === 'opened'/);
    expect(a).toMatch(/outcome === 'failed'/);
  });

  it('🔴 a frame that never loads cannot hang the caller', () => {
    // A PDF viewer that does not fire `load` would leave the promise pending for
    // ever, with the modal closed and nothing on screen to explain it.
    expect(noComments(LIB)).toMatch(/setTimeout\(\(\) => finish\(false\), timeoutMs\)/);
  });

  it('⚠️ the object URL is revoked on a DELAY, not straight after print()', () => {
    // The dialog is modal but the document behind it still has to be readable.
    // Revoking immediately empties the preview and in some builds prints blank.
    const l = noComments(LIB);
    expect(l).toMatch(/setTimeout\(\(\) => URL\.revokeObjectURL\(url\), \d+/);
    expect(l).not.toMatch(/print\(\);\s*URL\.revokeObjectURL/);
  });
});

describe('the auto-print preference', () => {
  it('defaults to ON, because that is what was asked for', () => {
    const store: Record<string, string> = {};
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => { store[k] = v; },
    });
    expect(autoPrintEnabled()).toBe(true);
    store[AUTOPRINT_KEY] = '0';
    expect(autoPrintEnabled()).toBe(false);
    store[AUTOPRINT_KEY] = '1';
    expect(autoPrintEnabled()).toBe(true);
    vi.unstubAllGlobals();
  });

  it('🔴 survives a browser that blocks site data', () => {
    // `localStorage` throws outright in a locked-down browser — on the getter,
    // not only on write — and an exception here would take the Ship modal down
    // over a preference.
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } });
    expect(() => autoPrintEnabled()).not.toThrow();
    expect(autoPrintEnabled()).toBe(true);
    vi.unstubAllGlobals();
  });

  it('🔴 is read in an EFFECT, not in the state initialiser', () => {
    // `localStorage` does not exist during the server render, and reading it in
    // the initialiser is the hydration mismatch `blogView.ts` records.
    const a = noComments(ADMIN);
    expect(a).toMatch(/useState\(true\);\s*\n\s*useEffect\(\(\) => \{ setAutoPrintState\(autoPrintEnabled\(\)\); \}, \[\]\);/);
    expect(a).not.toMatch(/useState\(autoPrintEnabled\(\)\)/);
  });
});

describe('buying a label is never held up by printing', () => {
  it('🔴 the print runs AFTER the order is saved and the modal closed', () => {
    // The postage is bought and the order fulfilled by then. A print dialog that
    // never opens must not be able to make any of that look like it failed.
    const buy = ADMIN.slice(ADMIN.indexOf('const buyRate = async'), ADMIN.indexOf('const q = query.trim()'));
    expect(buy.indexOf('await load();')).toBeLessThan(buy.indexOf('printLabel(orderId)'));
    expect(buy.indexOf('setFulfillModal(null);')).toBeLessThan(buy.indexOf('printLabel(orderId)'));
    // Not awaited into the purchase path.
    expect(buy).toMatch(/void printLabel\(orderId\)/);
  });

  it('🔴 it is gated on the provider actually returning a PDF', () => {
    // A provider that returned no label URL has nothing to print, and asking the
    // proxy for it would report a 404 as a fault on a perfectly good purchase.
    const buy = ADMIN.slice(ADMIN.indexOf('const buyRate = async'), ADMIN.indexOf('const q = query.trim()'));
    expect(buy).toMatch(/if \(autoPrint && d\.labelUrl\)/);
  });

  it('⚠️ the screen never promises unattended printing', () => {
    // Nothing in a browser can send a document to a printer without a dialog.
    // The tickbox says "print dialog" for that reason — a label reading "print
    // automatically" would be the screen lying about what the next click does.
    expect(ADMIN).toMatch(/Open the print dialog as soon as the label is bought/);
    expect(ADMIN).not.toMatch(/print(s|ed)? automatically|send (it )?to the printer automatically/i);
  });

  it('the manual Print button and the Label PDF link both survive', () => {
    // The link is the fallback when the browser refuses to print from a frame,
    // and the only way to SAVE the file rather than print it.
    expect(ADMIN).toMatch(/🖨 Print label/);
    expect(ADMIN).toMatch(/⬇ Label PDF/);
  });
});
