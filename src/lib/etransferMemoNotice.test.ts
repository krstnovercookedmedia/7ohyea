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
  it('renders ONCE at the top of the checkout step, beside the details box, and on the payment panel', () => {
    expect(cart.match(/\{etDetailsBox\}/g)?.length).toBe(1);
    expect(cart).toMatch(/\{etDetailsBox && <div[^>]*>\{etDetailsBox\}<\/div>\}\s*\{form\.paymentMethod === 'etransfer' && <div[^>]*>\{etMemoBox\}/);
    expect(cart.match(/\{etMemoBox\}/g)?.length).toBe(2);
    expect(cart).toMatch(/Pay by Interac e-Transfer<\/h2>\s*<div[^>]*>\{etMemoBox\}/);
  });
  it('is not gated on the autodeposit switch', () => {
    const def = cart.slice(cart.indexOf('const etMemoBox'), cart.indexOf('const etMemoBox') + 120);
    expect(def).not.toMatch(/autodeposit|ETRANSFER_BANNER_ENABLED/);
  });
});
