import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  notDelivered, isResumable, recipientLines, failureReasons, asRecipientStatus,
  RECIPIENT_STATUSES, type RecipientRow,
} from './campaignDelivery';
import { describeSendTime, estimateSendMinutes } from './campaign';

/**
 * Who received a campaign and who did not.
 *
 * Owner, 2026-09-26: *"Not sure how to see who received and who didn't"*. The
 * rows have existed since the recipient migration; nothing ever read them.
 */

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const noComments = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const rows = (...r: Partial<RecipientRow>[]): RecipientRow[] =>
  r.map((x, i) => ({ email: `p${i}@example.com`, status: 'failed', ...x }));

describe('counting', () => {
  it('🔴 failed and pending are both "did not receive it"', () => {
    expect(notDelivered({ sent: 900, failed: 7, pending: 293, total: 1200 })).toBe(300);
  });

  it('🔴 but resumable is keyed on PENDING alone', () => {
    // They need opposite actions: Resume finishes the pending and does not
    // retry the failed. One merged number would make a resumable campaign look
    // broken, and the obvious fix for a broken campaign — send it again —
    // double-emails everyone who already got it.
    expect(isResumable({ sent: 900, failed: 300, pending: 0, total: 1200 })).toBe(false);
    expect(isResumable({ sent: 900, failed: 0, pending: 300, total: 1200 })).toBe(true);
  });

  it('a complete send has nothing outstanding', () => {
    const c = { sent: 1200, failed: 0, pending: 0, total: 1200 };
    expect(notDelivered(c)).toBe(0);
    expect(isResumable(c)).toBe(false);
  });
});

describe('the list you can act on', () => {
  it('🔴 carries the REASON beside the address', () => {
    // "37 failed" sends you to the provider's dashboard; "37 failed — domain
    // not verified" answers it here, and that reason means all 37 should be
    // re-sent once it is fixed rather than written off as bad addresses.
    expect(recipientLines(rows({ email: 'a@example.com', error: 'domain not verified' })))
      .toEqual(['a@example.com — domain not verified']);
  });

  it('is a bare address when there is no reason', () => {
    expect(recipientLines(rows({ email: 'a@example.com', status: 'pending' })))
      .toEqual(['a@example.com']);
  });

  it('collapses whitespace, so one address stays one line', () => {
    // A provider message with a newline in it would otherwise split the row
    // and make the paste-back list unusable.
    expect(recipientLines(rows({ email: 'a@example.com', error: 'rate\n  limited' })))
      .toEqual(['a@example.com — rate limited']);
  });
});

describe('why they failed', () => {
  it('🔴 groups one shared cause, commonest first', () => {
    const got = failureReasons(rows(
      { error: 'rate limited' }, { error: 'rate limited' },
      { error: 'bad address' }, { error: 'rate limited' },
    ));
    expect(got).toEqual([
      { reason: 'rate limited', count: 3 },
      { reason: 'bad address', count: 1 },
    ]);
  });

  it('⚠️ counts only FAILED rows, never pending ones', () => {
    // A pending row has no reason because it was never attempted. Counting it
    // under "why they failed" would invent a cause for a send that has simply
    // not happened yet.
    expect(failureReasons(rows({ status: 'pending' }, { status: 'pending' }))).toEqual([]);
  });

  it('names a failure with no reason rather than dropping it', () => {
    const got = failureReasons(rows({ status: 'failed', error: null }));
    expect(got).toEqual([{ reason: 'No reason recorded', count: 1 }]);
  });
});

describe('asRecipientStatus', () => {
  it('accepts the three real statuses and nothing else', () => {
    for (const s of RECIPIENT_STATUSES) expect(asRecipientStatus(s)).toBe(s);
    for (const s of ['SENT', 'done', '', null, undefined, 1]) expect(asRecipientStatus(s)).toBeNull();
  });
});

describe('how long a send takes', () => {
  it('🔴 is DERIVED from the pacing, never a typed-in number', () => {
    // CAMPAIGN_SEND_GAP_MS is env-configurable, so a literal goes stale the
    // moment it is tuned for a provider plan with a higher rate limit.
    const src = noComments(read('./campaign.ts'));
    const at = src.indexOf('export function estimateSendMinutes');
    expect(src.slice(at, at + 260)).toMatch(/CAMPAIGN_SEND_GAP_MS/);
  });

  it('scales with the list', () => {
    // At the default 550ms gap: 1,500 is ~14 min, 10,000 is ~92 min.
    expect(estimateSendMinutes(1500)).toBeGreaterThan(10);
    expect(estimateSendMinutes(10000)).toBeGreaterThan(estimateSendMinutes(1500));
    expect(estimateSendMinutes(0)).toBe(0);
  });

  it('reads as hours once it is long enough to matter', () => {
    expect(describeSendTime(1)).toBe('under a minute');
    expect(describeSendTime(10000)).toMatch(/hour/);
  });

  it('🔴 the send confirm states the time AND that the tab must stay open', () => {
    // Nothing else on the screen hints the wait exists, so someone expecting
    // it to finish in a moment closes the tab and the campaign stops half
    // sent — recoverable only if they know to come back.
    const panel = noComments(read('../app/admin/page.tsx'));
    const at = panel.indexOf('Send this email to');
    expect(at).toBeGreaterThan(-1);
    const confirmText = panel.slice(at - 200, at + 500);
    expect(confirmText).toMatch(/describeSendTime/);
    expect(confirmText).toMatch(/tab open/i);
    expect(confirmText).toMatch(/Resume/);
  });
});

describe('the route', () => {
  const route = noComments(read('../app/api/admin/campaigns/route.ts'));

  it('🔴 counts come from the DATABASE, per status', () => {
    // Counting a fetched array is the 1000-row bug again: a campaign can have
    // more rows than one select returns, and a count off a truncated list is
    // a wrong number that looks right.
    const at = route.indexOf('function deliveryReport');
    const body = route.slice(at, route.indexOf('export async function GET'));
    expect(body).toMatch(/count:\s*'exact',\s*head:\s*true/);
    expect(body).toMatch(/RECIPIENT_STATUSES\.map/);
  });

  it('🔴 the recipient list is PAGED', () => {
    const at = route.indexOf('function deliveryReport');
    const body = route.slice(at, route.indexOf('export async function GET'));
    expect(body).toMatch(/fetchAllRows/);
    expect(body).toMatch(/range\(from,\s*to\)/);
  });

  it('⚠️ lists only what needs action, not every delivered address', () => {
    // `sent` on a 10,000-address campaign is 10,000 rows nobody reads, and
    // shipping them to the browser makes the screen the slow part.
    const at = route.indexOf('function deliveryReport');
    const body = route.slice(at, route.indexOf('export async function GET'));
    expect(body).toMatch(/neq\('status',\s*'sent'\)/);
  });

  it('🔴 a failed read is an error, never an empty list', () => {
    // "Nobody failed" is the worst possible answer about a campaign whose
    // recipients could not be read. Same empty-vs-broken rule as dbFallback.
    const at = route.indexOf('function deliveryReport');
    const body = route.slice(at, route.indexOf('export async function GET'));
    expect(body).toMatch(/heads\.some\(h => h\.error\)/);
    expect(body).toMatch(/status:\s*500/);
  });

  it('is gated on the campaigns permission like the rest of the route', () => {
    const at = route.indexOf('export async function GET');
    const head = route.slice(at, at + 400);
    expect(head).toMatch(/requirePerm\(req,\s*'campaigns'\)/);
    // And the branch must sit AFTER that guard, or the report is public.
    expect(head.indexOf('requirePerm')).toBeLessThan(head.indexOf('recipients'));
  });
});

describe('the panel', () => {
  const panel = noComments(read('../app/admin/page.tsx'));

  it('🔴 shows failed and pending SEPARATELY', () => {
    const at = panel.indexOf('function DeliveryPanel');
    const body = panel.slice(at, at + 4000);
    expect(body).toMatch(/never attempted/);
    expect(body).toMatch(/c\.failed/);
    expect(body).toMatch(/c\.pending/);
  });

  it('🔴 says what Resume will do, beside the number it acts on', () => {
    const at = panel.indexOf('function DeliveryPanel');
    const body = panel.slice(at, at + 4000);
    expect(body).toMatch(/nobody is emailed twice|no one is emailed twice/i);
  });

  it('⚠️ only claims "Copied" after the write resolved', () => {
    // The clipboard call fails in an insecure context and in some webviews,
    // and claiming success means the owner pastes whatever was there before
    // and does not check.
    const at = panel.indexOf('function DeliveryPanel');
    const body = panel.slice(at, at + 4000);
    expect(body).toMatch(/await navigator\.clipboard\.writeText/);
    expect(body).toMatch(/catch/);
  });

  it('🔴 reports a refused read instead of rendering zeros', () => {
    // `aFetch` does not throw on a 4xx — the rule this panel keeps relearning.
    const at = panel.indexOf('const openDelivery');
    const body = panel.slice(at, at + 900);
    expect(body).toMatch(/res\.ok/);
  });
});
