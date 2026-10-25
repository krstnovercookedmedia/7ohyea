import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  ETRANSFER_DEFAULTS,
  ETRANSFER_KEYS,
  ETRANSFER_MAX_ANSWER,
  ETRANSFER_MAX_QUESTION,
  differsFromDefaults,
  etransferPaymentFrom,
  etransferRows,
  etransferWarnings,
  validateEtransferPayment,
} from './etransferPayment';

/**
 * The e-Transfer security question became editable in /admin → Emails on
 * 2026-10-25, so that changing it no longer needs a deploy.
 *
 * 🔑 **Everything here is about ONE hazard: a customer being shown a password
 * their bank will refuse.** That failure is silent on both sides — the transfer
 * expires back to them ~30 days later and the order simply reads unpaid — so
 * every property below is either "the live value reaches this surface" or "a
 * stale one cannot".
 */

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

describe('resolving the stored rows', () => {
  it('falls back to the compiled-in default for anything missing or blank', () => {
    // A fresh deployment has no rows at all and must still be correct, and a
    // blanked row must not render an empty field — the one value a customer
    // retypes showing nothing reads as the page being broken.
    expect(etransferPaymentFrom({})).toEqual(ETRANSFER_DEFAULTS);
    expect(etransferPaymentFrom({
      [ETRANSFER_KEYS.question]: '',
      [ETRANSFER_KEYS.answer]: '   ',
    })).toEqual(ETRANSFER_DEFAULTS);
  });

  it('🔴 trims, because Interac compares the answer character for character', () => {
    // A trailing space is invisible on screen, survives a copy, and makes the
    // answer wrong — the SHIP_FROM_NAME trailing-newline trap, on a value that
    // decides whether money can be claimed.
    const p = etransferPaymentFrom({
      [ETRANSFER_KEYS.question]: '  Who?  ',
      [ETRANSFER_KEYS.answer]: ' maple\n',
    });
    expect(p.question).toBe('Who?');
    expect(p.answer).toBe('maple');
  });

  it('takes the stored values over the defaults', () => {
    const p = etransferPaymentFrom({
      [ETRANSFER_KEYS.question]: 'Favourite tree?',
      [ETRANSFER_KEYS.answer]: 'maple',
    });
    expect(p.question).toBe('Favourite tree?');
    expect(p.answer).toBe('maple');
  });

  it('🔴 an unreadable auto-deposit value reads as OFF, which SHOWS the password', () => {
    // Erring the other way hides the question, which is the silent failure the
    // whole feature exists to prevent: showing a password while auto-deposit is
    // on is harmless (the bank never asks), hiding one while it is off is not.
    for (const v of ['0', 'false', 'off', 'no', 'banana', '2']) {
      expect(etransferPaymentFrom({ [ETRANSFER_KEYS.autodeposit]: v }).autodeposit, v).toBe(false);
    }
    for (const v of ['1', 'true', 'ON', ' yes ']) {
      expect(etransferPaymentFrom({ [ETRANSFER_KEYS.autodeposit]: v }).autodeposit, v).toBe(true);
    }
  });

  it('an ABSENT auto-deposit row keeps the compiled-in default', () => {
    // Distinct from the case above: no row is "nobody has touched this", which
    // must keep behaving exactly as the store did before the setting existed.
    expect(etransferPaymentFrom({}).autodeposit).toBe(ETRANSFER_DEFAULTS.autodeposit);
  });
});

describe('what the admin screen will refuse', () => {
  const ok = { autodeposit: false, question: 'What is the password?', answer: 'maple' };

  it('accepts a sane pair', () => {
    expect(validateEtransferPayment(ok)).toEqual([]);
  });

  it('🔴 refuses a blank question or answer while auto-deposit is off', () => {
    // Saving a blank pair here is what would empty the field on every pay
    // screen — the customer invents their own question and the money is lost.
    expect(validateEtransferPayment({ ...ok, question: '  ' }).length).toBeGreaterThan(0);
    expect(validateEtransferPayment({ ...ok, answer: '' }).length).toBeGreaterThan(0);
  });

  it('allows a blank pair while auto-deposit is ON', () => {
    // With auto-deposit on the bank never asks, so nothing is shown and a blank
    // pair is a legitimate state to save on the way to turning it on.
    expect(validateEtransferPayment({ autodeposit: true, question: '', answer: '' })).toEqual([]);
  });

  it('🔴 refuses a question that gives its own answer away', () => {
    // "What is the answer? → answer" is a question anyone can guess, which is
    // the whole point of there being one. Refused rather than warned: it is a
    // clear mistake and trivially avoidable.
    expect(validateEtransferPayment({ ...ok, question: 'Is it maple?', answer: 'maple' }).length)
      .toBeGreaterThan(0);
    // Case-insensitively, or the obvious workaround is a capital letter.
    expect(validateEtransferPayment({ ...ok, question: 'Is it MAPLE?', answer: 'maple' }).length)
      .toBeGreaterThan(0);
  });

  it('refuses a pasted paragraph', () => {
    expect(validateEtransferPayment({ ...ok, question: 'x'.repeat(ETRANSFER_MAX_QUESTION + 1) }).length)
      .toBeGreaterThan(0);
    expect(validateEtransferPayment({ ...ok, answer: 'x'.repeat(ETRANSFER_MAX_ANSWER + 1) }).length)
      .toBeGreaterThan(0);
  });
});

describe('what it only warns about', () => {
  it('⚠️ a brand-ish answer is advice, never a refusal', () => {
    // Kyle's own reasoning when he chose the first one — *"at least it's
    // similar to the email address and not related to anything 7oh"* — is a
    // judgement, not a rule. Blocking the save would put this file in charge of
    // a decision that is the owner's.
    const d = { autodeposit: false, question: 'Password?', answer: '7ohyea' };
    expect(etransferWarnings(d).length).toBeGreaterThan(0);
    expect(validateEtransferPayment(d)).toEqual([]);
  });

  it('⚠️ says when it removed whitespace, rather than silently changing the value', () => {
    expect(etransferWarnings({ autodeposit: false, question: 'Password?', answer: 'maple ' }).length)
      .toBeGreaterThan(0);
  });
});

describe('what gets written', () => {
  it('🔴 writes EXACTLY the three etransfer_* keys', () => {
    // `site_content` must never get a generic editor again (CLAUDE.md, "Loyalty
    // admin"). A row set that grows here is the first step back to one.
    const rows = etransferRows({ autodeposit: false, question: ' Q ', answer: ' A ' });
    expect(rows.map(r => r.key).sort()).toEqual(
      [ETRANSFER_KEYS.autodeposit, ETRANSFER_KEYS.question, ETRANSFER_KEYS.answer].sort(),
    );
  });

  it('trims on the way in, so nothing downstream has to remember', () => {
    const rows = etransferRows({ autodeposit: false, question: '  Q  ', answer: '  A  ' });
    expect(rows.find(r => r.key === ETRANSFER_KEYS.question)!.value).toBe('Q');
    expect(rows.find(r => r.key === ETRANSFER_KEYS.answer)!.value).toBe('A');
  });

  it('round-trips through the reader', () => {
    const draft = { autodeposit: false, question: 'Favourite tree?', answer: 'maple' };
    const map = Object.fromEntries(etransferRows(draft).map(r => [r.key, r.value]));
    expect(etransferPaymentFrom(map)).toEqual(draft);
  });
});

describe('🔴 the drift between the stored value and the compiled-in fallback', () => {
  it('is detected', () => {
    // This is the one hazard the code cannot close: once a value is stored, the
    // constant is a STALE fallback, and a customer whose browser cannot reach
    // the settings is shown it. So it is surfaced to the only person who can
    // fix it — see the warning panel asserted further down.
    expect(differsFromDefaults(ETRANSFER_DEFAULTS)).toBe(false);
    expect(differsFromDefaults({ ...ETRANSFER_DEFAULTS, answer: 'maple' })).toBe(true);
    expect(differsFromDefaults({ ...ETRANSFER_DEFAULTS, question: 'Other?' })).toBe(true);
    expect(differsFromDefaults({ ...ETRANSFER_DEFAULTS, autodeposit: !ETRANSFER_DEFAULTS.autodeposit })).toBe(true);
  });

  it('🔴 the admin screen says so, and names the file', () => {
    const panel = noComments(read('../app/admin/page.tsx'));
    const card = panel.slice(panel.indexOf('function PaymentInstructionsCard'));
    const body = card.slice(0, card.indexOf('\nfunction '));
    expect(body.length, 'could not isolate PaymentInstructionsCard').toBeGreaterThan(500);
    expect(body, 'the drift warning is gone — a stale fallback would be invisible')
      .toMatch(/differs\s*&&/);
    expect(body, 'the drift warning no longer names the file to change')
      .toContain('src/lib/etransferPayment.ts');
  });

  it('⚠️ the panel never says "developer"', () => {
    // Nothing an owner or staff member can reach may reveal that the role
    // exists (owner's instruction). `adminDevSections.test.ts` greps the whole
    // panel; this is the local reminder, because the first draft of the drift
    // warning said it and that guard is what caught it.
    //
    // ⚠️ COMMENTS STRIPPED, matching the real guard — the note beside this
    // card explains the rule and therefore uses the word, and prose about a
    // thing must not read as the thing. `noComments()` for the eleventh time
    // in this repo; my own first version of this assertion failed on it.
    const panel = noComments(read('../app/admin/page.tsx'));
    const card = panel.slice(panel.indexOf('function PaymentInstructionsCard'));
    expect(card.slice(0, card.indexOf('\nfunction EmailsSection'))).not.toMatch(/\bdevelopers?\b/i);
  });
});

describe('the wiring', () => {
  it('🔴 the server reader falls back to the defaults and REPORTS', () => {
    // There is no safe "unavailable" answer here: an order confirmation that
    // omits the security question tells the customer to send money with no
    // password. So a possibly-stale value beats no value — but the failure is
    // reported rather than swallowed, the same shape as getLoyaltyConfig.
    const src = noComments(read('./etransferPaymentServer.ts'));
    expect(src).toMatch(/reportError\(\s*'payment\.etransfer\.read'/);
    expect(src, 'a postgrest error arrives as a VALUE, not a throw').toMatch(/if\s*\(\s*error\s*\)/);
    expect(src).toMatch(/return ETRANSFER_DEFAULTS/);
  });

  it('🔴 the public route has no 500 path of its own', () => {
    // A payment panel waiting on a 500 is the lost order. The reader already
    // answers with defaults, so this route has no failure to invent.
    const src = noComments(read('../app/api/payment-info/route.ts'));
    expect(src).not.toMatch(/status:\s*5\d\d/);
  });

  it('🔴 the admin route validates SERVER-SIDE, not just in the form', () => {
    // The panel's checks are a courtesy; this is what writes the value a
    // customer retypes into a banking app, and it is reachable with any body.
    // Same rule as isCanadianPostal — a validator wired to one screen is not a
    // rule the store enforces, and the two look identical from outside.
    const src = noComments(read('../app/api/admin/payment-info/route.ts'));
    expect(src).toMatch(/validateEtransferPayment\(/);
    expect(src).toMatch(/status:\s*400/);
  });

  it('🔴 the admin route writes ONLY the three etransfer_* keys', () => {
    // `loyaltyEditor.test.ts` fails the build on a route here that upserts an
    // unconstrained key, but it is satisfied by the file NAMING a key set —
    // and a mutation that aliased the import away survived it, because the
    // name was still in the source while nothing used it. So the rows written
    // are pinned to `etransferRows`, and the route re-checks them against
    // `ETRANSFER_KEYS` at the write itself.
    const src = noComments(read('../app/api/admin/payment-info/route.ts'));
    expect(src, 'the rows written no longer come from etransferRows')
      .toMatch(/const rows = etransferRows\(/);
    expect(src, 'the write-time key check is gone')
      .toMatch(/!allowed\.has\(r\.key\)/);
    expect(src, 'ETRANSFER_KEYS is named but no longer used to build the allow-list')
      .toMatch(/new Set<string>\(Object\.values\(ETRANSFER_KEYS\)\)/);
  });

  it('🔴 the admin route reads the value BACK rather than echoing the draft', () => {
    // Reporting our own intent is how a save that stored nothing still looks
    // successful — the shape the buy-label fulfilment write got wrong.
    const src = noComments(read('../app/api/admin/payment-info/route.ts'));
    const put = src.slice(src.indexOf('export async function PUT'));
    const upsertAt = put.indexOf('.upsert(');
    const readBackAt = put.indexOf('getEtransferPayment(');
    expect(upsertAt, 'PUT no longer writes').toBeGreaterThan(-1);
    expect(readBackAt, 'PUT no longer reads the stored value back').toBeGreaterThan(upsertAt);
  });

  it('🔑 ONE client implementation, shared by all three surfaces', () => {
    // Three copies of this fetch would eventually disagree about the password a
    // customer is told to type into their bank — the trackingUrl() failure, on
    // the one value where being wrong means the money cannot be claimed.
    const hook = noComments(read('./useEtransferPayment.ts'));
    expect(hook).toMatch(/'\/api\/payment-info'/);
    for (const f of ['../app/cart/page.tsx', '../app/account/page.tsx', '../app/account/orders/[id]/page.tsx']) {
      const src = noComments(read(f));
      expect(src, `${f} does not use the shared hook`).toMatch(/useEtransferPayment\(/);
      expect(src, `${f} fetches /api/payment-info itself instead of using the hook`)
        .not.toMatch(/['"]\/api\/payment-info['"]/);
    }
  });

  it('🔴 the hook settles even when the request fails', () => {
    // `ready` means "settled", not "succeeded". Without the finally a dead
    // endpoint leaves the two fields missing FOR EVER, which is worse than the
    // stale-fallback risk the gate exists to manage.
    const hook = noComments(read('./useEtransferPayment.ts'));
    expect(hook).toMatch(/\.catch\(/);
    expect(hook).toMatch(/\.finally\([\s\S]*setReady\(true\)/);
    // Bounded, or "settled" could take minutes on a hung connection.
    expect(hook).toMatch(/fetchWithTimeout\(/);
  });

  it('🔴 the server reader never reaches the client bundle', () => {
    // It reads the service key. `etransferPayment.ts` must stay import-free and
    // the admin panel is a client component — same rule, and far worse failure,
    // as upload.ts vs uploadKey.ts.
    expect(noComments(read('./etransferPayment.ts'))).not.toMatch(/^\s*import\s/m);
    expect(noComments(read('../app/admin/page.tsx'))).not.toMatch(/etransferPaymentServer/);
    expect(noComments(read('./useEtransferPayment.ts'))).not.toMatch(/etransferPaymentServer/);
  });

  it('⚠️ the admin panel checks res.ok before reporting a save', () => {
    // `aFetch` does not throw on a 4xx — the rule this panel keeps relearning.
    // A refused write reported as "Saved" leaves the owner believing customers
    // are being given a password the store never stored.
    const panel = noComments(read('../app/admin/page.tsx'));
    const card = panel.slice(panel.indexOf('function PaymentInstructionsCard'));
    const body = card.slice(0, card.indexOf('\nfunction EmailsSection'));
    expect(body).toMatch(/r\.ok\s*&&/);
  });

  it('🔴 the email preview uses the LIVE values, not the compiled-in ones', () => {
    // This preview is the only place the owner proof-reads the order email. A
    // hardcoded pair would show them the old password while customers were
    // being sent the new one — exactly the drift the editor exists to remove.
    const src = noComments(read('../app/api/admin/email-templates/route.ts'));
    expect(src).toMatch(/getEtransferPayment\(/);
    expect(src, 'SAMPLE still carries a hardcoded question/answer')
      .not.toMatch(/etransferQuestion:\s*ETRANSFER_SECURITY_QUESTION/);
  });
});
