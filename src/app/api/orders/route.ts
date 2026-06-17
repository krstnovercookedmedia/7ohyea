import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

async function sendEmail(to: string, subject: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return;
  const from = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject, html }),
  }).catch(() => {});
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = createServiceClient();
    const orderNumber = 'ORD-' + Date.now().toString(36).toUpperCase();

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
    }).select().single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const itemsHtml = (body.items as {id:string;qty:number}[]).map(i => `<li>${i.id} × ${i.qty}</li>`).join('');
    await sendEmail(
      body.email,
      `Your 7OHYEA order is confirmed — ${orderNumber}`,
      `<h2>Order confirmed: ${orderNumber}</h2><p>Hi ${body.name},</p><p>We've received your order.</p><ul>${itemsHtml}</ul><p><strong>Total: $${body.total.toFixed(2)} CAD</strong></p><hr/><h3>Complete your e-Transfer</h3><ul><li><strong>Send to:</strong> marketing7ohyea@gmail.com</li><li><strong>Amount:</strong> $${body.total.toFixed(2)} CAD</li><li><strong>Message:</strong> ${orderNumber}</li></ul><p style="font-size:12px;color:#999">7OHYEA — for laboratory and research use only.</p>`,
    );
    await sendEmail(
      process.env.ADMIN_EMAIL || 'marketing7ohyea@gmail.com',
      `New order: ${orderNumber} — $${body.total.toFixed(2)}`,
      `<h2>New order</h2><p><strong>${orderNumber}</strong> — ${body.name} (${body.email}) — $${body.total.toFixed(2)}</p><ul>${itemsHtml}</ul>`,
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
    const { id, payment_status, fulfillment_status } = await req.json();
    const supabase = createServiceClient();

    const updates: Record<string, string> = {};
    if (payment_status) updates.payment_status = payment_status;
    if (fulfillment_status) updates.fulfillment_status = fulfillment_status;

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
