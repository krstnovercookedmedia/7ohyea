// "Reply" links for a form inquiry in /admin → Messages → Form inquiries.
//
// Client, 2026-09-30: *"add a button where the admin would automatically be
// redirected to the email of the inquirer to make a reply"*. The address was
// already on each card as a small mailto link, which read as data rather than
// as the thing to press.
//
// 🔴 **Two links, because a bare mailto can do NOTHING.** `mailto:` opens the
// computer's default mail app, and on a machine that has never set one up
// (common for someone who lives in Gmail in a browser) the click does nothing
// at all — the button looks broken. The store's inbox IS Gmail
// (`SITE.contactEmail`), so a Gmail compose link is offered beside it and is
// the one that works in a browser without any setup.
//
// ⚠️ **The address is checked before it goes into a URL.** It came from a
// public form. `/api/contact` validates it, but a row that predates that — or
// one written some other way — carrying `?`, `&`, `#` or whitespace would let
// the "address" rewrite the subject or add recipients. No link is better than
// one that emails somebody else.
//
// ⚠️ **The quoted message is capped.** Mail clients and browsers truncate long
// mailto URLs (some near 2,000 characters), and a cut-off URL can lose the
// closing of an encoded sequence and open a blank draft. The admin can see the
// whole message on the card; the quote is context, not the record.
//
// Import-free — the admin panel is a client component.

export interface InquiryForReply {
  email: string;
  name?: string | null;
  subject?: string | null;
  message?: string | null;
  type?: string | null;
  created_at?: string | null;
}

export const REPLY_QUOTE_MAX = 800;

const SAFE_EMAIL = /^[^\s@?&#<>"'%,;:/\\]+@[^\s@?&#<>"'%,;:/\\]+\.[^\s@?&#<>"'%,;:/\\]+$/;

export function replyAddress(email: string | null | undefined): string | null {
  const e = (email || '').trim();
  return SAFE_EMAIL.test(e) ? e : null;
}

export function replySubject(r: InquiryForReply): string {
  const base = (r.subject || '').trim()
    || (r.type === 'wholesale' ? 'your wholesale inquiry'
      : r.type === 'partner' ? 'your partner application'
        : 'your message');
  // Don't stack "Re: Re:" when the customer's own subject already carries it.
  return /^re:/i.test(base) ? base : `Re: ${base}`;
}

export function replyBody(r: InquiryForReply): string {
  const first = (r.name || '').trim().split(/\s+/)[0];
  const msg = (r.message || '').trim();
  const clipped = msg.length > REPLY_QUOTE_MAX ? msg.slice(0, REPLY_QUOTE_MAX).trimEnd() + ' […]' : msg;
  const quoted = clipped.split(/\r?\n/).map((l) => `> ${l}`).join('\n');
  const greeting = first ? `Hi ${first},` : 'Hi,';
  return `${greeting}\n\n\n\n---\n${r.name?.trim() || 'You'} wrote:\n${quoted}\n`;
}

/** `mailto:` link, or null when the address is not safe to put in a URL. */
export function mailtoReplyHref(r: InquiryForReply): string | null {
  const to = replyAddress(r.email);
  if (!to) return null;
  return `mailto:${to}?subject=${encodeURIComponent(replySubject(r))}&body=${encodeURIComponent(replyBody(r))}`;
}

/** Gmail compose link, or null when the address is not safe to put in a URL. */
export function gmailReplyHref(r: InquiryForReply): string | null {
  const to = replyAddress(r.email);
  if (!to) return null;
  const q = new URLSearchParams({ view: 'cm', fs: '1', to, su: replySubject(r), body: replyBody(r) });
  return `https://mail.google.com/mail/?${q.toString()}`;
}
