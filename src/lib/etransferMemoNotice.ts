// The yellow "keep the brand out of your e-Transfer" box (owner, 2026-12-07).
//
// Shown on the checkout step when e-Transfer is selected AND on the payment
// panel after the order is placed, because the customer sets up the transfer
// in their banking app from that second screen.
//
// 🔴 It says only what is TRUE and what the shop actually needs: leave the memo
// empty, keep the brand out of the contact name, and save the contact as the
// account owner. It deliberately does NOT tell anyone to describe the payment as
// some other kind of business — an instruction to give a bank a false purpose is
// a decision the owner was told this store will not build into checkout.
//
// ⚠️ Import-free: /cart is a client component and reads it.

export const ETRANSFER_MEMO_LEAD = 'DO NOT WRITE ANY MENTION OF 7OH OR 7OHYEA IN THE NAME OR IN THE MEMO.';

export const ETRANSFER_MEMO_BODY =
  'LEAVE THE MEMO EMPTY. Save the contact in your banking app as "Kai", the account owner. ' +
  'Your bank may show the registered account name instead; that is fine. ' +
  'ORDERS NOT FOLLOWING THIS RULE WILL BE DENIED.';
