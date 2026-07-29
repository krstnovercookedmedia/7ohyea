import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { stripe } from '@/lib/stripe';
import { packPrice, packTierLabel } from '@/lib/products';
import { getProducts } from '@/lib/productsServer';
import { createServiceClient } from '@/lib/supabase';
import { normalizeEmail, validateDiscount } from '@/lib/coupons';
import { markCartConverted } from '@/lib/abandonedCart';
import { calcTax } from '@/lib/tax';
import { validateShipping } from '@/lib/shipping';
import { resolveUserId, quoteRedemption } from '@/lib/loyalty';

export async function POST(req: NextRequest) {
  try {
    const { items, email, name, address, shipping: claimedShipping, shippingLabel: claimedShippingLabel, discount: claimedDiscount, token, points_redeem: pointsRedeem, attribution: bodyAttr } = await req.json();

    // Merge the HttpOnly first-touch cookie (authoritative) over the client payload.
    let cookieAttr: Record<string, string> = {};
    const rawCookie = req.cookies.get('first_touch_source')?.value;
    if (rawCookie) {
      try { cookieAttr = JSON.parse(decodeURIComponent(rawCookie)); } catch {}
    }
    const attribution = { ...(bodyAttr || {}), ...cookieAttr };

    const catalog = await getProducts();
    let subtotal = 0;
    const lineItems = items.map(({ id, qty, pack = 1 }: { id: string; qty: number; pack?: number }) => {
      const p = catalog.find(x => x.id === id);
      if (!p) throw new Error(`Product not found: ${id}`);
      // Price is always recomputed server-side from the product + pack tier —
      // never trusted from the client.
      const isPack = pack > 1;
      const unitPrice = packPrice(p.price, pack);
      subtotal += unitPrice * qty;
      return {
        price_data: {
          currency: 'cad',
          product_data: {
            name: isPack ? `${p.name} — ${packTierLabel(pack)}` : p.name,
            description: p.sub,
          },
          unit_amount: Math.round(unitPrice * 100),
        },
        quantity: qty,
      };
    });

    // Shipping and discount are re-derived server-side — the client only
    // suggests what it thinks it picked; a tampered "shipping: 0.01" or
    // "savings: 99999" in the request body can't make it any further than here.
    const itemCount = items.reduce((s: number, i: { qty?: number }) => s + (Number(i.qty) || 1), 0);
    const { amount: shipping, label: shippingLabel } = await validateShipping(
      Number(claimedShipping) || 0, claimedShippingLabel, address, itemCount,
    );

    const sbForDiscount = createServiceClient();
    const discountResult = claimedDiscount?.code
      ? await validateDiscount(sbForDiscount, claimedDiscount.code, subtotal, token)
      : null;
    const discount = discountResult?.valid ? discountResult : null;
    const promoSavings = discount && discount.savings > 0 ? discount.savings : 0;

    // Loyalty: resolve the account and quote a points redemption, capped to the
    // real balance and the product subtotal remaining after the promo discount.
    const loyaltyUserId = await resolveUserId(sbForDiscount, token);
    const loyaltyQuote = await quoteRedemption(
      sbForDiscount, loyaltyUserId, Number(pointsRedeem) || 0, Math.max(0, subtotal - promoSavings),
    );
    const pointsDiscount = loyaltyQuote.discount;

    if (shipping > 0) {
      lineItems.push({
        price_data: {
          currency: 'cad',
          product_data: { name: typeof shippingLabel === 'string' && shippingLabel.trim() ? shippingLabel.slice(0, 120) : 'Shipping' },
          unit_amount: Math.round(shipping * 100),
        },
        quantity: 1,
      });
    }

    // Stripe Checkout with direct line items only supports a single discount, so
    // the promo and the points redemption are combined into one coupon.
    let discounts: Stripe.Checkout.SessionCreateParams.Discount[] | undefined;
    const combinedDiscount = promoSavings + pointsDiscount;
    if (combinedDiscount > 0) {
      const nameParts: string[] = [];
      if (promoSavings > 0) nameParts.push(`Promo ${discount!.code}`);
      if (pointsDiscount > 0) nameParts.push(`${loyaltyQuote.points} points`);
      const coupon = await stripe.coupons.create({
        amount_off: Math.round(combinedDiscount * 100),
        currency: 'cad',
        duration: 'once',
        name: (nameParts.join(' + ') || 'Discount').slice(0, 40),
        max_redemptions: 1,
      });
      discounts = [{ coupon: coupon.id }];
    }

    // Prices shown site-wide are tax-exclusive; tax is calculated here (at
    // checkout) from the province on the shipping form and added as its own
    // line item, so it's itemized on the Stripe checkout page.
    const taxInfo = calcTax(Math.max(0, subtotal - promoSavings - pointsDiscount) + (shipping || 0), address?.province);
    if (taxInfo.amount > 0) {
      lineItems.push({
        price_data: {
          currency: 'cad',
          product_data: { name: `Sales tax (${(address?.province || 'BC')} · ${taxInfo.label})` },
          unit_amount: Math.round(taxInfo.amount * 100),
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
      ...(discounts ? { discounts } : {}),
      success_url: `${siteUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${siteUrl}/cart`,
      metadata: {
        order_number: orderNumber,
        customer_name: name,
        tax_amount: String(taxInfo.amount),
        shipping_amount: String(shipping || 0),
        items: JSON.stringify(items),
        address: JSON.stringify(address),
        ...(discount ? { discount_code: discount.code, discount_id: discount.id, discount_amount: String(discount.savings) } : {}),
        ...(loyaltyUserId ? { user_id: loyaltyUserId } : {}),
        ...(loyaltyQuote.points > 0 ? { points_redeemed: String(loyaltyQuote.points), points_discount: String(pointsDiscount) } : {}),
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
        let uid: string | null = null;
        let uemail: string = email || '';
        if (token) { const { data: u } = await sbForDiscount.auth.getUser(token); if (u?.user) { uid = u.user.id; uemail = u.user.email || uemail; } }
        await sbForDiscount.from('coupon_redemptions').insert({ code: String(discount.code).toUpperCase(), user_id: uid, email: uemail, norm_email: normalizeEmail(uemail), order_number: orderNumber });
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
