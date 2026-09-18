import { parseBody, createOrderSchema } from '@/lib/schemas';
import { priceOrder } from '@/lib/checkout';
import { reserveStock, releaseStock } from '@/lib/stock';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, orderItemsHtml, emailWrapper, adminEmails, escapeHtml } from '@/lib/email';
import { renderEmail } from '@/lib/emailTemplates';
import { requirePerm } from '@/lib/admin-auth';
import { normalizeEmail } from '@/lib/coupons';
import { markCartConverted } from '@/lib/abandonedCart';
import { getProducts } from '@/lib/productsServer';
import { SITE } from '@/config/site';
import { awardOrderPoints, reverseOrderPoints, getPointsBalance, getLoyaltyConfig } from '@/lib/loyalty';
import { reportError } from '@/lib/report';
import { statusEffects } from '@/lib/orderStatus';
import { partitionDeletable, MAX_DELETE, type DeletableOrder } from '@/lib/orderDelete';
import { orderLines, type OrderLineItem } from '@/lib/orderLine';
import { isValidPhone, normalizePhone } from '@/lib/phone';
import { isCanadianPostal, formatPostal, provinceMismatch } from '@/lib/postal';
import { sendShippedEmail } from '@/lib/shippedEmail';
import { absoluteUrl } from '@/lib/seo';

// Carrier → tracking URL (server-safe copy of the account-page helper).

// 🔴 This route had NO maxDuration, so it ran on the platform default of 10s —
// and that is what forced `validateShipping`'s re-quote backstop down to 7s,
// below the ~12s ClickShip needs when it polls normally. The result was an
// order charged the flat fallback while the cart had shown a real carrier rate
// seconds earlier (Kyle, 2026-09-17: "quite a few orders coming through with
// the default $25 shipping charge").
//
// The re-quote is only part of what this handler does — stock reservation, the
// insert, and two emails follow it — so the budget is the backstop plus real
// headroom rather than a number that just clears it. Same shape as
// /api/shipping-rates (17s backstop inside 25s) and /api/admin/shipping (60s,
// because both ClickShip calls poll).
//
// ⚠️ Raising a maxDuration does nothing until the next DEPLOY: it is build
// output, not an env var.
export const maxDuration = 30;

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.order);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, createOrderSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    // A recipient phone is required, and checked here as well as in the form.
    // The carrier is given this field on every shipment and has always received
    // it empty; without it a failed delivery is a depot hold with nobody called.
    // Checked on the ORDER and not in the zod schema because the same `address`
    // shape validates the shipping-quote endpoint, where no phone has been typed
    // yet — rejecting there would break quoting for everyone.
    //
    // The message names the field, unlike the schema's deliberately vague 400:
    // this one is reachable by a real customer with a real mistake, and "Invalid
    // request body" would leave them nothing to act on.
    // Trimmed and re-capped here as well as in the schema: this is the value
    // that ends up in an admin screen and an order email, and whitespace-only
    // input should read as "no note" rather than as an empty box somebody has
    // to look at on every order.
    const notes = String(body.notes ?? '').trim().slice(0, 500);

    const phone = normalizePhone(String(body.address?.phone || ''));
    if (!isValidPhone(phone)) {
      return NextResponse.json(
        { error: 'A phone number is required so the courier can reach you if there is a problem delivering.' },
        { status: 400 },
      );
    }

    // 🔴 A COMPLETE postal code is required — same reason and same place as the
    // phone above, and checked here because this is the layer that decides.
    // Client, 2026-09-10: on the old Wix site *"sometimes people will use
    // autofill at checkout and it will only fill in the first 3 digits of a
    // postal code and wix will allow the order to go through"*.
    //
    // Three characters is the forward sortation area — a district of thousands
    // of addresses. A parcel cannot be labelled from it, so the order is taken,
    // paid for, and then stalls at fulfilment.
    //
    // ⚠️ Nothing else in the stack would refuse it, and the reason it stays
    // invisible is that every fallback here is a *safe* one:
    // `validateShipping()` returns FLAT_RATE_FALLBACK for any address it cannot
    // quote (shipping.ts — `if (!province || !isCanadianPostal(postal))`), so an
    // incomplete code produces an ordinary-looking order at a guessed shipping
    // price with no rate request, no carrier rejection and no error_log row.
    // It is caught at the ONE moment it is still free to fix: before the order
    // exists.
    //
    // Not in the zod schema, for the reason the phone isn't: the same `address`
    // shape validates the shipping-quote endpoint, which is called on every
    // keystroke of the postal field and would then reject everyone mid-typing.
    const postal = formatPostal(String(body.address?.postal || ''));
    if (!isCanadianPostal(postal)) {
      // Names the field and shows the shape. The schema's 400 is deliberately
      // vague because it faces a prober; this one faces a customer whose
      // browser filled the box in for them, and "Invalid request body" would
      // leave them re-reading a field that looks filled.
      return NextResponse.json(
        { error: 'Please enter your full postal code, like V9R 1A1. Autofill sometimes only fills the first three characters, which isn’t enough to deliver to.' },
        { status: 400 },
      );
    }

    // 🔴 The province must agree with the postal code, because the PROVINCE is
    // what sets the tax rate and the form pre-selects BC. Left alone, an
    // Alberta customer who never opens the dropdown pays 12% instead of 5% —
    // PST collected from someone who does not owe it — and the label carries a
    // province that contradicts its own postal code.
    //
    // Checked after the postal rule above, never before: an incomplete code
    // cannot name a province, so reporting this first would point the customer
    // at the wrong field.
    const mismatch = provinceMismatch(body.address?.province, postal);
    if (mismatch) {
      return NextResponse.json(
        { error: `${postal} is a ${mismatch} postal code, but the province is set to ${String(body.address?.province || '').trim().toUpperCase()}. Please pick the province that matches your address — it decides the tax you’re charged.` },
        { status: 400 },
      );
    }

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

    // Nothing money-related is trusted from the client. The whole pipeline lives
    // in priceOrder() — subtotal from the real catalogue, shipping re-quoted,
    // discount re-validated against the DB, points capped to the real balance,
    // tax computed last. See src/lib/checkout.ts.
    const items = (body.items || []) as { id: string; qty: number; pack?: number }[];
    const catalog = await getProducts();
    const priced = await priceOrder(supabase, body, catalog);
    if (!priced.ok) return NextResponse.json({ error: priced.error }, { status: 400 });
    const {
      subtotal, shipping, shippingMethod, discount, discountAmount,
      pointsDiscount, taxAmount, total, paymentMethod, referralCode,
      loyaltyUserId, pointsRedeemed,
    } = priced.quote;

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
      // Stored normalised, so the same person typing "+1 250 555 0134" and
      // "(250) 555-0134" produces one value on the order and on the label.
      // The postal code likewise: `v9t5v3` from autofill and `V9T-5V3` typed by
      // hand are one address, and this is the string the admin screen, the
      // order email and the carrier label all read.
      address: { ...body.address, phone, postal },
      items: body.items,
      subtotal,
      shipping,
      tax: taxAmount,
      total,
      payment_method: paymentMethod,
      payment_status: 'pending',
      ...(discount ? { discount_code: discount.code, discount_amount: discountAmount } : {}),
      ...(loyaltyUserId ? { user_id: loyaltyUserId } : {}),
      ...(pointsRedeemed > 0 ? { points_redeemed: pointsRedeemed, points_discount: pointsDiscount } : {}),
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

    // Which service the customer chose, in its own statement for the same reason:
    // one unknown column would otherwise reject the whole insert and take
    // checkout down until 2026_08_order_shipping_method.sql is applied. Losing
    // the label is a worse admin experience, not a lost sale.
    if (data?.id && shippingMethod) {
      const { error: smErr } = await supabase.from('orders')
        .update({ shipping_method: shippingMethod }).eq('id', data.id);
      if (smErr) {
        void reportError('orders.shipping_method_unsaved', smErr.message, {
          detail: { orderId: data.id, hint: 'Apply 2026_08_order_shipping_method.sql' },
          alert: false,
        });
      }
    }

    // The customer's note, in its own statement for exactly the same reason as
    // the two above: Postgres rejects an INSERT naming a column that does not
    // exist — the whole row, not the field — so folding this in would mean
    // EVERY CHECKOUT FAILING on any database where 2026_09_order_notes.sql has
    // not been applied. An order that saves and quietly loses its note is a bad
    // day for whoever packs it; an order that cannot be placed at all is a lost
    // sale. `alert: false` because the fix is a migration, not an incident.
    if (data?.id && notes) {
      const { error: noteErr } = await supabase.from('orders')
        .update({ notes }).eq('id', data.id);
      if (noteErr) {
        void reportError('orders.notes_unsaved', noteErr.message, {
          detail: { orderId: data.id, hint: 'Apply 2026_09_order_notes.sql' },
          alert: false,
        });
      }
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

    // 🔴 Through `orderLines`, never by hand. This used to read
    // `price: product?.price` — the PER-UNIT figure — and `orderItemsHtml` then
    // multiplied it by `qty`, which counts PACKS. So a customer who bought one
    // 100-pack was sent a receipt reading "× 1 · $2.65" under a $238.13 total,
    // and three of them in a row looked like the store had charged for
    // something it had not sent. Reported by a real customer 2026-09-14.
    const itemsTable = orderItemsHtml(orderLines(body.items as OrderLineItem[], catalog));
    const addressLine = [body.address?.street, body.address?.unit, body.address?.city, body.address?.province, body.address?.postal].filter(Boolean).join(', ');

    if (paymentMethod === 'etransfer') {
      const confirm = await renderEmail('order_confirmation', {
        name: body.name ?? '',
        orderNumber,
        itemsTable,
        subtotal: subtotal.toFixed(2),
        shippingAmt: shipping.toFixed(2),
        taxAmt: taxAmount.toFixed(2),
        total: total.toFixed(2),
        addressLine,
        etransferEmail: SITE.etransferEmail,
      });
      await sendEmail(body.email, confirm.subject, confirm.html, undefined, { kind: 'order_confirmation', orderNumber });
    } else {
      // Card / crypto: an order-received email with the matching next step.
      // 🔴 `absoluteUrl()`, never a hand-rolled env read with its own fallback.
      // This line used to be `process.env.NEXT_PUBLIC_SITE_URL ||
      // 'https://7ohyea.vercel.app'`, so with the variable unset the "Pay by
      // card" button in the order email pointed at the preview origin — which
      // carries Vercel Authentication, so the customer clicking Pay reached a
      // Vercel LOGIN PAGE and could not pay at all. Found on launch day, live.
      // Every other fallback in the codebase names the real domain; this one
      // was the outlier, and the whole point of SITE_URL being a constant in
      // seo.ts is that no call site gets to invent its own answer.
      const payUrl = absoluteUrl('/pay');
      const payBlock = paymentMethod === 'card'
        ? `<div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
             <p style="margin:0 0 8px;font-size:14px;color:#0f6e47;font-weight:600">Complete your card payment</p>
             <p style="margin:0 0 12px;font-size:13px;color:#374151;line-height:1.55">Pay <strong>$${total.toFixed(2)} CAD</strong> on our secure card page, entering your order total as the amount. Your statement will show <strong>&ldquo;Ember Peaks Inc.&rdquo;</strong></p>
             <a href="${payUrl}" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:8px">Pay $${total.toFixed(2)} by card →</a>
           </div>`
        : `<div style="background:#eaf4ef;border-radius:8px;padding:16px 18px;margin-bottom:24px">
             <p style="margin:0 0 8px;font-size:14px;color:#0f6e47;font-weight:600">Complete your crypto payment</p>
             <p style="margin:0;font-size:13px;color:#374151;line-height:1.55">Convert <strong>$${total.toFixed(2)} CAD</strong> to USD and send it to the wallet shown on your order screen, then email <strong>${SITE.etransferEmail}</strong> with your order number <strong>${orderNumber}</strong> so we can confirm it.</p>
           </div>`;
      await sendEmail(body.email, `Order received: ${orderNumber}`, emailWrapper(`
        <h2 style="margin:0 0 6px;font-size:22px;color:#111">We received your order</h2>
        <p style="margin:0 0 24px;color:#6b7280">Hi ${body.name}, your order is placed. Complete your payment to confirm it.</p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px">${itemsTable}</table>
        <table style="width:100%;border-collapse:collapse;margin-bottom:24px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Order number</td><td style="padding:4px 0;text-align:right;font-weight:600;font-family:monospace">${orderNumber}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Total</td><td style="padding:4px 0;text-align:right;font-weight:700;font-size:16px">$${total.toFixed(2)} CAD</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Ship to</td><td style="padding:4px 0;text-align:right;color:#374151">${addressLine}</td></tr>
          ${notes ? `<tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Your note</td><td style="padding:4px 0;text-align:right;color:#374151">${escapeHtml(notes)}</td></tr>` : ''}
        </table>
        ${payBlock}
        <p style="margin:0;font-size:13px;color:#9ca3af">Order will be fulfilled within 1–2 business days of payment. Questions? Reply to this email.</p>
      `),
      undefined, { kind: 'order_confirmation', orderNumber });
    }

    const adminTo = adminEmails();
    if (adminTo.length) await sendEmail(
      adminTo,
      `New ${methodLabel} order: ${orderNumber} · $${total.toFixed(2)} CAD`,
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
        ${notes ? `<div style="background:#fef5e0;border:1px solid #f0d9a8;border-radius:8px;padding:12px 14px;margin-bottom:16px">
          <p style="margin:0 0 4px;font-size:12px;color:#a05208;font-weight:700;text-transform:uppercase;letter-spacing:.06em">Customer note</p>
          <p style="margin:0;font-size:14px;color:#374151;line-height:1.5;white-space:pre-wrap">${escapeHtml(notes)}</p>
        </div>` : ''}
        <table style="width:100%;border-collapse:collapse">${itemsTable}</table>
      `),
      undefined, { kind: 'admin_order', orderNumber });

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

    // Whether the loyalty programme is running, so the admin's cancel dialog can
    // stop claiming "points are reversed" while `loyalty_enabled` is 0 — nothing
    // was ever awarded, so nothing comes back, and a confirm dialog that lists a
    // consequence which cannot happen teaches the reader to skim the ones that
    // can.
    //
    // Served from HERE rather than `/api/admin/loyalty` deliberately: that route
    // requires the `loyalty` permission, so a staff member holding only `orders`
    // would 401 and the dialog would silently fall back to the wrong wording.
    // This is already behind the `orders` guard and costs one cached read.
    //
    // Failure is not fatal: `getLoyaltyConfig` already treats an unreadable
    // `site_content` as "off", which is the safe reading here too — the dialog
    // simply omits a line rather than blocking a cancellation.
    const loyalty = await getLoyaltyConfig(supabase).catch(() => null);
    return NextResponse.json({ orders: data, loyaltyEnabled: !!loyalty?.enabled });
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

    // Read the state BEFORE updating. Stock and loyalty must move only on a real
    // transition, and release_stock() has no idempotency guard of its own — so
    // PATCHing an already-cancelled order twice would hand back the same units
    // twice and invent inventory. Only the previous row can tell us that.
    const { data: prev } = await supabase
      .from('orders')
      .select('payment_status,fulfillment_status,items')
      .eq('id', id)
      .single();

    // The label columns are asked for separately, and their absence is tolerated,
    // so this route keeps working on a deployment where 2026_08_order_cancel.sql
    // hasn't been applied yet. Postgres errors the WHOLE select on one unknown
    // column, so folding these into the query above would break cancelling
    // entirely rather than just skipping the label refund.
    let labelTxn: string | null = null;
    let labelRefundState: string | null = null;
    // Which provider sold the label. Shippo and ClickShip cancel through
    // completely different endpoints, so refunding a ClickShip label through
    // Shippo's /refunds/ simply fails and the postage stays paid.
    let labelProvider: string | null = null;
    {
      const { data: lbl, error: lblErr } = await supabase
        .from('orders').select('label_txn,label_refund,label_provider').eq('id', id).single();
      if (lblErr) {
        void reportError('orders.label_columns_missing', lblErr.message, {
          detail: { hint: 'Apply supabase/migrations/2026_08_order_cancel.sql — label refunds are skipped until then.' },
          alert: false,
        });
      } else {
        labelTxn = (lbl as { label_txn?: string | null })?.label_txn ?? null;
        labelRefundState = (lbl as { label_refund?: string | null })?.label_refund ?? null;
        labelProvider = (lbl as { label_provider?: string | null })?.label_provider ?? null;
      }
    }

    const updates: Record<string, string> = {};
    if (payment_status) updates.payment_status = payment_status;
    if (fulfillment_status) updates.fulfillment_status = fulfillment_status;
    if (tracking_number !== undefined) updates.tracking_number = tracking_number;
    if (carrier !== undefined) updates.carrier = carrier;

    // Which side effects this change implies. Lives in orderStatus.ts because
    // every one of these transitions fails silently when it's wrong — see the
    // tests there for the cases (double release, undo-paid, re-cancel).
    const effects = statusEffects(prev || {}, { payment_status, fulfillment_status });
    const { releaseStock: releasing, reversePoints: reversingPoints } = effects;

    const { data, error } = await supabase
      .from('orders')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    // An unused label is postage already paid for, so a cancel has to try to get
    // it back. Best-effort: a failed refund must not leave the order stuck
    // un-cancelled, but it does get recorded so it's findable afterwards.
    let labelRefund: { state: string; message?: string } | null = null;
    if (releasing && labelTxn && labelRefundState !== 'success') {
      try {
        const { refundLabel } = await import('@/lib/shipping');
        // 🔴 This was hardcoded to 'shippo', so cancelling an order whose label
        // came from ClickShip called Shippo's /refunds/ with a Freightcom
        // shipment id — which cannot succeed, so the postage stayed paid with
        // nothing on screen saying so. The two providers cancel through
        // different endpoints entirely (Shippo /refunds/, ClickShip
        // DELETE /shipment/{id}).
        //
        // Falls back to 'shippo' when the column is null: every label bought
        // before 2026_08_order_label_provider.sql was applied came from Shippo,
        // since ClickShip had never bought one.
        labelRefund = await refundLabel(labelProvider || 'shippo', labelTxn);
      } catch (e) {
        labelRefund = { state: 'error', message: e instanceof Error ? e.message : 'Refund call failed' };
      }
      await supabase.from('orders').update({ label_refund: labelRefund.state }).eq('id', id);
      if (labelRefund.state === 'error') {
        await reportError('shipping.label.refund', labelRefund.message || 'refund failed', {
          detail: { orderId: id, txn: labelTxn, provider: labelProvider || 'shippo' },
        });
      }
    }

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
                <p style="margin:0;font-size:14px;color:#df413f;font-weight:700">${earned > 0 ? `You earned ${earned} loyalty point${earned === 1 ? '' : 's'}` : 'Loyalty points'}</p>
                <p style="margin:4px 0 0;font-size:13px;color:#374151">Balance: <strong>${balance} point${balance === 1 ? '' : 's'}</strong>, worth <strong>$${(balance * cfg.redeemRate).toFixed(2)}</strong> off a future order.</p>
              </div>`;
            }
          }
        }
      } catch (e) { await reportError('loyalty.award', e, { detail: { orderId: id } }); }
    }
    // Cancelling used to do neither of these. The trigger was
    // `payment_status === 'cancelled'`, but the admin panel cancels an order by
    // setting *fulfillment_status*, so the condition was never true: a cancelled
    // order kept holding its stock and the buyer kept points for a sale that
    // didn't happen. `releasing` covers both columns, and only on a transition.
    if (reversingPoints && data) {
      try { await reverseOrderPoints(supabase, id); } catch (e) { await reportError('loyalty.reverse', e, { detail: { orderId: id } }); }
    }
    if (releasing && data) {
      // Put the units back on the shelf. Also how the owner reclaims stock from
      // a pending order that was never paid: cancel it.
      const o = data as { items?: { id: string; qty: number; pack?: number }[] };
      if (Array.isArray(o.items)) await releaseStock(supabase, o.items);
    }

    // Customer status emails (best-effort — never block the update)
    try {
      const o = data as { email?: string; order_number?: string; total?: number; carrier?: string; tracking_number?: string };
      if (payment_status === 'paid' && o?.email) {
        const paid = await renderEmail('payment_received', {
          orderNumber: o.order_number || '',
          total: Number(o.total || 0).toFixed(2),
        });
        // Slip the points summary in just before the email's closing tag.
        const html = pointsEmailBlock && paid.html.includes('</body>')
          ? paid.html.replace('</body>', `${pointsEmailBlock}</body>`)
          : paid.html + pointsEmailBlock;
        await sendEmail(o.email, paid.subject, html, undefined, { kind: 'payment_received', orderNumber: o.order_number });
      }

      // 🔴 Gated on the TRANSITION, not on the requested value. Buying a label
      // fulfils the order in `/api/admin/shipping` and sends this email from
      // there, so a later PATCH that merely restates `fulfilled` must not send
      // a second copy — and marking an order shipped twice by hand should not
      // either. Same rule, and the same `prev` row, that stops a re-cancel
      // handing back stock twice.
      if (fulfillment_status === 'fulfilled'
          && (prev as { fulfillment_status?: string } | null)?.fulfillment_status !== 'fulfilled') {
        await sendShippedEmail(o);
      }
    } catch {}

    // labelRefund rides along so the admin can be told the postage is being
    // reclaimed — or that it isn't, which needs a human in the Shippo dashboard.
    return NextResponse.json({ order: data, labelRefund });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * Delete cancelled orders outright.
 *
 * Asked for 2026-09-15: *"a way to delete cancelled orders in the backend, only
 * allow deletion of orders that has no shipping#"*. The rules live in
 * `orderDelete.ts` and are re-applied HERE against the stored row — the panel
 * only offers the button on rows that pass, but a button is a hint and this is
 * the one admin action with no undo at all.
 *
 * 🔴 **Deleting the row is the easy half. The rows that POINT AT IT are the
 * reason this is a route and not a `delete from orders`.**
 *
 * `coupon_redemptions` records a redemption by `order_number` as plain text with
 * **no foreign key**, and `increment_discount_uses` bumps
 * `discount_codes.uses_count` with nothing anywhere that decrements it. So a
 * bare delete leaves, for an order that no longer exists: a redemption still
 * consuming that customer's one-per-account allowance, and a use still counted
 * against `max_uses` for everybody. Both are invisible — the customer simply
 * finds a code refused, and nothing reports it. This was cleaned up by hand the
 * last two times the table was cleared; doing it in code is the whole point.
 *
 * 🔴 **The ORDER row goes first, then the redemptions.** Backwards, a failure
 * between the two frees a coupon on an order that still exists, and a
 * one-per-account code becomes usable twice — that costs money. This way round
 * the worst case is an orphaned redemption, which is exactly the state we are
 * already in today and is fixable by hand. It is reported so it can be found.
 *
 * ⚠️ **`loyalty_points` is deliberately left alone.** `order_id` is
 * `on delete set null`, so the ledger keeps every row and no balance moves. That
 * is the point: a cancelled order's earn was already negated by a `reverse` row,
 * so the pair nets to zero and deleting them would change nothing — while
 * deleting them when a reversal had FAILED (it is best-effort) silently moves a
 * customer's balance. Deleting an order must not be a way to adjust points.
 *
 * ⚠️ **Nothing here touches stock.** A cancelled order has already released it.
 * `orderDelete.ts` refusing anything not cancelled is what makes that safe:
 * deleting a pending order would strand its reservation with nothing left that
 * could ever hand the units back.
 */
export async function DELETE(req: NextRequest) {
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const body = await req.json().catch(() => ({}));
    // One shape for one row and for a batch, so the single-row button and the
    // bulk bar cannot drift into two code paths with different rules.
    const raw: unknown[] = Array.isArray(body?.ids) ? body.ids : [body?.id];
    const ids: string[] = Array.from(new Set(
      raw.map(v => String(v ?? '').trim()).filter(Boolean),
    ));
    if (!ids.length) return NextResponse.json({ error: 'No orders given' }, { status: 400 });
    if (ids.length > MAX_DELETE) {
      return NextResponse.json({ error: `Too many orders in one request (max ${MAX_DELETE}).` }, { status: 400 });
    }

    const supabase = createServiceClient();
    // `select('*')` on purpose: `label_txn` and `label_url` arrive with
    // hand-applied migrations, and naming a column Postgres does not have
    // errors the WHOLE select — which here would refuse every delete on a
    // database that is one migration behind, with a message about a column.
    const { data: rows, error: readErr } = await supabase.from('orders').select('*').in('id', ids);
    if (readErr) return NextResponse.json({ error: readErr.message }, { status: 500 });

    const found = new Map<string, DeletableOrder>();
    for (const r of (rows || []) as DeletableOrder[]) if (r?.id) found.set(String(r.id), r);

    // The rule, applied by the same pure function the tests exercise directly —
    // an inline loop here could be disabled by a one-word edit with nothing but
    // a text-matching assertion to notice.
    const { deletable, refused } = partitionDeletable(ids, found);

    if (!deletable.length) {
      // 400 rather than 200: nothing happened, and a bulk action that reports
      // success over rows it never touched is the shape this panel keeps
      // getting wrong (`aFetch` does not throw on a 4xx, so the caller checks).
      return NextResponse.json({ error: refused[0]?.message || 'Nothing to delete.', deleted: 0, refused }, { status: 400 });
    }

    const okIds = deletable.map(o => String(o.id));
    const { error: delErr } = await supabase.from('orders').delete().in('id', okIds);
    if (delErr) return NextResponse.json({ error: delErr.message, deleted: 0, refused }, { status: 500 });

    // ── Now the rows that pointed at them, per the note above.
    const numbers = deletable.map(o => String(o.order_number || '').trim()).filter(Boolean);
    let couponsFreed = 0;
    if (numbers.length) {
      try {
        // `.select()` so the count is what the database actually removed rather
        // than what we hoped it would — the same reason the subscriber import
        // reads its "already on the list" figure back instead of assuming it.
        const { data: reds, error: redErr } = await supabase
          .from('coupon_redemptions').delete().in('order_number', numbers).select('code');
        if (redErr) throw new Error(redErr.message);
        const removed = (reds || []) as { code?: string | null }[];
        couponsFreed = removed.length;

        // Give the use back on each code. There is no decrement RPC — only
        // `increment_discount_uses` — so this is a read and a write, which is
        // fine for an admin action on a handful of rows. Floored at zero: a
        // count that has already been corrected by hand must not go negative
        // and start handing out extra uses.
        const perCode = new Map<string, number>();
        for (const r of removed) {
          const code = String(r.code || '').trim().toUpperCase();
          if (code) perCode.set(code, (perCode.get(code) || 0) + 1);
        }
        for (const [code, n] of perCode) {
          const { data: dc } = await supabase
            .from('discount_codes').select('code,uses_count').eq('code', code).maybeSingle();
          if (!dc) continue;
          const next = Math.max(0, (Number((dc as { uses_count?: number }).uses_count) || 0) - n);
          await supabase.from('discount_codes').update({ uses_count: next }).eq('code', code);
        }
      } catch (e) {
        // The orders are gone and that cannot be undone, so this never fails the
        // request — but an orphaned redemption silently refuses a customer's
        // coupon later, so it has to be findable.
        await reportError('orders.delete.coupon_cleanup', e, {
          detail: { orders: numbers, hint: 'Delete the coupon_redemptions rows for these order numbers by hand and decrement discount_codes.uses_count.' },
        });
      }
    }

    return NextResponse.json({ deleted: okIds.length, refused, couponsFreed });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
