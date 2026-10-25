import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  ETRANSFER_AUTODEPOSIT,
  ETRANSFER_SECURITY_QUESTION,
  ETRANSFER_SECURITY_ANSWER,
  ETRANSFER_SECURITY_NOTE,
} from './etransferPayment';

/**
 * The e-Transfer security question, added when the account came off Interac
 * autodeposit on 2026-10-25.
 *
 * 🔑 **Every property here is about ONE failure, and it is silent.** With
 * autodeposit off Interac requires the sender to set a security question. If a
 * screen gives them the address and not the password, they invent their own
 * question, nobody here can answer it, and the transfer expires back to them a
 * month later. No error, no row, no screen — from the store's side it is just
 * an order that was never paid. So the rule is not "the password appears
 * somewhere"; it is **nowhere asks for money without also giving the
 * password.**
 */

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

/*
 * ⚠️ Comments are stripped before every check. This repo's own prose quotes
 * the retired "no security question needed" sentence and names each constant
 * while explaining them, so a raw-source check passes against a mutant that
 * deleted the code and left the paragraph describing it. That is the
 * `noComments()` rule, recorded in CLAUDE.md more times than any other.
 */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

/*
 * 🔴 IMPORT STATEMENTS ARE STRIPPED TOO, and that is not tidiness — it is the
 * hole the first version of this file had. Deleting the rendered fields from
 * `/account` while leaving `import { ETRANSFER_SECURITY_QUESTION } …` at the
 * top **passed every assertion**: the file still "named" the constant. So the
 * guard was reading an import rather than a render, which is the same shape
 * `etransferNotice.test.ts` already records as its worst survivor — a value
 * that is accepted and then ignored. Mutation-verified by removing exactly
 * that render.
 */
const noImports = (s: string) => s.replace(/^\s*import\s[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');

/** What the file actually DOES: no comments, no imports. */
const body = (p: string) => noImports(noComments(read(p)));

describe('the security question itself', () => {
  it('🔴 is not empty, and not whitespace pretending to be a value', () => {
    // A blank answer renders a field with nothing in it, which reads as a page
    // fault and leaves the customer exactly as stuck as showing nothing.
    expect(ETRANSFER_SECURITY_QUESTION.trim().length).toBeGreaterThan(0);
    expect(ETRANSFER_SECURITY_ANSWER.trim().length).toBeGreaterThan(0);
  });

  it('🔴 carries no leading or trailing whitespace', () => {
    // It is retyped into a bank field and compared character for character by
    // Interac. A trailing space is invisible on screen, survives a copy, and
    // makes the answer wrong — the `SHIP_FROM_NAME` trailing-newline trap, on
    // a value that decides whether money can be claimed.
    expect(ETRANSFER_SECURITY_ANSWER).toBe(ETRANSFER_SECURITY_ANSWER.trim());
    expect(ETRANSFER_SECURITY_QUESTION).toBe(ETRANSFER_SECURITY_QUESTION.trim());
  });

  it('⚠️ the answer does not give itself away in the question', () => {
    // "What is the answer? → answer" is a question anyone can guess, which is
    // the whole point of there being one. Cheap to check, and it is exactly
    // the shape a later simplification reaches for.
    expect(ETRANSFER_SECURITY_QUESTION.toLowerCase())
      .not.toContain(ETRANSFER_SECURITY_ANSWER.toLowerCase());
  });

  it('⚠️ the answer is not the brand or the product', () => {
    // Kyle, choosing it: *"at least it's similar to the email address and not
    // related to anything 7oh"*. An answer naming the product puts it in the
    // customer's own banking record, which is the same reasoning that keeps
    // product names out of the e-Transfer message.
    const a = ETRANSFER_SECURITY_ANSWER.toLowerCase();
    for (const banned of ['7oh', '7ohyea', 'kratom', 'mitragynine']) {
      expect(a, `the answer must not contain "${banned}"`).not.toContain(banned);
    }
  });
});

describe('🔴 nowhere asks for the money without giving the password', () => {
  /*
   * Every file that renders the e-Transfer address as a payment instruction.
   * Derived by hand rather than by sweeping `src/` because the address also
   * appears in guards, schema and prose that must NOT grow a password — but
   * the list is checked against reality below, so it cannot quietly go stale.
   */
  const PAYMENT_SURFACES = [
    '../app/cart/page.tsx',
    '../app/account/orders/[id]/page.tsx',
    '../app/account/page.tsx',
    './emailTemplates.ts',
    './orderEmails.ts',
    '../app/api/admin/email-templates/route.ts',
  ];

  it('🔴 every surface naming the address also names the question', () => {
    // THE INVARIANT. Not one guard per screen: a per-screen check only ever
    // covers the screens somebody remembered, and the one that gets forgotten
    // is the one that costs a customer their money.
    for (const f of PAYMENT_SURFACES) {
      const src = body(f);
      const namesAddress = /etransferEmail/.test(src);
      expect(namesAddress, `${f} no longer names the e-Transfer address — update PAYMENT_SURFACES`).toBe(true);
      const namesQuestion = /ETRANSFER_SECURITY_QUESTION|etransferQuestion/.test(src);
      expect(namesQuestion, `${f} gives the e-Transfer address and NOT the security question`).toBe(true);
      const namesAnswer = /ETRANSFER_SECURITY_ANSWER|etransferAnswer/.test(src);
      expect(namesAnswer, `${f} gives the e-Transfer address and NOT the answer`).toBe(true);
    }
  });

  it('🔴 the retired auto-deposit sentence appears nowhere', () => {
    // *"No security question needed, as this account is set to auto-deposit."*
    // True until 2026-10-25 and the exact opposite of the truth afterwards. A
    // customer who follows it sends with no question anyone here can answer.
    for (const f of PAYMENT_SURFACES) {
      // ⚠️ The CONSTANT is stripped before matching, not exempted by a looser
      // pattern. Every surface imports `ETRANSFER_AUTODEPOSIT` and branches on
      // it — that is the fix, not the bug — so a bare /auto-?deposit/ fails
      // against perfectly correct code. What must not survive is the word in
      // PROSE, which is what a customer reads.
      const src = body(f).replace(/ETRANSFER_AUTODEPOSIT/g, '');
      expect(src, `${f} still tells customers no security question is needed`)
        .not.toMatch(/no security question/i);
      expect(src, `${f} still describes the account to customers as auto-deposit`)
        .not.toMatch(/auto-?deposit/i);
    }
  });

  it('🔴 the two screens that are paid FROM render both values', () => {
    // `/cart` after ordering, and the order page somebody returns to to pay
    // later. These are where the values are actually retyped, so here the
    // check is on the rendered fields rather than on the file merely
    // mentioning the constants.
    for (const f of ['../app/cart/page.tsx', '../app/account/orders/[id]/page.tsx']) {
      const src = body(f);
      expect(src, `${f} does not render the question as a copyable field`)
        .toMatch(/value=\{ETRANSFER_SECURITY_QUESTION\}/);
      expect(src, `${f} does not render the answer as a copyable field`)
        .toMatch(/value=\{ETRANSFER_SECURITY_ANSWER\}/);
    }
  });

  it('🔴 the order email TEMPLATE carries both placeholders, and the sender fills them', () => {
    // Two halves that fail differently. A template without the placeholders
    // sends a complete-looking email with no password; a sender that does not
    // supply them renders literal `{{braces}}` in the customer's inbox.
    const tpl = body('./emailTemplates.ts');
    expect(tpl).toMatch(/\{\{etransferQuestion\}\}/);
    expect(tpl).toMatch(/\{\{etransferAnswer\}\}/);

    const sender = body('./orderEmails.ts');
    expect(sender).toMatch(/etransferQuestion:\s*ETRANSFER_SECURITY_QUESTION/);
    expect(sender).toMatch(/etransferAnswer:\s*ETRANSFER_SECURITY_ANSWER/);
  });

  it('🔴 both placeholders are DECLARED, or the admin editor cannot offer them', () => {
    // The declared list is what /admin -> Emails shows as available. A
    // placeholder used in the body but never declared works until somebody
    // edits the template, at which point they have no way to know it exists
    // and drop it — which is the silent-suppression path all over again.
    const tpl = body('./emailTemplates.ts');
    expect(tpl).toMatch(/key:\s*'etransferQuestion'/);
    expect(tpl).toMatch(/key:\s*'etransferAnswer'/);
  });
});

describe('the module itself', () => {
  it('🔴 is import-free', () => {
    // Three client components read it. An import here drags whatever it
    // reaches into every visitor's bundle — the standing rule shared with
    // `shippingRates.ts`, `fx.ts` and `etransferNotice.ts`.
    const src = noComments(read('./etransferPayment.ts'));
    expect(src).not.toMatch(/^\s*import\s/m);
  });

  it('🔴 holds no clock', () => {
    // `/cart` is a client component that is also server-rendered, so a date
    // read during render is either baked in at build time or differs between
    // SSR and hydration — the `blogView.ts` trap. The autodeposit state is a
    // boolean somebody flips, exactly like `ETRANSFER_ADDRESS_IS_NEW`.
    const src = noComments(read('./etransferPayment.ts'));
    expect(src).not.toMatch(/Date\.now|new Date\(/);
  });

  it('⚠️ autodeposit is off, which is what every surface branches on', () => {
    // Stated as a test so that turning it back on is a deliberate act with a
    // failing build behind it, rather than a quiet edit. If autodeposit is
    // ever restored, this expectation and the copy change together.
    expect(ETRANSFER_AUTODEPOSIT).toBe(false);
  });

  it('⚠️ the shared note tells the customer the consequence', () => {
    // "Use exactly these" without "or we cannot accept it" is advice; with it,
    // it is a reason. The whole problem is that the step looks skippable.
    expect(ETRANSFER_SECURITY_NOTE.length).toBeGreaterThan(40);
    expect(ETRANSFER_SECURITY_NOTE).toMatch(/cannot accept|can't accept/i);
  });
});

describe('🔴 the details stay off public pages', () => {
  it('appears in no file outside the checkout, account, api and lib paths', () => {
    // The ClickUp decision (25 Oct): no announcement email, and these details
    // appear only after an order is placed. Blasting them to the list risks
    // the store being flagged and reported again. `/cart` and `/account` are
    // noindex and robots-disallowed; `lib` and `api` are not pages.
    //
    // ⚠️ Mirrors the allow-list `billingName.test.ts` already applies to the
    // address itself, so the password cannot leak by a route the address
    // could not.
    const root = new URL('../', import.meta.url);
    const walk = (dir: URL): string[] => {
      const out: string[] = [];
      for (const name of readdirSync(dir)) {
        const child = new URL(`${name}${statSync(new URL(name, dir)).isDirectory() ? '/' : ''}`, dir);
        if (statSync(child).isDirectory()) out.push(...walk(child));
        else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(child.pathname);
      }
      return out;
    };

    const offenders = walk(root).filter(p => {
      const rel = p.slice(p.indexOf('/src/') + 5);
      if (rel.startsWith('lib/') || rel.startsWith('app/api/')) return false;
      if (rel.startsWith('app/cart/') || rel.startsWith('app/account/')) return false;
      return /ETRANSFER_SECURITY_(QUESTION|ANSWER)/.test(noImports(noComments(readFileSync(p, 'utf8'))));
    });

    expect(offenders, 'the e-Transfer password is rendered on a page customers can reach without ordering').toEqual([]);
  });
});
