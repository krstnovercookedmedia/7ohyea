import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { stripe } from '@/lib/stripe';
import { PRODUCTS } from '@/lib/products';

export async function POST(req: NextRequest) {
  try {
    const { items, email, name, address, shipping } = await req.json();

    const lineItems = items.map(({ id, qty }: { id: string; qty: number }) => {
      const p = PRODUCTS.find(x => x.id === id);
      if (!p) throw new Error(`Product not found: ${id}`);
      return {
        price_data: {
          currency: 'cad',
          product_data: { name: p.name, description: p.sub },
          unit_amount: Math.round(p.price * 100),
        },
        quantity: qty,
      };
    });

    if (shipping > 0) {
      lineItems.push({
        price_data: {
          currency: 'cad',
          product_data: { name: 'Shipping' },
          unit_amount: Math.round(shipping * 100),
        },
        quantity: 1,
      });
    }

    const orderNumber = 'ORD-' + Date.now().toString(36).toUpperCase();
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'] as Stripe.Checkout.SessionCreateParams.PaymentMethodType[],
      line_items: lineItems,
      mode: 'payment',
      customer_email: email,
      success_url: `${siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl}/cart`,
      metadata: {
        order_number: orderNumber,
        customer_name: name,
        items: JSON.stringify(items),
        address: JSON.stringify(address),
      },
    });

    return NextResponse.json({ url: session.url, orderNumber });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
