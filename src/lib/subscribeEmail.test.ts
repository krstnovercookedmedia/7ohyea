// The newsletter signup used to send nothing and report success regardless.
//
// Two bugs in nine lines, both silent: no confirmation ever reached the
// subscriber, and the upsert was wrapped in `catch {}` with an unconditional
// `{ok:true}` after it — so a failed write showed the visitor a tick, left no
// row, and left no trace anywhere. Reported 2026-08-12 as "subscribe email not
// working"; it had never been built.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SUBSCRIBE_SUBJECT, subscribeWelcomeHtml } from './subscribeEmail';

const src = (f: string) => readFileSync(join(process.cwd(), f), 'utf8');
const ROUTE = src('src/app/api/subscribe/route.ts');
const html = subscribeWelcomeHtml('https://7ohyea.ca/api/unsubscribe?e=a%40b.com&t=sig');

describe('the welcome email', () => {
  it('carries the unsubscribe link it was given', () => {
    expect(html).toContain('https://7ohyea.ca/api/unsubscribe?e=a%40b.com&t=sig');
    expect(html).toMatch(/>Unsubscribe</);
  });

  it('🔴 promises NO welcome discount', () => {
    // The panel says "Discount codes, restock alerts and new drops" — codes in
    // future sends, not one on signup. Inventing a code here would be a promise
    // the owner never made and a cost she never agreed to, in the one message a
    // new subscriber is guaranteed to open.
    expect(html).not.toMatch(/\d+\s*%\s*(off|discount)/i);
    expect(html).not.toMatch(/\buse code\b/i);
    expect(html).not.toMatch(/welcome (code|discount|offer)/i);
    expect(html).not.toMatch(/first order/i);
  });

  it('restates what they actually signed up for', () => {
    for (const re of [/discount codes/i, /restock/i]) expect(html).toMatch(re);
  });

  it('makes no claim about testing', () => {
    // The standing rule from testingCopy.test.ts, applied to a surface that
    // file does not sweep — it walks src/ and this string is built here, but
    // marketing copy is exactly where the tablet claim kept reappearing.
    expect(html).not.toMatch(/lab[- ]tested/i);
    expect(html).not.toMatch(/every batch/i);
  });

  it('has a subject that reads as a confirmation, not a campaign', () => {
    expect(SUBSCRIBE_SUBJECT).toMatch(/7OHYEA/);
    expect(SUBSCRIBE_SUBJECT.length).toBeLessThan(60);
  });

  it('🔴 stays import-free so the copy is testable on its own', () => {
    expect(src('src/lib/subscribeEmail.ts')).not.toMatch(/^\s*import\s/m);
  });
});

describe('the route', () => {
  it('🔴 no longer answers ok when the row did not store', () => {
    // The row IS the subscription. Answering ok without one tells somebody they
    // are on a list they are not on, and they will not sign up twice.
    expect(ROUTE).toMatch(/if \(!stored\)/);
    expect(ROUTE).toMatch(/status: 500/);
  });

  it('🔴 checks the upsert error rather than only catching a throw', () => {
    // supabase-js returns `{ error }`; it does not throw. A bare try/catch
    // around it catches nothing and reports nothing — the original bug.
    expect(ROUTE).toMatch(/const \{ error \} = await sb/);
    expect(ROUTE).toMatch(/reportError\('subscribe\.insert'/);
  });

  it('🔴 sends the welcome email, and AWAITS it', () => {
    // A floating promise in a serverless function can be killed when the
    // response returns — the trap the shipped email was fixed for. Anchored on
    // the assignment, not just the call text: `const ok = false && await
    // sendEmail(...)` keeps the call and breaks the check.
    // Rewritten 2026-11-28: the subject is now a variable (Black Friday week).
    expect(ROUTE).toMatch(/const ok = await sendEmail\(email, subject, emailWrapper\(body\)/);
    expect(ROUTE).toMatch(/let subject: string = SUBSCRIBE_SUBJECT;/);
  });

  it('🔴 checks sendEmail\'s RETURN, which is false rather than a throw', () => {
    expect(ROUTE).toMatch(/if \(!ok\) void reportError\('subscribe\.welcome'/);
  });

  it('a failed email does not fail the signup', () => {
    // They are subscribed. Failing here would tell them to try again and
    // produce a second identical upsert.
    const sendAt = ROUTE.indexOf('sendEmail(email');
    const okAt = ROUTE.lastIndexOf('ok: true');
    expect(sendAt).toBeGreaterThan(-1);
    expect(okAt).toBeGreaterThan(sendAt);
  });

  it('wraps the body, which is where the CASL mailing address comes from', () => {
    // subscribeWelcomeHtml renders no address of its own — emailWrapper's
    // footer does, from BUSINESS_ADDRESS. Sent unwrapped, the message would
    // have an opt-out and no address.
    // The body is built in a variable (Black Friday block, bfWelcome.ts), then wrapped.
    expect(ROUTE).toMatch(/let body = subscribeWelcomeHtml\(unsub\);/);
    expect(ROUTE).toMatch(/emailWrapper\(body\)/);
  });

  it('signs the unsubscribe link rather than passing a bare address', () => {
    // Unsigned, knowing somebody's email would be enough to remove them from
    // the list with a plain GET.
    expect(ROUTE).toMatch(/signUnsubscribeToken\(email\)/);
  });
});
