import { NextRequest, NextResponse } from 'next/server';
import { requirePerm } from '@/lib/admin-auth';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail } from '@/lib/email';
import { orderPlacedEmail } from '@/lib/orderEmails';
import { renderEmail } from '@/lib/emailTemplates';
import { sendShippedEmail } from '@/lib/shippedEmail';
import { getProducts } from '@/lib/productsServer';
import { isOrderEmailKind, type OrderEmailKind } from '@/lib/emailLog';
import { reportError } from '@/lib/report';

// What the store emailed about one order, and a way to send it again.
//
// 🔴 **Why it exists.** Kyle, 2026-09-18: *"still getting too many people not
// getting their confirmation/tracking emails"*. Once `email_log` records what
// went out, the missing half is a way to ACT on it — otherwise the answer to a
// customer saying "I never got my tracking" is still "place the order again" or
// nothing at all.
//
// 🔑 **Gated on `orders`, not a new section.** Permissions are baked into the
// session token at login, so a brand-new section is invisible to every admin
// already signed in until they are re-granted it and sign out and back in.
// `orders` is also the honest match: whoever can see the order and buy its
// label is who should be able to re-send its receipt.

export const dynamic = 'force-dynamic';

// Everything the order emails need to rebuild themselves, plus the two status
// columns the guards below read.
const COLUMNS = 'order_number, email, name, items, subtotal, shipping, tax, total, address, payment_method, notes, carrier, tracking_number, fulfillment_status, payment_status';

/**
 * Whether this order is in a state where that email would be TRUE.
 *
 * 🔴 The mistake a button beside a row invites. "Your order has been processed"
 * for a parcel nobody has packed, or "payment received" for money that has not
 * arrived, is worse than no email at all — the customer stops waiting, or stops
 * paying. A re-send is a recovery, not a way to assert a state the order is not
 * in.
 *
 * ⚠️ `order_confirmation` has no precondition on purpose: the order exists, so
 * the receipt is true the moment it was placed.
 */
function refuseReason(kind: OrderEmailKind, o: Record<string, unknown>): string | null {
  if (kind === 'shipped' && o.fulfillment_status !== 'fulfilled') {
    return 'That order has not been fulfilled, so a shipping email would tell the customer something that is not true yet.';
  }
  if (kind === 'payment_received' && o.payment_status !== 'paid') {
    return 'That order is not marked paid, so a payment-received email would tell the customer something that is not true yet.';
  }
  return null;
}

/** The email trail for one order, newest first. */
export async function GET(req: NextRequest) {
  // ⚠️ `requirePerm` returns a BOOLEAN, not a response. Written as
  // `const denied = requirePerm(...); if (denied) return denied;` it inverts:
  // an authorised admin returns `true` instead of the data, and an
  // unauthorised one falls straight through to the query. Caught by the
  // `inquiries.test.ts` sweep, which is exactly the shape it exists for.
  if (!requirePerm(req, 'orders')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const orderNumber = (req.nextUrl.searchParams.get('orderNumber') || '').trim();
  if (!orderNumber) return NextResponse.json({ error: 'orderNumber is required' }, { status: 400 });

  const sb = createServiceClient();
  const { data, error } = await sb
    .from('email_log')
    .select('id, created_at, kind, to_email, subject, status, provider_id, error')
    .eq('order_number', orderNumber)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    // 🔴 A missing table and an empty trail are different answers and must not
    // share one. Reported as "no emails were sent" — which is exactly the
    // conclusion the panel is there to test — an unapplied migration would
    // have the admin re-sending mail the customer already has.
    const needsMigration = /email_log/i.test(error.message) && /(does not exist|schema cache)/i.test(error.message);
    return NextResponse.json(
      { error: error.message, needsMigration, migration: '2026_09_email_log.sql' },
      { status: needsMigration ? 200 : 500 },
    );
  }
  return NextResponse.json({ emails: data || [] });
}

/**
 * Re-send one of an order's emails.
 *
 * 🔴 **The content comes from the ORDER ROW, never from the request.** The body
 * carries an order number and which email to send, and nothing else — so an
 * admin session cannot use this to send arbitrary HTML from the store's own
 * DKIM-signed domain. That is the same property the campaign test-send has, and
 * the same rule as the checkout subtotal and the parcel weight: the client says
 * *which*, the database says *what*.
 *
 * 🔴 **Rebuilt, not replayed.** Storing the rendered HTML would make a re-send
 * byte-identical, and it would also mean 20 KB a row — hundreds of megabytes a
 * year for an audit trail. Rebuilding additionally makes the re-send *better*
 * than the original in the case that matters most: a shipped email re-sent
 * after a tracking number was added now carries it, where a replay would send
 * the same empty box again.
 */
export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'orders')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { orderNumber?: unknown; kind?: unknown };
  try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid body' }, { status: 400 }); }

  const orderNumber = String(body.orderNumber || '').trim();
  const kind = body.kind;
  if (!orderNumber) return NextResponse.json({ error: 'orderNumber is required' }, { status: 400 });
  // ⚠️ An allow-list, not a cast. `TemplateKey` also covers `password_reset`
  // and `member_invite`, and a password reset mints a credential-bearing link —
  // firing one at a customer from an order row is not something an order
  // permission should buy.
  if (!isOrderEmailKind(kind)) {
    return NextResponse.json({ error: 'Not a re-sendable email for an order' }, { status: 400 });
  }

  const sb = createServiceClient();
  // `.maybeSingle()`, so "no such order" and "the database is unreachable" are
  // different answers — the `/api/blog/[slug]` rule.
  const { data: order, error } = await sb.from('orders').select(COLUMNS).eq('order_number', orderNumber).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!order) return NextResponse.json({ error: `No order ${orderNumber}` }, { status: 404 });

  const to = String((order as { email?: string }).email || '').trim();
  if (!to) return NextResponse.json({ error: 'That order has no email address on it.' }, { status: 400 });

  const refuse = refuseReason(kind, order as Record<string, unknown>);
  if (refuse) return NextResponse.json({ error: refuse }, { status: 400 });

  try {
    const sent = await sendOne(kind, order as Record<string, unknown>, to, orderNumber);
    if (!sent) {
      // `sendEmail` returns false rather than throwing — the shape this repo
      // keeps getting wrong. Reporting success here would tell the admin the
      // customer has their tracking when the provider refused it, which is the
      // precise failure this whole feature exists to make visible.
      return NextResponse.json(
        { error: 'The email provider refused it. Check Settings → Errors for the reason.' },
        { status: 502 },
      );
    }
    return NextResponse.json({ ok: true, to });
  } catch (e) {
    await reportError('admin.order_email', e, { detail: { orderNumber, kind } });
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not send' }, { status: 500 });
  }
}

async function sendOne(
  kind: OrderEmailKind,
  order: Record<string, unknown>,
  to: string,
  orderNumber: string,
): Promise<boolean> {
  if (kind === 'shipped') {
    // The same one implementation both fulfilment paths use, so a re-send says
    // exactly what the original said.
    return sendShippedEmail(order as Parameters<typeof sendShippedEmail>[0]);
  }

  if (kind === 'payment_received') {
    const paid = await renderEmail('payment_received', {
      orderNumber,
      total: Number(order.total ?? 0).toFixed(2),
    });
    return sendEmail(to, paid.subject, paid.html, undefined, { kind: 'payment_received', orderNumber });
  }

  // order_confirmation — the catalogue is needed to name and price the lines,
  // and it is read SERVER-SIDE for the reason every other order-line call site
  // reads it server-side: a body-supplied product would let the receipt claim
  // something the order does not contain.
  const catalog = await getProducts();
  const placed = await orderPlacedEmail(order, catalog);
  return sendEmail(to, placed.subject, placed.html, undefined, { kind: 'order_confirmation', orderNumber });
}
