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

// 🔴 It says CONTACT NAME, not "the name" (Kyle, 2026-12-16: *"add in 'contact
// name' into 'DO NOT WRITE ANY MENTION OF 7OH OR 7OHYEA IN THE CONTACT
// NAME…'"*). "The name" is ambiguous in a banking app — the sender's own name,
// the account name, the payee — and the one field this is actually about is
// labelled "contact name" on the screen the customer is looking at. A rule
// nobody can locate is a rule nobody follows.
// ⚠️ The tick label below must move with it. The box and its own checkbox
// disagreeing about which field is meant is worse than either wording alone.
export const ETRANSFER_MEMO_LEAD = 'DO NOT WRITE ANY MENTION OF 7OH OR 7OHYEA IN THE CONTACT NAME OR IN THE MEMO.';

// 🔴 The contact name is a PARAMETER, supplied by the cart page: the billing
// company's name is allowed only in app/cart and lib/orderEmails.ts
// (billingName.test.ts), so it cannot be written in this module.
export function etransferMemoBody(contactName: string): string {
  return (
    'LEAVE THE MEMO EMPTY. SAVE THE CONTACT IN YOUR BANKING APP AS "' + contactName + '". ' +
    'YOUR BANK MAY SHOW THE REGISTERED ACCOUNT NAME INSTEAD; THAT IS FINE. ' +
    'ORDERS NOT FOLLOWING THIS RULE WILL BE DENIED.'
  );
}

/** The tickbox at checkout. Place order stays held until it is ticked. */
export const ETRANSFER_MEMO_ACK_LABEL =
  'I WILL NOT WRITE 7OH OR 7OHYEA IN THE CONTACT NAME OR THE MEMO, AND I WILL LEAVE THE MEMO EMPTY.';

/** Shown if Place order is somehow pressed unticked (stray Enter, double click). */
export const ETRANSFER_MEMO_ACK_ERROR =
  'Please tick the box in the red e-Transfer notice above to continue.';

/** The button's label while the box is unticked. */
export const ETRANSFER_MEMO_ACK_BUTTON = 'Tick the red box above to continue';
