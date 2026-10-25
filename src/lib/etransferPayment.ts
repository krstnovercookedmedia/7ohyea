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
export const ETRANSFER_SECURITY_QUESTION = 'password';

/**
 * The answer. Lowercase, and shown exactly as it must be typed.
 *
 * ⚠️ Interac treats answers case-insensitively in practice, but nothing here
 * depends on that and the copy does not promise it — the screens say "exactly
 * as shown" and show one spelling, which costs the customer nothing and
 * removes the only ambiguity they could introduce.
 */
export const ETRANSFER_SECURITY_ANSWER = 'embers';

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
  'Use exactly these — we cannot accept the transfer otherwise.';

/**
 * The NEW notice on every e-Transfer payment screen (owner's wording,
 * 2026-10-25): *"Autodeposit is now OFF. Please set this security question on
 * your e-Transfer. Security question: password. Answer: embers."*
 *
 * 🔴 Built from the LIVE question and answer, never typed out with them in it.
 * Both are editable in /admin → Emails → Payment instructions; a sentence with
 * the values written in would go on naming the old password the day they
 * change, right beside the copy fields showing the new one.
 */
export function etransferOffNotice(question: string, answer: string): string {
  const end = (v: string) => (/[.?!]$/.test(v.trim()) ? v.trim() : `${v.trim()}.`);
  return 'Autodeposit is now OFF. Please set this security question on your e-Transfer. '
    + `Security question: ${end(question)} Answer: ${end(answer)}`;
}

// ───────────────────────────────────────────────────────────────────────────
// EDITABLE FROM /admin → Emails → "Payment instructions" (added 2026-10-25)
// ───────────────────────────────────────────────────────────────────────────
//
// 🔴 **The three constants above are now DEFAULTS, not the live values.** The
// stored row wins wherever one exists. They are kept — rather than deleted in
// favour of the database — for two reasons, and both are load-bearing:
//   · they are what every client surface renders if the settings request fails,
//     and a payment panel that shows no password at all is a lost order;
//   · they are what a store with no row has always shown, so a fresh deployment
//     is correct with nothing configured.
//
// ⚠️ **Which makes a DRIFT the one real hazard here**, and it is worth stating
// plainly because nothing in the code can close it: once a value is stored, the
// constant above is a *stale* fallback, and a customer whose browser cannot
// reach `/api/payment-info` is shown a password their bank will refuse. The
// admin screen therefore says so, names this file, and prints the exact line to
// change. **If you edit the stored value, edit the constant to match.**
//
// 🔴 **`site_content` rows, NOT a migration and NOT env vars** — the
// `abandonedCartSetting.ts` reasoning exactly. Every migration in this project
// is applied by hand, and a setting that stays inert until somebody remembers
// one gets reported as broken; an env var puts it behind a redeploy, which is
// the developer this change exists to remove.
// ⚠️ They are written through ONE route that accepts only these three keys.
// `site_content` must never get a generic editor again (CLAUDE.md, "Loyalty
// admin"), and `loyaltyEditor.test.ts` fails the build on a route that upserts
// an unconstrained key.

export const ETRANSFER_KEYS = {
  autodeposit: 'etransfer_autodeposit',
  question: 'etransfer_security_question',
  answer: 'etransfer_security_answer',
} as const;

export interface EtransferPayment {
  autodeposit: boolean;
  question: string;
  answer: string;
}

/** What the site shows with nothing stored, and what it falls back to. */
export const ETRANSFER_DEFAULTS: EtransferPayment = {
  autodeposit: ETRANSFER_AUTODEPOSIT,
  question: ETRANSFER_SECURITY_QUESTION,
  answer: ETRANSFER_SECURITY_ANSWER,
};

/**
 * Length caps.
 *
 * ⚠️ These are a **paste guard, not Interac's rule.** Interac does cap both
 * fields and this sandbox cannot verify the numbers, so they are set generously
 * on purpose: refusing a value the owner's own bank accepts would be worse than
 * letting a long one through, and a value longer than the bank allows cannot be
 * entered there anyway — the customer finds out immediately rather than losing
 * money. What they really stop is a whole paragraph pasted into the box.
 */
export const ETRANSFER_MAX_QUESTION = 80;
export const ETRANSFER_MAX_ANSWER = 40;

/** Words that should not be the answer — a warning on screen, never a refusal. */
const BRANDISH = ['7oh', '7ohyea', 'kratom', 'mitragynine'];

export interface EtransferDraft {
  autodeposit: boolean;
  question: string;
  answer: string;
}

/**
 * Refusals. Empty array = saveable.
 *
 * 🔴 **Checked in the route as well as the form.** The panel's copy is a
 * courtesy; the route is what writes the value a customer retypes into their
 * banking app, and it is reachable with any body. Same rule as
 * `isCanadianPostal` — a validator wired to one screen is not a rule the store
 * enforces, and the two look identical from outside.
 */
export function validateEtransferPayment(d: EtransferDraft): string[] {
  const errors: string[] = [];
  const q = d.question.trim();
  const a = d.answer.trim();

  // Only meaningful while autodeposit is OFF — with it on the bank never asks,
  // so a blank pair is a legitimate state to save on the way to turning it on.
  if (!d.autodeposit) {
    if (!q) errors.push('Security question is required while auto-deposit is off.');
    if (!a) errors.push('Answer is required while auto-deposit is off.');
  }
  if (q.length > ETRANSFER_MAX_QUESTION) errors.push(`Security question is longer than ${ETRANSFER_MAX_QUESTION} characters.`);
  if (a.length > ETRANSFER_MAX_ANSWER) errors.push(`Answer is longer than ${ETRANSFER_MAX_ANSWER} characters.`);

  // "What is the answer? → answer" is a question anyone can guess, which is the
  // whole point of there being one. Refused rather than warned: it is a clear
  // mistake and trivially avoidable.
  if (q && a && q.toLowerCase().includes(a.toLowerCase())) {
    errors.push('The question gives the answer away — the answer must not appear in it.');
  }
  return errors;
}

/**
 * Advice that does NOT block a save.
 *
 * Kyle, choosing the first answer: *"at least it's similar to the email address
 * and not related to anything 7oh"* — an answer naming the product puts it in
 * the customer's own banking record. That is his judgement, not a rule, so the
 * screen says it and the owner decides.
 */
export function etransferWarnings(d: EtransferDraft): string[] {
  const out: string[] = [];
  const a = d.answer.trim().toLowerCase();
  if (a && BRANDISH.some(w => a.includes(w))) {
    out.push('This answer names the brand or product, so it appears in the customer’s banking record. A neutral word is safer.');
  }
  if (d.answer !== d.answer.trim() || d.question !== d.question.trim()) {
    out.push('Leading or trailing spaces were removed — Interac compares the answer character for character.');
  }
  return out;
}

/**
 * Stored rows → the live values. Anything missing, blank or unusable falls back
 * to the default rather than rendering an empty field.
 *
 * 🔴 **Trimmed, always.** It is retyped into a bank field and compared character
 * for character; a trailing space is invisible on screen, survives a copy, and
 * makes the answer wrong — the `SHIP_FROM_NAME` trailing-newline trap, on a
 * value that decides whether money can be claimed.
 */
export function etransferPaymentFrom(
  map: Record<string, string | null | undefined>,
): EtransferPayment {
  const raw = (k: string) => (map[k] ?? '').trim();
  const auto = raw(ETRANSFER_KEYS.autodeposit).toLowerCase();
  const q = raw(ETRANSFER_KEYS.question);
  const a = raw(ETRANSFER_KEYS.answer);
  return {
    // Absent → the code default. Present → only '1'/'true'/'on'/'yes' is ON, so
    // an unreadable value reads as OFF, which is the state that SHOWS the
    // password. Erring the other way would hide it, which is the silent failure
    // this whole module exists to prevent.
    autodeposit: auto === '' ? ETRANSFER_DEFAULTS.autodeposit
      : (auto === '1' || auto === 'true' || auto === 'on' || auto === 'yes'),
    question: q || ETRANSFER_DEFAULTS.question,
    answer: a || ETRANSFER_DEFAULTS.answer,
  };
}

/** Rows to write. Trimmed here so nothing downstream has to remember. */
export function etransferRows(d: EtransferDraft): { key: string; value: string }[] {
  return [
    { key: ETRANSFER_KEYS.autodeposit, value: d.autodeposit ? '1' : '0' },
    { key: ETRANSFER_KEYS.question, value: d.question.trim() },
    { key: ETRANSFER_KEYS.answer, value: d.answer.trim() },
  ];
}

/** Does the stored pair differ from the fallback compiled into this file? */
export function differsFromDefaults(p: EtransferPayment): boolean {
  return p.question !== ETRANSFER_DEFAULTS.question
    || p.answer !== ETRANSFER_DEFAULTS.answer
    || p.autodeposit !== ETRANSFER_DEFAULTS.autodeposit;
}
