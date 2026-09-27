import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { reportError } from '@/lib/report';
import { sendShippedEmail } from '@/lib/shippedEmail';
import { getRates, buyLabel, shipFrom, defaultParcel, providersEnabled, diagnoseShipping, clickshipPaymentMethods, diagnoseClickship, trackShipment, type ShipAddress, type Shipment } from '@/lib/shipping';
import { validateAddressEdit, type EditableAddress, type StoredAddress } from '@/lib/shipAddressEdit';
import type { WeighedItem } from '@/lib/parcelWeight';
import { getProducts } from '@/lib/productsServer';
import type { Product } from '@/lib/products';

// Both providers poll: Shippo's rate call is synchronous but ClickShip's is not
// (submit, then poll for up to ~18s), and buying a ClickShip label polls again.
// Without this the platform default (10s) kills the request mid-poll, which for a
// purchase means postage paid and no tracking written to the order.
export const maxDuration = 60;

interface OrderRow {
  id: string; name?: string; email?: string; order_number?: string;
  address?: { street?: string; unit?: string; city?: string; province?: string; postal?: string; phone?: string };
  items?: { qty?: number }[];
}

/**
 * The delivery address for a rate or a label.
 *
 * 🔴 **`phone` is load-bearing and used to be dropped here.** Checkout requires
 * a recipient phone, validates it, normalises it and stores it on the order —
 * and this function then rebuilt the address without it, so every carrier
 * request from the admin went out with no destination phone.
 *
 * Rating doesn't care, which is what hid it: ClickShip quoted Purolator
 * perfectly and the booking came back `bad or missing data`. Couriers require a
 * consignee phone to *book* a shipment, and Freightcom omits the field entirely
 * when it's empty rather than sending a blank — so the failure arrived at the
 * one moment it costs something, after the customer had paid, with an error
 * naming no field.
 */
function toAddress(o: OrderRow): ShipAddress {
  const a = o.address || {};
  return {
    name: o.name || 'Customer',
    street1: a.street || '',
    // 🔴 The apartment/unit line, and this is the function that has dropped a
    // field before: it rebuilt the delivery address without the PHONE, every
    // ClickShip booking failed with "bad or missing data", and the quote had
    // succeeded so nothing pointed at it. A missing unit fails more quietly
    // still — the label prints, the courier reaches the building, and the
    // parcel stops in the lobby.
    street2: a.unit || '',
    city: a.city || '',
    province: a.province || '',
    postal: a.postal || '',
    country: 'CA',
    phone: a.phone || '',
    email: o.email || '',
  };
}

/**
 * The diagnostics, which are developer surfaces, and nothing else.
 *
 * 🔴 The guard is PER ACTION and that is not tidiness. This one route serves two
 * different jobs: the Ship modal in Orders quotes rates and buys labels, and the
 * Shipping settings tab runs the carrier checks. Gating the whole route on
 * `shipping` would take fulfilment away from the shop owner along with the
 * diagnostics — they could no longer buy a label for an order they can see.
 */
const DEV_ACTIONS = new Set(['diagnose', 'diagnose-clickship', 'clickship-methods']);

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const { action, orderId } = body;

  // Read the action first, then choose the permission it needs. `orders` covers
  // rating, buying and tracking — the things a person fulfilling an order does.
  const needed = DEV_ACTIONS.has(action) ? 'shipping' : 'orders';
  if (!requirePerm(req, needed)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  // Runs BEFORE the provider and order checks — the whole point is to explain why
  // shipping isn't working, including "no key set" and "no orders to test with".
  if (action === 'diagnose') {
    return NextResponse.json({ diagnosis: await diagnoseShipping() });
  }

  // Also before the provider check, and for a sharper reason than diagnose: this
  // exists to be used while ClickShip is deliberately NOT enabled yet. Gating it
  // on "a provider is on" would make it unreachable in the one situation it was
  // built for.
  if (action === 'clickship-methods') {
    return NextResponse.json({ clickship: await clickshipPaymentMethods() });
  }

  // Same reasoning: this exists to explain why ClickShip is quoting nothing,
  // which includes the case where it is switched off.
  if (action === 'diagnose-clickship') {
    return NextResponse.json({ diagnosis: await diagnoseClickship() });
  }

  // 🔑 **The "resend the shipped email" action USED to live here** and moved to
  // `/api/admin/order-email` on 2026-09-18, when the admin gained a panel that
  // re-sends any of an order's three emails and shows what was actually sent.
  // Two routes for one user-visible action is the plumbing half of the
  // duplication this codebase keeps paying for, so there is one.
  //
  // ⚠️ Its guards moved WITH it, and the important one is easy to drop on a
  // rewrite: it refuses on an order that is not fulfilled. "Your order has been
  // processed" for a parcel nobody has packed is worse than no email, and it is
  // the mistake a button beside a row invites.

  // Tracking needs the order, so it sits after the lookup below — but it must
  // NOT be gated on providersEnabled(): a parcel already in the post is still
  // trackable when ClickShip has since been switched off, and a label bought
  // months ago is exactly the one someone wants to chase.
  if (action === 'track') {
    if (!orderId) return NextResponse.json({ error: 'Missing order' }, { status: 400 });
    const sb0 = createServiceClient();
    const { data: o } = await sb0
      .from('orders')
      .select('id,carrier,tracking_number,label_txn,label_provider')
      .eq('id', orderId).single();
    if (!o) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const r = await trackShipment({
      provider: o.label_provider,
      carrier: o.carrier,
      tracking: o.tracking_number,
      txn: o.label_txn,
    });

    // Stored even when the answer is 'unknown', so the timestamp records that a
    // check happened. Otherwise the cron re-asks the same parcel every run and
    // nothing on screen distinguishes "never checked" from "checked, no news".
    const { error: upErr } = await sb0.from('orders').update({
      delivery_status: r.status,
      delivery_detail: r.detail || null,
      delivery_checked_at: new Date().toISOString(),
    }).eq('id', orderId);
    if (upErr) {
      void reportError('shipping.track.unsaved', upErr.message, {
        detail: { orderId, hint: 'Apply 2026_08_order_delivery_status.sql' },
        alert: false,
      });
      return NextResponse.json({ ...r, saved: false, error: `Read the status (${r.status}) but could not save it: ${upErr.message}` });
    }
    return NextResponse.json({ ...r, saved: true });
  }

  // 🔴 Correcting the delivery address, and it sits ABOVE the provider check on
  // purpose. An order shipped by hand — a local drop-off, a label bought in the
  // carrier's own portal — still needs its address right on the packing screen,
  // and a store with no carrier keys would otherwise be told to "add a
  // SHIPPO_API_KEY" when all it wanted was to add a unit number.
  //
  // 🔴 **Whatever this writes, the rate list the admin is looking at is now
  // stale — and for Shippo that is not cosmetic.** A Shippo rate id is a token
  // bound to the shipment Shippo already rated, so buying it after an address
  // change produces a label for the OLD address. The response says
  // `requote: true` and the modal clears its rates on it; the panel must not
  // treat this as advisory.
  if (action === 'address') {
    if (!orderId) return NextResponse.json({ error: 'Missing order' }, { status: 400 });
    const sbA = createServiceClient();
    const { data: row, error: readErr } = await sbA
      .from('orders').select('id,address').eq('id', orderId).maybeSingle();
    // `.maybeSingle()`, so "no such order" and "the database is unreachable"
    // are different answers — the rule /api/blog/[slug] and the chat lookup
    // both had to learn.
    if (readErr) {
      void reportError('shipping.address.read', readErr.message, { detail: { orderId } });
      return NextResponse.json({ error: 'Could not read that order.' }, { status: 500 });
    }
    if (!row) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

    const stored = (row.address || {}) as StoredAddress;
    const checked = validateAddressEdit((body.address || {}) as EditableAddress, stored);
    if (!checked.ok) {
      return NextResponse.json({ error: checked.error, field: checked.field }, { status: 400 });
    }

    const { error: upErr } = await sbA.from('orders')
      .update({ address: checked.address }).eq('id', orderId);
    if (upErr) {
      // Checked, because supabase-js RETURNS `{ error }` rather than throwing —
      // the shape this codebase keeps paying for. Unchecked, the admin is told
      // the address was corrected, buys a label against the old one, and the
      // parcel goes where it was always going.
      void reportError('shipping.address.unsaved', upErr.message, { detail: { orderId } });
      return NextResponse.json({ error: `Could not save that address: ${upErr.message}` }, { status: 500 });
    }
    return NextResponse.json({ ok: true, address: checked.address, requote: true });
  }

  const on = providersEnabled();
  if (!on.shippo && !on.clickship) {
    return NextResponse.json({ error: 'No shipping service is connected yet. Add a SHIPPO_API_KEY and/or CLICKSHIP_API_KEY to turn this on.' }, { status: 400 });
  }

  if (!orderId) return NextResponse.json({ error: 'Missing order' }, { status: 400 });

  const sb = createServiceClient();
  const { data: order } = await sb.from('orders').select('id,name,email,order_number,address,items').eq('id', orderId).single();
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  const itemCount = Array.isArray(order.items) ? order.items.reduce((s: number, i: { qty?: number }) => s + (Number(i.qty) || 1), 0) : 1;
  // 🔴 The catalogue again, for the same reason as the cart — and here it is the
  // weight the LABEL is bought at, so under-declaring means the carrier reweighs
  // the parcel and bills the difference back to the store after the fact.
  // `unit` is the only thing that tells a powder's `pack: 500` from 500 tablets.
  const shipCatalog = await getProducts().catch(() => [] as Product[]);
  const weighed: WeighedItem[] = (Array.isArray(order.items) ? order.items : []).map(
    (i: { id?: string; qty?: number; pack?: number }) => ({
      qty: i.qty,
      pack: i.pack,
      unit: shipCatalog.find(p => p.id === i.id)?.unit,
    }),
  );
  const shipment: Shipment = { from: shipFrom(), to: toAddress(order as OrderRow), parcel: defaultParcel(itemCount, weighed) };

  if (action === 'rates') {
    const rates = await getRates(shipment);
    return NextResponse.json({ rates, providers: on });
  }

  if (action === 'buy') {
    const { provider, rateId, carrier } = body;
    if (!provider || !rateId) return NextResponse.json({ error: 'Pick a rate to buy' }, { status: 400 });
    try {
      // Pass the carrier name from the rate the admin selected — orders.carrier
      // drives the customer's tracking link, so it has to be the name, not a URL.
      //
      // ClickShip additionally needs the shipment (Freightcom re-sends the whole
      // thing when booking) and a reference. The reference is the ORDER NUMBER,
      // which Freightcom treats as an idempotency key: clicking Buy twice on the
      // same order returns the shipment already booked instead of buying a second
      // label. The uuid is a fallback only — an order with no order_number is not
      // a case worth failing a shipment over, and it is equally unique.
      const label = await buyLabel(provider, rateId, carrier ? String(carrier) : undefined, {
        shipment,
        reference: (order as OrderRow).order_number || orderId,
      });
      // Save the tracking + carrier to the order.
      // The postage is already paid at this point, so the order MUST get its
      // tracking info even if the second write fails. Done as two statements
      // because Postgres rejects the whole update over one unknown column, and
      // label_txn only exists once 2026_08_order_cancel.sql is applied —
      // combining them would mean a bought label with an order left unfulfilled.
      //
      // 🔴 This is a DIRECT table write, so it runs no application code. The
      // comment here used to claim it "triggers the shipped email" and it never
      // did — that email lives in the orders PATCH, which this path does not
      // call. So every order fulfilled by buying a label went out with no
      // tracking email at all, while the manual "enter tracking by hand" route
      // worked perfectly. Found by a real test order, 2026-09-12. The send is
      // now explicit, below.
      //
      // 🔴 THE ERROR IS CHECKED. It was not, and the failure that hides is the
      // expensive one: the postage is already bought, and an unchecked write
      // means the admin is told the label was purchased while the order sits
      // unfulfilled with no carrier and no tracking — so it is bought again.
      // supabase-js RETURNS `{ error }` rather than throwing, the shape this
      // codebase keeps getting wrong (`/api/contact`, `/api/subscribe`,
      // `sendEmail`). It is reported and named in the response rather than
      // failing the request, because the label IS bought and everything below
      // still has to run.
      const { error: fulfilErr } = await sb.from('orders').update({
        carrier: label.carrier || null,
        tracking_number: label.tracking || null,
        fulfillment_status: 'fulfilled',
      }).eq('id', orderId);
      if (fulfilErr) {
        void reportError('shipping.label.fulfil_unsaved', fulfilErr.message, {
          detail: { orderId, tracking: label.tracking || null, carrier: label.carrier || null, txn: label.txn || null },
        });
      }

      // Keep the transaction id: it's the only handle a refund accepts, so
      // without it a cancelled order's postage can never be reclaimed.
      if (label.txn) {
        // `label_provider` alongside it, and in the SAME statement, because the
        // two are only useful together: the txn is the handle a cancellation
        // needs and the provider decides which endpoint accepts it. Shippo and
        // ClickShip cancel through completely different calls, so a txn with no
        // provider gets refunded through whichever one is guessed — which for a
        // ClickShip label means the postage is never released.
        const { error: txnErr } = await sb.from('orders')
          .update({ label_txn: label.txn, label_provider: label.provider, label_refund: null }).eq('id', orderId);
        if (txnErr) {
          // Not fatal to the shipment, but it does mean this label can never be
          // refunded automatically — worth a durable record rather than a shrug.
          void reportError('shipping.label.txn_unsaved', txnErr.message, {
            detail: {
              orderId, txn: label.txn, provider: label.provider,
              hint: 'Apply 2026_08_order_cancel.sql and 2026_08_order_label_provider.sql',
            },
          });
        }
      }

      // The label PDF, so it can be re-printed from the admin instead of only
      // from the carrier account. Its own statement for the same reason as
      // label_txn above: Postgres rejects the whole update over one unknown
      // column, so folding it into the fulfilment write would mean a bought
      // label leaving the order unfulfilled on any project where
      // 2026_08_order_label_url.sql hasn't been applied yet.
      if (label.labelUrl) {
        const { error: urlErr } = await sb.from('orders')
          .update({ label_url: label.labelUrl }).eq('id', orderId);
        if (urlErr) {
          void reportError('shipping.label.url_unsaved', urlErr.message, {
            detail: { orderId, hint: 'Apply 2026_08_order_label_url.sql' },
          });
        }
      }
      // Tell the customer. Best-effort and awaited — awaited because a fire-
      // and-forget promise in a serverless function can be killed when the
      // response returns, which is the same class of silent loss this whole
      // section is about; best-effort because the label is bought and the admin
      // must still be told that, whatever the mail provider does.
      //
      // ⚠️ `sendEmail` returns false, it does not throw. A failure that is not
      // checked here would leave the shipped email in exactly the state it was
      // already in — never sent, nothing recorded — so a false is reported.
      const emailed = await sendShippedEmail({
        email: (order as OrderRow).email,
        order_number: (order as OrderRow).order_number,
        carrier: label.carrier,
        tracking_number: label.tracking,
      });
      if (!emailed) {
        void reportError('shipping.label.email_unsent', 'shipped email not sent after buying a label', {
          detail: {
            orderId,
            orderNumber: (order as OrderRow).order_number,
            hasEmail: (order as OrderRow).email ? 'yes' : 'MISSING',
            tracking: label.tracking || null,
          },
          alert: false,
        });
      }
      // `saved` so the panel can say the postage is bought but the order did not
      // record it — the one outcome where doing nothing is worse than retrying,
      // and the one the admin cannot see from the row.
      return NextResponse.json({ ok: true, ...label, emailed, saved: !fulfilErr });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not buy the label.' }, { status: 500 });
    }
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
