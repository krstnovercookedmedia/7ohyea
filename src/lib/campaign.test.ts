import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import {
  campaignHtml, campaignPerSlice,
  CAMPAIGN_BUDGET_MS, CAMPAIGN_MAX_ATTEMPTS, CAMPAIGN_SEND_GAP_MS, MAX_RECIPIENTS,
} from './campaign';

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
    const insert = routeCode.indexOf("from('campaigns').insert");
    const send = routeCode.indexOf('await sendEmail(');
    expect(insert, 'no campaigns insert found').toBeGreaterThan(-1);
    expect(send, 'no sendEmail call found').toBeGreaterThan(-1);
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
