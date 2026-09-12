// ADMIN_EMAIL holds a LIST, and every way that can go wrong is silent.
//
// The owner and the agency both want the store's admin mail — order alerts,
// form inquiries, carrier "returned parcel" alerts, error alerts. One variable
// holding several addresses is the shape somebody will actually maintain; a
// second variable per notification class is a routing table nobody updates.
//
// 🔴 Every failure here is invisible from the sending side. `sendEmail` returns
// false rather than throwing and every caller treats email as best-effort, so a
// notification that reaches one admin instead of two, or none instead of one,
// looks exactly like a working store from the inbox that did receive it. That
// is why these are pinned rather than left to review.
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { splitAddresses, adminEmails, adminEmail } from './email';

const ORIGINAL = process.env.ADMIN_EMAIL;
beforeEach(() => { delete process.env.ADMIN_EMAIL; });
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = ORIGINAL;
});

const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
/** Comments stripped — the notes beside each fix quote the shapes searched for. */
const strip = (s: string) => s.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

describe('splitAddresses', () => {
  it('handles what a person actually types', () => {
    expect(splitAddresses('a@b.com')).toEqual(['a@b.com']);
    expect(splitAddresses('a@b.com,c@d.com')).toEqual(['a@b.com', 'c@d.com']);
    expect(splitAddresses(' a@b.com , c@d.com ')).toEqual(['a@b.com', 'c@d.com']);
    expect(splitAddresses('a@b.com; c@d.com')).toEqual(['a@b.com', 'c@d.com']);
  });

  it('🔴 drops blanks rather than passing them through', () => {
    // Resend rejects the ENTIRE send if any recipient is an empty string, so a
    // trailing comma — the obvious typo when adding a second address — would
    // stop every admin email rather than just the extra entry. And it would do
    // it silently: sendEmail returns false, the caller ignores it.
    expect(splitAddresses('a@b.com,')).toEqual(['a@b.com']);
    expect(splitAddresses(',,a@b.com,,')).toEqual(['a@b.com']);
    expect(splitAddresses('  ')).toEqual([]);
    expect(splitAddresses('')).toEqual([]);
    expect(splitAddresses(null)).toEqual([]);
    expect(splitAddresses(undefined)).toEqual([]);
  });
});

describe('adminEmails', () => {
  it('returns every configured address', () => {
    process.env.ADMIN_EMAIL = 'shop@example.com, dev@example.com';
    expect(adminEmails()).toEqual(['shop@example.com', 'dev@example.com']);
  });

  it('returns an empty array when unset, never a string', () => {
    expect(adminEmails()).toEqual([]);
  });
});

describe('adminEmail (singular) is for IDENTITY, not for notifying', () => {
  it('returns only the first address', () => {
    // It survives for the admin password reset, where the link must go to
    // whoever asked. Anything that NOTIFIES must use adminEmails(), or the
    // second admin silently never hears about it.
    process.env.ADMIN_EMAIL = 'shop@example.com, dev@example.com';
    expect(adminEmail()).toBe('shop@example.com');
    delete process.env.ADMIN_EMAIL;
    expect(adminEmail()).toBeNull();
  });
});

describe('every notifier sends to ALL admins', () => {
  const CASES: [string, string][] = [
    ['../app/api/contact/route.ts', 'contact / wholesale / partner forms'],
    ['../app/api/orders/route.ts', 'new order alert'],
    ['./subscriberDigest.ts', 'subscriber digest'],
  ];

  for (const [path, what] of CASES) {
    it(`${what} uses adminEmails()`, () => {
      const code = strip(src(path));
      expect(code, `${path} still calls the singular adminEmail()`)
        .not.toMatch(/\badminEmail\(\)/);
      expect(code).toMatch(/\badminEmails\(\)/);
    });
  }

  it('🔴 guards on .length, never on truthiness', () => {
    // `adminEmails()` returns an array and `[]` IS TRUTHY, so every `if (to)`
    // that used to mean "an address is configured" silently became "always".
    // The send then goes out with an empty recipient list, Resend rejects it,
    // and the route reports the notification as sent. This bit all three call
    // sites at once when the return type changed.
    for (const [path] of CASES) {
      const code = strip(src(path));
      expect(code, `${path}: truthiness check on an array`)
        .not.toMatch(/\b(if|const \w+ =)\s*\(?\s*(adminTo|to)\s*\)?\s*(\?|\))/);
    }
  });

  it('🔴 error + carrier alerts reach every admin', () => {
    // reportError's alert path carries BOTH the error log and the carrier
    // "returned / delivery problem" alert — the two the owner and the agency
    // each asked to see. A returned parcel needs a refund or a re-ship from the
    // store; a failing scope usually needs the developer.
    const code = strip(src('./report.ts'));
    expect(code).toMatch(/splitAddresses\(process\.env\.ADMIN_EMAIL\)/);
    expect(code).toMatch(/if \(!to\.length\) return;/);
  });

  it('⚠️ report.ts reads the env directly, and must keep doing so', () => {
    // Not adminEmails(): that helper reports its own absence, and reporting
    // from inside the reporter is the loop this file's lazy import exists to
    // avoid.
    expect(strip(src('./report.ts'))).not.toMatch(/\badminEmails\(\)/);
  });
});

describe('sendEmail', () => {
  const code = strip(src('./email.ts'));

  it('🔴 passes an ARRAY to the provider, never a joined string', () => {
    // Resend does NOT split a string on commas — two addresses joined by one are
    // read as a single malformed recipient and the whole send is rejected.
    expect(code).toMatch(/to: recipients,/);
    expect(code).not.toMatch(/to: recipients\.join/);
  });

  it('refuses an empty recipient list instead of calling the provider', () => {
    expect(code).toMatch(/if \(!recipients\.length\)/);
  });

  it('🔴 Reply-To is ONE address even when ADMIN_EMAIL is a list', () => {
    // A comma-separated Reply-To is legal but renders badly in most clients, and
    // a customer replying to their order confirmation should reach one inbox
    // rather than fanning out to the whole admin team.
    expect(code).toMatch(/splitAddresses\(process\.env\.ADMIN_EMAIL\)\[0\]/);
  });
});

describe('admin password reset', () => {
  const code = strip(src('../app/api/admin/forgot-password/route.ts'));

  it('accepts ANY configured admin address', () => {
    // Both the owner and the agency need a way back into /admin without going
    // through each other.
    expect(code).toMatch(/splitAddresses\(process\.env\.ADMIN_EMAIL\)/);
    expect(code).toMatch(/admins\.find\(/);
  });

  it('🔴 mails the link ONLY to the address that asked', () => {
    // Sending a working sign-in link to admins who did not request it is both
    // noise and a small escalation. `to:` must be the single matched address,
    // not the whole list.
    expect(code).toMatch(/to: adminEmail,/);
    expect(code).not.toMatch(/to: admins,/);
  });

  it('signs the token against the CONFIGURED spelling, not the typed casing', () => {
    expect(code).toMatch(/createResetToken\(adminEmail\)/);
  });
});

describe('the contact form acknowledges the customer', () => {
  const code = strip(src('../app/api/contact/route.ts'));

  it('sends a copy to the sender', () => {
    expect(code).toMatch(/if \(body\.email\)/);
    expect(code).toMatch(/We got your message/);
  });

  it('🔴 sends it LAST, after the request is already recorded', () => {
    // The acknowledgement must not be able to fail the submission. An
    // undeliverable address is the normal case here — people mistype their own
    // email — and telling them their enquiry did not send, when it did, makes
    // them send it again.
    const ack = code.indexOf('We got your message');
    const decided = code.indexOf('if (!stored && !emailed)');
    expect(decided).toBeGreaterThan(-1);
    expect(ack).toBeGreaterThan(decided);
  });

  it('🔴 escapes the quoted-back message', () => {
    // Attacker-controlled text going into an HTML email. That it is mailed back
    // to its own author is not a reason to trust it: the destination address is
    // also their choice.
    expect(code).toMatch(/const message = escapeHtml\(/);
    expect(code).not.toMatch(/\$\{body\.message\}/);
    expect(code).not.toMatch(/\$\{body\.subject\}/);
  });
});
