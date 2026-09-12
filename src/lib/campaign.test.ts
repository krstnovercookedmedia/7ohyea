import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  campaignHtml, campaignPerSlice, testRecipient, testSubject, pickTestRecipients, normalizeTestEmail,
  CAMPAIGN_BUDGET_MS, CAMPAIGN_MAX_ATTEMPTS, CAMPAIGN_SEND_GAP_MS, MAX_RECIPIENTS,
} from './campaign';
import { AUDIT_CAMPAIGN_TEST, AUDIT_SCOPE_PREFIX } from './auditScope';

const ROUTE = readFileSync(
  join(__dirname, '..', 'app', 'api', 'admin', 'campaigns', 'route.ts'), 'utf8');
/** Comments first: prose describing the old bug must not read as the bug. */
const routeCode = ROUTE.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');

describe('campaign email body', () => {
  it('always carries an unsubscribe link', () => {
    // A commercial bulk email without a working unsubscribe link is unlawful in
    // Canada, and it is exactly the kind of thing that vanishes in a refactor
    // without anything else failing.
    const html = campaignHtml('<p>Hi</p>', null, 'https://7ohyea.ca/api/unsubscribe?e=a%40b.c&t=sig');
    expect(html).toContain('https://7ohyea.ca/api/unsubscribe?e=a%40b.c&t=sig');
    expect(html).toMatch(/unsubscribe/i);
  });

  it('keeps the admin body verbatim', () => {
    expect(campaignHtml('<h1>New batch</h1><p>Restocked.</p>', null, 'u'))
      .toContain('<h1>New batch</h1><p>Restocked.</p>');
  });

  it('shows a discount code, uppercased, only when there is one', () => {
    expect(campaignHtml('x', 'summer15', 'u')).toContain('SUMMER15');
    expect(campaignHtml('x', null, 'u')).not.toContain('Use code');
    // Whitespace-only is not a code. Rendering an empty dashed box reads as a
    // broken email rather than as "no offer".
    expect(campaignHtml('x', '   ', 'u')).not.toContain('Use code');
  });
});

describe('campaign pacing', () => {
  it('leaves headroom under the platform time limit', () => {
    // maxDuration is 60s. The budget has to stop short of it, because the
    // progress counts are read and written AFTER the send loop — a request killed
    // there leaves the campaign summary disagreeing with its recipient rows.
    expect(CAMPAIGN_BUDGET_MS).toBeLessThan(60_000);
    expect(60_000 - CAMPAIGN_BUDGET_MS).toBeGreaterThanOrEqual(10_000);
  });

  it('paces below the provider rate limit', () => {
    // Resend's default is 2 requests/second. Exceeding it returns a rejection
    // indistinguishable from a bad address, which would make 'failed' rows lie.
    expect(CAMPAIGN_SEND_GAP_MS).toBeGreaterThanOrEqual(500);
  });

  it('retries a recipient rather than writing them off on one refusal', () => {
    expect(CAMPAIGN_MAX_ATTEMPTS).toBeGreaterThan(1);
  });

  it('needs more than one slice for a full-size list', () => {
    // The property that matters: a real list CANNOT finish in one request, so
    // any code path that assumes it can is wrong. This is what the old one-shot
    // loop got wrong, silently.
    expect(campaignPerSlice()).toBeLessThan(MAX_RECIPIENTS);
  });
});

describe('campaign route resumability', () => {
  it('declares a maxDuration', () => {
    // Without this the platform default (10s) kills the request after a few
    // dozen emails.
    expect(routeCode).toMatch(/export const maxDuration\s*=\s*\d+/);
  });

  it('creates the campaign row before sending, not after', () => {
    // The original inserted the history row after the send loop, so a killed
    // request left NO record that part of the list had already been emailed —
    // which made a retry unsafe at exactly the moment one was needed.
    //
    // ⚠️ Anchored on `sendEmail(row.email`, the send to a CUSTOMER, not on the
    // first `sendEmail(` in the file. The test-send branch added one earlier and
    // this assertion failed against it — correctly reporting that some mail now
    // leaves before the insert, and wrongly calling it a defect: a test send
    // writes no campaign row and reaches nobody but the admin, so the property
    // this guards does not apply to it. Narrowed to the path it is about rather
    // than relaxed, so a real send moving back above the insert still fails.
    const insert = routeCode.indexOf("from('campaigns').insert");
    const send = routeCode.indexOf('await sendEmail(row.email');
    expect(insert, 'no campaigns insert found').toBeGreaterThan(-1);
    expect(send, 'no customer sendEmail found').toBeGreaterThan(-1);
    expect(insert).toBeLessThan(send);
  });

  it('records every recipient individually', () => {
    expect(routeCode).toContain('campaign_recipients');
  });

  it('only ever sends to rows still marked pending', () => {
    // The guarantee that makes resuming safe: a row already 'sent' is not
    // selectable, so a second run cannot email the same person twice.
    expect(routeCode).toMatch(/campaign_recipients'\)[\s\S]{0,200}eq\('status',\s*'pending'\)/);
  });

  it('refuses to start a second campaign while one is in flight', () => {
    // Otherwise an impatient second click during the first slice queues the whole
    // list again and everybody gets it twice.
    expect(routeCode).toMatch(/eq\('status',\s*'sending'\)/);
    expect(routeCode).toContain('409');
  });

  it('does not treat sendEmail as throwing', () => {
    // sendEmail RETURNS false on failure. The old route did
    // `try { await sendEmail(...); sent++ } catch {}` — the catch never fired and
    // the success counter incremented on rejected addresses, so a campaign the
    // provider refused outright was recorded as fully delivered.
    expect(routeCode).not.toMatch(/try\s*\{\s*await sendEmail/);
    expect(routeCode).toMatch(/const ok = await sendEmail\(/);
  });

  it('derives the counts from the rows instead of a running tally', () => {
    // A counter incremented in the loop is lost when the request is killed. The
    // counts are re-read from the recipient rows so the summary cannot disagree
    // with what actually happened.
    expect(routeCode).toMatch(/count:\s*'exact'/);
  });

  it('reports how many are left so the caller knows to continue', () => {
    expect(routeCode).toMatch(/remaining/);
    expect(routeCode).toMatch(/done/);
  });
});

describe('campaign migration', () => {
  const sql = readFileSync(
    join(__dirname, '..', '..', 'supabase', 'migrations', '2026_08_campaign_recipients.sql'), 'utf8');

  it('makes a duplicate send impossible at the database level', () => {
    // Belt and braces under the 'pending' filter: even a buggy resume cannot
    // insert a second row for the same address on the same campaign.
    expect(sql).toMatch(/create unique index[\s\S]*campaign_recipients[\s\S]*campaign_id/i);
  });

  it('indexes the drain query', () => {
    expect(sql).toMatch(/create index[\s\S]*campaign_recipients[\s\S]*status/i);
  });

  it('allows the sending and partial states the route writes', () => {
    // The route sets status='sending' while a campaign is in flight and
    // 'partial' when it finishes with failures. A check constraint that rejects
    // either would fail the update *after* the emails had gone out.
    const check = sql.slice(sql.indexOf('campaigns_status_check'));
    for (const state of ['sending', 'sent', 'partial', 'failed']) {
      expect(check, `status '${state}' not allowed`).toContain(`'${state}'`);
    }
  });

  it('enables RLS on the new table', () => {
    // Server-only table: RLS on with no policy denies anon and authenticated,
    // and the service role bypasses it.
    expect(sql).toMatch(/alter table public\.campaign_recipients enable row level security/);
  });

  it('is safe to run twice', () => {
    // Every migration here is pasted by hand into the SQL editor, sometimes more
    // than once when a session is interrupted.
    expect(sql).toContain('create table if not exists');
    expect(sql).toContain('add column if not exists');
    expect(sql).toMatch(/create unique index if not exists/);
  });
});

describe('test send', () => {
  /**
   * The test-send branch alone.
   *
   * ⚠️ Both boundaries must be CODE. `routeCode` has its comments stripped, so
   * slicing on a phrase from a comment silently yields indexOf === -1 and a
   * slice covering the WHOLE file — which made two of the assertions below pass
   * against the wrong text until this was fixed.
   */
  const testBranch = () => {
    const from = routeCode.indexOf('if (test)');
    const to = routeCode.indexOf('if (campaignId)');
    expect(from, 'test branch not found').toBeGreaterThan(-1);
    expect(to, 'resume branch not found').toBeGreaterThan(from);
    return routeCode.slice(from, to);
  };

  it('prefers the signed-in staff address, alone', () => {
    // Their own preview of a campaign they wrote — not a copy to every admin.
    expect(testRecipient('kyle@example.com', 'owner@example.com')).toEqual(['kyle@example.com']);
  });

  it('falls back to ADMIN_EMAIL for the owner and developer sessions', () => {
    // 🔴 Both carry a literal word as their "email" — there is no account row
    // behind either — so neither is an address. The owner is exactly who will
    // use this button, so getting this wrong makes the feature useless for its
    // main user while looking implemented.
    expect(testRecipient('owner', 'shop@example.com')).toEqual(['shop@example.com']);
    expect(testRecipient('developer', 'shop@example.com')).toEqual(['shop@example.com']);
  });

  it('🔴 sends to EVERY admin when ADMIN_EMAIL holds a list', () => {
    // The owner and the agency both asked to receive the store's admin mail, so
    // ADMIN_EMAIL takes a comma-separated list. This send is the one that proves
    // email works at all, so everyone who would have to fix it should see it
    // land — and a test that reached only the first address would look identical
    // to a working setup from that person's inbox.
    expect(testRecipient('owner', 'shop@example.com, dev@example.com'))
      .toEqual(['shop@example.com', 'dev@example.com']);
    // Semicolons and stray whitespace are what people actually type.
    expect(testRecipient('owner', ' shop@example.com ; dev@example.com '))
      .toEqual(['shop@example.com', 'dev@example.com']);
    // ⚠️ A trailing comma must not become an empty recipient: Resend rejects the
    // whole send on one blank address, so a single stray character would stop
    // ALL admin mail rather than just the extra entry.
    expect(testRecipient('owner', 'shop@example.com,')).toEqual(['shop@example.com']);
  });

  it('returns nothing rather than an unusable address', () => {
    // Sending to 'owner' would be reported by the provider as a failure that
    // reads exactly like "email is broken", sending the owner off to debug DNS.
    expect(testRecipient('owner', '')).toEqual([]);
    expect(testRecipient('owner', undefined)).toEqual([]);
    expect(testRecipient(null, null)).toEqual([]);
    expect(testRecipient('  ', ' not-an-address ')).toEqual([]);
  });

  it('marks the subject so a test cannot be mistaken for the real send', () => {
    expect(testSubject('New batch just dropped')).toBe('[TEST] New batch just dropped');
  });

  it('🔴 never takes the destination from the request body', () => {
    // THE security property. A campaign body is arbitrary HTML sent from the
    // store's own DKIM-signed domain, so a body-supplied recipient would turn
    // the campaigns permission into a spam relay — and burn the sending domain
    // every other customer email depends on.
    const branch = testBranch();
    expect(branch).toContain('sendEmail(');
    expect(branch).toContain('testRecipient(getSession(');
    // Destructuring the body must not pull out anything that could name a
    // recipient in the first place.
    const destructure = routeCode.slice(routeCode.indexOf('await req.json()') - 200, routeCode.indexOf('await req.json()'));
    expect(destructure).not.toMatch(/\bto\b|\bemail\b|recipient/);
  });

  it('🔴 the picker selects a POSITION, never supplies an address', () => {
    // The panel can now aim the test at one of several configured admins. That
    // is safe only because what crosses the wire is an index into a list the
    // SERVER resolved — the set of reachable addresses is fixed by ADMIN_EMAIL
    // and the session, and no request can widen it.
    //
    // The moment this becomes an address from the body it is a spam relay: a
    // campaign body is arbitrary HTML sent from the store's own DKIM-signed
    // domain. Note /api/admin/email-templates DOES take a `to` from the body —
    // it sends a fixed template, not arbitrary HTML — so it is not the
    // precedent to copy here.
    const branch = testBranch();
    expect(branch).toContain('pickTestRecipients(');
    expect(branch).toContain('testIndex');
    // …and the index must never be used AS an address.
    expect(branch).not.toMatch(/sendEmail\(\s*testIndex/);

    // 🔴 The body value is handed over UNTOUCHED. Mutation testing earned this:
    // pickTestRecipients rejecting a string means nothing if the route coerces
    // one to a number on the way in — `typeof testIndex === 'string' ? 0 :
    // testIndex` passed every other assertion here while quietly restoring the
    // behaviour the pure function refuses. Validation belongs in one place, and
    // a caller that "helps" is a caller that bypasses it.
    expect(branch).toMatch(/pickTestRecipients\([\s\S]{0,200}?\n\s*testIndex,\n/);
    for (const coercion of [/Number\(testIndex/, /String\(testIndex/, /typeof testIndex/, /testIndex\s*[?|]/, /\+testIndex/]) {
      expect(branch, `testIndex is coerced before validation: ${coercion}`).not.toMatch(coercion);
    }
  });

  it('pickTestRecipients can only ever narrow the list', () => {
    const list = ['a@example.com', 'b@example.com', 'c@example.com'];
    expect(pickTestRecipients(list, 0)).toEqual(['a@example.com']);
    expect(pickTestRecipients(list, 2)).toEqual(['c@example.com']);
    // 🔴 Anything that is not a valid position falls back to the FULL list, not
    // to an empty one. "Everyone configured" is merely noisy; `[]` would report
    // a test as sent that reached nobody — the one failure this whole feature
    // exists to make impossible.
    expect(pickTestRecipients(list, undefined)).toEqual(list);
    expect(pickTestRecipients(list, null)).toEqual(list);
    expect(pickTestRecipients(list, -1)).toEqual(list);
    expect(pickTestRecipients(list, 3)).toEqual(list);
    expect(pickTestRecipients(list, 1.5)).toEqual(list);
    expect(pickTestRecipients(list, NaN)).toEqual(list);
    // A string index is the shape a hand-rolled request would carry, and must
    // not be coerced — accepting '0' opens the door to accepting other strings.
    expect(pickTestRecipients(list, '0')).toEqual(list);
    // It cannot invent a recipient out of nothing.
    expect(pickTestRecipients([], 0)).toEqual([]);
    for (const bad of ['x@evil.example', { to: 'x@evil.example' }, ['x@evil.example']]) {
      expect(pickTestRecipients(list, bad)).toEqual(list);
    }
  });

  it('🔑 a TYPED address is allowed, and is rate limited rather than refused', () => {
    // This reverses an earlier decision deliberately. The original rule —
    // destination server-resolved only — was defended on the grounds that a
    // body-supplied recipient turns the `campaigns` permission into a spam
    // relay. The weighting was wrong: whoever holds that permission can already
    // send the same arbitrary HTML to the ENTIRE subscriber list, which is
    // thousands of people rather than one. What a typed address really adds is
    // arbitrary recipients, and that is a volume problem, so the guard is a
    // throughput cap.
    //
    // ⚠️ The cap is the whole justification. If it is ever removed, the original
    // objection becomes correct again and this feature should go back to
    // server-resolved only.
    const branch = testBranch();
    expect(branch).toContain('normalizeTestEmail(testEmail)');
    expect(branch).toContain('checkRateLimit(');
    expect(branch).toContain('TEST_SEND_MAX_PER_HOUR');
    expect(branch).toContain('429');
    // 🔑 The guard must READ the result, not merely contain the status code.
    // Mutation testing earned this: `if (false)` left both `checkRateLimit(`
    // and `429` in the file while the cap never fired — and the cap is the
    // entire justification for accepting a typed address at all.
    expect(branch).toMatch(/if \(limit\.blocked\)/);
    // Keyed on the admin identity: an IP is shared in an office and trivially
    // changed, so it caps the wrong thing.
    expect(branch).toMatch(/campaign-test:\$\{who\}/);
    // And every one is recorded — the audit trail is what makes the relaxation
    // accountable, and it is the only place that record exists.
    // Invoked, not merely mentioned — `void 0 && reportError(...)` kept the
    // string and dropped the record.
    //
    // The scope comes from the shared constant, not a literal: the developer
    // panel keys its failures/audit split on the `audit.` prefix, so a spelling
    // that drifts here would file a successful send among the failures again —
    // silently, since nothing else compares the two files.
    expect(branch).toMatch(/void reportError\(AUDIT_CAMPAIGN_TEST,/);
    expect(AUDIT_CAMPAIGN_TEST.startsWith(AUDIT_SCOPE_PREFIX)).toBe(true);
  });

  it('🔴 only the TYPED path is limited — the picker needs no cap', () => {
    // The picker can reach no address the server did not already configure, so
    // rate limiting it would only get in the way of the one action that has to
    // work while everything else is refusing. The limit must sit inside the
    // `typed` branch, not around the whole test send.
    const branch = testBranch();
    const guard = branch.indexOf('if (typed) {');
    const limit = branch.indexOf('checkRateLimit(');
    expect(guard).toBeGreaterThan(-1);
    expect(limit).toBeGreaterThan(guard);
  });

  it('normalizeTestEmail accepts one real address and nothing else', () => {
    expect(normalizeTestEmail('Someone@Example.com')).toBe('someone@example.com');
    expect(normalizeTestEmail('  a@b.co.uk  ')).toBe('a@b.co.uk');
    // 🔴 A LIST is refused. Allowing commas would let one request fan out to
    // many recipients, walking straight around the per-hour cap that is the
    // entire justification for accepting a typed address at all.
    expect(normalizeTestEmail('a@b.com, c@d.com')).toBeNull();
    expect(normalizeTestEmail('a@b.com;c@d.com')).toBeNull();
    // A display name carries a second address in the angle brackets.
    expect(normalizeTestEmail('Name <a@b.com>')).toBeNull();
    // Header injection.
    expect(normalizeTestEmail('a@b.com\nbcc: c@d.com')).toBeNull();
    for (const bad of ['', '   ', 'not-an-email', 'a@b', 'a@@b.com', '@b.com', 'a@.com', null, undefined, 42, {}]) {
      expect(normalizeTestEmail(bad), String(bad)).toBeNull();
    }
    expect(normalizeTestEmail('a'.repeat(250) + '@b.com')).toBeNull();
  });

  it('creates no campaign and queues no recipients', () => {
    // A test must not appear in the history as mail that went to customers, and
    // must not be resumable. Returning before the insert is what guarantees it.
    const branch = testBranch();
    expect(branch).not.toContain("from('campaigns')");
    expect(branch).not.toContain('campaign_recipients');
  });

  it('runs BEFORE the gates a real campaign has to pass', () => {
    // The whole point: a test is how the owner discovers that the mailing
    // address is unset, the migration was never applied, or email is not
    // sending. Behind those gates it could not report any of them.
    // Scoped to POST: businessAddress() is also read by GET for the readiness
    // banner, and that occurrence sits earlier in the file than this branch.
    const post = routeCode.slice(routeCode.indexOf('export async function POST'));
    const test = post.indexOf('if (test)');
    expect(test, 'test branch not found').toBeGreaterThan(-1);
    expect(test).toBeLessThan(post.indexOf('businessAddress()'));
    expect(test).toBeLessThan(post.indexOf("eq('status', 'sending')"));
    expect(test).toBeLessThan(post.indexOf("from('campaigns').insert"));
  });

  it('does not report a refused test as sent', () => {
    // Same rule as the campaign loop, and it matters more here: told the test
    // worked, the owner would conclude sending works and blast the real list
    // into the same void.
    const branch = testBranch();
    expect(branch).toMatch(/if\s*\(!ok\)/);
  });

  it('still renders the CASL footer, so a test previews what customers get', () => {
    const branch = testBranch();
    expect(branch).toContain('emailWrapper(campaignHtml(');
    expect(branch).toContain('signUnsubscribeToken(');
  });
});
