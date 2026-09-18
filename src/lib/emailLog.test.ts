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
    expect(EMAIL).toMatch(/log\('failed', \{ error: `\$\{res\.status\}/);
    expect(EMAIL).toMatch(/catch \(err\)[\s\S]{0,300}?log\('failed'/);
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
