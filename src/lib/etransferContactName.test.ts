import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

/**
 * What the customer saves the e-Transfer payee as in their banking app.
 *
 * Owner, 2026-12-27: *"make sure the confirmation email says you make the
 * contact name in your banking app 'ember peaks'"*.
 *
 * 🔑 **The site said it and the email did not.** `/cart`'s red box has told the
 * customer what to type since 2026-12-07, and the order confirmation carried
 * the address, the amount, the message and the security question — everything
 * except the one field the bank matches on. A customer who closes the tab and
 * pays from their inbox two days later never saw the instruction, which is most
 * of them: the email is the copy they still have when they finally sit down to
 * pay.
 *
 * 🔴 **The failure this pins is DRIFT, not absence.** Two surfaces now tell a
 * customer what to type, in two files, and one of them is read by the person
 * setting up the transfer while the other is read by the person who ordered.
 * Nothing in the build connects them — the billing-entity allow-list
 * (`billingName.test.ts`) permits the name in `app/cart` and
 * `lib/orderEmails.ts` and nowhere else, so they cannot share a module without
 * widening that allow-list, which is the one edit it exists to prevent. So the
 * agreement is asserted here instead, by reading both files.
 */

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

/*
 * ⚠️ Comments are stripped before every check, the `noComments()` rule this
 * repo has now recorded more times than any other. The paragraphs above and in
 * both source files quote the constant and the placeholder while explaining
 * them, so a raw-source check passes against a mutant that deleted the code and
 * left the prose describing it.
 */
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const body = (p: string) => noComments(read(p));

/** The literal each file declares, read out of its source rather than imported. */
function declared(file: string, name: string): string {
  const m = body(file).match(new RegExp(`const\\s+${name}\\s*=\\s*'([^']*)'`));
  expect(m, `${file} no longer declares ${name}`).not.toBeNull();
  return m![1];
}

describe('the contact name reaches the customer', () => {
  it('🔴 the order email TEMPLATE asks for it', () => {
    // Two halves that fail differently, exactly like the security question's
    // own guard one file over. A template without the placeholder sends a
    // complete-looking email that never mentions the contact name; a sender
    // that does not supply it renders literal `{{braces}}` in the inbox.
    const tpl = body('./emailTemplates.ts');
    expect(tpl, 'the e-Transfer box no longer names the contact name')
      .toMatch(/\{\{etransferContactName\}\}/);
  });

  it('🔴 it is a LABELLED ROW, not only a sentence', () => {
    // 🔑 The row is what the customer copies from. The box is read as a form to
    // fill in — Send to, Amount, Message — and a value that appears only in the
    // prose underneath is one somebody skims past while typing the fields in.
    // ⚠️ Anchored on the row's own cell, not on the placeholder appearing
    // anywhere in the file: the sentence below the table also carries it, so a
    // whole-file match passes against the row being deleted. Mutation-verified.
    const tpl = body('./emailTemplates.ts');
    const at = tpl.indexOf('Contact name');
    expect(at, 'the e-Transfer box lost its Contact name row').toBeGreaterThan(-1);
    const row = tpl.slice(at, tpl.indexOf('</tr>', at));
    expect(row, 'the Contact name row no longer carries the value')
      .toMatch(/\{\{etransferContactName\}\}/);
  });

  it('🔴 the sender SUPPLIES it, or the customer gets literal braces', () => {
    const sender = body('./orderEmails.ts');
    expect(sender, 'the order email stopped filling etransferContactName')
      .toMatch(/etransferContactName:\s*ETRANSFER_CONTACT_NAME/);
  });

  it('🔴 the placeholder is DECLARED, or the admin editor cannot offer it', () => {
    // The declared list is what /admin → Emails shows as available. A
    // placeholder used in the body but never declared works until somebody
    // edits the template, at which point they have no way to know it exists
    // and drop it — the silent-suppression path this area keeps producing.
    const tpl = body('./emailTemplates.ts');
    expect(tpl).toMatch(/key:\s*'etransferContactName'/);
  });
});

describe('the two surfaces cannot drift', () => {
  it('🔴 the email and the cart name the SAME string', () => {
    // 🔴 This is the assertion with nothing behind it. A customer who orders on
    // the site reads the red box; the same customer paying three days later
    // reads the email. A bank matches a payee name literally, so two spellings
    // is one of them sending money to a contact the shop is not expecting —
    // and nothing anywhere would report it. The `trackingUrl()` failure, on a
    // field where being wrong loses the customer their money.
    const fromEmail = declared('./orderEmails.ts', 'ETRANSFER_CONTACT_NAME');
    const fromCart = declared('../app/cart/page.tsx', 'ET_CONTACT_NAME');
    expect(fromEmail, 'the order email and /cart disagree about the contact name')
      .toBe(fromCart);
  });

  it('🔴 the literal is NOT written into the template file', () => {
    // `billingName.test.ts` owns this rule and sweeps the whole tree for it;
    // the local copy is here because this change is the obvious occasion to
    // break it — a literal in the template is the smaller diff and fails a
    // build nobody would connect to this file. It is also why the name is
    // passed as a variable at all.
    const tpl = body('./emailTemplates.ts');
    expect(tpl, 'the billing entity was written into emailTemplates.ts')
      .not.toMatch(/ember\s*peaks/i);
  });
});
