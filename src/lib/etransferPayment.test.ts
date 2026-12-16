import { readFileSync, readdirSync, statSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  ETRANSFER_AUTODEPOSIT,
  ETRANSFER_SECURITY_QUESTION,
  ETRANSFER_SECURITY_ANSWER,
  ETRANSFER_SECURITY_NOTE,
  ETRANSFER_OFF_NOTICE,
  ETRANSFER_PAYEE_NAME,
  etransferAutoNotice,
  etransferNoticeFor,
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

  /*
   * ⚠️ **Rewritten on 2026-10-25, in the change that made it false** — the
   * standing rule, since a test asserting removed behaviour goes red and then
   * goes unread. The values became editable in /admin, so the three client
   * surfaces now read them through `useEtransferPayment()` instead of naming
   * the constants. **The property is unchanged**: a surface that gives the
   * customer the address must also give them the password. Only the spelling
   * of where it comes from moved, and the mechanism is now one of the accepted
   * spellings rather than the only one.
   */
  const NAMES_QUESTION = /ETRANSFER_SECURITY_QUESTION|etransferQuestion|useEtransferPayment/;
  const NAMES_ANSWER = /ETRANSFER_SECURITY_ANSWER|etransferAnswer|useEtransferPayment/;

  it('🔴 every surface naming the address also names the question', () => {
    // THE INVARIANT. Not one guard per screen: a per-screen check only ever
    // covers the screens somebody remembered, and the one that gets forgotten
    // is the one that costs a customer their money.
    for (const f of PAYMENT_SURFACES) {
      const src = body(f);
      const namesAddress = /etransferEmail/.test(src);
      expect(namesAddress, `${f} no longer names the e-Transfer address — update PAYMENT_SURFACES`).toBe(true);
      expect(NAMES_QUESTION.test(src), `${f} gives the e-Transfer address and NOT the security question`).toBe(true);
      expect(NAMES_ANSWER.test(src), `${f} gives the e-Transfer address and NOT the answer`).toBe(true);
    }
  });

  it('🔴 the retired auto-deposit sentence appears nowhere', () => {
    // *"No security question needed, as this account is set to auto-deposit."*
    // True until 2026-10-25 and the exact opposite of the truth afterwards. A
    // customer who follows it sends with no question anyone here can answer.
    for (const f of PAYMENT_SURFACES) {
      // ⚠️ IDENTIFIERS are stripped before matching, not exempted by a looser
      // pattern. Every surface branches on the switch — that is the fix, not
      // the bug — so a bare /auto-?deposit/ fails against perfectly correct
      // code. What must not survive is the word in PROSE, which is what a
      // customer reads.
      // 🔑 The three spellings stripped are all unhyphenated, because that is
      // what tells code from copy here: `etPay.autodeposit` is a property read,
      // while the retired sentence a customer saw said "auto-deposit". The
      // hyphenated form therefore still fails, which is mutation-checked below
      // by pasting that sentence back.
      const src = body(f)
        .replace(/ETRANSFER_AUTODEPOSIT/g, '')
        .replace(/\.autodeposit\b/gi, '')
        .replace(/\bautodeposit\s*:/gi, '');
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
    // ⚠️ Either spelling is accepted — the constant, or the live value off
    // `useEtransferPayment()`. Pinning only the constant is what made this
    // test false when the setting became editable; pinning only the live form
    // would make it false again the moment the editor is removed. What it is
    // really about is that both values reach a CopyField.
    for (const f of ['../app/cart/page.tsx', '../app/account/orders/[id]/page.tsx']) {
      const src = body(f);
      expect(src, `${f} does not render the question as a copyable field`)
        .toMatch(/value=\{(ETRANSFER_SECURITY_QUESTION|\w+\.question)\}/);
      expect(src, `${f} does not render the answer as a copyable field`)
        .toMatch(/value=\{(ETRANSFER_SECURITY_ANSWER|\w+\.answer)\}/);
    }
  });

  it('🔴 the two pay screens wait for the live values before showing them', () => {
    // 🔑 The property that replaced "the constant is rendered". These are the
    // two fields a customer retypes into their bank, so they must not appear
    // and then CHANGE when the settings request lands — somebody who already
    // copied the first value sends money against a password the store has
    // since changed, and nothing on either side ever says so.
    //
    // Mutation-checked by dropping the `ready` half of the gate: the fields
    // then render immediately from the defaults and swap under the customer.
    //
    // 🔑 **Sliced to the GATE THAT CONTROLS THIS FIELD, not to the file.** The
    // first version searched the whole file and SURVIVED that mutation — the
    // callout panel further down carries an identical gate, so the pattern was
    // still found while the two CopyFields had lost theirs. That is the
    // `billingName.test.ts` marquee survivor exactly: a whole-file check
    // satisfied by a different element. The window runs back to the end of the
    // previous CopyField (`/>`), which is a real boundary rather than a
    // character budget, and contains only this field's own gate.
    for (const f of ['../app/cart/page.tsx', '../app/account/orders/[id]/page.tsx']) {
      const src = body(f);
      const at = src.indexOf('label={ETRANSFER_QUESTION_LABEL}');
      expect(at, `${f} no longer renders the security question`).toBeGreaterThan(-1);
      const prev = src.lastIndexOf('/>', at);
      expect(prev, `${f}: could not find the field before the question`).toBeGreaterThan(-1);
      expect(src.slice(prev, at), `${f} renders the security fields without waiting for the live values`)
        .toMatch(/payReady/);
    }
  });

  it('🔴 NO surface hides the password behind the autodeposit switch', () => {
    // 🔑 THE PROPERTY THAT REPLACED "autodeposit is off". The password used to
    // render only while the switch was false, so flipping it — a judgement
    // about somebody else's bank, taken from a chat message — stripped the
    // password off four screens at once. One of those two mistakes costs the
    // customer a field they are never shown; the other costs them the order.
    //
    // ⚠️ **Sliced to the gate that controls THIS FIELD, not to the file.** A
    // whole-file ban on `!x.autodeposit` fails against correct code: the
    // checkout step's yellow announcement box is gated that way and is SAFE,
    // because it hides the address and the password together — the invariant
    // is "never the address without the password", and showing neither does
    // not break it. Anchoring on the file caught that box and reported a
    // working screen as a fault. Same boundary technique as the `payReady`
    // test below, which exists for the mirror-image reason.
    for (const f of ['../app/cart/page.tsx', '../app/account/orders/[id]/page.tsx']) {
      const src = body(f);
      const at = src.indexOf('label={ETRANSFER_QUESTION_LABEL}');
      expect(at, `${f} no longer renders the security question`).toBeGreaterThan(-1);
      const prev = src.lastIndexOf('/>', at);
      expect(src.slice(prev, at), `${f} shows the e-Transfer password only while autodeposit is off`)
        .not.toMatch(/autodeposit/);
    }
    // `/account`'s one-liner has no CopyField to anchor on; its gate is the
    // conditional immediately before the rendered value.
    const acct = body('../app/account/page.tsx');
    const q = acct.indexOf('{etPay.question}');
    expect(q, '/account no longer renders the security question').toBeGreaterThan(-1);
    expect(acct.slice(Math.max(0, q - 300), q), '/account shows the password only while autodeposit is off')
      .not.toMatch(/autodeposit/);
    // The receipt is built unconditionally too — it is the one surface with no
    // fallback path, so a mode-gated placeholder would send literal braces.
    const emails = body('./orderEmails.ts');
    expect(emails, 'the receipt supplies the password only in one mode')
      .not.toMatch(/autodeposit\s*(\?|&&)[\s\S]{0,200}etransferQuestion/);
  });

  it('🔴 the payee name is rendered on no page a crawler reaches', () => {
    // Kyle, 2026-10-09, about this same account: *"we also need to make sure
    // that search engines can't find that email address and associate it with
    // my site… I gotta protect my new business account this time."* A numbered
    // company is a search term like any other. Mirrors the password's own
    // allow-list below, and `billingName.test.ts`'s for the entity.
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
      return /ETRANSFER_PAYEE_NAME/.test(noImports(noComments(readFileSync(p, 'utf8'))))
        || readFileSync(p, 'utf8').includes(ETRANSFER_PAYEE_NAME);
    });
    expect(offenders, 'the e-Transfer payee is named on a page customers can reach without ordering').toEqual([]);
  });

  it('🔴 the order email TEMPLATE carries both placeholders, and the sender fills them', () => {
    // Two halves that fail differently. A template without the placeholders
    // sends a complete-looking email with no password; a sender that does not
    // supply them renders literal `{{braces}}` in the customer's inbox.
    const tpl = body('./emailTemplates.ts');
    expect(tpl).toMatch(/\{\{etransferQuestion\}\}/);
    expect(tpl).toMatch(/\{\{etransferAnswer\}\}/);

    // ⚠️ The sender fills them from the LIVE values now (`getEtransferPayment`)
    // rather than the constants — rewritten in the change that made the old
    // spelling false. The property is unchanged: both placeholders are
    // supplied, so neither renders as literal braces in a customer's inbox.
    const sender = body('./orderEmails.ts');
    expect(sender).toMatch(/etransferQuestion:\s*(ETRANSFER_SECURITY_QUESTION|\w+\.question)/);
    expect(sender).toMatch(/etransferAnswer:\s*(ETRANSFER_SECURITY_ANSWER|\w+\.answer)/);

    // 🔴 THE LEAD SENTENCE IS THE SAME SHAPE AND FAILS WORSE. Dropped from
    // either end, `fill()` substitutes the empty string — so the receipt keeps
    // its `<strong></strong>` and the customer is told nothing at all about the
    // payee or the security question, with the email still looking complete.
    // Three mutations survived until this was written: the sender omitting it,
    // the template losing the placeholder, and the key left undeclared.
    expect(tpl, 'the receipt template no longer carries the lead sentence')
      .toMatch(/\{\{etransferNotice\}\}/);
    expect(sender, 'the receipt does not supply the lead sentence — it renders blank')
      .toMatch(/etransferNotice:\s*`\$\{etransferNoticeFor\(\w+\)\}/);
    // Declared, or the admin editor cannot offer it and a later edit of the
    // template silently drops a placeholder nobody knew existed.
    expect(tpl, 'etransferNotice is not declared in the template placeholders')
      .toMatch(/key:\s*'etransferNotice'/);
    // ⚠️ And the /admin PREVIEW supplies it too. A preview rendering an empty
    // string is how the owner proof-reads a receipt that reads fine on screen
    // and reaches customers missing its one instruction.
    expect(body('../app/api/admin/email-templates/route.ts'), 'the admin preview leaves the lead sentence blank')
      .toMatch(/etransferNotice:\s*`\$\{etransferNoticeFor\(\w+\)\}/);
  });

  it('🔴 the order email reads the LIVE values, never the compiled-in defaults', () => {
    // 🔑 The email is the one surface with no fallback path to go wrong: it is
    // rendered on the server at send time, so it is never stale. It is also
    // the copy a customer still has days later when they finally sit down to
    // pay — so if any surface has to be right, it is this one.
    //
    // ⚠️ Read INSIDE the function rather than taken as an argument, so no call
    // site can forget it. This email is built from two places (checkout and the
    // admin's Resend button) and a parameter one of them omits is silent — the
    // receipt simply carries the default. Same shape as `defaultParcel`'s lines.
    // 🔑 **It follows the variable rather than grepping for the call.** The
    // first version only asserted `getEtransferPayment(` appeared somewhere in
    // the file, and SURVIVED a mutation that resolved the live values into an
    // unused variable and then filled the placeholders from the compiled-in
    // defaults — the read was still there, and doing nothing. So: find what
    // the resolved value is called, then require the two placeholders to come
    // from THAT. A rename is free; reading the defaults is not.
    const sender = body('./orderEmails.ts');
    const resolved = sender.match(/const\s+(\w+)\s*=\s*await\s+getEtransferPayment\(/);
    expect(resolved, 'orderEmails no longer resolves the live e-Transfer settings').not.toBeNull();
    const v = resolved![1];
    expect(sender, `the order email fills etransferQuestion from something other than ${v}`)
      .toMatch(new RegExp(`etransferQuestion:\\s*${v}\\.question`));
    expect(sender, `the order email fills etransferAnswer from something other than ${v}`)
      .toMatch(new RegExp(`etransferAnswer:\\s*${v}\\.answer`));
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

  /*
   * ⚠️ **Rewritten on 2026-12-16, in the change that made it false** — the
   * standing rule. It used to read `expect(ETRANSFER_AUTODEPOSIT).toBe(false)`
   * and was justified as making a flip "a deliberate act with a failing build
   * behind it". Kyle put the account back on autodeposit, so that expectation
   * is now a test asserting a fact about somebody else's bank that this repo
   * cannot check — and the fix for it is to edit one character, which is not a
   * review of anything.
   *
   * 🔑 **The property worth pinning was never the value of the boolean. It is
   * that flipping it cannot take the password off the screen**, which is the
   * part that costs a customer their money. That is asserted below, on every
   * surface, and it holds in both modes.
   */
  it('⚠️ the switch is a wording choice, and is declared as a plain boolean', () => {
    expect(typeof ETRANSFER_AUTODEPOSIT).toBe('boolean');
    const src = noComments(read('./etransferPayment.ts'));
    // No clock, no env read, no import — somebody flips it, exactly like
    // `ETRANSFER_ADDRESS_IS_NEW`. (The clock and import rules are their own
    // tests above; this is the env half.)
    expect(src).not.toMatch(/process\.env/);
  });

  it('🔴 the payee name is stated, and is neither the brand nor the billing entity', () => {
    // Kyle, 2026-12-16: the customer's bank shows a numbered company, and an
    // unrecognised payee at the moment of paying is how a cautious person
    // abandons the transfer. Naming it is the whole mitigation.
    expect(ETRANSFER_PAYEE_NAME.trim()).toBe(ETRANSFER_PAYEE_NAME);
    expect(ETRANSFER_PAYEE_NAME.length).toBeGreaterThan(6);
    expect(ETRANSFER_PAYEE_NAME).not.toMatch(/7oh|ember\s*peaks/i);
  });

  it('🔴 the autodeposit lead never says a security question is unnecessary', () => {
    // The one sentence this module exists to keep deleted, in the one mode
    // that would make it tempting to write again.
    const lead = etransferAutoNotice(ETRANSFER_PAYEE_NAME);
    expect(lead).toContain(ETRANSFER_PAYEE_NAME);
    expect(lead).not.toMatch(/no security question|not needed|isn't needed|is not required|won't be asked|will not be asked/i);
    // It has to tell them what to do if the expectation does not hold —
    // autodeposit registration is per sender/recipient pair and nothing here
    // can tell whether a given bank will ask.
    expect(lead).toMatch(/if your bank asks/i);
  });

  it('🔴 one builder produces the lead for every surface', () => {
    expect(etransferNoticeFor({ autodeposit: true })).toBe(etransferAutoNotice(ETRANSFER_PAYEE_NAME));
    expect(etransferNoticeFor({ autodeposit: false })).toBe(ETRANSFER_OFF_NOTICE);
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

describe('the NEW autodeposit-off notice', () => {
  it('reads as the owner wrote it', () => {
    expect(ETRANSFER_OFF_NOTICE).toMatch(/^Autodeposit is now OFF\. Please set the security question/);
  });
  it('does not repeat the values the copy fields already show', () => {
    expect(ETRANSFER_OFF_NOTICE).not.toContain(ETRANSFER_SECURITY_QUESTION);
    expect(ETRANSFER_OFF_NOTICE).not.toContain(ETRANSFER_SECURITY_ANSWER);
  });
  /*
   * ⚠️ **Rewritten on 2026-12-16, in the change that made it false.** It
   * required the literal `{ETRANSFER_OFF_NOTICE}` in both files, i.e. it
   * **pinned the mechanism** — and the mechanism had to move, because the lead
   * sentence now depends on which mode the account is in and both modes have
   * to reach both screens. The property is unchanged: whichever sentence
   * applies is rendered on both payment screens, from the one builder.
   */
  it('is rendered on both payment screens, through the shared builder', () => {
    for (const f of ['src/app/cart/page.tsx', 'src/app/account/orders/[id]/page.tsx']) {
      const src = noComments(readFileSync(f, 'utf8'));
      expect(src, `${f} no longer renders the e-Transfer lead sentence`)
        .toMatch(/\{etransferNoticeFor\(\w+\)\}/);
      // 🔴 And it must not have grown a second copy of the choice. Two
      // branches deciding this independently is how one screen ends up
      // telling a customer to set a password the other says is unnecessary.
      expect(src, `${f} chooses the lead sentence itself instead of using the builder`)
        .not.toMatch(/autodeposit\s*\?[\s\S]{0,120}ETRANSFER_OFF_NOTICE/);
    }
  });
});
