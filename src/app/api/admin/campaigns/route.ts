import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm, getSession, checkRateLimit } from '@/lib/admin-auth';
import { reportError } from '@/lib/report';
import { AUDIT_CAMPAIGN_TEST } from '@/lib/auditScope';
import { sendEmail, emailWrapper, signUnsubscribeToken, businessAddress } from '@/lib/email';
import { absoluteUrl } from '@/lib/seo';
import { fetchAllRows } from '@/lib/pagedRows';
import { filterSuppressed, suppressedAmong } from '@/lib/emailSuppression';
import {
  RECIPIENT_STATUSES, failureReasons, neverQueued, type RecipientRow,
} from '@/lib/campaignDelivery';
import {
  campaignHtml, testRecipient, testSubject, pickTestRecipients, normalizeTestEmail, TEST_SEND_MAX_PER_HOUR,
  CAMPAIGN_BUDGET_MS, CAMPAIGN_MAX_ATTEMPTS, CAMPAIGN_SEND_GAP_MS, MAX_RECIPIENTS,
} from '@/lib/campaign';

// A campaign is sent in RESUMABLE SLICES, not in one request.
//
// The platform gives a serverless function 10s by default and 60s at most. A few
// hundred emails, at the provider's rate limit, needs several minutes — so no
// single request can ever finish a real list, and the old code's one-shot loop
// was guaranteed to be killed partway with nothing recorded.
//
// So each POST does as much as it safely can inside the budget and returns
// `remaining`. The admin panel calls again until it reaches zero, and because
// every recipient is a row that flips to 'sent', a resumed call picks up exactly
// where the last one stopped. Closing the browser mid-send is now recoverable
// instead of unknowable.
export const maxDuration = 60;

/**
 * Subscribers who were on the list when a campaign went out and have no
 * recipient row for it at all.
 *
 * 🔴 **ONE implementation, used by the report AND by the retry.** The report
 * names them and the retry sends to them, so two copies would eventually
 * disagree about who was missed — and the one that mattered would be the one
 * that decides who gets emailed. That is the `trackingUrl()` failure this
 * codebase has already paid for three times.
 *
 * Returns `ok: false` rather than a short list when either side fails: an
 * under-reported set silently leaves customers un-emailed, which is the exact
 * fault being repaired.
 */
async function neverQueuedFor(
  sb: ReturnType<typeof createServiceClient>,
  campaignId: string,
  sentAt: string,
): Promise<{ ok: boolean; emails: string[]; truncated: boolean }> {
  const [queued, subs] = await Promise.all([
    fetchAllRows<{ email: string }>(
      (from, to) => sb.from('campaign_recipients').select('email', { count: 'exact' })
        .eq('campaign_id', campaignId).range(from, to),
      { max: MAX_RECIPIENTS },
    ),
    // ⚠️ Only people who had ALREADY subscribed when this went out. Somebody
    // who joined afterwards is legitimately absent, and counting them would
    // make every old campaign accumulate fake victims as the list grows.
    fetchAllRows<{ email: string }>(
      (from, to) => sb.from('subscribers').select('email', { count: 'exact' })
        .lte('subscribed_at', sentAt).range(from, to),
      { max: MAX_RECIPIENTS },
    ),
  ]);
  if (queued.error || subs.error) return { ok: false, emails: [], truncated: true };
  return {
    ok: true,
    emails: neverQueued(subs.rows, queued.rows),
    truncated: queued.truncated || subs.truncated,
  };
}

/** How many recipient rows one insert may carry. */
const QUEUE_CHUNK = 500;
/** Postgres unique-violation. */
const DUPLICATE = '23505';

/**
 * Queue the subscribers who have no recipient row for this campaign.
 *
 * 🔴 **A PLAIN INSERT, never an upsert, and that is forced by the index.** The
 * uniqueness guarantee is `(campaign_id, lower(email))` — an *expression*
 * index (`2026_08_campaign_recipients.sql`) — and PostgREST's `on_conflict`
 * takes column names only. So `upsert(…, { onConflict: 'campaign_id,email' })`
 * names a constraint that does not exist and Postgres answers **42P10** for
 * every chunk: the first version of this shipped that way and **could never
 * queue anybody**, on any press, while the screen said only "some may already
 * be queued — press Resume".
 * ⚠️ Do not "fix" it by adding a second unique index on the bare columns. That
 * one is *weaker* than the `lower()` one it would sit beside, it needs a
 * hand-applied migration, and this feature would stay inert until somebody
 * remembered it — the `subscribers.source` trap on a button whose whole job is
 * to reach customers who were missed.
 *
 * 🔑 **A duplicate is therefore handled by RETRYING THE CHUNK ROW BY ROW**, not
 * by asking the database to ignore it. `neverQueuedFor` has just read the
 * queued set, so in the ordinary case there are none and this costs one
 * statement per 500; a duplicate can only come from another tab draining the
 * same campaign at the same moment, and then the loser of the race is skipped
 * rather than stranding the other 499 — which is what a failed chunk does,
 * because an INSERT is all-or-nothing.
 *
 * ⚠️ **Only 23505 is swallowed.** Any other error is returned, because
 * "queued nobody" must never read as "queued everybody".
 */
async function queueMissed(
  sb: ReturnType<typeof createServiceClient>,
  campaignId: string,
  emails: string[],
): Promise<{ queued: number; skipped: number; error: string | null }> {
  let queued = 0;
  let skipped = 0;
  for (let i = 0; i < emails.length; i += QUEUE_CHUNK) {
    const slice = emails.slice(i, i + QUEUE_CHUNK);
    const { error } = await sb.from('campaign_recipients')
      .insert(slice.map(email => ({ campaign_id: campaignId, email })));
    if (!error) { queued += slice.length; continue; }
    if (error.code !== DUPLICATE) return { queued, skipped, error: error.message };
    // Somebody else queued at least one of these between the diff and now.
    for (const email of slice) {
      const { error: one } = await sb.from('campaign_recipients')
        .insert({ campaign_id: campaignId, email });
      if (!one) { queued++; continue; }
      if (one.code === DUPLICATE) { skipped++; continue; }
      return { queued, skipped, error: one.message };
    }
  }
  return { queued, skipped, error: null };
}

/**
 * Who received one campaign and who did not — `?recipients=<campaignId>`.
 *
 * The rows have existed since `2026_08_campaign_recipients.sql`; nothing ever
 * read them, so the owner could see "how many" and never "which ones".
 */
async function deliveryReport(sb: ReturnType<typeof createServiceClient>, campaignId: string) {
  // 🔴 Counts come from the DATABASE per status, never from counting a fetched
  // array. A campaign can have more rows than one select returns — which is
  // the 1000-row cap this codebase has just been bitten by — and a count taken
  // from a truncated list is a wrong number that looks right.
  const counts = { sent: 0, failed: 0, pending: 0, total: 0 };
  const heads = await Promise.all([
    sb.from('campaign_recipients').select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId),
    ...RECIPIENT_STATUSES.map(s => sb.from('campaign_recipients')
      .select('id', { count: 'exact', head: true }).eq('campaign_id', campaignId).eq('status', s)),
  ]);
  if (heads.some(h => h.error)) {
    const first = heads.find(h => h.error)!.error!;
    void reportError('campaign.delivery', first.message, { detail: { campaignId } });
    return NextResponse.json({
      error: 'Could not read who received this campaign. '
        + 'The 2026_08_campaign_recipients.sql migration may not be applied yet.',
    }, { status: 500 });
  }
  counts.total = heads[0].count || 0;
  RECIPIENT_STATUSES.forEach((s, i) => { counts[s] = heads[i + 1].count || 0; });

  // 🔴 Only the rows that need ACTION are listed. "Who did not get it" is the
  // answerable half; `sent` on a 10,000-address campaign is 10,000 rows nobody
  // reads, and shipping it to the browser would make the screen the slow part.
  // The counts above already state how many were delivered.
  const notSent = await fetchAllRows<RecipientRow>(
    (from, to) => sb.from('campaign_recipients')
      .select('email, status, attempts, error, sent_at', { count: 'exact' })
      .eq('campaign_id', campaignId).neq('status', 'sent')
      .order('status', { ascending: true }).order('email', { ascending: true })
      .range(from, to),
    { max: MAX_RECIPIENTS },
  );

  // 🔴 Who was never QUEUED — invisible to everything above, and the reason
  // this block exists. A send truncated by the 1000-row cap queued 1,000 of
  // 1,200 addresses, so the other ~200 have no recipient row of any status and
  // every count here is taken over the 1,000 that do: "1000 of 1000, all
  // delivered". The campaign looks flawless *because* the missing people are
  // missing. Only the subscriber list can answer it.
  let missed: string[] = [];
  let missedTruncated = false;
  const { data: campaignRow } = await sb.from('campaigns')
    .select('created_at').eq('id', campaignId).maybeSingle();
  const sentAt = (campaignRow as { created_at?: string } | null)?.created_at;
  if (sentAt) {
    const found = await neverQueuedFor(sb, campaignId, sentAt);
    if (found.ok) { missed = found.emails; missedTruncated = found.truncated; }
  }

  return NextResponse.json({
    campaignId,
    counts,
    rows: notSent.rows,
    // ⚠️ Stated, so a capped list cannot be read as a complete one.
    truncated: notSent.truncated,
    reasons: failureReasons(notSent.rows),
    missed,
    missedTruncated,
  });
}

/**
 * The addresses that DID receive one campaign — `?recipients=<id>&delivered=1`.
 *
 * 🔴 **Its own request, deliberately, and it must stay that way.** `sent` is
 * the big half: on a 10,000-address campaign it is 10,000 rows, and the report
 * above is fetched every time a campaign row is opened — folding this into it
 * would make the screen the slow part of the feature for the common case,
 * which is the reason `sent` was excluded in the first place. Opening the
 * panel still costs only the counts and the people who missed it; this is paid
 * for only when somebody actually asks to see the list.
 *
 * ⚠️ **`eq('status', 'sent')`, never "not failed".** A pending row means the
 * send was interrupted before that address was attempted, so listing it under
 * "who got it" tells the owner somebody was emailed when they were not — and
 * they would then leave that person out of a retry. The one thing this list
 * must never do is over-claim.
 *
 * ⚠️ **A failed read is a 500, never an empty list.** "Nobody received it" is
 * the worst possible answer about a campaign whose rows could not be read —
 * the `dbFallback.ts` rule, and the same one `deliveryReport` already carries.
 */
async function deliveredReport(sb: ReturnType<typeof createServiceClient>, campaignId: string) {
  const sent = await fetchAllRows<{ email: string; sent_at?: string | null }>(
    (from, to) => sb.from('campaign_recipients')
      .select('email, sent_at', { count: 'exact' })
      .eq('campaign_id', campaignId).eq('status', 'sent')
      .order('email', { ascending: true })
      .range(from, to),
    { max: MAX_RECIPIENTS },
  );
  if (sent.error) {
    void reportError('campaign.delivered', sent.error, { detail: { campaignId } });
    return NextResponse.json({
      error: 'Could not read who received this campaign.',
    }, { status: 500 });
  }
  return NextResponse.json({
    campaignId,
    delivered: sent.rows.map(r => r.email),
    total: sent.total,
    // ⚠️ Stated, so a capped list cannot be read as the whole list.
    truncated: sent.truncated,
  });
}

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'campaigns')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();

  const recipientsOf = req.nextUrl.searchParams.get('recipients');
  if (recipientsOf) {
    return req.nextUrl.searchParams.get('delivered')
      ? deliveredReport(sb, recipientsOf)
      : deliveryReport(sb, recipientsOf);
  }

  let campaigns: unknown[] = [];
  try {
    const { data } = await sb.from('campaigns').select('*').order('created_at', { ascending: false }).limit(50);
    campaigns = data || [];
  } catch { campaigns = []; }
  let subscriberCount = 0;
  try {
    const { count } = await sb.from('subscribers').select('*', { count: 'exact', head: true });
    subscriberCount = count || 0;
  } catch { subscriberCount = 0; }

  // Readiness, reported up front rather than discovered at Send.
  //
  // Each of these refuses or silently swallows a campaign, and every one of them
  // used to announce itself only once the owner had written the email and
  // pressed the button on a send that cannot be taken back. They are booleans
  // and an address, never the key itself — this response reaches the browser.
  return NextResponse.json({
    campaigns,
    subscriberCount,
    emailConfigured: !!process.env.RESEND_API_KEY && !!process.env.RESEND_FROM_EMAIL,
    hasBusinessAddress: !!businessAddress(),
    // An ARRAY now: the panel renders one option per address so the owner can
    // send the test to just one of them. Order is load-bearing — the index the
    // panel posts back is a position in exactly this list.
    testTo: testRecipient(getSession(req.headers.get('x-admin-key'))?.email, process.env.ADMIN_EMAIL),
  });
}

interface Progress {
  ok: true;
  campaignId: string;
  total: number;
  sent: number;
  failed: number;
  remaining: number;
  done: boolean;
}

export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'campaigns')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const {
    subject, body, discountCode, campaignId, test, testIndex, testEmail, retryMissed,
  } = await req.json().catch(() => ({}));

  const sb = createServiceClient();

  // ── Sending a test to yourself ───────────────────────────────────────────
  // Handled FIRST, and deliberately ahead of every gate below, because this is
  // the one action that has to work while the others are refusing: a test is how
  // the owner discovers that BUSINESS_ADDRESS is unset, that the recipient
  // migration was never applied, or that email is not sending at all — and each
  // of those otherwise announces itself only when a real blast is attempted.
  //
  // It creates NO campaign row and queues NO recipients, so it cannot be
  // resumed, cannot collide with the in-flight check, and leaves the history
  // showing only mail that actually went to customers.
  if (test) {
    if (!subject || !body) {
      return NextResponse.json({ error: 'Add a subject and body first.' }, { status: 400 });
    }
    // ── Where the test goes ──────────────────────────────────────────────────
    //
    // Three sources, in order of precedence:
    //   1. `testEmail` — an address typed by the admin. RATE LIMITED, not
    //      refused. See normalizeTestEmail for why the original "never from the
    //      request" rule was the wrong weighting: whoever holds `campaigns` can
    //      already send the same arbitrary HTML to the whole subscriber list, so
    //      one test email is less damage than the button beside it. What a typed
    //      address adds is arbitrary RECIPIENTS, which is a volume problem, and
    //      a throughput cap is the proportionate answer.
    //   2. `testIndex` — a POSITION in the server-resolved list, never an
    //      address. It can only narrow what the environment already configured.
    //   3. Nothing — every configured admin.
    //
    // ⚠️ Only (1) is limited and recorded. (2) and (3) can reach no address the
    // server did not already know, so they need neither.
    const typed = testEmail === undefined || testEmail === null || testEmail === ''
      ? null : normalizeTestEmail(testEmail);
    if (testEmail && !typed) {
      return NextResponse.json({ error: 'That does not look like an email address.' }, { status: 400 });
    }

    if (typed) {
      // Keyed on the admin identity, not the IP: the point is to stop one
      // account being used as a relay, and an IP is both shared (an office) and
      // trivially changed. An hour's window with no lockout beyond it — this is
      // a throughput cap on a legitimate feature, not brute-force protection.
      const who = getSession(req.headers.get('x-admin-key'))?.email || 'unknown';
      const limit = await checkRateLimit(
        sb, `campaign-test:${who}`, TEST_SEND_MAX_PER_HOUR, 60 * 60 * 1000, 60 * 60 * 1000);
      if (limit.blocked) {
        return NextResponse.json({
          error: `Too many test sends. You can send ${TEST_SEND_MAX_PER_HOUR} to typed addresses per hour; `
            + 'sending to your own admin address is not limited.',
        }, { status: 429 });
      }
      // A durable record of who mailed what, where. `error_log` is the only
      // durable log the store has, so the audit trail lives there too — but
      // under an `audit.*` scope, because the developer panel's error list is
      // headed "failures the store recovered from silently" and a successful
      // test send filed among those reads as a fault on the one screen someone
      // opens to find out whether anything is wrong. `isAuditScope()` is what
      // keeps the two apart; alert:false is belt and braces, since reportError
      // refuses to alert on an audit scope regardless.
      void reportError(AUDIT_CAMPAIGN_TEST, `test send to ${typed}`, {
        detail: { by: who, to: typed, subject: String(subject || '').slice(0, 120) }, alert: false,
      });
    }

    const to = typed ? [typed] : pickTestRecipients(
      testRecipient(getSession(req.headers.get('x-admin-key'))?.email, process.env.ADMIN_EMAIL),
      testIndex,
    );
    if (!to.length) {
      return NextResponse.json({
        error: 'No address to send a test to. Set ADMIN_EMAIL in the hosting environment and redeploy, '
          + 'or sign in with a staff account that has an email address.',
      }, { status: 400 });
    }

    // The unsubscribe link is signed for the test recipient, so it is a real
    // working link rather than a dead placeholder — clicking it in the test
    // would genuinely unsubscribe that address, which is the honest behaviour to
    // preview. Everything else renders exactly as a subscriber will receive it,
    // including the CASL footer, so a missing BUSINESS_ADDRESS is VISIBLE here
    // instead of blocking the send the way it does for a real campaign.
    // ⚠️ With several admins configured the test goes to all of them, but an
    // unsubscribe link can only be signed for ONE address — so it is signed for
    // the first, and clicking it unsubscribes that one rather than whoever
    // clicked. That asymmetry is acceptable in a preview and is the reason not
    // to click it casually; the alternative, a placeholder link, would hide
    // exactly the breakage this send exists to surface.
    const unsub = `${absoluteUrl('/api/unsubscribe')}?e=${encodeURIComponent(to[0])}&t=${signUnsubscribeToken(to[0])}`;
    const html = emailWrapper(campaignHtml(String(body), discountCode, unsub));
    const ok = await sendEmail(to, testSubject(String(subject)), html, undefined, { kind: 'campaign_test' });

    // sendEmail returns false, it does not throw. Reporting success on a refusal
    // is the exact bug this route's own history is built around — and it would
    // be worse here than anywhere, because the owner would conclude that sending
    // works and then send the real thing into the same void.
    if (!ok) {
      return NextResponse.json({
        error: `Could not send the test to ${to.join(', ')}. Email is not going out at all — check that the sending `
          + 'domain is verified in Resend. A real campaign would fail the same way.',
      }, { status: 502 });
    }
    return NextResponse.json({ ok: true, test: true, to: to.join(', ') });
  }

  // ── Resuming an existing campaign ────────────────────────────────────────
  // No subject/body needed: they're already stored, so a resume can't
  // accidentally send different content to the second half of the list than the
  // first half got.
  if (campaignId) {
    const { data: existing, error } = await sb.from('campaigns')
      .select('id,subject,body,discount_code,recipient_count,status,created_at').eq('id', String(campaignId)).single();
    if (error || !existing) return NextResponse.json({ error: 'That campaign no longer exists.' }, { status: 404 });

    // ── Send to the people who did NOT receive it ──────────────────────────
    //
    // Resume alone cannot do this. It drains `pending`, which is the people
    // never attempted — and leaves out both the ones the provider refused and
    // the ones a truncated send never queued at all. The panel named them and
    // gave no way to act on it.
    //
    // 🔴 **THE SERVER RECOMPUTES WHO MISSED IT. No address comes from the
    // request.** That is the security property, and it is the same one the
    // test send has: a campaign body is arbitrary HTML sent from the store's
    // own DKIM-signed domain, so a client-supplied recipient list would turn
    // the `campaigns` permission into a spam relay whose reputational cost
    // lands on every other customer email. Pasting the addresses back would
    // also invite a typo into the one operation that cannot be recalled.
    //
    // 🔴 **Nobody can be emailed twice by it.** A `sent` row is never touched
    // and never re-queued, so the worst this can do is retry a refusal or
    // reach somebody who got nothing. That is what makes it safe to press
    // more than once.
    if (retryMissed) {
      const row = existing as CampaignRow & { created_at?: string };

      // A failed row was refused after CAMPAIGN_MAX_ATTEMPTS. Retrying is the
      // whole point — the usual cause is a shared one (an unverified domain,
      // an exhausted rate limit) that has since been fixed. `attempts` resets
      // so the drain gives it a full set of tries rather than none.
      const { error: resetErr } = await sb.from('campaign_recipients')
        .update({ status: 'pending', attempts: 0, error: null })
        .eq('campaign_id', row.id).eq('status', 'failed');
      if (resetErr) {
        void reportError('campaign.retry', resetErr.message, { detail: { campaignId: row.id } });
        return NextResponse.json({ error: 'Could not queue the failed addresses, so nothing was sent.' }, { status: 500 });
      }

      // And the ones with no row at all — invisible to every count, because
      // the counts are taken over the rows that exist.
      if (row.created_at) {
        const found = await neverQueuedFor(sb, row.id, row.created_at);
        // 🔴 Refuses rather than sending to the part it could read. A partial
        // list leaves customers un-emailed with the screen reporting success,
        // which is the fault being repaired, one level up.
        if (!found.ok) {
          return NextResponse.json({
            error: 'Could not work out who was missed, so nothing was sent. Try again in a moment.',
          }, { status: 500 });
        }
        const queued = await queueMissed(sb, row.id, found.emails);
        if (queued.error) {
          void reportError('campaign.retry', queued.error, { detail: { campaignId: row.id } });
          return NextResponse.json({
            error: 'Could not queue the addresses that were never sent to. Some may already be queued — press Resume.',
          }, { status: 500 });
        }
      }

      // Back to `sending`, or the history row would say `sent` while the drain
      // is working through a fresh queue.
      await sb.from('campaigns').update({ status: 'sending' }).eq('id', row.id);
    }

    return drain(sb, existing as CampaignRow);
  }

  // ── Starting a new campaign ──────────────────────────────────────────────
  if (!subject || !body) return NextResponse.json({ error: 'Subject and body are required' }, { status: 400 });

  // CASL: a commercial message needs a real mailing address, and a campaign is
  // the one send that is unambiguously commercial and unambiguously bulk. This
  // refuses rather than sending a non-compliant blast, because a campaign
  // reaches every subscriber at once and cannot be recalled.
  if (!businessAddress()) {
    return NextResponse.json({
      error: 'Set BUSINESS_ADDRESS in the hosting environment (and redeploy) before sending a campaign. '
        + 'Canadian anti-spam law requires a physical mailing address in the footer of commercial email, '
        + 'and this send cannot be taken back.',
    }, { status: 400 });
  }

  // Refuse to start a second blast while one is still in flight. Without this a
  // double-click — or an impatient second click during the first slice — creates
  // a whole second campaign and every subscriber gets the email twice. The
  // in-flight one is resumable, so this loses nothing.
  const { data: inFlight } = await sb.from('campaigns')
    .select('id,subject').eq('status', 'sending').limit(1);
  if (inFlight && inFlight.length) {
    return NextResponse.json({
      error: `A campaign is already part-way through sending ("${inFlight[0].subject}"). `
        + 'Finish or cancel that one first — starting another now would email everyone twice.',
      campaignId: inFlight[0].id,
    }, { status: 409 });
  }

  // 🔴 PAGED. This was `.select('email')` with no range, so Supabase's 1000-row
  // cap applied and a campaign to a 1,200-address list reached 1,000 people,
  // recorded 1,000 recipients and reported a 100% success rate. The ~200 who
  // were never emailed appeared nowhere — not in the campaign row, not in
  // `campaign_recipients`, not in `error_log` — so nothing distinguished it
  // from a complete send. `MAX_RECIPIENTS` was doing nothing: slicing to 2000 a
  // list the server had already truncated to 1000.
  const all = await fetchAllRows<{ email: string }>(
    (from, to) => sb.from('subscribers').select('email', { count: 'exact' }).range(from, to),
    { max: MAX_RECIPIENTS },
  );
  // 🔴 REFUSES rather than sending to the part of the list it managed to read.
  // A campaign is not resumable from the outside: everyone who received it has
  // received it, so a partial send cannot be retried without emailing them
  // twice. Better to send nothing and say why.
  if (all.error) {
    return NextResponse.json({ error: `Couldn't read the subscriber list: ${all.error}` }, { status: 500 });
  }
  const listed = Array.from(new Set(
    all.rows.map((s) => (s.email as string || '').trim().toLowerCase()).filter(Boolean),
  ));
  // 🔴 Never queue an address on the suppression list. An unsubscribe deletes
  // the subscriber row too, so this normally removes nobody — it is the
  // backstop for a row that came back some other way. A failed read REFUSES:
  // a campaign cannot be recalled, and the people it would wrongly reach are
  // the ones who asked not to be.
  const supp = await filterSuppressed(listed, sb);
  if (supp.error) {
    return NextResponse.json({ error: `Couldn't check the unsubscribe list, so nothing was sent: ${supp.error}` }, { status: 500 });
  }
  const emails = supp.allowed;
  if (emails.length === 0) return NextResponse.json({ error: 'No subscribers to send to' }, { status: 400 });
  // Hitting the ceiling is stated, not silent — the whole point of this change.
  if (all.truncated) {
    return NextResponse.json({
      error: `The list has ${all.total} addresses, which is over the ${MAX_RECIPIENTS} a single campaign will send to. `
        + 'Raise MAX_RECIPIENTS, or nobody past that point would be emailed and nothing would say so.',
    }, { status: 400 });
  }

  // The campaign row is written BEFORE anything is sent. The old code inserted it
  // after the loop, which is why a killed request left no trace of a send that
  // had really gone out to part of the list.
  const { data: created, error: createErr } = await sb.from('campaigns').insert({
    subject, body, discount_code: discountCode || null,
    recipient_count: emails.length, sent_count: 0, failed_count: 0,
    status: 'sending',
  }).select('id,subject,body,discount_code,recipient_count,status').single();

  if (createErr || !created) {
    void reportError('campaign.create', createErr?.message || 'insert returned no row', {
      detail: { recipients: emails.length, hint: 'Apply 2026_08_campaign_recipients.sql' },
    });
    return NextResponse.json({
      error: 'Could not start the campaign, so nothing was sent. '
        + 'If this persists, the 2026_08_campaign_recipients.sql migration may not be applied yet.',
    }, { status: 500 });
  }

  // One row per recipient, all 'pending'. Chunked because a single insert of
  // thousands of rows is its own timeout risk.
  const CHUNK = 500;
  for (let i = 0; i < emails.length; i += CHUNK) {
    const rows = emails.slice(i, i + CHUNK).map(email => ({ campaign_id: created.id, email }));
    const { error: insErr } = await sb.from('campaign_recipients').insert(rows);
    if (insErr) {
      // Nothing has been emailed yet, so failing here is clean — mark the
      // campaign failed rather than leaving a half-queued one looking sendable.
      void reportError('campaign.queue', insErr.message, { detail: { campaignId: created.id, at: i } });
      await sb.from('campaigns').update({ status: 'failed' }).eq('id', created.id);
      return NextResponse.json({
        error: 'Could not build the recipient list, so nothing was sent. '
          + 'The 2026_08_campaign_recipients.sql migration may not be applied yet.',
      }, { status: 500 });
    }
  }

  return drain(sb, created as CampaignRow);
}

interface CampaignRow {
  id: string; subject: string; body: string;
  discount_code: string | null; recipient_count: number; status: string;
}
type Supa = ReturnType<typeof createServiceClient>;

/**
 * Send as many pending recipients as fit in the time budget, then report.
 *
 * Sends are SEQUENTIAL and spaced, not parallel. The email provider rate-limits
 * per second, and the cost of exceeding it is not a clean error — it's a
 * rejection that looks exactly like a bad address. Going slowly on purpose is
 * what keeps 'failed' meaning "this address is bad".
 */
async function drain(sb: Supa, campaign: CampaignRow): Promise<NextResponse> {
  const started = Date.now();

  while (Date.now() - started < CAMPAIGN_BUDGET_MS) {
    const { data: batch, error } = await sb.from('campaign_recipients')
      .select('id,email,attempts')
      .eq('campaign_id', campaign.id).eq('status', 'pending')
      .order('created_at', { ascending: true }).limit(25);

    if (error) {
      void reportError('campaign.drain', error.message, { detail: { campaignId: campaign.id } });
      break;
    }
    if (!batch || batch.length === 0) break;

    // 🔴 Re-checked at SEND time, per slice. A large campaign drains over an
    // hour or more, and somebody who unsubscribes from an earlier email in that
    // window must not be mailed by the rest of this one. A suppressed row is
    // closed as `failed` with a reason that says why, so it is never retried
    // into a send. A failed read stops the slice — sending blind is the one
    // outcome this guard exists to prevent.
    const supp = await suppressedAmong((batch as { email: string }[]).map(r => r.email), sb);
    if (supp.error) {
      void reportError('campaign.suppression', supp.error, { detail: { campaignId: campaign.id } });
      break;
    }

    for (const row of batch as { id: string; email: string; attempts: number }[]) {
      if (Date.now() - started >= CAMPAIGN_BUDGET_MS) break;

      if (supp.suppressed.has(row.email.trim().toLowerCase())) {
        await sb.from('campaign_recipients')
          .update({ status: 'failed', error: 'unsubscribed (suppression list)' })
          .eq('id', row.id);
        continue;
      }

      // absoluteUrl, not `NEXT_PUBLIC_SITE_URL || ''`. That fallback produced a
      // RELATIVE unsubscribe link — `/api/unsubscribe?e=…` — in an email, where
      // there is no base URL to resolve it against, so it is simply dead. An
      // unsubscribe link that does not work is a CASL problem, not a cosmetic
      // one, and it fails silently: the campaign sends, the link renders, and
      // nobody can tell until a recipient tries to use it.
      const unsub = `${absoluteUrl('/api/unsubscribe')}`
        + `?e=${encodeURIComponent(row.email)}&t=${signUnsubscribeToken(row.email)}`;
      const html = emailWrapper(campaignHtml(campaign.body, campaign.discount_code, unsub));

      // sendEmail RETURNS false on failure — it does not throw. The old code
      // wrapped it in try/catch and incremented a success counter in the body,
      // so every rejected address was counted as delivered.
      const ok = await sendEmail(row.email, campaign.subject, html, undefined, { kind: 'campaign' });

      if (ok) {
        await sb.from('campaign_recipients')
          .update({ status: 'sent', attempts: row.attempts + 1, sent_at: new Date().toISOString(), error: null })
          .eq('id', row.id);
      } else {
        const attempts = row.attempts + 1;
        await sb.from('campaign_recipients').update({
          attempts,
          // Stays 'pending' until the attempt ceiling, so a rate-limit blip is
          // retried on the next slice instead of dropping a real customer.
          status: attempts >= CAMPAIGN_MAX_ATTEMPTS ? 'failed' : 'pending',
          error: `send rejected (attempt ${attempts})`,
        }).eq('id', row.id);
      }

      if (CAMPAIGN_SEND_GAP_MS > 0) await new Promise(r => setTimeout(r, CAMPAIGN_SEND_GAP_MS));
    }
  }

  return NextResponse.json(await progress(sb, campaign));
}

/** Counts read back from the rows, then mirrored onto the campaign. */
async function progress(sb: Supa, campaign: CampaignRow): Promise<Progress> {
  const count = async (status: string) => {
    const { count: n } = await sb.from('campaign_recipients')
      .select('*', { count: 'exact', head: true })
      .eq('campaign_id', campaign.id).eq('status', status);
    return n || 0;
  };
  const [sent, failed, remaining] = await Promise.all([count('sent'), count('failed'), count('pending')]);
  const done = remaining === 0;

  // 🔴 **The TOTAL is counted from the rows too, and it used to be the one
  // figure that wasn't.** It read `campaign.recipient_count` — the list size
  // stored when the campaign was created — so the moment "send to the N who
  // didn't get it" queued 228 more, the progress line read **"1061 of 1000
  // sent"** and the history row stayed "1000/1000". Every other counter here
  // is deliberately read back from the rows so a killed request cannot leave
  // the summary disagreeing with what happened; this makes the denominator
  // obey the same rule, and the three parts are by definition every row.
  // ⚠️ Falls back to the stored count when they sum to zero. `count()`
  // swallows a failed read as 0, so without this a database blip would report
  // "0 of 0" and overwrite a real number with nothing.
  const counted = sent + failed + remaining;
  const total = counted || campaign.recipient_count;

  await sb.from('campaigns').update({
    sent_count: sent,
    failed_count: failed,
    // Only when the rows were actually readable — see above.
    ...(counted > 0 ? { recipient_count: counted } : {}),
    status: done ? (failed > 0 ? 'partial' : 'sent') : 'sending',
    ...(done ? { sent_at: new Date().toISOString() } : {}),
  }).eq('id', campaign.id);

  return { ok: true, campaignId: campaign.id, total, sent, failed, remaining, done };
}
