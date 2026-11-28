// Starter copy for /admin -> Campaigns -> "Start from a template".
//
// Owner-approved 2026-11-28 brief, item 7c: "New [product] or restock", plus an
// optional "Retired product follow-up". Each one is a plain, short note the
// owner edits before sending — the [BRACKETED] parts are placeholders, never
// meant to go out as written.
//
// What these deliberately DO NOT carry, and why:
// - No unsubscribe link and no "research use only" line. `campaignHtml()` in
//   campaign.ts appends both to every campaign (the signed one-click
//   unsubscribe and "For laboratory and research use only."), and
//   `emailWrapper()` adds the sender name and CASL mailing address. Writing
//   them here as well would print them twice in every email. The test asserts
//   the composed output carries the line, which is the property that matters.
// - No discount, code or offer. The brief bans them, and the campaign form has
//   its own optional code field if the owner ever decides otherwise.
// - No effect, dose or health wording — research-use-only positioning.
//
// ⚠️ Client-safe: the admin panel renders this. Its one import is the
// import-free site config.
import { SITE } from '@/config/site';

export const SITE_ORIGIN = 'https://7ohyea.ca';
// Lot COAs are requested by email (owner, 2026-11-28: "say something like
// email [the contact address] to request COAs"), the same wording /shop uses. The
// address is SITE.contactEmail, never a literal (contactEmail.test.ts).
export const COA_REQUEST_EMAIL = SITE.contactEmail;

export interface CampaignTemplate {
  key: 'new-product' | 'back-in-stock' | 'retired';
  /** Button label in the admin. */
  label: string;
  subject: string;
  body: string;
}

const P = 'margin:0 0 14px;font-size:15px;line-height:1.6;color:#374151';
const LINK = 'color:#df413f;font-weight:600';

/** One product line + the lot COA line. Shared so the two notes cannot drift. */
function productNote(lead: string): string {
  return `<p style="${P}">${lead}</p>
<p style="${P}"><a href="${SITE_ORIGIN}/product/[PRODUCT ID]" style="${LINK}">${SITE_ORIGIN}/product/[PRODUCT ID]</a></p>
<p style="${P}">Lot COA: email <a href="mailto:${COA_REQUEST_EMAIL}?subject=COA%20request" style="${LINK}">${COA_REQUEST_EMAIL}</a> to request it.</p>`;
}

export const CAMPAIGN_TEMPLATES: readonly CampaignTemplate[] = [
  {
    key: 'new-product',
    label: 'New product',
    subject: 'New in the shop: [PRODUCT NAME]',
    body: productNote('[PRODUCT NAME] is now in the shop.'),
  },
  {
    key: 'back-in-stock',
    label: 'Back in stock',
    subject: 'Back in stock: [PRODUCT NAME]',
    body: productNote('[PRODUCT NAME] is back in stock.'),
  },
  {
    // ⚠️ Campaigns go to the WHOLE subscriber list — there is no "past buyers
    // of X" filter — so this is worded to read sensibly to someone who never
    // bought the product.
    key: 'retired',
    label: 'Retired product',
    subject: '[PRODUCT NAME] has been retired',
    body: `<p style="${P}">[PRODUCT NAME] has been retired and is no longer in the shop.</p>
<p style="${P}">If you have ordered it before, the closest match we carry is [CLOSEST MATCH]:</p>
<p style="${P}"><a href="${SITE_ORIGIN}/7oh-tablets" style="${LINK}">${SITE_ORIGIN}/7oh-tablets</a></p>`,
  },
] as const;

/** Every [PLACEHOLDER] still present in a string — what the owner has yet to edit. */
export function unfilledPlaceholders(s: string): string[] {
  return Array.from(new Set(String(s || '').match(/\[[A-Z][A-Z ]*\]/g) || []));
}

/**
 * Would applying a template throw away something the owner wrote? True when
 * the form holds text that is not simply an untouched template — the admin
 * then asks with confirm() before replacing it. Kept here (pure) rather than
 * inline in the panel so the one property that protects unsaved work is
 * tested directly: an inline version could be reduced to `false` and every
 * wiring assertion would still pass.
 */
export function templateWouldOverwrite(subject: string, body: string): boolean {
  const s = String(subject ?? ''), b = String(body ?? '');
  if (!s.trim() && !b.trim()) return false;
  return !CAMPAIGN_TEMPLATES.some(t => t.subject === s && t.body === b);
}
