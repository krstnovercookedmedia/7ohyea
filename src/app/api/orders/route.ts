import { parseBody, createOrderSchema } from '@/lib/schemas';
import { priceOrder } from '@/lib/checkout';
import { compareTotals, driftMessage } from '@/lib/quoteDrift';
import { reserveStock, releaseStock } from '@/lib/stock';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, orderItemsHtml, emailWrapper, adminEmails, escapeHtml } from '@/lib/email';
import { requirePerm, clientIp } from '@/lib/admin-auth';
import { normalizeEmail } from '@/lib/coupons';
import { markCartConverted } from '@/lib/abandonedCart';
import { getProducts } from '@/lib/productsServer';
import { applyPaidOrder, type PaidOrderRow } from '@/lib/orderPaid';
import { SITE } from '@/config/site';
import { reverseOrderPoints, getLoyaltyConfig } from '@/lib/loyalty';
import { reportError } from '@/lib/report';
import { statusEffects } from '@/lib/orderStatus';
import { partitionDeletable, MAX_DELETE, type DeletableOrder } from '@/lib/orderDelete';
import { orderLines, type OrderLineItem } from '@/lib/orderLine';
import { isValidPhone, normalizePhone } from '@/lib/phone';
import { isCanadianPostal, formatPostal, provinceMismatch } from '@/lib/postal';
import { sendShippedEmail } from '@/lib/shippedEmail';
import { shouldSendShipped, type ShippedState } from '@/lib/shippedNotify';
import { absoluteUrl } from '@/lib/seo';
import { orderPlacedEmail } from '@/lib/orderEmails';
import { squareConfig } from '@/lib/squarePayment';
import { fetchAllRows } from '@/lib/pagedRows';
import { gaClientIdFromCookie, gaSessionIdFromCookie, gaSessionCookieName, gaEventFor, sendGaRefund, type PaidOrder } from '@/lib/gaPurchase';
import { gaMeasurementId } from '@/lib/analytics';
import { clearSuppression } from '@/lib/emailSuppression';

/**
 * How many orders the Orders tab will hold at once.
 *
 * 🔴 Deliberately NOT `pagedRows`' own `MAX_ROWS` (100,000). That ceiling is
 * sized for a list of email addresses; these are whole order rows carrying
 * `items`, an address and a note, so 100,000 of them is a payload no browser
 * should be handed and a request that would time out before it got there.
 *
 * ⚠️ Crossing it is a VISIBLE refusal, never a silent cut — `truncated` goes
 * to the client and the tab says so. That is the whole point: the fault being
 * fixed here is that 1,000 looked exactly like "all of them".
 */
export const MAX_ADMIN_ORDERS = 20_000;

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

  // Read once, here, from the request — never from the parsed body below.
  // 'unknown' is what `clientIp` answers when neither header is present, and it
  // is stored as NULL rather than as the word: a literal 'unknown' sitting in
  // the column reads like an address, groups every unidentifiable order under
  // one value, and is the kind of thing somebody eventually tries to ban.
  const rawIp = clientIp(req);
  const orderIp = rawIp === 'unknown' ? null : rawIp;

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
    // `orderNumber` is passed for the `shipping.*` error rows only — it is what
    // lets a "$25 showed up on this order" report be answered from `error_log`
    // instead of matched by timestamp. It is minted above, before pricing,
    // precisely so it is available here.
    const priced = await priceOrder(supabase, body, catalog, orderNumber);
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
      // 🔴 Reported, never returned. This is the public checkout: PostgREST's
      // message names the table, the column and the constraint that refused,
      // which hands anyone probing it a map of the orders schema. The detail
      // goes to `error_log` — and it ALERTS, because an order that could not
      // be written is a sale the store lost and nobody would otherwise hear.
      await reportError('order.insert', error, { detail: { order: orderNumber } });
      return NextResponse.json(
        { error: "We couldn't place your order just now. Nothing has been charged — please try again." },
        { status: 500 },
      );
    }

    // 🔴 THE INVARIANT: what the cart SHOWED is what the store CHARGED.
    //
    // Kyle's "totals are wrong in the cart" was found by a customer, relayed
    // twice, and diagnosed days later, because the cart's figures and the
    // server's were never compared anywhere. They are now. See quoteDrift.ts
    // for what is compared and what deliberately is not.
    //
    // ⚠️ AFTER the insert, never before. The detail names an order number, and
    // reporting one for an order that failed to be created — a stock 409, a
    // rejected insert — puts an id in `error_log` that is in no table, which
    // reads exactly like a real one and gets looked for. The same rule
    // `validateShipping` follows with `order: orderNumber || null`.
    //
    // ⚠️ `void`, and nothing here may throw into the request: the money and the
    // stock are committed by this point, so a fault in a *diagnostic* must not
    // be able to tell the customer their order did not go through.
    const totals = compareTotals(body, { subtotal, shipping, tax: taxAmount, total });
    for (const d of totals.drifts) {
      void reportError('order.total_mismatch', driftMessage(d.field), {
        detail: {
          order: orderNumber,
          shown: d.shown,
          charged: d.charged,
          diff: Number(d.diff.toFixed(2)),
          shippingDelta: totals.shippingDelta,
          skipped: totals.skipped,
          // Which side of the taxable base moved. A tax gap with matching
          // subtotal and shipping can only be the discount or the points.
          discountCode: discount?.code ?? (body.discount_code || null),
          discountShown: body.discount_amount ?? null,
          discountCharged: discountAmount,
          pointsDiscount,
          items: body.items,
        },
        // 🔴 It ALERTS, alone among the figures this route records. A cart
        // showing the wrong price is invisible from every screen the shop
        // owns — the order is correct in the database, the customer is charged
        // correctly, and the only symptom is somebody deciding not to buy. It
        // is the `shipping.delivery.problem` shape: nobody finds it on their
        // own. In a healthy store this fires zero times; if it ever fires
        // routinely, READ THE DETAIL before widening anything.
        alert: true,
      });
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

    // 🔴 THE IP, AND IT IS ITS OWN STATEMENT ON PURPOSE.
    //
    // Folding it into the attribution update above is the smaller diff and the
    // wrong answer: PostgREST rejects the WHOLE update when it names a column
    // that does not exist, so until `2026_10_order_client_ip.sql` is applied —
    // and every migration here is applied BY HAND — one shared statement would
    // silently stop recording attribution too. Two statements cost one extra
    // round trip and cannot take each other down.
    //
    // 🔴 It is NOT in the INSERT, for the same reason turned up to catastrophic:
    // an insert naming an unknown column fails, and this insert IS the order.
    // Until the migration ran, every checkout on the site would 500. An update
    // that fails costs one missing IP.
    //
    // 🔴 The value comes from `clientIp(req)` and NEVER from the body. The
    // schema is `.passthrough()`, so a request can carry anything it likes —
    // and an attacker-supplied IP is not merely useless, it is worse than
    // nothing, because it would be the one field anybody actually acts on.
    // Same rule as the subtotal and the parcel's `unit`: if a hostile client
    // can set it, it cannot be evidence.
    //
    // ⚠️ `clientIp` reads the LAST hop of `x-forwarded-for`, not the first.
    // The first entry is whatever the client claimed; Vercel's edge appends the
    // real connection address at the end. Reading the wrong end here would
    // record a header a spammer controls and call it proof.
    if (data?.id && orderIp) {
      const { error: ipErr } = await supabase
        .from('orders').update({ client_ip: orderIp }).eq('id', data.id);
      // ⚠️ Reported, where the attribution write above is silent, and the
      // difference is deliberate: an unapplied migration here means the column
      // is empty on exactly the orders somebody will later need it for, and
      // they would find that out during the next incident — the worst possible
      // moment. `alert: false`: it is one row on /admin/dev → Errors naming the
      // migration, not mail. Nothing is thrown: the money and the stock are
      // committed, and a diagnostic must never fail a paid order.
      if (ipErr) void reportError('order.ip_unsaved', ipErr, {
        detail: { order: orderNumber, hint: 'run 2026_10_order_client_ip.sql' },
        alert: false,
      });
    }

    // GA4's ids for this visitor, so the purchase sent when the order is marked
    // PAID (see gaPurchase.ts) is attributed to the visit that produced it —
    // which channel actually makes money is the question GA is there to answer.
    // Read off the cookies gtag sets, never the body. Its OWN statement and
    // deliberately SILENT, like the attribution write above: until
    // `2026_10_order_ga_ids.sql` is applied the columns do not exist and this
    // fails, and the purchase is then sent with a stand-in id — the revenue
    // still counts, only the channel is lost. Analytics must never be a reason
    // a paid order reports an error.
    {
      const gaId = gaMeasurementId();
      const gaClient = gaClientIdFromCookie(req.cookies.get('_ga')?.value);
      const gaSession = gaId ? gaSessionIdFromCookie(req.cookies.get(gaSessionCookieName(gaId))?.value) : null;
      if (data?.id && gaClient) {
        await supabase.from('orders')
          .update({ ga_client_id: gaClient, ga_session_id: gaSession }).eq('id', data.id);
      }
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

    // 🔴 The newsletter opt-in, and it is the BUYER'S list. Someone who orders
    // is the most valuable audience the store has and was reaching the list
    // only by separately finding the subscribe box on the home page — so the
    // proven customers were the ones not on it.
    //
    // 🔴 **`body.subscribe` is only ever honoured as an explicit `true`.** The
    // tickbox is unticked by default and must stay that way: CASL requires
    // EXPRESS consent, and a pre-ticked box is not consent under it. `source`
    // and `subscribed_at` are the record of when and how it was given.
    //
    // ⚠️ `ignoreDuplicates`, so a returning customer's original signup date
    // survives. A plain upsert would rewrite it on every order and quietly
    // restate a two-year subscriber as new this week — the same reasoning as
    // the bulk import, and it feeds the same growth counters.
    //
    // ⚠️ `source: 'checkout'`, a third provenance beside signup and import.
    // The column is free text with a default and no check constraint, so this
    // needs no migration to work — deliberately, because every migration here
    // is applied by hand and a feature that stays inert until somebody
    // remembers gets reported as broken. The counters read `!== 'import'`, so
    // a checkout opt-in correctly counts as a real signup, which it is.
    //
    // ⚠️ **No welcome email.** They are already receiving an order
    // confirmation; a second message seconds later is noise, and checkout
    // already fires two sends back to back against Resend's 2-per-second limit
    // — the throttling that made receipts go missing. Consent is recorded in
    // the row, and every campaign carries the one-click unsubscribe.
    //
    // Best-effort and never able to fail the order: the money and the stock
    // are committed by this point, and a 500 here would tell the customer
    // their order did not go through.
    if (body.subscribe === true && body.email) {
      try {
        const subEmail = String(body.email).trim().toLowerCase();
        // Ticking the box is fresh express consent from this person, so a past
        // unsubscribe is cleared — same rule as the subscribe form (see
        // emailSuppression.ts). Never throws.
        await clearSuppression(subEmail, supabase);
        const { error: subErr } = await supabase.from('subscribers').upsert(
          { email: subEmail, subscribed_at: new Date().toISOString(), source: 'checkout' },
          { onConflict: 'email', ignoreDuplicates: true },
        );
        if (subErr) {
          // Retried without `source` for a database where the column has not
          // been added — the row matters more than its provenance. Same shape
          // as the loyalty manual-adjustments columns.
          const { error: retryErr } = await supabase.from('subscribers').upsert(
            { email: subEmail, subscribed_at: new Date().toISOString() },
            { onConflict: 'email', ignoreDuplicates: true },
          );
          if (retryErr) {
            void reportError('orders.subscribe_unsaved', retryErr.message, {
              detail: { orderNumber }, alert: false,
            });
          }
        }
      } catch (e) {
        void reportError('orders.subscribe_unsaved', e, { detail: { orderNumber }, alert: false });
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

    // Whether the browser is charging this card itself, rather than sending
    // the customer to the hosted payment link. `squareConfig().configured` is
    // the server's own check, so the client's claim can only ever be narrowed
    // by it, never widened.
    const cardOnPage = paymentMethod === 'card'
      && (body as { card_on_page?: unknown }).card_on_page === true
      && squareConfig().configured;

    // 🔴 Built from ONE implementation, shared with the admin's Resend button
    // (`orderEmails.ts`). It used to be inline here and built from `body`, so
    // resending needed a second copy — and a second copy of an order email is
    // the `trackingUrl()` failure this codebase has already paid for twice.
    //
    // ⚠️ Built from the values that were actually WRITTEN, not from `body`: the
    // phone and postal code are normalised on the way into the row, and the
    // resent copy reads that row. A receipt and its re-send must not differ.
    const placed = await orderPlacedEmail({
      order_number: orderNumber,
      name: body.name,
      items: body.items as OrderLineItem[],
      subtotal, shipping, tax: taxAmount, total,
      address: { ...body.address, postal },
      payment_method: paymentMethod,
      // 🔴 Suppresses the "Pay by card" button, because the browser is about
      // to charge this card on our own page and the money may already have
      // moved by the time this email is read. See `card_on_page`.
      //
      // 🔑 **Taken from the client, then CHECKED against the server's own
      // config.** The cart is the only thing that knows its card form really
      // mounted — a server-side guess would be wrong whenever the form failed
      // to load, and would strand that customer with no way to pay. But the
      // flag only has effect where charging is genuinely possible, so a
      // crafted request cannot use it to blank somebody's payment
      // instructions on a store that takes cards by link.
      //
      // ⚠️ Read defensively rather than added to the schema: it changes only
      // email wording, and a malformed value must never 400 a real sale. Same
      // rule as `attribution` and the quote-drift figures.
      card_on_page: cardOnPage,
      notes,
    }, catalog);
    // 🔴 The RESULT is checked. `sendEmail` returns false rather than throwing,
    // and this call site ignored it — so the one email customers actually chase
    // was also the one whose failure left no row naming the flow. `email.*`
    // fingerprints every email the store sends together, which answers "is
    // Resend broken" and not "did THIS order's receipt go out". Reported after
    // the retries inside sendEmail are exhausted, so a row here means the
    // customer has no receipt and someone has to resend it from /admin.
    // It never fails the order: the money and the stock are already committed,
    // and a 500 here would tell the customer their order did not go through.
    const confirmationSent = await sendEmail(
      body.email, placed.subject, placed.html, undefined,
      { kind: 'order_confirmation', orderNumber },
    );
    if (!confirmationSent) {
      await reportError('order.confirmation_unsent', 'order confirmation was not accepted for sending', {
        detail: { orderNumber, to: body.email }, alert: true,
      });
    }

    // The ADMIN copy below is a different email with a different job, so it
    // keeps its own body — but it lists the same lines, and through the same
    // `orderLines` for the same reason.
    const itemsTable = orderItemsHtml(orderLines(body.items as OrderLineItem[], catalog));
    const addressLine = [body.address?.street, body.address?.unit, body.address?.city, body.address?.province, postal].filter(Boolean).join(', ');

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
    await reportError('order.create', error);
    return NextResponse.json(
      { error: "We couldn't place your order just now. Nothing has been charged — please try again." },
      { status: 500 },
    );
  }
}

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const supabase = createServiceClient();

    // 🔴 PAGED, because PostgREST caps a select at 1000 rows and says nothing
    // about it. This route was `.select('*')` with no range, so the moment the
    // shop passed a thousand orders the tab showed the newest 1,000 and looked
    // completely healthy — the owner read "Total orders 1000" and "Products
    // $176,303.46" off stat cards computed from that array, and reported the
    // backend as "maxing out at 1000 orders". He was right. Every older order
    // was absent from the list, from the money line, from the CSV export and
    // from the search, with nothing anywhere saying so.
    //
    // ⚠️ `total` is the DATABASE'S OWN COUNT, not `rows.length`. The panel
    // renders it as "Total orders", so the two must never be confused again —
    // printing how many rows we managed to fetch as the size of the table is
    // exactly the bug, and it is the one the Subscribers tab had first.
    const { rows, total, truncated, error } = await fetchAllRows<Record<string, unknown>>(
      (from, to) => supabase
        .from('orders')
        .select('*', { count: 'exact' })
        .order('created_at', { ascending: false })
        .range(from, to),
      { max: MAX_ADMIN_ORDERS },
    );

    if (error) return NextResponse.json({ error }, { status: 500 });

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
    return NextResponse.json({
      orders: rows,
      // The real size of the table, so the stat card can stop reporting the
      // page size as the total. `truncated` says the rows are knowingly
      // incomplete; the panel must say so rather than present them as whole.
      total,
      truncated,
      loyaltyEnabled: !!loyalty?.enabled,
    });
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
      // 🔴 `tracking_number` is here for the shipped email, not for the status
      // effects: `shouldSendShipped` compares it against the updated row to see
      // whether the customer has actually been told this number. Without it the
      // number arriving after fulfilment is invisible and nothing is sent.
      .select('payment_status,fulfillment_status,items,tracking_number')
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
    // 🔴 Through `applyPaidOrder`, NOT inline, and that is what lets a card
    // charged at checkout do the same three things. It awards the points,
    // sends GA4's `purchase` on a real transition, and sends the
    // payment-received receipt — one implementation, so a payment route cannot
    // write `payment_status` to the table and silently skip all three. That is
    // the `/api/admin/shipping` direct-write bug, which cost the shipped email
    // on the one path a real parcel takes. See orderPaid.ts.
    if (payment_status === 'paid' && data) {
      await applyPaidOrder(supabase, id, data as PaidOrderRow, prev);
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

    // 🔴 GA4's `purchase` is sent HERE, on the transition into paid, for every
    // payment method — nothing is charged at checkout on this store, so this
    // transition is the sale. Leaving paid (refund, cancel, "Not paid") sends a
    // `refund`, or GA would go on counting revenue that was given back. Only on
    // a transition, so re-saving a paid order cannot count it twice. Awaited
    // and bounded; it never throws. See gaPurchase.ts.
    // ⚠️ The `purchase` half moved into `applyPaidOrder` above, which uses this
    // same `gaEventFor` gate — re-saving a paid order still counts nothing.
    // The refund half stays HERE, because leaving paid is not a paid
    // transition and has nothing to do with receipts or points.
    if (data) {
      if (gaEventFor(prev, { payment_status, fulfillment_status }) === 'refund') {
        try { await sendGaRefund(data as PaidOrder); } catch { /* analytics never fails a PATCH */ }
      }
    }

    // Customer status emails (best-effort — never block the update).
    // Hoisted out of the try below so both sends read the same updated row.
    // ⚠️ The payment-received email moved into `applyPaidOrder` too, so that it
    // travels with the points block it carries — the two were always one
    // thought and a payment route needs both. It reports its own failures now,
    // where this call site ignored `sendEmail`'s return entirely.
    const o = data as { email?: string; order_number?: string; total?: number; carrier?: string; tracking_number?: string | null };

    // 🔴 Its OWN try/catch, outside the one above, and that is a fix rather
    // than tidying. Both emails used to sit in one bare `catch {}`, so a throw
    // while sending the payment-received notice skipped the shipped email
    // entirely — silently, on a path whose whole job is to tell the customer
    // their parcel is moving.
    try {
      // 🔴 Decided by `shouldSendShipped`, NOT by the fulfilment transition
      // alone. The transition test lost the tracking number whenever it was
      // added after the order was marked shipped — the email had already gone
      // out saying "your tracking number will follow shortly", and then
      // nothing ever followed. See shippedNotify.ts for the full sequence.
      if (shouldSendShipped(prev as ShippedState | null, {
        fulfillment_status,
        tracking_number: o?.tracking_number,
      })) {
        // 🔴 The RESULT is checked. `sendEmail` returns false rather than
        // throwing, and this call site ignored it — so a refused shipped email
        // from the hand-fulfil path left no row anywhere, while the buy-label
        // path reported the same failure as `shipping.label.email_unsent`. One
        // of the two paths being observable is how "people are not getting
        // tracking emails" stayed unevidenced for a week.
        const emailed = await sendShippedEmail(o);
        if (!emailed) {
          await reportError('shipping.shipped.email_unsent',
            'the order was marked shipped but the customer was not emailed', {
            detail: {
              order: o?.order_number ?? null,
              hasEmail: Boolean(o?.email),
              tracking: o?.tracking_number ? 'present' : 'MISSING',
            },
          });
        }
      }
    } catch (e) {
      await reportError('shipping.shipped.email_unsent', e, { detail: { order: o?.order_number ?? null } });
    }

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

    // 🔴 `=== true`, never truthy. This arrives from a JSON body, where the
    // STRING "false" is truthy — the `z.coerce.boolean()` trap recorded on the
    // checkout opt-in — and it is the one field here whose whole purpose is to
    // be hard to set by accident. It is also read off the body rather than
    // inferred from the rows: "every row in this request has a label" is not
    // the same statement as "I meant to delete the labelled ones".
    const confirmShipping = body?.confirmShipping === true;

    // The rule, applied by the same pure function the tests exercise directly —
    // an inline loop here could be disabled by a one-word edit with nothing but
    // a text-matching assertion to notice.
    const { deletable, refused } = partitionDeletable(ids, found, { confirmShipping });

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
