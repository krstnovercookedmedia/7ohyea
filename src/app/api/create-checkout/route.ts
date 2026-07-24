import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { stripe } from '@/lib/stripe';
import { PRODUCTS, packPrice, packTierLabel } from '@/lib/products';
import { createServiceClient } from '@/lib/supabase';
import { normalizeEmail } from '@/lib/coupons';
import { markCartConverted } from '@/lib/abandonedCart';

export async function POST(req: NextRequest) {
  try {
    const { items, email, name, address, shipping, discount, token, attribution: bodyAttr } = await req.json();

    // Merge the HttpOnly first-touch cookie (authoritative) over the client payload.
    let cookieAttr: Record<string, string> = {};
    const rawCookie = req.cookies.get('first_touch_source')?.value;
    if (rawCookie) {
      try { cookieAttr = JSON.parse(decodeURIComponent(rawCookie)); } catch {}
    }
    const attribution = { ...(bodyAttr || {}), ...cookieAttr };

    const lineItems = items.map(({ id, qty, pack = 1 }: { id: string; qty: number; pack?: number }) => {
      const p = PRODUCTS.find(x => x.id === id);
      if (!p) throw new Error(`Product not found: ${id}`);
      // Price is always recomputed server-side from the product + pack tier —
      // never trusted from the client.
      const isPack = pack > 1;
      return {
        price_data: {
          currency: 'cad',
          product_data: {
            name: isPack ? `${p.name} — ${packTierLabel(pack)}` : p.name,
            description: p.sub,
          },
          unit_amount: Math.round(packPrice(p.price, pack) * 100),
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

    // Create a one-time Stripe coupon if a discount is applied
    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    if (discount?.savings > 0) {
      const coupon = await stripe.coupons.create({
        amount_off: Math.round(discount.savings * 100),
        currency: 'cad',
        duration: 'once',
        name: `Promo: ${discount.code}`,
        max_redemptions: 1,
      });
      discounts = [{ coupon: coupon.id }];
    }

    const orderNumber = 'ORD-' + Date.now().toString(36).toUpperCase();
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

    const session = await stripe.checkout.sessions.create({
      payment_method_types: ['card'] as Stripe.Checkout.SessionCreateParams.PaymentMethodType[],
      line_items: lineItems,
      mode: 'payment',
      customer_email: email,
      ...(discounts ? { discounts } : {}),
      success_url: `${siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl}/cart`,
      metadata: {
        order_number: orderNumber,
        customer_name: name,
        items: JSON.stringify(items),
        address: JSON.stringify(address),
        ...(discount ? { discount_code: discount.code, discount_id: discount.id, discount_amount: String(discount.savings) } : {}),
        ...(attribution ? {
          attr_source: String(attribution.source || 'direct').slice(0, 60),
          attr_medium: String(attribution.medium || '').slice(0, 60),
          ...(attribution.campaign ? { attr_campaign: String(attribution.campaign).slice(0, 100) } : {}),
          ...(attribution.referrer ? { attr_referrer: String(attribution.referrer).slice(0, 100) } : {}),
          ...(attribution.landing ? { attr_landing: String(attribution.landing).slice(0, 100) } : {}),
        } : {}),
      },
    });

    if (discount?.code) {
      try {
        const sb = createServiceClient();
        let uid: string | null = null;
        let uemail: string = email || '';
        if (token) { const { data: u } = await sb.auth.getUser(token); if (u?.user) { uid = u.user.id; uemail = u.user.email || uemail; } }
        await sb.from('coupon_redemptions').insert({ code: String(discount.code).toUpperCase(), user_id: uid, email: uemail, norm_email: normalizeEmail(uemail), order_number: orderNumber });
      } catch {}
    }
    // Reached Stripe checkout — stop any pending abandoned-cart reminder.
    await markCartConverted(email);

    return NextResponse.json({ url: session.url, orderNumber });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
