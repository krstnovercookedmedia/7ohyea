import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import {
  notDelivered, isResumable, recipientLines, failureReasons, asRecipientStatus, neverQueued,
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

describe('never queued at all', () => {
  const subs = (...e: string[]) => e.map(email => ({ email }));

  it('🔴 finds the people a truncated send never even queued', () => {
    // The whole point: these have NO recipient row, so every count in the
    // panel is taken over the ones that do and reports "all delivered".
    expect(neverQueued(subs('a@example.com', 'b@example.com', 'c@example.com'),
      subs('a@example.com', 'b@example.com'))).toEqual(['c@example.com']);
  });

  it('is empty when everyone was queued', () => {
    expect(neverQueued(subs('a@example.com'), subs('a@example.com'))).toEqual([]);
  });

  it('🔴 compares LOWERCASED, or a delivered address reads as missed', () => {
    // Older subscriber rows predate normalisation, and the column is unique
    // and case-sensitive, so both sides have to be folded.
    expect(neverQueued(subs('Bob@Example.com'), subs('bob@example.com'))).toEqual([]);
    expect(neverQueued(subs('bob@example.com'), subs('BOB@EXAMPLE.COM'))).toEqual([]);
  });

  it('ignores blanks rather than reporting an empty address as missed', () => {
    expect(neverQueued(subs('', '   ', 'a@example.com'), subs())).toEqual(['a@example.com']);
  });

  it('de-duplicates, so one person is one line', () => {
    expect(neverQueued(subs('a@example.com', 'A@example.com'), subs())).toEqual(['a@example.com']);
  });
});

describe('the never-queued query', () => {
  const route = noComments(read('../app/api/admin/campaigns/route.ts'));
  // ⚠️ Anchored on `neverQueuedFor`, the shared helper. These three assertions
  // used to slice `deliveryReport`, i.e. they pinned WHERE the logic lived —
  // and went red against correct code the moment it was extracted so the retry
  // could use the same answer. The properties are unchanged.
  const body = route.slice(route.indexOf('async function neverQueuedFor'),
    route.indexOf('function deliveryReport'));

  it('🔴 only counts people who had ALREADY subscribed when it went out', () => {
    // Someone who joined afterwards is legitimately absent. Counting them
    // would make every old campaign accumulate fake victims as the list grows,
    // and the number would stop meaning anything.
    expect(body).toMatch(/lte\('subscribed_at',\s*sentAt\)/);
  });

  it('🔴 both sides of the diff are PAGED', () => {
    // Reading either one un-paged reintroduces the exact cap that caused the
    // problem being detected — and it would under-report the misses.
    // ⚠️ Sliced to the `Promise.all` that fetches the two sides, NOT back by a
    // character count. A 1200-char window reached into the `notSent` paged
    // read above it and counted three `range()` calls — the same
    // slice-to-the-boundary-you-mean lesson this repo keeps paying for.
    // ⚠️ Ends on the RETURN, not on `neverQueued` — inside the helper that
    // string matches the function's own name at offset 0, giving an empty
    // window that matches anything.
    const start = body.indexOf('const [queued, subs] = await Promise.all(');
    expect(start, 'the two sides are no longer fetched together').toBeGreaterThan(-1);
    const window = body.slice(start, body.indexOf('return {', start));
    expect([...window.matchAll(/fetchAllRows/g)]).toHaveLength(2);
    expect([...window.matchAll(/range\(from,\s*to\)/g)]).toHaveLength(2);
  });

  it('⚠️ reports nothing rather than something wrong when a side fails', () => {
    // A partial read would under-report the misses, and "only 3 were missed"
    // is more dangerous than "could not tell".
    // Spelled as an early return in the helper rather than a positive test;
    // the property — neither side may be partial — is unchanged.
    expect(body).toMatch(/queued\.error \|\| subs\.error/);
    expect(body).toMatch(/ok:\s*false/);
  });

  it('skips the whole diff when the campaign date is unknown', () => {
    // With no date there is no way to exclude later signups, so the answer
    // would be every subscriber who joined since.
    // ⚠️ The guard sits on the CALL, which stayed in `deliveryReport` when the
    // query itself was extracted.
    const report = route.slice(route.indexOf('function deliveryReport'),
      route.indexOf('export async function GET'));
    expect(report).toMatch(/if \(sentAt\)/);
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

  /**
   * One function's body, ending at the NEXT top-level function.
   *
   * ⚠️ These assertions used to slice to `export async function GET`, which
   * worked only while `deliveryReport` was the last thing before it. Adding
   * `deliveredReport` between the two silently widened every window to cover
   * both, so a check written about one function would have passed against the
   * other — and the two differ on exactly the property being checked
   * (`neq('status','sent')` against `eq('status','sent')`). Slice to the
   * boundary you mean: the fourth time this session.
   */
  const fnBody = (name: string) => {
    const at = route.indexOf(`function ${name}`);
    if (at < 0) return '';
    const from = at + `function ${name}`.length;
    const next = route.slice(from).search(/\n(?:export )?(?:async )?function /);
    return next < 0 ? route.slice(at) : route.slice(at, from + next);
  };

  it('⚠️ the slicing helper really stops at the next function', () => {
    // A helper that silently matched the whole file would make every
    // assertion below pass against anything.
    expect(fnBody('deliveryReport')).toMatch(/neq\('status'/);
    expect(fnBody('deliveryReport')).not.toMatch(/deliveredReport/);
    expect(fnBody('deliveredReport')).not.toMatch(/RECIPIENT_STATUSES/);
  });

  it('🔴 counts come from the DATABASE, per status', () => {
    // Counting a fetched array is the 1000-row bug again: a campaign can have
    // more rows than one select returns, and a count off a truncated list is
    // a wrong number that looks right.
    const body = fnBody('deliveryReport');
    expect(body).toMatch(/count:\s*'exact',\s*head:\s*true/);
    expect(body).toMatch(/RECIPIENT_STATUSES\.map/);
  });

  it('🔴 the recipient list is PAGED', () => {
    const body = fnBody('deliveryReport');
    expect(body).toMatch(/fetchAllRows/);
    expect(body).toMatch(/range\(from,\s*to\)/);
  });

  it('⚠️ lists only what needs action, not every delivered address', () => {
    // `sent` on a 10,000-address campaign is 10,000 rows nobody reads, and
    // shipping them to the browser makes the screen the slow part.
    const body = fnBody('deliveryReport');
    expect(body).toMatch(/neq\('status',\s*'sent'\)/);
  });

  it('🔴 a failed read is an error, never an empty list', () => {
    // "Nobody failed" is the worst possible answer about a campaign whose
    // recipients could not be read. Same empty-vs-broken rule as dbFallback.
    const body = fnBody('deliveryReport');
    expect(body).toMatch(/heads\.some\(h => h\.error\)/);
    expect(body).toMatch(/status:\s*500/);
  });

  it('🔴 the delivered list is its OWN request, not folded into the report', () => {
    // `sent` is the big half. The report is fetched every time a campaign row
    // is opened, so loading the delivered addresses with it would make the
    // screen the slow part of the feature for the common case — which is the
    // whole reason `sent` was excluded from it. Opening still costs only the
    // counts and the people who missed it.
    expect(route).toMatch(/async function deliveredReport/);
    // ⚠️ `(?<!n)` — `neq('status','sent')` CONTAINS `eq('status','sent')`, so
    // the obvious spelling of this assertion fails against correct code.
    expect(fnBody('deliveryReport')).not.toMatch(/(?<!n)eq\('status',\s*'sent'\)/);
    const head = route.slice(route.indexOf('export async function GET'), route.indexOf('export async function GET') + 700);
    expect(head).toMatch(/searchParams\.get\('delivered'\)/);
    expect(head).toMatch(/deliveredReport\(/);
    expect(head).toMatch(/deliveryReport\(/);
  });

  it('🔴 the delivered list is exactly the SENT rows', () => {
    // ⚠️ `eq('status','sent')`, never "not failed". A pending row means the
    // send was interrupted before that address was attempted — listing it
    // under "who got it" tells the owner somebody was emailed when they were
    // not, and they would then leave that person out of a retry. The one
    // thing this list must never do is over-claim.
    const body = fnBody('deliveredReport');
    // ⚠️ `(?<!n)` again: a bare `eq\(` here is satisfied by `neq(`, i.e. by
    // the exact mutation this test exists to catch.
    expect(body).toMatch(/(?<!n)eq\('status',\s*'sent'\)/);
    expect(body).not.toMatch(/neq\('status'/);
  });

  it('🔴 the delivered list is PAGED and says when it was capped', () => {
    // Un-paged it stops at 1,000 and reads as the whole list — the exact
    // failure that put ~200 subscribers in no table at all.
    const body = fnBody('deliveredReport');
    expect(body).toMatch(/fetchAllRows/);
    expect(body).toMatch(/range\(from,\s*to\)/);
    expect(body).toMatch(/count:\s*'exact'/);
    expect(body).toMatch(/truncated:\s*sent\.truncated/);
  });

  it('🔴 a failed delivered read is a 500, never "nobody received it"', () => {
    const body = fnBody('deliveredReport');
    // ⚠️ The BRANCH, not just the words. A bare `/sent\.error/` is satisfied
    // by the `reportError` argument inside the branch, so `if (false)` —
    // which returns the empty list this test exists to forbid — survived it.
    expect(body).toMatch(/if \(sent\.error\)/);
    expect(body).toMatch(/status:\s*500/);
    expect(body).toMatch(/reportError\('campaign\.delivered'/);
  });

  it('is gated on the campaigns permission like the rest of the route', () => {
    const at = route.indexOf('export async function GET');
    const head = route.slice(at, at + 400);
    expect(head).toMatch(/requirePerm\(req,\s*'campaigns'\)/);
    // And the branch must sit AFTER that guard, or the report is public.
    expect(head.indexOf('requirePerm')).toBeLessThan(head.indexOf('recipients'));
  });
});

describe('sending to the ones who missed it', () => {
  const route = noComments(read('../app/api/admin/campaigns/route.ts'));
  const branch = route.slice(route.indexOf('if (retryMissed)'), route.indexOf('return drain(sb, existing'));

  it('🔴 takes NO address from the request', () => {
    // The security property, and the same one the test send has: a campaign
    // body is arbitrary HTML sent from the store's DKIM-signed domain, so a
    // client-supplied recipient list turns the campaigns permission into a
    // spam relay. The server recomputes who missed it.
    expect(branch.length).toBeGreaterThan(200);
    expect(branch).toMatch(/neverQueuedFor\(sb,/);
    // The body destructure must not gain a recipient field.
    // ⚠️ Anchored on the POST body destructure itself. A bare `const {` finds
    // the first object destructure in the file, which is a Supabase result.
    const dEnd = route.indexOf('} = await req.json()');
    const destructure = route.slice(route.lastIndexOf('const {', dEnd), dEnd);
    for (const bad of ['emails', 'recipients', 'to:', 'addresses']) {
      expect(destructure, `the body must not carry ${bad}`).not.toContain(bad);
    }
  });

  it('🔴 never re-queues an address that already received it', () => {
    // What makes it safe to press twice. Only `failed` rows are reset; a
    // `sent` row is never touched.
    expect(branch).toMatch(/\.eq\('status',\s*'failed'\)/);
    expect(branch).not.toMatch(/\.eq\('status',\s*'sent'\)/);
    expect(branch).toMatch(/status:\s*'pending'/);
  });

  it('🔴 resets attempts, or a retried row gets no tries at all', () => {
    // A failed row sits at CAMPAIGN_MAX_ATTEMPTS. Left there, the drain would
    // pick it up and immediately give up — the button would appear to work
    // and send nothing.
    expect(branch).toMatch(/attempts:\s*0/);
  });

  it('🔴 refuses rather than sending to the part of the list it could read', () => {
    // A partial list leaves customers un-emailed while the screen reports
    // success — the exact fault being repaired.
    expect(branch).toMatch(/!found\.ok/);
    expect(branch).toMatch(/status:\s*500/);
  });

  it('🔴 queues with a PLAIN insert — `onConflict` cannot match this index', () => {
    // ⚠️ Rewritten in the change that fixed it, per the standing rule. The
    // first version asserted `ignoreDuplicates: true`, i.e. it **pinned the
    // mechanism that was the bug**: the uniqueness guarantee is
    // `(campaign_id, lower(email))`, an EXPRESSION index, and PostgREST's
    // `on_conflict` takes column names only — so Postgres answered 42P10 for
    // every chunk and the button could never queue anybody. The property is
    // unchanged and still checked below: a second press must not create a
    // second row for somebody already queued.
    const q = route.slice(route.indexOf('async function queueMissed'));
    const body = q.slice(0, q.indexOf('\nasync function ', 1));
    expect(body).toMatch(/\.insert\(/);
    expect(body).not.toMatch(/upsert/);
    expect(body).not.toMatch(/onConflict/);
    expect(branch).not.toMatch(/onConflict/);
  });

  it('🔴 a duplicate is retried ROW BY ROW, not ignored by the database', () => {
    // An INSERT is all-or-nothing, so one address queued by a concurrent drain
    // would strand the other 499. Only a unique violation may be swallowed —
    // anything else has to surface, or "queued nobody" reads as "queued
    // everybody".
    const q = route.slice(route.indexOf('async function queueMissed'));
    const body = q.slice(0, q.indexOf('\nasync function ', 1));
    expect(body).toMatch(/const DUPLICATE|DUPLICATE/);
    expect(body).toMatch(/for \(const email of slice\)/);
    expect(body).toMatch(/!==\s*DUPLICATE/);
    expect(body).toMatch(/return \{[^}]*error: error\.message/);
  });

  it("🔴 `23505` is the code that is skipped, spelled out once", () => {
    // A typo here is silent in the worst direction: every duplicate becomes a
    // hard failure and the retry refuses a list it could have queued.
    expect(route).toMatch(/const DUPLICATE = '23505'/);
  });

  it('🔴 the progress TOTAL is counted from the rows, not the stored size', () => {
    // It read `campaign.recipient_count` — the list size at creation — so the
    // moment the retry queued 228 more the screen said "1061 of 1000 sent".
    // Every other counter in progress() is read back from the rows for exactly
    // this reason; the denominator has to obey the same rule.
    const at = route.indexOf('async function progress');
    const body = route.slice(at, route.indexOf('\n}', route.indexOf('return { ok: true', at)));
    expect(at).toBeGreaterThan(-1);
    expect(body).toMatch(/const counted = sent \+ failed \+ remaining/);
    expect(body).toMatch(/total,/);
    expect(body).not.toMatch(/total:\s*campaign\.recipient_count/);
  });

  it('⚠️ a failed read keeps the stored total instead of reporting 0 of 0', () => {
    // `count()` swallows an error as 0, so all three can be zero while the
    // campaign is fine — and writing that back would overwrite a real number.
    const at = route.indexOf('async function progress');
    const body = route.slice(at, route.indexOf('\n}', route.indexOf('return { ok: true', at)));
    expect(body).toMatch(/counted \|\| campaign\.recipient_count/);
    expect(body).toMatch(/counted > 0 \?\s*\{ recipient_count: counted \}/);
  });

  it('⚠️ the queueing is one implementation, called from the retry', () => {
    expect([...route.matchAll(/async function queueMissed/g)]).toHaveLength(1);
    expect(branch).toMatch(/queueMissed\(sb, row\.id, found\.emails\)/);
  });

  it('puts the campaign back to sending', () => {
    // Otherwise the history row says `sent` while a fresh queue drains.
    expect(branch).toMatch(/status:\s*'sending'/);
  });

  it('🔑 the report and the retry share ONE "who missed it"', () => {
    // Two copies would eventually disagree about who was missed, and the one
    // that mattered would be the one deciding who gets emailed.
    expect([...route.matchAll(/async function neverQueuedFor/g)]).toHaveLength(1);
    expect([...route.matchAll(/neverQueuedFor\(/g)].length).toBeGreaterThanOrEqual(3);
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

  it('🔴 says nobody is emailed twice, beside the button that sends', () => {
    // ⚠️ Rewritten with the panel: this asserted the Resume sentence, which
    // the retry button replaced. The PROPERTY is the one that matters and is
    // unchanged — the fear that stops somebody pressing it is double-emailing
    // the people who already received it, and the screen has to answer that
    // where the button is.
    const at = panel.indexOf('function DeliveryPanel');
    const body = panel.slice(at, at + 5000);
    // ⚠️ Whitespace-tolerant: this is JSX prose and wraps across lines, so a
    // literal phrase match fails on correct copy.
    const flat = body.replace(/\s+/g, ' ');
    expect(flat).toMatch(/already\s*received it is skipped/i);
    expect(flat).toMatch(/safe to press more than once/i);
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

  it('🔴 offers the retry for FAILED and NEVER-QUEUED, not just pending', () => {
    // Resume drains `pending` only. Without this the panel named two groups
    // it gave no way to reach.
    const at = panel.indexOf('function DeliveryPanel');
    const body = panel.slice(at, at + 5000);
    expect(body).toMatch(/missed > 0 \|\| neverSent\.length > 0/);
    expect(body).toMatch(/didn.t get it/);
  });

  it('🔴 reloads the report after sending, so the counts are not stale', () => {
    // The report was fetched before the send. Left on screen it shows the
    // same "N didn't get it" the owner has just acted on, which reads as the
    // button having done nothing.
    const at = panel.indexOf('const retryMissed');
    const body = panel.slice(at, panel.indexOf('const openDelivery', at));
    expect(at).toBeGreaterThan(-1);
    expect(body).toMatch(/recipients=/);
    expect(body).toMatch(/setReport\(/);
  });

  it('⚠️ the retry sends only the campaign id', () => {
    const at = panel.indexOf('const retryMissed');
    const body = panel.slice(at, panel.indexOf('const openDelivery', at));
    expect(body).toMatch(/retryMissed:\s*true/);
    expect(body).not.toMatch(/emails:|recipients:/);
  });

  it('🔴 reports a refused read instead of rendering zeros', () => {
    // `aFetch` does not throw on a 4xx — the rule this panel keeps relearning.
    const at = panel.indexOf('const openDelivery');
    const body = panel.slice(at, panel.indexOf('const showDelivered', at));
    expect(at).toBeGreaterThan(-1);
    expect(body).toMatch(/res\.ok/);
  });

  it('🔴 a refused delivered read does not render as an empty list', () => {
    // "Nobody received it" is the worst wrong answer this panel can give, and
    // it is exactly what a 4xx looks like without this.
    const at = panel.indexOf('const showDelivered');
    const body = panel.slice(at, panel.indexOf('\n  return (', at));
    expect(at).toBeGreaterThan(-1);
    expect(body).toMatch(/res\.ok/);
    expect(body).toMatch(/delivered=1/);
  });

  it('🔴 the delivered list is cleared when another campaign is opened', () => {
    // It is held in the section, not per row, so without this the second
    // campaign shows the first one's addresses under its own counts — which
    // is a wrong answer that looks completely ordinary.
    const at = panel.indexOf('const openDelivery');
    const body = panel.slice(at, panel.indexOf('const showDelivered', at));
    expect([...body.matchAll(/setDelivered\(null\)/g)].length).toBeGreaterThanOrEqual(2);
  });

  it('🔴 the delivered list is cleared after sending to the ones who missed it', () => {
    // It was fetched before the send and no longer names everyone who has the
    // email — the same staleness the report itself is reloaded for.
    const at = panel.indexOf('const retryMissed');
    const body = panel.slice(at, panel.indexOf('const openDelivery', at));
    expect(body).toMatch(/setDelivered\(null\)/);
  });

  it('⚠️ the delivered list is fetched on request, not with the report', () => {
    // Opening a campaign row must not pull every delivered address; that is
    // the cost this whole split exists to avoid.
    const at = panel.indexOf('const openDelivery');
    const body = panel.slice(at, panel.indexOf('const showDelivered', at));
    expect(body).not.toMatch(/delivered=1/);
  });
});
