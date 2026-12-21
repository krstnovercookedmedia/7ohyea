import { sendEmail, escapeHtml } from './email';
import { renderEmail, rawHtml } from './emailTemplates';
import { trackingUrl } from './tracking';

// The "your order has shipped" email — ONE implementation, called from both
// places an order becomes fulfilled.
//
// 🔴 It used to live inline in the orders PATCH only, and buying a label does
// not go through that route: `/api/admin/shipping` writes
// `fulfillment_status: 'fulfilled'` straight to Supabase. A direct table write
// runs no application code, so **every order fulfilled by buying a label got no
// shipped email at all** — no tracking number, no link, nothing. The comment
// beside that write even claimed it "triggers the shipped email", which is how
// it survived: the note asserted the behaviour instead of the code providing
// it. Found 2026-09-12 by a real end-to-end test order.
//
// ⚠️ The manual "Enter tracking by hand" path DID work, because that one goes
// through the PATCH — which is exactly why this looked fine whenever anyone
// checked it, and failed on the path a customer's parcel actually takes.

export interface ShippedOrder {
  email?: string | null;
  order_number?: string | null;
  carrier?: string | null;
  tracking_number?: string | null;
}

/**
 * Send it. Returns false when there was nobody to send to or the provider
 * refused — `sendEmail` returns false rather than throwing, so a caller that
 * assumes success is the shape this codebase keeps getting wrong.
 *
 * Never throws: the postage is already bought by the time this runs, and an
 * email failure must not take down the response that tells the admin the label
 * was purchased.
 */
export async function sendShippedEmail(o: ShippedOrder | null | undefined): Promise<boolean> {
  const to = String(o?.email || '').trim();
  if (!to) return false;

  const tn = String(o?.tracking_number || '').trim();
  const carrier = String(o?.carrier || '').trim();

  // 🔴 **Both values are ESCAPED, because both are typed by a person.** A label
  // purchase fills them from the carrier's response, but "Already shipped it
  // yourself? Enter tracking by hand" is a supported workflow and writes
  // whatever is in the box — so these are free text arriving in an email the
  // customer opens. The URL is escaped too: it lands in an `href`, where a
  // stray quote closes the attribute and everything after it becomes markup.
  const tnHtml = escapeHtml(tn);
  const carrierHtml = escapeHtml(carrier);

  // With a tracking number the customer gets the number AND a link; without
  // one they are told it is coming rather than being shown an empty box. A
  // label purchase always has one, but "Mark as shipped" by hand may not.
  const trackingBlock = tn
    ? `<p style="margin:0 0 6px;color:#374151">Tracking number:</p>
       <p style="margin:0 0 18px;font-family:monospace;font-weight:700;color:#111">${tnHtml}</p>
       <p style="margin:0 0 14px"><a href="${escapeHtml(trackingUrl(carrier, tn))}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">Track your package →</a></p>
       <p style="margin:0;color:#6b7280;font-size:13px;line-height:1.6">Tracking usually goes live once ${carrierHtml || 'the carrier'} scans the parcel, which can take up to a business day. It is normal for the link to show nothing before then.</p>`
    : `<p style="margin:0;color:#374151">Your tracking number will follow shortly.</p>`;

  try {
    const shipped = await renderEmail('shipped', {
      orderNumber: String(o?.order_number || ''),
      // ⚠️ Read off the order, never a literal. The store ships Canada Post,
      // Purolator and UPS, and a hardcoded carrier here would name the wrong
      // one on most parcels.
      carrierText: carrier ? ` via ${carrier}` : '',
      // `rawHtml`, because this one IS markup — assembled above, with every
      // person-typed value escaped on the way in.
      trackingBlock: rawHtml(trackingBlock),
    });
    return await sendEmail(to, shipped.subject, shipped.html, undefined, { kind: 'shipped', orderNumber: o?.order_number });
  } catch {
    return false;
  }
}
