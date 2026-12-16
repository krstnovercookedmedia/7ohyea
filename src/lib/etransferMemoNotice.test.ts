import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ETRANSFER_MEMO_LEAD, ETRANSFER_MEMO_ACK_LABEL, etransferMemoBody } from './etransferMemoNotice';

const cart = readFileSync('src/app/cart/page.tsx', 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const mod = readFileSync('src/lib/etransferMemoNotice.ts', 'utf8')
  .replace(/^\s*\/\/.*$/gm, '');

const BODY = etransferMemoBody('EMBER PEAKS');

describe('e-Transfer memo notice', () => {
  it('says the rule in capitals', () => {
    // ⚠️ Rewritten 2026-12-16, in the change that made it false: Kyle asked for
    // "CONTACT NAME" rather than the ambiguous "THE NAME". The property — the
    // box names both fields the brand must stay out of — is unchanged.
    expect(ETRANSFER_MEMO_LEAD).toBe('DO NOT WRITE ANY MENTION OF 7OH OR 7OHYEA IN THE CONTACT NAME OR IN THE MEMO.');
    expect(BODY).toMatch(/LEAVE THE MEMO EMPTY/);
    expect(BODY).toMatch(/ORDERS NOT FOLLOWING THIS RULE WILL BE DENIED/);
    expect(BODY).toMatch(/"EMBER PEAKS"/);
    expect(BODY).toBe(BODY.toUpperCase());
  });

  it('🔴 the box and its own tickbox name the SAME field', () => {
    // Kyle asked for "contact name" in the lead and then, separately, in the
    // tick label — which is the tell that a half-applied edit is the likely
    // mistake here. The box saying CONTACT NAME above a checkbox the customer
    // must tick saying only "THE NAME" is worse than either wording alone:
    // the thing they actively agree to is the vaguer one.
    for (const [what, s] of [['lead', ETRANSFER_MEMO_LEAD], ['tick label', ETRANSFER_MEMO_ACK_LABEL]] as const) {
      expect(s, `the ${what} does not name the CONTACT NAME field`).toMatch(/\bCONTACT NAME\b/);
      // ⚠️ Anchored on "7OHYEA IN THE NAME", not a bare /THE NAME/ — the
      // corrected strings contain "CONTACT NAME", so a loose pattern fails
      // against correct code.
      expect(s, `the ${what} still carries the ambiguous wording`).not.toMatch(/7OHYEA IN THE NAME\b/);
      expect(s, `the ${what} stopped naming the memo`).toMatch(/\bMEMO\b/);
    }
  });
  it('the cart passes the contact name (the company name may live only there)', () => {
    expect(cart).toMatch(/const ET_CONTACT_NAME = 'EMBER PEAKS'/);
    expect(cart).toMatch(/etransferMemoBody\(ET_CONTACT_NAME\)/);
  });
  it('never tells anyone to describe the payment as another business', () => {
    expect(ETRANSFER_MEMO_LEAD + BODY).not.toMatch(/pressure|detail|car wash|washing/i);
  });
  it('is import-free', () => {
    expect(mod).not.toMatch(/^\s*import\s/m);
  });
  it('renders ONCE at the top of the checkout step, under the details box, and on the payment panel', () => {
    expect(cart.match(/\{etDetailsBox\}/g)?.length).toBe(1);
    expect(cart).toMatch(/\{etDetailsBox && <div[^>]*>\{etDetailsBox\}<\/div>\}\s*\{form\.paymentMethod === 'etransfer' && <div[^>]*>\{renderEtMemoBox\(false, true\)\}/);
    expect(cart.match(/renderEtMemoBox\(/g)?.length).toBe(2); // exactly 2 call sites
    expect(cart).toMatch(/Pay by Interac e-Transfer<\/h2>\s*<div[^>]*>\{renderEtMemoBox\(true, false\)\}/);
  });
  it('is RED at checkout (not the details box yellow) and white-on-red-card after ordering', () => {
    const def = cart.slice(cart.indexOf('const renderEtMemoBox'), cart.indexOf('const etAckMissing'));
    expect(def).toMatch(/onRed \? '#fff' : '#bf2220'/);
    expect(def).not.toMatch(/#ffd23f/);
    expect(def).toMatch(/<svg/);
  });
  it('holds Place order until the box is ticked, in the button AND in handleCheckout', () => {
    expect(cart).toMatch(/const \[etAck, setEtAck\] = useState\(false\)/);
    expect(cart).toMatch(/checked=\{etAck\}/);
    expect(cart).toMatch(/const etAckMissing = form\.paymentMethod === 'etransfer' && !etAck;/);
    expect(cart).toMatch(/disabled=\{submitting \|\| quotePending \|\| etAckMissing\}/);
    const hc = cart.slice(cart.indexOf('const handleCheckout'));
    const guard = hc.indexOf('if (etAckMissing)');
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(hc.indexOf('setSubmitting(true)'));
  });
  it('is not gated on the autodeposit switch', () => {
    const def = cart.slice(cart.indexOf('const renderEtMemoBox'), cart.indexOf('const etAckMissing'));
    expect(def).not.toMatch(/autodeposit|ETRANSFER_BANNER_ENABLED/);
  });
});
