// The yellow "keep the brand out of your e-Transfer" box (owner, 2026-12-07).
//
// Shown at the TOP of the checkout step's payment block (with the yellow details
// box, and ONCE: the details box is no longer repeated below the picker) when
// e-Transfer is selected, AND on the payment panel after the order is placed, because the customer sets up the transfer
// in their banking app from that second screen.
//
// 🔴 It says only what is TRUE and what the shop actually needs: leave the memo
// empty, keep the brand out of the contact name, and save the contact as the
// account owner. It deliberately does NOT tell anyone to describe the payment as
// some other kind of business — an instruction to give a bank a false purpose is
// a decision the owner was told this store will not build into checkout.
//
// ⚠️ Import-free: /cart is a client component and reads it.

// 🔴 Numbered steps in sentence case, NOT one all-caps paragraph (owner,
// 2026-12-17: "the all caps command is hard to read for people"). The two fields
// are the two things the customer fills in at their bank, so there is one step
// per field and the brand is named in each. Kyle asked for "CONTACT NAME" to be
// said explicitly. Only the heading is capitalised.
export const ETRANSFER_MEMO_LEAD = 'BEFORE YOU SEND YOUR E-TRANSFER:';

// 🔴 The contact name is a PARAMETER, supplied by the cart page: the billing
// company's name is allowed only in app/cart and lib/orderEmails.ts
// (billingName.test.ts), so it cannot be written in this module.
export function etransferMemoSteps(contactName: string): string[] {
  return [
    'Save the contact in your banking app as "' + contactName + '". Do not write 7OH or 7OHYEA in the contact name.',
    'Leave the memo empty. Do not write 7OH or 7OHYEA in the memo.',
  ];
}

export const ETRANSFER_MEMO_FOOT =
  'Your bank may show a different name instead. That is fine. Orders that do not follow these steps will be denied.';

/** The tickbox at checkout. Place order stays held until it is ticked. */
export const ETRANSFER_MEMO_ACK_LABEL =
  'I WILL NOT WRITE 7OH OR 7OHYEA IN THE CONTACT NAME OR THE MEMO, AND I WILL LEAVE THE MEMO EMPTY.';

/** Shown if Place order is somehow pressed unticked (stray Enter, double click). */
export const ETRANSFER_MEMO_ACK_ERROR =
  'Please tick the box in the red e-Transfer notice above to continue.';

/** The button's label while the box is unticked. */
export const ETRANSFER_MEMO_ACK_BUTTON = 'Tick the red box above to continue';
