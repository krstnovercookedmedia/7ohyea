import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  ORDER_EMAIL_KINDS, isOrderEmailKind, emailKindLabel,
  EMAIL_KIND_LABELS, type EmailKind,
} from './emailLog';

const SRC = join(process.cwd(), 'src');

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const full = join(dir, e);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(e) && !/\.test\.tsx?$/.test(e)) out.push(full);
  }
  return out;
}

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

/**
 * The full argument list of every `sendEmail(` CALL in a file.
 *
 * 🔴 Paren-balanced, and that is not fussiness — a fixed-size window cannot do
 * this job. Half of these calls pass a multi-line `emailWrapper(\`...\`)` of
 * several hundred characters of HTML, so the `kind` argument sits well past any
 * window a person would guess at. A 600-character version of this check
 * reported nine correctly-tagged call sites as untagged while `tsc` was clean,
 * i.e. it failed against correct code and would have been "fixed" by loosening
 * it until it caught nothing.
 *
 * Skips the declaration itself, and skips template literals and strings so a
 * bracket inside the HTML body cannot unbalance the count.
 */
function sendEmailCalls(src: string): { line: number; args: string }[] {
  const out: { line: number; args: string }[] = [];
  for (const m of src.matchAll(/sendEmail\(/g)) {
    const before = src.slice(Math.max(0, m.index! - 60), m.index!);
    if (/function\s*$/.test(before)) continue;
    let i = m.index! + m[0].length, depth = 1, tick = false, quote: string | null = null;
    while (i < src.length && depth) {
      const c = src[i];
      if (quote) { if (c === '\\') { i += 2; continue; } if (c === quote) quote = null; }
      else if (tick) { if (c === '\\') { i += 2; continue; } if (c === '`') tick = false; }
      else if (c === '`') tick = true;
      else if (c === '"' || c === "'") quote = c;
      else if (c === '(') depth++;
      else if (c === ')') depth--;
      i++;
    }
    out.push({ line: src.slice(0, m.index!).split('\n').length, args: src.slice(m.index!, i) });
  }
  return out;
}

describe('every email the store sends is labelled', () => {
  it('🔴 no sendEmail call may omit its kind', () => {
    // The whole point of email_log is answering "did THIS customer get their
    // receipt?". An untagged send lands under a default kind and cannot answer
    // it — and the failure is silent, because sendEmail returns false rather
    // than throwing and every caller treats mail as best-effort. Same shape as
    // the defaultParcel call sites: a caller that forgets still returns a
    // plausible-looking answer.
    const offenders: string[] = [];
    for (const f of walk(SRC)) {
      if (f.endsWith(join('lib', 'email.ts'))) continue; // the declaration lives here
      for (const c of sendEmailCalls(strip(readFileSync(f, 'utf8')))) {
        if (!/\bkind:\s*'/.test(c.args)) offenders.push(`${f.replace(SRC, 'src')}:${c.line}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('every kind used at a call site is a declared EmailKind', () => {
    // A typo'd kind is accepted by nothing and caught by nothing else: the
    // column is free text, so it would store happily and simply never match a
    // label or a resend lookup.
    const declared = new Set(Object.keys(EMAIL_KIND_LABELS));
    const used = new Set<string>();
    for (const f of walk(SRC)) {
      for (const c of sendEmailCalls(strip(readFileSync(f, 'utf8')))) {
        const k = /\bkind:\s*'([a-z_]+)'/.exec(c.args)?.[1];
        if (k) used.add(k);
      }
    }
    expect(used.size).toBeGreaterThan(10);
    expect([...used].filter(k => !declared.has(k))).toEqual([]);
  });

  it('🔴 the three order emails carry their order number', () => {
    // Without it the row exists and is not attached to anything, so the order's
    // Resend panel shows nothing and the admin concludes no email was sent.
    for (const f of walk(SRC)) {
      for (const c of sendEmailCalls(strip(readFileSync(f, 'utf8')))) {
        const k = /\bkind:\s*'([a-z_]+)'/.exec(c.args)?.[1];
        if (k && (ORDER_EMAIL_KINDS as readonly string[]).includes(k)) {
          expect(c.args, `${f} — ${k} without orderNumber`).toMatch(/orderNumber/);
        }
      }
    }
  });
});

describe('the order confirmation is the one send whose result is CHECKED', () => {
  const ROUTE = strip(readFileSync(join(SRC, 'app/api/orders/route.ts'), 'utf8'));

  it('🔴 a receipt that could not be sent leaves a row naming the ORDER', () => {
    // `sendEmail` returns false rather than throwing and this call site ignored
    // it, so the one email customers actually chase was also the one whose
    // failure left nothing to find. `email.rejected` fingerprints every email
    // the store sends together — it answers "is Resend broken", never "did
    // THIS order's receipt go out".
    expect(ROUTE).toMatch(/const confirmationSent = await sendEmail\(/);
    expect(ROUTE).toMatch(/if \(!confirmationSent\)[\s\S]{0,200}?reportError\('order\.confirmation_unsent'/);
    // It carries the order number, or nobody can act on it from /admin.
    const at = ROUTE.indexOf("reportError('order.confirmation_unsent'");
    expect(ROUTE.slice(at, at + 300)).toMatch(/orderNumber/);
  });

  it('⚠️ but it never fails the order', () => {
    // The money and the stock are committed by this point; a 500 here tells the
    // customer their order did not go through, which is worse than a missing
    // receipt.
    const at = ROUTE.indexOf("reportError('order.confirmation_unsent'");
    expect(ROUTE.slice(at, at + 300)).not.toMatch(/throw|status: 5/);
  });
});

describe('sendEmail records the outcome', () => {
  const EMAIL = strip(readFileSync(join(SRC, 'lib/email.ts'), 'utf8'));

  it('🔑 captures the provider message id on a successful send', () => {
    // The one field that makes a `sent` row worth more than "we tried": it is
    // the handle that looks the message up in Resend, where delivered/bounced
    // is decided. The code discarded it before this.
    expect(EMAIL).toMatch(/const providerId = await res\.json\(\)/);
    expect(EMAIL).toMatch(/log\('sent', \{ providerId \}\)/);
  });

  it('a parse failure of that body must not turn a send into a failure', () => {
    // Resend answered 2xx. Whatever the body looked like, the mail was accepted.
    const at = EMAIL.indexOf('const providerId');
    expect(EMAIL.slice(at, at + 260)).toMatch(/\.catch\(\(\) => null\)/);
  });

  it('logs BOTH failure paths, not just the rejection', () => {
    // ⚠️ Rewritten when the retry loop landed, in the same change, per the
    // standing rule. It used to require the two `log('failed', …)` calls to sit
    // literally inside the `!res.ok` branch and the `catch (err)` — i.e. it
    // pinned the MECHANISM, and went red against correct code the moment both
    // routes were funnelled into one terminal failure path. The property it
    // exists for is unchanged: an HTTP rejection and a thrown error must each
    // reach a `failed` row carrying its reason, rather than one of them ending
    // the send in silence.
    //
    // Both branches record what went wrong…
    expect(EMAIL).toMatch(/lastScope = 'email\.rejected'[\s\S]{0,120}?lastMessage = `\$\{res\.status\}/);
    expect(EMAIL).toMatch(/catch \(err\)[\s\S]{0,200}?lastScope = 'email\.failed'/);
    // …and the single exit that both fall through to writes the row.
    expect(EMAIL).toMatch(/await log\('failed', \{ error: lastMessage/);
    // A `return false` that skips the row is the regression this guards.
    const tail = EMAIL.slice(EMAIL.indexOf('for (let attempt'));
    expect(tail.match(/return false/g) || []).toHaveLength(1);
  });

  it('🔴 a retry reuses ONE idempotency key, so it cannot duplicate a receipt', () => {
    // A 5xx or a dropped connection may mean Resend accepted the message and we
    // never saw the answer. The key is what makes offering it again safe.
    expect(EMAIL).toMatch(/const idempotencyKey = newIdempotencyKey\(\)/);
    expect(EMAIL).toMatch(/'Idempotency-Key': idempotencyKey/);
    // Minted OUTSIDE the attempt loop — inside it, every retry would carry a
    // fresh key and the guard would be decorative.
    expect(EMAIL.indexOf('const idempotencyKey')).toBeLessThan(EMAIL.indexOf('for (let attempt'));
    // 🔴 And never derived from the message, which would make the admin's
    // Resend button a no-op: same order + same template = same key = deduped.
    // ⚠️ Sliced to the function's OWN body, not a fixed window. A 400-character
    // one runs past the closing brace into `sendEmail`'s signature, which names
    // `subject` — so the assertion failed against correct code.
    const at = EMAIL.indexOf('function newIdempotencyKey');
    expect(at).toBeGreaterThan(-1);
    const fn = EMAIL.slice(at, at + EMAIL.slice(at).indexOf('\n}') + 2);
    expect(fn).not.toMatch(/orderNumber|subject|recipients|kind/);
  });

  it('🔴 only transient refusals are retried', () => {
    // Retrying a 422 or a 403 cannot work and adds to the rate-limit pressure
    // that is the usual cause in the first place.
    expect(EMAIL).toMatch(/if \(!isTransientStatus\(res\.status\)\) break/);
    expect(EMAIL).toMatch(/status === 429 \|\| status >= 500/);
  });

  it('🔴 the backoff has an entry per retry, and stays inside the route budget', () => {
    // A missing entry sleeps `undefined` — zero — and hammers the limit the
    // retry exists to ride out. The `CLICKSHIP_POLLS` trap.
    const attempts = Number(/const SEND_ATTEMPTS = (\d+)/.exec(EMAIL)?.[1]);
    const backoff = JSON.parse(/const SEND_BACKOFF_MS = (\[[^\]]*\])/.exec(EMAIL)![1]) as number[];
    expect(attempts).toBeGreaterThan(1);
    expect(backoff).toHaveLength(attempts - 1);
    expect(backoff.every(n => Number.isFinite(n) && n > 0)).toBe(true);
    // Ascending: a flat or shrinking backoff spends its budget on requests
    // rather than on waiting out the window.
    expect([...backoff].sort((a, b) => a - b)).toEqual(backoff);
    // The orders route allows 30s and its shipping re-quote can take ~17s.
    expect(backoff.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(3000);
  });

  it('🔴 reports the failure ONCE, not once per attempt', () => {
    // `record_error` counts by fingerprint, and that count is read as "how many
    // customers this hit". Reporting per try trebles it.
    // ⚠️ The end anchor is the terminal report, NOT the first
    // `await log('failed'` — that one is the missing-API-key branch near the
    // top of the file, so slicing to it yields an EMPTY string and the
    // assertion passes against anything. A mutation that moved the report into
    // the loop survived until this was corrected.
    const from = EMAIL.indexOf('for (let attempt');
    const to = EMAIL.indexOf('reportError(lastScope');
    expect(from).toBeGreaterThan(-1);
    expect(to).toBeGreaterThan(from);
    const loop = EMAIL.slice(from, to);
    expect(loop).not.toMatch(/reportError\('email\.rejected'/);
    expect(loop).not.toMatch(/reportError\('email\.failed'/);
    expect(EMAIL).toMatch(/reportError\(lastScope,/);
  });

  it('🔴 logs a missing API key as a failure rather than staying silent', () => {
    // "Email is switched off entirely" is precisely the state that produces
    // "nobody is getting their confirmations", and nothing else reports it.
    const at = EMAIL.indexOf('if (!apiKey)');
    expect(at).toBeGreaterThan(-1);
    expect(EMAIL.slice(at, at + 420)).toMatch(/log\('failed', \{ error: 'RESEND_API_KEY is not set' \}\)/);
  });

  it('🔴 the log is awaited, never left floating', () => {
    // A promise still running when a serverless function returns can be killed,
    // and a log that silently drops rows under load reads as "no email sent" —
    // which is the exact wrong conclusion. The shipped-email trap.
    expect(EMAIL).not.toMatch(/void logEmail\(/);
    expect(EMAIL).toMatch(/await log\(/);
  });

  it('🔴 never throws, and never blocks the send', () => {
    const fn = EMAIL.slice(EMAIL.indexOf('async function logEmail'));
    const body = fn.slice(0, fn.indexOf('\n}\n') + 2);
    expect(body).toMatch(/try \{[\s\S]*\} catch \{/);
  });

  it('🔴 refuses to run without real Supabase credentials', () => {
    // createServiceClient falls back to a PLACEHOLDER url, so without this
    // every send in CI would make a real request to a domain nobody owns and
    // tests stubbing fetch would see it.
    const fn = EMAIL.slice(EMAIL.indexOf('async function logEmail'));
    expect(fn.slice(0, 400)).toMatch(/if \(!process\.env\.NEXT_PUBLIC_SUPABASE_URL \|\| !process\.env\.SUPABASE_SERVICE_ROLE_KEY\) return;/);
  });

  it('writes one row per recipient', () => {
    // An admin alert goes to a list, and "did this address get it?" is the
    // question — one row naming three people answers it for none of them.
    expect(EMAIL).toMatch(/row\.to\.map\(addr =>/);
  });
});

describe('the kind vocabulary', () => {
  it('labels every declared kind', () => {
    const kinds: EmailKind[] = Object.keys(EMAIL_KIND_LABELS) as EmailKind[];
    for (const k of kinds) expect(EMAIL_KIND_LABELS[k]).toBeTruthy();
    expect(emailKindLabel('order_confirmation')).toBe('Order confirmation');
  });

  it('falls back to the raw value for an unknown kind', () => {
    // A row written by an older deployment must render as itself, not blank.
    expect(emailKindLabel('something_new')).toBe('something_new');
  });

  it('🔴 only order emails are resendable', () => {
    expect([...ORDER_EMAIL_KINDS]).toEqual(['order_confirmation', 'payment_received', 'shipped']);
    expect(isOrderEmailKind('shipped')).toBe(true);
    // A password reset mints a credential-bearing link; an admin must not be
    // able to fire one at a customer from an order row.
    expect(isOrderEmailKind('password_reset')).toBe(false);
    expect(isOrderEmailKind('campaign')).toBe(false);
    expect(isOrderEmailKind('')).toBe(false);
    expect(isOrderEmailKind(undefined)).toBe(false);
  });

  it('⚠️ stays import-free — /admin renders these labels', () => {
    const src = readFileSync(join(SRC, 'lib/emailLog.ts'), 'utf8');
    expect(src).not.toMatch(/^\s*import\s+(?!type)/m);
  });
});
