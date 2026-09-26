// Campaign email body + the pacing constants, kept out of the route so both are
// testable without a database or a mail provider.

/**
 * Hard ceiling on one campaign's audience.
 *
 * 🔴 **Raised from 2000 on 2026-09-26, and the reason is that crossing it used
 * to be SILENT.** It was applied as `.slice(0, MAX_RECIPIENTS)` over a list
 * Supabase had already truncated to 1000 rows, so it never bound anything and
 * never could: the real ceiling was the row cap, one the code did not know
 * about. Crossing this now refuses the send and says so, which is what makes a
 * generous number safe — the failure is a visible refusal, not 200 customers
 * quietly missing a campaign that reported 100% delivered.
 *
 * ⚠️ It bounds a RUNAWAY, not the list. At ~1,200 addresses and
 * `CAMPAIGN_SEND_GAP_MS` of 550ms a full send is ~11 minutes of resumable
 * slices, which is already how this works; the number is not a throughput
 * decision. Set it well above any plausible list, because the cost of it being
 * too low is a campaign that will not send at all.
 */
export const MAX_RECIPIENTS = 25_000;

/**
 * How long one request may spend sending before it reports back and lets the
 * caller ask for another slice.
 *
 * 45s of the platform's 60s maximum. The remaining 15s is not slack for its own
 * sake — the progress counts are read and written after the loop, and a request
 * killed *there* would leave the campaign's summary disagreeing with its rows.
 */
export const CAMPAIGN_BUDGET_MS = 45_000;

/**
 * Tries per recipient before it is written off as 'failed'.
 *
 * More than one because the common failure is the provider's per-second rate
 * limit, which is indistinguishable from a bad address in the response we get
 * back. Giving up on the first refusal would silently drop a real customer, and
 * on the password-reset announcement that means someone who can never get into
 * their account.
 */
export const CAMPAIGN_MAX_ATTEMPTS = 3;

/**
 * Pause between sends, in milliseconds.
 *
 * Resend's default limit is 2 requests per second, so ~550ms keeps a comfortable
 * margin under it. Deliberately sequential-with-a-gap rather than parallel: the
 * penalty for exceeding the limit is a rejection that looks like a bad address,
 * so pacing is what keeps a 'failed' row meaningful. Raise CAMPAIGN_SEND_GAP_MS
 * if the provider tightens, lower it on a plan with a higher limit.
 */
export const CAMPAIGN_SEND_GAP_MS = Math.max(0, Number(process.env.CAMPAIGN_SEND_GAP_MS ?? 550));

/** Throughput implied by the two constants above — used in admin copy. */
export function campaignPerSlice(): number {
  return CAMPAIGN_SEND_GAP_MS > 0
    ? Math.floor(CAMPAIGN_BUDGET_MS / CAMPAIGN_SEND_GAP_MS)
    : MAX_RECIPIENTS;
}

/**
 * Roughly how long sending to `n` addresses takes, in minutes.
 *
 * 🔴 **On screen because the number is surprising and the browser has to stay
 * open for it.** Sends are paced at `CAMPAIGN_SEND_GAP_MS` to stay under the
 * provider's per-second limit, so a list of 10,000 is about an hour and a half
 * — and the admin tab drives the slices. Someone who presses Send expecting it
 * to finish in a moment closes the tab, and the campaign stops half-sent.
 *
 * It IS resumable, and nobody is emailed twice; the point of stating the
 * estimate is that nothing else on the screen hints the wait exists.
 *
 * ⚠️ Derived from the gap, never a typed-in figure — `CAMPAIGN_SEND_GAP_MS` is
 * env-configurable, so a literal would go stale the moment it is tuned for a
 * provider plan with a higher rate limit.
 */
export function estimateSendMinutes(n: number): number {
  if (!(n > 0) || CAMPAIGN_SEND_GAP_MS <= 0) return 0;
  return Math.ceil((n * CAMPAIGN_SEND_GAP_MS) / 60_000);
}

/** "about 2 minutes" / "about 1 hour 32 minutes". */
export function describeSendTime(n: number): string {
  const mins = estimateSendMinutes(n);
  if (mins <= 1) return 'under a minute';
  if (mins < 60) return `about ${mins} minutes`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `about ${h} hour${h === 1 ? '' : 's'}${m ? ` ${m} minutes` : ''}`;
}

/**
 * Where a TEST send goes — resolved from the session and the environment, never
 * from the request body.
 *
 * 🔴 This is the security property of the whole test-send feature. A campaign
 * can carry arbitrary HTML, and it is sent from the store's own DKIM-signed
 * domain. If the destination came from the request, then "Campaigns" would stop
 * meaning "email our subscriber list" and start meaning "email anyone, as
 * 7OHYEA" — a spam relay handed to any staff member with a marketing permission,
 * and one whose reputational cost lands on the sending domain every other
 * customer email depends on.
 *
 * The owner and developer sessions carry the literal strings 'owner' and
 * 'developer' as their email (there is no account row behind either), so those
 * are not addresses and must fall through to ADMIN_EMAIL — which is the owner's
 * real monitored mailbox. An `@` check is what separates the two cases; it is
 * deliberately loose, because this only ever chooses between two values we
 * already trust rather than validating a stranger's input.
 *
 * Returns null when neither is usable, so the caller can say so instead of
 * sending to an address that cannot receive.
 */
export function testRecipient(sessionEmail: string | null | undefined, adminEmail: string | null | undefined): string[] {
  const session = String(sessionEmail || '').trim();
  // A signed-in staff member gets the test at their own address, alone: they
  // wrote the campaign, and it is their preview.
  if (session.includes('@')) return [session];
  // The owner and developer sessions carry 'owner' / 'developer' rather than an
  // address — there is no admin_users row behind either — so both fall through
  // to ADMIN_EMAIL. That now holds every admin, and the test goes to all of
  // them: this is the send that proves email works at all, so the people who
  // would have to fix it are the people who should see it land.
  return String(adminEmail || '')
    .split(/[,;]/).map(s => s.trim()).filter(s => s.includes('@'));
}

/**
 * Narrow a test send to one of the already-resolved recipients.
 *
 * 🔴 The caller passes a POSITION, never an address. That distinction is the
 * whole security model of this feature and it is easy to erode by accident:
 *
 *   - "the body supplies the destination" is a spam relay. A campaign body is
 *     arbitrary HTML sent from the store's own DKIM-signed domain, so anyone
 *     holding the `campaigns` permission could mail anything to anybody, and
 *     the reputational damage lands on the domain every customer email depends
 *     on.
 *   - "the body selects among destinations the SERVER already knows" is safe.
 *     The set of reachable addresses is fixed by ADMIN_EMAIL and the signed-in
 *     session; the request can only choose within it. No input can widen it.
 *
 * So this takes `list` (resolved server-side) and an untrusted `index`, and can
 * only ever return a subset of `list`.
 *
 * Anything that is not a valid position — absent, out of range, a string, a
 * float, NaN — falls back to the FULL list. That direction matters: falling
 * back to "everyone configured" is the existing behaviour and is merely noisy,
 * whereas falling back to `[]` would report a test as sent that reached nobody.
 */
export function pickTestRecipients(list: string[], index: unknown): string[] {
  if (!Array.isArray(list) || !list.length) return [];
  if (typeof index !== 'number' || !Number.isInteger(index)) return list;
  if (index < 0 || index >= list.length) return list;
  return [list[index]];
}

/** How many arbitrary-address test sends one admin may make per hour. */
export const TEST_SEND_MAX_PER_HOUR = 10;

/**
 * Validate a free-typed test destination.
 *
 * 🔑 This deliberately REVERSES an earlier decision, and the reasoning is worth
 * keeping because the original is persuasive and will be re-derived otherwise.
 *
 * The destination used to be server-resolved only, on the grounds that a
 * body-supplied recipient turns the `campaigns` permission into a spam relay —
 * a campaign body is arbitrary HTML sent from the store's own DKIM-signed
 * domain. That is true as far as it goes, and it was the wrong weighting:
 * **whoever holds `campaigns` can already send that same arbitrary HTML to the
 * entire subscriber list**, which is thousands of people rather than one. A
 * single test send is strictly less damage than the button next to it.
 *
 * What a free-text field actually adds is *arbitrary recipients*, and that is a
 * VOLUME problem — a relay needs throughput to be worth anything. So the
 * guardrail is a rate limit (see TEST_SEND_MAX_PER_HOUR), not a prohibition.
 * The real need it unblocks is ordinary: checking how a campaign renders in
 * Outlook, or sending a draft to the client for sign-off.
 *
 * Returns the normalised address, or null. Null means "not a usable address" —
 * callers must refuse rather than silently falling back to an admin address,
 * because a test that quietly went somewhere else is worse than one that failed.
 */
export function normalizeTestEmail(v: unknown): string | null {
  const s = String(v ?? '').trim();
  // One address, no display name, no commas. A list here would be a way to fan
  // one request out to many recipients, which is the volume problem the rate
  // limit exists to bound — allowing it inside a single request would walk
  // straight around that limit.
  if (!s || /[,;<>\s]/.test(s)) return null;
  if (!/^[^@]+@[^@.]+(\.[^@.]+)+$/.test(s)) return null;
  if (s.length > 254) return null;
  return s.toLowerCase();
}

/**
 * Subject line for a test send.
 *
 * Prefixed so a test sitting in the inbox beside the real thing cannot be
 * mistaken for the campaign having already gone out — which is the one way a
 * preview feature could cause the mistake it exists to prevent.
 */
export function testSubject(subject: string): string {
  return `[TEST] ${String(subject || '').trim()}`;
}

/**
 * The campaign's inner HTML: the admin's body, an optional discount block, and
 * the unsubscribe footer.
 *
 * Separate from the route so the footer can be asserted in a test. An
 * unsubscribe link is not decoration — a commercial bulk email without a working
 * one is unlawful in Canada, and it is the kind of thing that goes missing in a
 * refactor without anything failing.
 */
export function campaignHtml(body: string, discountCode: string | null | undefined, unsubUrl: string): string {
  const code = String(discountCode || '').trim();
  const codeBlock = code
    ? `<div style="margin:22px 0;padding:16px 20px;background:#fdf1f2;border:1px dashed #df413f;border-radius:10px;text-align:center">
         <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin-bottom:4px">Use code</div>
         <div style="font-size:22px;font-weight:800;color:#df413f;font-family:ui-monospace,monospace">${code.toUpperCase()}</div>
       </div>`
    : '';

  return `
      ${body}
      ${codeBlock}
      <p style="margin:22px 0 0;font-size:11.5px;color:#9ca3af;line-height:1.5">
        You're receiving this because you subscribed to 7OHYEA updates.
        <a href="${unsubUrl}" style="color:#9ca3af;text-decoration:underline">Unsubscribe</a>. For laboratory and research use only.
      </p>`;
}
