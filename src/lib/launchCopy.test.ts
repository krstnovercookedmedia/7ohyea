/**
 * The migration email draft in `LAUNCH.md` is customer-facing copy, and nothing
 * was checking it.
 *
 * 🔴 Found 2026-09-11, on launch eve, while the owner was preparing to send it:
 * the draft opened "Same products, same **batch testing**, same people". That
 * is the claim the 2026-09-06 sweep removed from about fifty places in the
 * code — and it survived here because `testingCopy.test.ts` scans `src/` and
 * this is prose in a markdown file.
 *
 * 🔑 The same shape has now happened three times: a claim retired from the code
 * surviving in a place no code search reaches. Twice it was the `chat_faqs` /
 * `chat_canned` rows in `site_content` (free shipping, then the Standard /
 * Express service menu), and this is the third. **When a claim is retired, the
 * places to check are: `src/`, `site_content`, and the drafts in the markdown
 * runbooks.** This file closes the third.
 *
 * It is the worst of the three to get wrong: the campaign reaches every past
 * customer at once, it cannot be recalled, and it is the first thing a rebuilt
 * store says to people being asked to trust it again.
 *
 * ⚠️ Scope is the DRAFT BODY ONLY — the blockquote under "### Draft — body".
 * The surrounding prose quotes every phrase it forbids (it is the document
 * explaining why they were removed), so sweeping the whole file would report
 * the explanation as the bug. Same trap as `cron.test.ts` stripping comments,
 * and as this file's own header, which you are reading inside a comment.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect } from 'vitest';
import { TABLET_TESTING_CLAIMS } from './testingClaims';

const LAUNCH = readFileSync(join(__dirname, '..', '..', 'LAUNCH.md'), 'utf8');

/**
 * The blockquote under "### Draft — body": the text that actually gets sent.
 *
 * Anchored on the heading rather than on the first `>` in the file, because
 * other sections quote things too. Ends at the first line that is neither a
 * quote nor blank.
 */
function draftBody(md: string): string {
  const at = md.indexOf('### Draft — body');
  if (at < 0) return '';
  const lines = md.slice(at).split('\n').slice(1);
  const out: string[] = [];
  let started = false;
  for (const line of lines) {
    if (line.startsWith('>')) { started = true; out.push(line.replace(/^>\s?/, '')); continue; }
    if (!line.trim()) { if (started) continue; else continue; }
    if (started) break;
  }
  return out.join('\n');
}

const BODY = draftBody(LAUNCH);

describe('the migration email draft', () => {
  it('🔴 is found at all', () => {
    // If the heading is renamed this returns '' and every assertion below
    // passes over an empty string — the guard would silently stop guarding,
    // which is the failure mode this whole file exists to prevent.
    expect(BODY.length, 'draft body not found under "### Draft — body"').toBeGreaterThan(200);
    expect(BODY).toMatch(/We've rebuilt 7OHYEA/);
  });

  it('🔴 makes no claim about the finished tablets being tested', () => {
    const bad = TABLET_TESTING_CLAIMS
      .filter(c => c.re.test(BODY))
      .map(c => `${c.re} — ${c.why}`);
    expect(bad, `LAUNCH.md draft body:\n${bad.join('\n')}`).toEqual([]);
  });

  it('⚠️ still says the old login will not work', () => {
    // Not decoration. A returning Wix customer tries their old login, fails,
    // reaches for "Forgot password" and waits forever: there is no account to
    // reset, Supabase answers success for an unknown address by design, and
    // customer reset mail is additionally unconfigured. One sentence turns that
    // dead end into a understood fact. See LAUNCH.md §2.
    expect(BODY).toMatch(/won't work/i);
    expect(BODY).toMatch(/order as a guest/i);
  });

  it('⚠️ does not ask them to create an account, and promises no loyalty points', () => {
    // Owner's decision 2026-09-03, twice over: loyalty_enabled is 0, so an
    // account created today earns nothing — and with no payoff the ask became
    // "do a minute of admin for us, for nothing" in a store's first message.
    // A false promise is worse than a weak one.
    expect(BODY).not.toMatch(/\b(points?|rewards?|loyalty)\b/i);
    expect(BODY).not.toMatch(/\$5\b/);
  });

  it('⚠️ promises no free shipping, at any order value', () => {
    // FREE_SHIPPING_MIN is deleted rather than zeroed (owner, 2026-08-29), so
    // there is no threshold to advertise and nothing to fall back on.
    expect(BODY).not.toMatch(/free shipping/i);
  });

  it('⚠️ carries no unsubscribe line of its own', () => {
    // The campaign sender appends a signed per-recipient one, plus the physical
    // mailing address CASL requires. A hand-written second one is either a dead
    // link or a way to opt out that the system never hears about.
    expect(BODY).not.toMatch(/unsubscribe/i);
  });
});
