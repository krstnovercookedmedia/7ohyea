import { NextRequest, NextResponse } from 'next/server';
import { stripe } from '@/lib/stripe';
import { createServiceClient } from '@/lib/supabase';
import { packPrice, packTierLabel } from '@/lib/products';
import { getProducts } from '@/lib/productsServer';
import { sendEmail, orderItemsHtml, emailWrapper } from '@/lib/email';
import { awardOrderPoints } from '@/lib/loyalty';
import Stripe from 'stripe';

export async function POST(req: NextRequest) {
  const body = await req.text();
  const sig = req.headers.get('stripe-signature');

  if (!sig) return NextResponse.json({ error: 'No signature' }, { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(body, sig, process.env.STRIPE_WEBHOOK_SECRET || '');
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const supabase = createServiceClient();

    // Stripe can and does redeliver the same event (retries on a slow/failed
    // response) — without this, a redelivery would insert a second order row
    // and re-send both confirmation emails.
    const { data: existing } = await supabase
      .from('orders')
      .select('id')
      .eq('stripe_session_id', session.id)
      .maybeSingle();
    if (existing) return NextResponse.json({ received: true, duplicate: true });

    const orderNumber = session.metadata?.order_number || ('ORD-' + Date.now().toString(36).toUpperCase());
    const customerName = session.metadata?.customer_name || '';
    const customerEmail = session.customer_email || '';
    const rawItems: { id: string; qty: number; pack?: number }[] = JSON.parse(session.metadata?.items || '[]');
    const address = JSON.parse(session.metadata?.address || '{}');
    const total = (session.amount_total || 0) / 100;
    const shippingAmt = session.metadata?.shipping_amount ? parseFloat(session.metadata.shipping_amount) : 0;
    const taxAmt = session.metadata?.tax_amount ? parseFloat(session.metadata.tax_amount) : 0;
    const discountAmt = session.metadata?.discount_amount ? parseFloat(session.metadata.discount_amount) : 0;
    // Loyalty fields carried through the checkout session metadata.
    const pointsDiscount = session.metadata?.points_discount ? parseFloat(session.metadata.points_discount) : 0;
    const pointsRedeemed = session.metadata?.points_redeemed ? parseInt(session.metadata.points_redeemed, 10) : 0;
    const loyaltyUserId = session.metadata?.user_id || null;
    // Items subtotal, backed out from the total Stripe actually charged
    // (total = subtotal + shipping + tax - promo discount - points discount).
    const subtotal = Math.max(0, total - shippingAmt - taxAmt + discountAmt + pointsDiscount);

    const discountCode = session.metadata?.discount_code;
    const discountAmount = session.metadata?.discount_amount ? parseFloat(session.metadata.discount_amount) : undefined;

    const { data: inserted, error } = await supabase.from('orders').insert({
      order_number: orderNumber,
      email: customerEmail,
      name: customerName,
      address,
      items: rawItems,
      subtotal,
      shipping: shippingAmt,
      tax: taxAmt,
      total,
      payment_method: session.payment_method_types?.[0] === 'card' ? 'card' : 'stripe',
      payment_status: 'paid',
      fulfillment_status: 'unfulfilled',
      stripe_session_id: session.id,
      stripe_payment_intent: typeof session.payment_intent === 'string' ? session.payment_intent : null,
      ...(discountCode ? { discount_code: discountCode, discount_amount: discountAmount ?? 0 } : {}),
      ...(loyaltyUserId ? { user_id: loyaltyUserId } : {}),
      ...(pointsRedeemed > 0 ? { points_redeemed: pointsRedeemed, points_discount: pointsDiscount } : {}),
    }).select().single();

    if (error) {
      console.error('Supabase insert error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    // Stripe orders are paid the instant they exist — award points immediately
    // (earn on net spend + commit any redemption). Idempotent and best-effort.
    if (loyaltyUserId && inserted) {
      try { await awardOrderPoints(supabase, inserted); } catch (e) { console.error('loyalty award error:', e); }
    }

    if (session.metadata?.discount_code) {
      await supabase.rpc('increment_discount_uses', { code_val: session.metadata.discount_code });
    }

    // Build enriched item list with product names and prices
    const catalog = await getProducts();
    const enrichedItems = rawItems.map(item => {
      const product = catalog.find(p => p.id === item.id);
      const pk = item.pack ?? 1;
      const name = product
        ? (pk > 1 ? `${product.name} — ${packTierLabel(pk)}` : product.name)
        : item.id;
      return { ...item, name, price: product ? packPrice(product.price, pk) : undefined };
    });

    const itemsTable = orderItemsHtml(enrichedItems);
    const addressLine = [address.street, address.city, address.province, address.postal].filter(Boolean).join(', ');

    // Customer confirmation email
    await sendEmail(
      customerEmail,
      `Order confirmed — ${orderNumber}`,
      emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:22px;color:#111">Your order is confirmed</h2>
        <p style="margin:0 0 24px;color:#6b7280">Hi ${customerName}, your payment went through and we're preparing your order.</p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:20px">
          ${itemsTable}
        </table>

        <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
          <tr>
            <td style="padding:4px 0;color:#6b7280;font-size:14px">Order number</td>
            <td style="padding:4px 0;text-align:right;font-weight:600;font-family:monospace">${orderNumber}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#6b7280;font-size:14px">Subtotal</td>
            <td style="padding:4px 0;text-align:right">$${subtotal.toFixed(2)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#6b7280;font-size:14px">Shipping</td>
            <td style="padding:4px 0;text-align:right">$${shippingAmt.toFixed(2)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#6b7280;font-size:14px">Tax</td>
            <td style="padding:4px 0;text-align:right">$${taxAmt.toFixed(2)}</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#6b7280;font-size:14px">Total paid</td>
            <td style="padding:4px 0;text-align:right;font-weight:700;font-size:16px">$${total.toFixed(2)} CAD</td>
          </tr>
          <tr>
            <td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td>
            <td style="padding:4px 0;text-align:right;color:#374151">${addressLine}</td>
          </tr>
        </table>

        <div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
          <p style="margin:0;font-size:14px;color:#0f6e47;font-weight:600">Payment received ✓</p>
          <p style="margin:6px 0 0;font-size:13px;color:#374151">Orders are typically fulfilled within 1–2 business days. You'll receive a shipping notification once dispatched.</p>
        </div>

        <p style="margin:0;font-size:13px;color:#9ca3af">Questions? Reply to this email or contact us at marketing7ohyea@gmail.com</p>
      `),
    );

    // Admin notification
    await sendEmail(
      process.env.ADMIN_EMAIL || 'marketing7ohyea@gmail.com',
      `New paid order: ${orderNumber} — $${total.toFixed(2)} CAD`,
      emailWrapper(`
        <h2 style="margin:0 0 16px;font-size:18px;color:#111">New Stripe order</h2>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order</td><td style="padding:4px 0;font-weight:600;font-family:monospace;text-align:right">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Customer</td><td style="padding:4px 0;text-align:right">${customerName}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Email</td><td style="padding:4px 0;text-align:right">${customerEmail}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;font-weight:700;text-align:right">$${total.toFixed(2)} CAD</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right">${addressLine}</td></tr>
        </table>
        <table style="width:100%;border-collapse:collapse">${itemsTable}</table>
      `),
    );
  }

  return NextResponse.json({ received: true });
}
