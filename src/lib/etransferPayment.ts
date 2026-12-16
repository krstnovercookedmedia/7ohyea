// 🔴 THE PASSWORD IS SHOWN ON EVERY PAYMENT SURFACE, IN BOTH MODES. THE
// AUTODEPOSIT SWITCH DECIDES ONLY HOW IT IS FRAMED, NEVER WHETHER IT APPEARS.
//
// 🔑 **The failure is asymmetric, and that asymmetry is the whole design.**
// With autodeposit ON, Interac never asks the sender for a security question:
// the transfer deposits itself. With it OFF, Interac *requires* one, and the
// recipient has to answer it to claim the money. So:
//
//   · we show a password the bank never asks for → the customer ignores a
//     field that never appears, and the money still arrives. Harmless.
//   · we show nothing and the bank asks          → the customer invents their
//     own question, nobody here can answer it, and the transfer expires back
//     to them ~30 days later. The order sits unpaid, and NOTHING on our side
//     fails: no error, no row, no screen. From the store it is simply an order
//     that was never paid.
//
// 🔴 **One of those costs nothing and the other costs the sale, so the fields
// are UNCONDITIONAL.** They used to be gated on `!autodeposit`, which meant
// flipping the switch stripped the password off every screen in one move — and
// the switch is a judgement about somebody else's bank, made from a chat
// message, which nothing here can verify. Gating the *wording* on it is safe
// because the worst case is a sentence that reads oddly; gating the *values* on
// it is not, because the worst case is a customer who cannot pay.
//
// History: Kyle took the account off autodeposit 2026-10-22 (volume, plus
// *"This bank account is not letting me etransfer out now"*) and put it back on
// 2026-12-16 — *"I've set etransfers to auto deposit again"*, asking that the
// site say it should auto-deposit to the registered payee *"If it's not, make
// the password 'embers'"*. That sentence is why both are on screen together.
//
// 🔴 **THE ANSWER MUST MATCH KYLE'S BANK BYTE FOR BYTE.** It is the one value
// here that nothing in this repo can verify — the real copy lives in his
// banking app, and if the two differ every e-Transfer is unclaimable in exactly
// the silent way described above. **Re-confirm against his screen before
// changing it, never from a chat message.**
// ⚠️ A comment here used to claim `ember` (no s) was confirmed on 2026-10-25
// and that `embers` had been rejected. **The comment was wrong, not the
// value**: `embers` is what this file has always held, what `/api/payment-info`
// has served in production throughout, and what 456 of 459 e-Transfer orders
// were paid against in the 30 days to 2026-12-14. Kyle restated `embers` on
// 2026-12-16. Measured, then corrected — do not "restore" the shorter spelling
// on the strength of that note.
//
// ⚠️ **Import-free**, because three client components and the order email all
// read it. Same rule as `shippingRates.ts` / `fx.ts` / `etransferNotice.ts`.

/**
 * Is the receiving account on Interac autodeposit?
 *
 * 🔴 **This boolean chooses WORDING, not whether the password is shown.** It is
 * here, rather than each screen deciding for itself, because the dangerous
 * state is a *partial* rollout: one screen saying the transfer deposits itself
 * while another demands a security question is worse than either alone, since
 * the customer follows whichever they read first.
 *
 * ⚠️ **It is a claim about Kyle's bank that nothing here can check**, which is
 * exactly why the question and answer no longer hang off it. If it is wrong,
 * the customer reads a slightly odd sentence and still has the password in
 * front of them. See the header.
 */
export const ETRANSFER_AUTODEPOSIT = true;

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
 * 2026-10-25), shortened at the owner's call so it does not repeat the
 * question and answer: those sit right beside it as copyable fields, which
 * are easier to use on a phone than a sentence to retype from.
 */
export const ETRANSFER_OFF_NOTICE =
  'Autodeposit is now OFF. Please set the security question and answer shown above on your e-Transfer.';

/**
 * The registered name on the receiving account (Kyle, 2026-12-16: *"I need it
 * to say 'e-transfer should autodeposit to "1610968 B.C. LTD." now'"*).
 *
 * 🔴 **It is NOT the brand and NOT the billing entity** — it is a numbered
 * company, which is precisely why it has to be said out loud. A customer who
 * types an address into their banking app and is shown an unfamiliar numbered
 * company has every reason to stop, and the ones who do not stop send money
 * they are no longer sure about. Same argument as naming the card vendor twice
 * on the card screen, and it got sharper rather than milder with autodeposit
 * back on: the payee is shown while the transfer is being *set up*, before the
 * money moves, not on a statement weeks later.
 *
 * 🔴 **It is as sensitive as the address and is allow-listed the same way.**
 * Kyle, 2026-10-09, about this account: *"we also need to make sure that search
 * engines can't find that email address and associate it with my site… I gotta
 * protect my new business account this time."* A numbered company is a search
 * term like any other, so `etransferPayment.test.ts` fails the build if this
 * renders outside `/cart`, `/account`, `app/api` or `lib` — the same allow-list
 * the password carries, and the same one `billingName.test.ts` applies to the
 * entity. Every one of those is noindex, robots-disallowed, or not a page.
 * ⚠️ The bundler inlines this file into a shared client chunk, exactly as it
 * does `SITE`. That is covered by the existing `X-Robots-Tag: noindex` on
 * `/_next/static/:path*` in `next.config.ts` — do not weaken it.
 */
export const ETRANSFER_PAYEE_NAME = '1610968 B.C. LTD.';

/**
 * The autodeposit-ON counterpart to `ETRANSFER_OFF_NOTICE`.
 *
 * 🔴 **It never says a security question is not needed.** That sentence —
 * *"No security question needed, as this account is set to auto-deposit"* —
 * is what this module was created to delete, and it would be just as wrong to
 * bring back now: Kyle's own instruction was conditional (*"If it's not, make
 * the password…"*), autodeposit registration is per sender-recipient pair, and
 * nothing on this side can tell whether a given bank will ask. So it says what
 * to EXPECT and then what to do if the expectation does not hold.
 *
 * ⚠️ It is the LEAD only. Every surface follows it with
 * `ETRANSFER_SECURITY_NOTE`, so the consequence clause ("we cannot accept the
 * transfer otherwise") is stated once, in one place, in both modes.
 */
export function etransferAutoNotice(payee: string): string {
  return `This should auto-deposit to ${payee} — that is us. If your bank asks you to set a security question instead, use the question and answer above.`;
}

/**
 * The lead sentence for whichever mode the account is in.
 *
 * 🔑 **ONE builder for all four surfaces** — `/cart`, the order page, the
 * account list and the receipt. Two copies of this choice would eventually
 * disagree about what the customer is being told to do with their own money,
 * which is the `trackingUrl()` failure on the worst possible value.
 */
export function etransferNoticeFor(p: { autodeposit: boolean }): string {
  return p.autodeposit ? etransferAutoNotice(ETRANSFER_PAYEE_NAME) : ETRANSFER_OFF_NOTICE;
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
