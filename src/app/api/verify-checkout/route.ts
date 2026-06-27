import { NextRequest, NextResponse } from 'next/server';
import { stripe } from '@/lib/stripe';

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('session_id');

  if (!sessionId) {
    return NextResponse.json({ error: 'No session ID' }, { status: 400 });
  }

  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    return NextResponse.json({
      status: session.payment_status,
      orderNumber: session.metadata?.order_number,
      email: session.customer_email,
      total: (session.amount_total || 0) / 100,
    });
  } catch {
    return NextResponse.json({ status: 'unknown' });
  }
}
