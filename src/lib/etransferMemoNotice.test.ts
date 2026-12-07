import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ETRANSFER_MEMO_LEAD, ETRANSFER_MEMO_BODY } from './etransferMemoNotice';

const cart = readFileSync('src/app/cart/page.tsx', 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const mod = readFileSync('src/lib/etransferMemoNotice.ts', 'utf8')
  .replace(/^\s*\/\/.*$/gm, '');

describe('e-Transfer memo notice', () => {
  it('says the rule in capitals', () => {
    expect(ETRANSFER_MEMO_LEAD).toBe('DO NOT WRITE ANY MENTION OF 7OH OR 7OHYEA IN THE NAME OR IN THE MEMO.');
    expect(ETRANSFER_MEMO_BODY).toMatch(/LEAVE THE MEMO EMPTY/);
    expect(ETRANSFER_MEMO_BODY).toMatch(/ORDERS NOT FOLLOWING THIS RULE WILL BE DENIED/);
    expect(ETRANSFER_MEMO_BODY).toMatch(/"KAI"/);
    expect(ETRANSFER_MEMO_BODY).toBe(ETRANSFER_MEMO_BODY.toUpperCase());
  });
  it('never tells anyone to describe the payment as another business', () => {
    expect(ETRANSFER_MEMO_LEAD + ETRANSFER_MEMO_BODY).not.toMatch(/pressure|detail|car wash|washing/i);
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
