/**
 * "Notify me when it's back" — the shared, pure half.
 *
 * Owner's to-do, 2026-10-22: a restock signup on out-of-stock products. Before
 * this a sold-out product page offered nothing at all: the customer who wanted
 * it most had no way to be told, and left.
 *
 * Three pieces, deliberately decoupled:
 *   - the product page asks (`RestockNotify.tsx` → `/api/restock-alert`);
 *   - the request is a ROW (`restock_alerts`, `2026_10_restock_alerts.sql`);
 *   - an hourly cron (`/api/cron/restock-alerts`) emails every pending row
 *     whose product is buyable again.
 *
 * 🔴 A CRON, NOT A HOOK IN THE PRODUCT SAVE. Stock comes back several ways —
 * the Stock qty field, unticking a sold-out pack, a cancelled order releasing a
 * reservation, a direct SQL fix — and only one of them passes through the
 * admin's PATCH. A cron that asks "is it buyable NOW?" catches all of them and
 * cannot be skipped by the next path somebody adds.
 *
 * 🔴 It is NOT a newsletter signup and never adds anybody to `subscribers`.
 * The customer asked for ONE email about ONE product; reading that as consent
 * to campaigns is the exact over-reach CASL forbids.
 *
 * Import-free, because the client form reads `RESTOCK_COPY`.
 */

/** Give up on an address after this many refused sends. */
export const RESTOCK_MAX_ATTEMPTS = 3;

/** Per cron run, so one hourly run cannot exceed its own time budget. */
export const RESTOCK_MAX_PER_RUN = 200;

export const RESTOCK_COPY = {
  heading: 'Get an email when it’s back',
  fine: 'One email when this product is back in stock — not a newsletter signup.',
  done: "Done — we'll email you once, when it's back in stock.",
};

export function restockSubject(productName: string): string {
  return `Back in stock: ${productName}`;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * The email body, to be passed through `emailWrapper()`.
 *
 * ⚠️ It promises nothing about QUANTITY or how long it will last: stock can sell
 * out again between the send and the click, and "plenty left" would be a claim
 * the store cannot see from here.
 */
// The page every COA link on the site already points at (owner-approved
// 2026-11-28 brief). Absolute because it is rendered in an email.
const COA_GUIDE_URL = 'https://7ohyea.ca/blog/how-to-read-coa';

export function restockEmailHtml(productName: string, productUrl: string): string {
  const name = esc(productName);
  const url = esc(productUrl);
  return `
      <h1 style="margin:0 0 14px;font-size:21px;font-weight:700;color:#111827">${name} is back in stock</h1>
      <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151">
        You asked us to let you know when this was available again. It is now.
      </p>
      <p style="margin:0 0 20px">
        <a href="${url}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:8px">View ${name} &rarr;</a>
      </p>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.6;color:#374151">
        COA guide: <a href="${COA_GUIDE_URL}" style="color:#df413f;font-weight:600">${COA_GUIDE_URL}</a>
      </p>
      <p style="margin:0;padding-top:18px;border-top:1px solid #e5e7eb;font-size:11.5px;color:#9ca3af;line-height:1.5">
        This is the one email you asked for on our product page. You have not been added to any mailing list.
        For laboratory and research use only.
      </p>`;
}

/** Is a request still waiting to be sent? */
export function isPending(row: { notified_at: string | null; attempts: number | null }): boolean {
  return !row.notified_at && (row.attempts ?? 0) < RESTOCK_MAX_ATTEMPTS;
}
