import { reserveStock, releaseStock } from '@/lib/stock';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, orderItemsHtml, emailWrapper, adminEmail } from '@/lib/email';
import { renderEmail } from '@/lib/emailTemplates';
import { requirePerm } from '@/lib/admin-auth';
import { normalizeEmail, validateDiscount } from '@/lib/coupons';
import { markCartConverted } from '@/lib/abandonedCart';
import { packPrice } from '@/lib/products';
import { getProducts } from '@/lib/productsServer';
import { SITE } from '@/config/site';
import { calcTax } from '@/lib/tax';
import { validateShipping } from '@/lib/shipping';
import { resolveUserId, quoteRedemption, awardOrderPoints, reverseOrderPoints, getPointsBalance, getLoyaltyConfig } from '@/lib/loyalty';
import { reportError } from '@/lib/report';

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
  const limited = await enforce(req, LIMITS.order);
  if (limited) return limited;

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

    // Nothing money-related is trusted from the client here — subtotal is
    // rebuilt from the real catalog, shipping is re-quoted, the discount is
    // re-validated against the DB, and tax is computed last from all of that.
    const items = (body.items || []) as { id: string; qty: number; pack?: number }[];
    const catalog = await getProducts();
    let subtotal = 0;
    for (const { id, qty, pack = 1 } of items) {
      const p = catalog.find(x => x.id === id);
      if (!p) return NextResponse.json({ error: `Product not found: ${id}` }, { status: 400 });
      subtotal += packPrice(p.price, pack) * qty;
    }

    const itemCount = items.reduce((s, i) => s + (Number(i.qty) || 1), 0);
    const { amount: shipping } = await validateShipping(Number(body.shipping) || 0, undefined, body.address, itemCount);

    const discountResult = body.discount_code
      ? await validateDiscount(supabase, body.discount_code, subtotal, body.token)
      : null;
    const discount = discountResult?.valid ? discountResult : null;
    const discountAmount = discount?.savings || 0;

    // Loyalty: resolve the account (account holders only) and quote a points
    // redemption, capped to the real balance and the remaining product subtotal.
    // The points aren't deducted from the ledger yet — that happens only once the
    // order is marked paid (see PATCH → awardOrderPoints).
    const loyaltyUserId = await resolveUserId(supabase, body.token);
    const loyaltyQuote = await quoteRedemption(
      supabase, loyaltyUserId, Number(body.points_redeem) || 0, Math.max(0, subtotal - discountAmount),
    );
    const pointsDiscount = loyaltyQuote.discount;

    // Referral code the shopper entered (validated when the order is paid, not
    // here — a stored code that never resolves simply never pays out).
    const referralCode = typeof body.referral_code === 'string' ? body.referral_code.trim().slice(0, 32) : '';

    const taxAmount = calcTax(Math.max(0, subtotal - discountAmount - pointsDiscount) + shipping, body.address?.province).amount;
    const total = subtotal + shipping - discountAmount - pointsDiscount + taxAmount;

    // Payment method the customer chose. All three place the order first, then
    // pay — card via the Square link, the others per their on-screen
    // instructions. Default to e-Transfer if unspecified.
    const paymentMethod: 'card' | 'etransfer' | 'crypto' =
      ['card', 'etransfer', 'crypto'].includes(body.payment_method) ? body.payment_method : 'etransfer';
    const methodLabel = paymentMethod === 'card' ? 'card' : paymentMethod === 'crypto' ? 'crypto' : 'e-Transfer';

    // Reserve stock before the order exists, so two people racing for the last
    // unit can't both succeed. Untracked products (stock NULL) are unaffected.
    const reserved = await reserveStock(supabase, items);
    if (!reserved.ok) {
      const p = catalog.find(x => x.id === reserved.failedId);
      const name = p?.name || reserved.failedId;
      return NextResponse.json({
        error: reserved.available
          ? `Only ${reserved.available} left of ${name}. Please reduce the quantity and try again.`
          : `${name} just sold out. Please remove it from your cart and try again.`,
      }, { status: 409 });
    }

    const { data, error } = await supabase.from('orders').insert({
      order_number: orderNumber,
      email: body.email,
      name: body.name,
      address: body.address,
      items: body.items,
      subtotal,
      shipping,
      tax: taxAmount,
      total,
      payment_method: paymentMethod,
      payment_status: 'pending',
      ...(discount ? { discount_code: discount.code, discount_amount: discountAmount } : {}),
      ...(loyaltyUserId ? { user_id: loyaltyUserId } : {}),
      ...(loyaltyQuote.points > 0 ? { points_redeemed: loyaltyQuote.points, points_discount: pointsDiscount } : {}),
      ...(referralCode ? { referral_code: referralCode } : {}),
    }).select().single();

    if (error) {
      // The reservation already happened, so it has to be undone or those units
      // are stranded — invisibly, since nothing else would ever release them.
      await releaseStock(supabase, items);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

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

    if (discount) {
      await supabase.rpc('increment_discount_uses', { code_val: discount.code });
      let uid: string | null = null;
      let uemail: string = body.email || '';
      if (body.token) {
        const { data: u } = await supabase.auth.getUser(body.token);
        if (u?.user) { uid = u.user.id; uemail = u.user.email || uemail; }
      }
      await supabase.from('coupon_redemptions').insert({
        code: discount.code!.toUpperCase(),
        user_id: uid, email: uemail, norm_email: normalizeEmail(uemail), order_number: orderNumber,
      });
    }

    const enrichedItems = (body.items as { id: string; qty: number }[]).map(item => {
      const product = catalog.find(p => p.id === item.id);
      return { ...item, name: product?.name || item.id, price: product?.price };
    });
    const itemsTable = orderItemsHtml(enrichedItems);
    const addressLine = [body.address?.street, body.address?.city, body.address?.province, body.address?.postal].filter(Boolean).join(', ');

    if (paymentMethod === 'etransfer') {
      const confirm = await renderEmail('order_confirmation', {
        name: body.name,
        orderNumber,
        itemsTable,
        subtotal: subtotal.toFixed(2),
        shippingAmt: shipping.toFixed(2),
        taxAmt: taxAmount.toFixed(2),
        total: total.toFixed(2),
        addressLine,
        etransferEmail: SITE.etransferEmail,
      });
      await sendEmail(body.email, confirm.subject, confirm.html);
    } else {
      // Card / crypto: an order-received email with the matching next step.
      const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://7ohyea.vercel.app';
      const payBlock = paymentMethod === 'card'
        ? `<div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
             <p style="margin:0 0 8px;font-size:14px;color:#0f6e47;font-weight:600">Complete your card payment</p>
             <p style="margin:0 0 12px;font-size:13px;color:#374151;line-height:1.55">Pay <strong>$${total.toFixed(2)} CAD</strong> on our secure card page — enter your order total as the amount. Your statement will show <strong>&ldquo;Ember Peaks Inc.&rdquo;</strong></p>
             <a href="${siteUrl}/pay" style="display:inline-block;background:#a4122b;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px">Pay $${total.toFixed(2)} by card →</a>
           </div>`
        : `<div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
             <p style="margin:0 0 8px;font-size:14px;color:#0f6e47;font-weight:600">Complete your crypto payment</p>
             <p style="margin:0;font-size:13px;color:#374151;line-height:1.55">Convert <strong>$${total.toFixed(2)} CAD</strong> to USD and send it to the wallet shown on your order screen, then email <strong>${SITE.etransferEmail}</strong> with your order number <strong>${orderNumber}</strong> so we can confirm it.</p>
           </div>`;
      await sendEmail(body.email, `Order received — ${orderNumber}`, emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:22px;color:#111">We received your order</h2>
        <p style="margin:0 0 24px;color:#6b7280">Hi ${body.name}, your order is placed. Complete your payment to confirm it.</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px">${itemsTable}</table>
        <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order number</td><td style="padding:4px 0;text-align:right;font-weight:600;font-family:monospace">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;text-align:right;font-weight:700;font-size:16px">$${total.toFixed(2)} CAD</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right;color:#374151">${addressLine}</td></tr>
        </table>
        ${payBlock}
        <p style="margin:0;font-size:13px;color:#9ca3af">Order will be fulfilled within 1–2 business days of payment. Questions? Reply to this email.</p>
      `));
    }

    const adminTo = adminEmail();
    if (adminTo) await sendEmail(
      adminTo,
      `New ${methodLabel} order: ${orderNumber} — $${total.toFixed(2)} CAD`,
      emailWrapper(`
        <h2 style="margin:0 0 16px;font-size:18px;color:#111">New ${methodLabel} order (pending payment)</h2>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order</td><td style="padding:4px 0;font-weight:600;font-family:monospace;text-align:right">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Customer</td><td style="padding:4px 0;text-align:right">${body.name}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Email</td><td style="padding:4px 0;text-align:right">${body.email}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Subtotal</td><td style="padding:4px 0;text-align:right">$${subtotal.toFixed(2)}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Shipping</td><td style="padding:4px 0;text-align:right">$${shipping.toFixed(2)}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Tax</td><td style="padding:4px 0;text-align:right">$${taxAmount.toFixed(2)}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;font-weight:700;text-align:right">$${total.toFixed(2)} CAD</td></tr>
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

    // Points are earned (and any redemption committed) the moment payment lands.
    // Idempotent, so re-saving an already-paid order won't double-award. If the
    // order is later refunded or cancelled, reverse the ledger so the customer
    // keeps neither the points they earned nor the ones they redeemed.
    let pointsEmailBlock = '';
    if (payment_status === 'paid' && data) {
      try {
        await awardOrderPoints(supabase, data);
        const uid = (data as { user_id?: string | null }).user_id;
        if (uid) {
          const cfg = await getLoyaltyConfig(supabase);
          if (cfg.enabled) {
            const { data: earnRow } = await supabase
              .from('loyalty_points').select('points').eq('order_id', id).eq('type', 'earn').maybeSingle();
            const earned = Number(earnRow?.points) || 0;
            const balance = await getPointsBalance(supabase, uid);
            if (earned > 0 || balance > 0) {
              pointsEmailBlock = `<div style="background:#f4f2f3;border-radius:8px;padding:14px 18px;margin:0 0 20px">
                <p style="margin:0;font-size:14px;color:#8f1320;font-weight:700">${earned > 0 ? `You earned ${earned} loyalty point${earned === 1 ? '' : 's'}` : 'Loyalty points'}</p>
                <p style="margin:4px 0 0;font-size:13px;color:#374151">Balance: <strong>${balance} point${balance === 1 ? '' : 's'}</strong> — worth <strong>$${(balance * cfg.redeemRate).toFixed(2)}</strong> off a future order.</p>
              </div>`;
            }
          }
        }
      } catch (e) { await reportError('loyalty.award', e, { detail: { orderId: id } }); }
    }
    if ((payment_status === 'refunded' || payment_status === 'cancelled') && data) {
      try { await reverseOrderPoints(supabase, id); } catch (e) { await reportError('loyalty.reverse', e, { detail: { orderId: id } }); }
      // Put the units back on the shelf. Also how the owner reclaims stock from
      // a pending order that was never paid: cancel it.
      const o = data as { items?: { id: string; qty: number; pack?: number }[] };
      if (Array.isArray(o.items)) await releaseStock(supabase, o.items);
    }

    // Customer status emails (best-effort — never block the update)
    try {
      const o = data as { email?: string; order_number?: string; total?: number; carrier?: string; tracking_number?: string };
      const btn = (href: string, label: string) =>
        `<a href="${href}" style="display:inline-block;background:#a4122b;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:8px">${label}</a>`;

      if (payment_status === 'paid' && o?.email) {
        const paid = await renderEmail('payment_received', {
          orderNumber: o.order_number || '',
          total: Number(o.total || 0).toFixed(2),
        });
        // Slip the points summary in just before the email's closing tag.
        const html = pointsEmailBlock && paid.html.includes('</body>')
          ? paid.html.replace('</body>', `${pointsEmailBlock}</body>`)
          : paid.html + pointsEmailBlock;
        await sendEmail(o.email, paid.subject, html);
      }

      if (fulfillment_status === 'fulfilled' && o?.email) {
        const tn = o.tracking_number;
        const trackingBlock = tn
          ? `<p style="margin:0 0 6px;color:#374151">Tracking number:</p>
             <p style="margin:0 0 18px;font-family:monospace;font-weight:700;color:#111">${tn}</p>
             <p style="margin:0">${btn(trackingUrl(o.carrier, tn), 'Track your package →')}</p>`
          : `<p style="margin:0;color:#374151">Your tracking number will follow shortly.</p>`;
        const shipped = await renderEmail('shipped', {
          orderNumber: o.order_number || '',
          carrierText: o.carrier ? ` via ${o.carrier}` : '',
          trackingBlock,
        });
        await sendEmail(o.email, shipped.subject, shipped.html);
      }
    } catch {}

    return NextResponse.json({ order: data });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
