import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, orderItemsHtml, emailWrapper } from '@/lib/email';
import { PRODUCTS } from '@/lib/products';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = createServiceClient();
    const orderNumber = 'ORD-' + Date.now().toString(36).toUpperCase();

    const attr = body.attribution || {};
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

    if (body.discount_code) {
      await supabase.rpc('increment_discount_uses', { code_val: body.discount_code });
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

export async function GET() {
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
    return NextResponse.json({ order: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
