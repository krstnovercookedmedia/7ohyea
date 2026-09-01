import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';

// Customer password reset is a DIFFERENT PIPELINE from every other email the
// store sends. `resetPasswordForEmail` is delivered by Supabase, not by Resend
// through sendEmail — so verifying the Resend domain fixed order confirmations
// and left this just as broken, and none of the fail-open reporting that covers
// the rest of the store can see it.
//
// The failure is silent in both directions: the form deliberately says "check
// your inbox" whether or not the account exists (otherwise it is a way to test
// which of your customers shop here), and the mail is sent elsewhere. So the
// only symptom is a customer locked out of their account who never reports it.
//
// The browser holds the one piece of evidence, and these pin that it is kept.

const strip = (s: string) => s.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
const read = (...p: string[]) => strip(readFileSync(join(__dirname, '..', ...p), 'utf8'));

describe('the reset form keeps the error Supabase hands back', () => {
  const page = read('app', 'account', 'forgot-password', 'page.tsx');

  it('does not discard the result of resetPasswordForEmail', () => {
    // It was `await supabase.auth.resetPasswordForEmail(...)` with the return
    // value dropped, so an SMTP misconfiguration produced a confident "check
    // your inbox" and no trace anywhere.
    expect(page).toMatch(/const \{ error \} = await supabase\.auth\.resetPasswordForEmail/);
  });

  it('reports the failure', () => {
    expect(page).toMatch(/kind: 'auth-reset'/);
  });

  it('still tells every visitor the same thing', () => {
    // Enumeration protection. `setSent(true)` must NOT be inside the error
    // branch or behind a success check — a form that answers differently for a
    // known address is a way to test which of your customers shop here.
    expect(page).toMatch(/\n\s*setSent\(true\);/);
    expect(page).not.toMatch(/if\s*\(!error\)[^}]*setSent\(true\)/);
    expect(page).not.toMatch(/setSent\(!error\)/);
  });

  it('does not put the customer\'s address in the report', () => {
    // The fault is about configuration, not about them; logging the address
    // would record a customer's email to describe someone else's bug.
    const report = /fetch\('\/api\/report'[\s\S]*?\}\)/.exec(page)?.[0] || '';
    expect(report).not.toMatch(/\bemail\b/);
  });

  it('cannot break the form if the report itself fails', () => {
    expect(page).toMatch(/\.catch\(\(\) =>/);
  });
});

describe('the report endpoint accepts the reset scope', () => {
  const route = read('app', 'api', 'report', 'route.ts');

  it('allows auth-reset', () => {
    // The scope is forced into the client.* namespace and gated by an
    // allow-list, so a scope missing from it is silently rewritten to 'render'
    // and the row becomes indistinguishable from a page crash.
    expect(route).toMatch(/ALLOWED_SCOPES[^)]*'auth-reset'/);
  });
});
