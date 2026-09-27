// A submitted review is HELD, and the customer has to be told so.
//
// Client, 2026-09-27: *"make sure when customers submit a review they know that
// it's pending approval and won't get posted right away"*.
//
// 🔴 The mechanism was never in doubt — `/api/reviews` inserts `approved:
// false` and always has. What was missing is that the page did not say so where
// it counts. The form carried one line, at 12px `--ink-4` (the faintest type on
// the page), positioned BELOW the Submit button; and the success panel read
// "Thanks for your feedback!" and nothing else.
//
// 🔑 The success panel is the half that matters, and it is the one that had
// nothing. A customer who is only thanked goes back to the product page looking
// for their words, does not find them, and reads that as the submission having
// been lost — or as the shop quietly binning a review it did not like. Both are
// worse than the wait they were never told about.
//
// So these assert the PROMISE, not the wording: both moments say the review
// does not go up immediately, and the insert still holds it. A reword is fine;
// dropping either statement, or publishing on submit, is not.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// Comments stripped first. This file's own prose quotes the sentences it looks
// for, and so does the page's — a raw-source check reads the explanation of the
// bug as the fix, and passes against a mutant that deleted the copy and left
// the paragraph describing it. `noComments()` for the eighth time in this repo.
const read = (f: string) => readFileSync(join(process.cwd(), f), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '');

const PAGE = 'src/app/product/[id]/page.tsx';
const page = () => read(PAGE);

/** The block rendered once `reviewDone` is set, up to the `) : (` that ends it. */
function successPanel(src: string): string {
  const i = src.indexOf('{reviewDone ? (');
  expect(i, 'the reviewDone branch moved — re-anchor this').toBeGreaterThan(-1);
  const j = src.indexOf(') : (', i);
  expect(j, 'the reviewDone branch has no else — re-anchor this').toBeGreaterThan(i);
  return src.slice(i, j);
}

/** The form itself: from the end of the success panel to the Submit button. */
function formBeforeButton(src: string): string {
  const i = src.indexOf(') : (', src.indexOf('{reviewDone ? ('));
  const j = src.indexOf('onClick={submitReview}', i);
  expect(j, 'the Submit button moved — re-anchor this').toBeGreaterThan(i);
  return src.slice(i, j);
}

// Any sentence that tells the reader it will not be published now. Deliberately
// a set of shapes rather than one exact string: the wording is the owner's and
// should be free to change, while the claim must not disappear.
const HELD = /won'?t appear|won&apos;t appear|not appear|before they go up|waiting to be approved|pending approval|once (it|your review) is approved|checked before/i;

describe('the form says it before the button is pressed', () => {
  it('🔴 states that the review will not appear straight away', () => {
    expect(formBeforeButton(page())).toMatch(HELD);
  });

  it('🔴 says it ABOVE the button, not under it', () => {
    // It lived below, which is read after the decision or not at all. The
    // assertion is positional because that is the defect: the sentence existed
    // the whole time.
    const src = page();
    const btn = src.indexOf('onClick={submitReview}');
    const notice = src.search(HELD);
    expect(notice, 'no held-for-approval sentence anywhere in the page').toBeGreaterThan(-1);
    expect(notice, 'the notice must come before the Submit button').toBeLessThan(btn);
  });

  it('⚠️ is not set in the faintest colour on the page', () => {
    // `--ink-4` is the tint used for optional-field hints. A statement the
    // customer is expected to act on (wait) does not belong in it, and that is
    // half of why nobody read the line that was already there.
    // Sliced to the notice's own element, never to a character count: the form
    // is full of `--ink-4` hints on the optional fields, so a window that
    // overran would pass against the faint version this replaced.
    const block = formBeforeButton(page());
    const start = block.lastIndexOf('<p', block.search(HELD));
    expect(start, 'the notice is not inside a <p> — re-anchor this').toBeGreaterThan(-1);
    const para = block.slice(start, block.indexOf('</p>', start));
    expect(para, 'sliced the wrong element').toMatch(HELD);
    expect(para).not.toMatch(/--ink-4/);
  });
});

describe('the success panel says it AFTER submitting', () => {
  it('🔴 does not thank the customer and stop', () => {
    const panel = successPanel(page());
    expect(panel).toMatch(HELD);
  });

  it('🔴 still confirms the review was received', () => {
    // The wait is only half the message. A panel that says "held for approval"
    // without saying it arrived reads as a refusal.
    const panel = successPanel(page());
    expect(panel).toMatch(/thank|got your review|received/i);
  });

  it('⚠️ does not promise a date, a turnaround or a guarantee that it is published', () => {
    // Nothing decides when the owner opens /admin, and a review can be
    // rejected. "Within 24 hours" and "will be published" are both promises the
    // shop cannot keep, in the one message a reviewer is guaranteed to read.
    const panel = successPanel(page());
    expect(panel).not.toMatch(/within \d+ ?(hour|day|business)/i);
    expect(panel).not.toMatch(/will be (published|posted|live)/i);
  });
});

describe('the claim is true: the row really is held', () => {
  it('🔴 the public route still inserts approved: false', () => {
    // If this ever flipped, every sentence above would become a lie told to the
    // customer at the moment they trust the page most — and the copy tests
    // would go on passing. `approved: true` on the public insert is also how a
    // spam review reaches a product page unread.
    const route = read('src/app/api/reviews/route.ts');
    expect(route).toMatch(/approved:\s*false/);
    expect(route).not.toMatch(/approved:\s*true/);
  });
});
