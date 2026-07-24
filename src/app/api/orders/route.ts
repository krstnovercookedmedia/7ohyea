import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, orderItemsHtml, emailWrapper } from '@/lib/email';
import { requirePerm } from '@/lib/admin-auth';
import { normalizeEmail } from '@/lib/coupons';
import { markCartConverted } from '@/lib/abandonedCart';
import { PRODUCTS } from '@/lib/products';

// Carrier → tracking URL (server-safe copy of the account-page helper).
function trackingUrl(carrier?: string, tracking?: string): string {
  if (!tracking) return '#';
  const t = encodeURIComponent(tracking);
  switch ((carrier || '').toLowerCase()) {
    case 'canada post': return `https://www.canadapost-postescanada.ca/cpotools/apps/track/personal/findByTrackNumber?trackingNumber=${t}`;
    case 'ups':         return `https://www.ups.com/track?tracknum=${t}`;
    case 'fedex':       return `https://www.fedex.com/apps/fedextrack/?tracknumbers=${t}`;
    case 'purolator':   return `https://eshiponline.purolator.com/ShipOnline/Public/Track.aspx?piecePIN=${t}`;
    case 'dhl':         return `https://www.dhl.com/ca-en/home/tracking.html?tracking-id=${t}`;
    default:            return `https://www.google.com/search?q=${encodeURIComponent((carrier ? carrier + ' ' : '') + tracking + ' tracking')}`;
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = createServiceClient();
    const orderNumber = 'ORD-' + Date.now().toString(36).toUpperCase();

    // Authoritative attribution comes from the HttpOnly first-touch cookie set
    // by middleware (edge, ad-blocker-proof); fall back to the client payload.
    let cookieAttr: Record<string, string> = {};
    const rawCookie = req.cookies.get('first_touch_source')?.value;
    if (rawCookie) {
      try { cookieAttr = JSON.parse(decodeURIComponent(rawCookie)); } catch {}
    }
    const attr = { ...(body.attribution || {}), ...cookieAttr };
    const sourceLine = [attr.source, attr.medium && attr.medium !== '(none)' ? `(${attr.medium})` : '', attr.campaign ? `· ${attr.campaign}` : '']
      .filter(Boolean).join(' ') || 'direct';

    const { data, error } = await supabase.from('orders').insert({
      order_number: orderNumber,
      email: body.email,
      name: body.name,
      address: body.address,
      items: body.items,
      subtotal: body.subtotal,
      shipping: body.shipping || 0,
      total: body.total,
      payment_method: 'etransfer',
      payment_status: 'pending',
      ...(body.discount_code ? { discount_code: body.discount_code, discount_amount: body.discount_amount ?? 0 } : {}),
    }).select().single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // They completed checkout — stop any pending abandoned-cart reminder.
    await markCartConverted(body.email);

    // Persist attribution to queryable columns. Best-effort: a returned error
    // (e.g. columns not migrated yet) is ignored so checkout never breaks.
    if (data?.id) {
      await supabase.from('orders').update({
        source: attr.source || 'direct',
        medium: attr.medium || null,
        campaign: attr.campaign || null,
        referrer: attr.referrer || null,
        landing: attr.landing || null,
      }).eq('id', data.id);
    }

    if (body.discount_code) {
      await supabase.rpc('increment_discount_uses', { code_val: body.discount_code });
      let uid: string | null = null;
      let uemail: string = body.email || '';
      if (body.token) {
        const { data: u } = await supabase.auth.getUser(body.token);
        if (u?.user) { uid = u.user.id; uemail = u.user.email || uemail; }
      }
      await supabase.from('coupon_redemptions').insert({
        code: String(body.discount_code).toUpperCase(),
        user_id: uid, email: uemail, norm_email: normalizeEmail(uemail), order_number: orderNumber,
      });
    }

    const enrichedItems = (body.items as { id: string; qty: number }[]).map(item => {
      const product = PRODUCTS.find(p => p.id === item.id);
      return { ...item, name: product?.name || item.id, price: product?.price };
    });
    const itemsTable = orderItemsHtml(enrichedItems);
    const addressLine = [body.address?.street, body.address?.city, body.address?.province, body.address?.postal].filter(Boolean).join(', ');

    await sendEmail(
      body.email,
      `Order received — ${orderNumber}`,
      emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:22px;color:#111">We received your order</h2>
        <p style="margin:0 0 24px;color:#6b7280">Hi ${body.name}, your order is placed. Complete your e-Transfer to confirm it.</p>

        <table style="width:100%;border-collapse:collapse;margin-bottom:20px">${itemsTable}</table>

        <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order number</td><td style="padding:4px 0;text-align:right;font-weight:600;font-family:monospace">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;text-align:right;font-weight:700;font-size:16px">$${body.total.toFixed(2)} CAD</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right;color:#374151">${addressLine}</td></tr>
        </table>

        <div style="background:#fef3c7;border-radius:8px;padding:16px 18px;margin-bottom:24px">
          <p style="margin:0;font-size:14px;color:#b45309;font-weight:600">Action required — send your e-Transfer</p>
          <table style="width:100%;border-collapse:collapse;margin-top:10px">
            <tr><td style="padding:3px 0;font-size:13px;color:#374151;width:90px">Send to</td><td style="padding:3px 0;font-size:13px;font-weight:600">marketing7ohyea@gmail.com</td></tr>
            <tr><td style="padding:3px 0;font-size:13px;color:#374151">Amount</td><td style="padding:3px 0;font-size:13px;font-weight:600">$${body.total.toFixed(2)} CAD</td></tr>
            <tr><td style="padding:3px 0;font-size:13px;color:#374151">Message</td><td style="padding:3px 0;font-size:13px;font-weight:600;font-family:monospace">${orderNumber}</td></tr>
          </table>
        </div>

        <p style="margin:0;font-size:13px;color:#9ca3af">Order will be fulfilled within 1–2 business days of payment. Questions? Reply to this email.</p>
      `),
    );

    await sendEmail(
      process.env.ADMIN_EMAIL || 'marketing7ohyea@gmail.com',
      `New e-transfer order: ${orderNumber} — $${body.total.toFixed(2)} CAD`,
      emailWrapper(`
        <h2 style="margin:0 0 16px;font-size:18px;color:#111">New e-Transfer order (pending payment)</h2>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order</td><td style="padding:4px 0;font-weight:600;font-family:monospace;text-align:right">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Customer</td><td style="padding:4px 0;text-align:right">${body.name}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Email</td><td style="padding:4px 0;text-align:right">${body.email}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;font-weight:700;text-align:right">$${body.total.toFixed(2)} CAD</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right">${addressLine}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Source</td><td style="padding:4px 0;text-align:right;font-weight:600">${sourceLine}</td></tr>
        </table>
        <table style="width:100%;border-collapse:collapse">${itemsTable}</table>
      `),
    );

    return NextResponse.json({ order: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ orders: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const { id, payment_status, fulfillment_status, tracking_number, carrier } = await req.json();
    const supabase = createServiceClient();

    const updates: Record<string, string> = {};
    if (payment_status) updates.payment_status = payment_status;
    if (fulfillment_status) updates.fulfillment_status = fulfillment_status;
    if (tracking_number !== undefined) updates.tracking_number = tracking_number;
    if (carrier !== undefined) updates.carrier = carrier;

    const { data, error } = await supabase
      .from('orders')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // Customer status emails (best-effort — never block the update)
    try {
      const o = data as { email?: string; order_number?: string; total?: number; carrier?: string; tracking_number?: string };
      const btn = (href: string, label: string) =>
        `<a href="${href}" style="display:inline-block;background:#a4122b;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">${label}</a>`;

      if (payment_status === 'paid' && o?.email) {
        await sendEmail(o.email, `Payment received — order ${o.order_number}`, emailWrapper(`
          <h1 style="margin:0 0 12px;font-size:22px;color:#111">Payment received ✓</h1>
          <p style="margin:0 0 10px;color:#374151;line-height:1.6">We've received payment for order <strong>${o.order_number}</strong>. It's now being prepared for shipment — you'll get another email with tracking once it ships.</p>
          <p style="margin:0;color:#374151">Total: <strong>$${Number(o.total || 0).toFixed(2)} CAD</strong></p>
        `));
      }

      if (fulfillment_status === 'fulfilled' && o?.email) {
        const tn = o.tracking_number;
        await sendEmail(o.email, `Your order has shipped — ${o.order_number}`, emailWrapper(`
          <h1 style="margin:0 0 12px;font-size:22px;color:#111">Your order is on its way 📦</h1>
          <p style="margin:0 0 14px;color:#374151;line-height:1.6">Order <strong>${o.order_number}</strong> has shipped${o.carrier ? ` via ${o.carrier}` : ''}.</p>
          ${tn ? `<p style="margin:0 0 6px;color:#374151">Tracking number:</p>
          <p style="margin:0 0 18px;font-family:monospace;font-weight:700;color:#111">${tn}</p>
          <p style="margin:0">${btn(trackingUrl(o.carrier, tn), 'Track your package →')}</p>` :
          `<p style="margin:0;color:#374151">Your tracking number will follow shortly.</p>`}
        `));
      }
    } catch {}

    return NextResponse.json({ order: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
