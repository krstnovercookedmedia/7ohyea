// 🔴 AUTODEPOSIT IS OFF, SO THE CUSTOMER MUST SET A SECURITY QUESTION — AND IF
// WE DO NOT TELL THEM WHICH ONE, THE MONEY CANNOT BE CLAIMED.
//
// Kyle, 7OHYea chat 2026-10-22 (relayed by Andrew), switching the store's
// e-Transfers off autodeposit: *"Let's just change it today on the site and
// I'll take the auto deposit off"*. The reason is volume — too much landing at
// once on autodeposit — plus *"This bank account is not letting me etransfer
// out now so ya this has to be done."*
//
// 🔑 **What the two modes actually do, because the failure is asymmetric.**
// With autodeposit ON, Interac never asks the sender for a security question:
// the transfer deposits itself. With it OFF, Interac *requires* one, and the
// recipient has to answer it to claim the money. So:
//
//   · autodeposit on  + we show a password  → the bank never asks for it. The
//     customer is mildly confused and the money still arrives. Harmless.
//   · autodeposit off + we show nothing     → the customer invents their own
//     question, nobody here can answer it, and the transfer expires back to
//     them ~30 days later. The order sits unpaid, and NOTHING on our side
//     fails: no error, no row, no screen. From the store it is simply an order
//     that was never paid.
//
// ⚠️ **That asymmetry decides the order of operations.** The site has to say
// this BEFORE Kyle flips autodeposit off, never after — which is what he asked
// for in his own words (*"Let me know when that's done and I'll take the auto
// deposit off"*). Shipping this early is free; shipping it late is not.
//
// 🔴 **The ANSWER MUST MATCH KYLE'S BANK BYTE FOR BYTE.** It is the one value
// here that nothing in this repo can verify — the real copy lives in his
// banking app, and if the two differ every e-Transfer is unclaimable in exactly
// the silent way described above. Confirmed as `ember` on 2026-10-25. His chat
// had floated `embers` and *"at least 6 characters"*; the shorter spelling is
// the one that was confirmed, so it is the one here. **Re-confirm against his
// screen before changing it, never from a chat message.**
//
// ⚠️ **Import-free**, because three client components and the order email all
// read it. Same rule as `shippingRates.ts` / `fx.ts` / `etransferNotice.ts`.

/**
 * Is the receiving account on Interac autodeposit?
 *
 * 🔴 **This one boolean is what every surface branches on.** It is here, rather
 * than each screen deciding for itself, because the dangerous state is a
 * *partial* rollout: one screen saying "no security question needed" while
 * another gives a password is worse than either alone, since the customer
 * follows whichever they read first. `etransferPayment.test.ts` fails the build
 * if any surface that names the address stops naming the question while this is
 * false.
 */
export const ETRANSFER_AUTODEPOSIT = false;

/**
 * The security question the customer types into their bank.
 *
 * Kept deliberately plain. Kyle, narrowing it down in chat: *"I dunno, I guess
 * it could still just be 'what's the password'"* → *"Or security question can
 * just be 'password'. Even simpler. I don't think it needs to be any longer"*.
 * This is retyped by hand on a phone, into a field with its own length limits,
 * by someone who is already irritated at having to do it.
 */
export const ETRANSFER_SECURITY_QUESTION = "What's the password?";

/**
 * The answer. Lowercase, and shown exactly as it must be typed.
 *
 * ⚠️ Interac treats answers case-insensitively in practice, but nothing here
 * depends on that and the copy does not promise it — the screens say "exactly
 * as shown" and show one spelling, which costs the customer nothing and
 * removes the only ambiguity they could introduce.
 */
export const ETRANSFER_SECURITY_ANSWER = 'ember';

/**
 * Field labels, in one place so the three screens and the email cannot drift
 * into describing the same two boxes differently. A customer comparing their
 * banking app against our page is already unsure; two vocabularies for one
 * field is how they decide they have the wrong instructions.
 */
export const ETRANSFER_QUESTION_LABEL = 'Security question';
export const ETRANSFER_ANSWER_LABEL = 'Answer';

/**
 * The one-line instruction, shared by every surface.
 *
 * 🔴 It says what to DO before it says anything else. The sentence it replaces
 * — *"No security question needed, as this account is set to auto-deposit"* —
 * was true when it was written and becomes the exact opposite of the truth the
 * moment Kyle flips the switch, which is why nothing may be left paraphrasing
 * it anywhere.
 */
export const ETRANSFER_SECURITY_NOTE =
  'Your bank will ask you to set a security question. Use exactly these — we cannot accept the transfer otherwise.';
