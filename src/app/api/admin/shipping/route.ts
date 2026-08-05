import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { reportError } from '@/lib/report';
import { getRates, buyLabel, shipFrom, defaultParcel, providersEnabled, diagnoseShipping, type ShipAddress, type Shipment } from '@/lib/shipping';

interface OrderRow {
  id: string; name?: string; email?: string;
  address?: { street?: string; city?: string; province?: string; postal?: string };
  items?: { qty?: number }[];
}

function toAddress(o: OrderRow): ShipAddress {
  const a = o.address || {};
  return {
    name: o.name || 'Customer',
    street1: a.street || '',
    city: a.city || '',
    province: a.province || '',
    postal: a.postal || '',
    country: 'CA',
    email: o.email || '',
  };
}

export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { action, orderId } = body;

  // Runs BEFORE the provider and order checks — the whole point is to explain why
  // shipping isn't working, including "no key set" and "no orders to test with".
  if (action === 'diagnose') {
    return NextResponse.json({ diagnosis: await diagnoseShipping() });
  }

  const on = providersEnabled();
  if (!on.shippo && !on.clickship) {
    return NextResponse.json({ error: 'No shipping service is connected yet. Add a SHIPPO_API_KEY and/or CLICKSHIP_API_KEY to turn this on.' }, { status: 400 });
  }

  if (!orderId) return NextResponse.json({ error: 'Missing order' }, { status: 400 });

  const sb = createServiceClient();
  const { data: order } = await sb.from('orders').select('id,name,email,address,items').eq('id', orderId).single();
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  const itemCount = Array.isArray(order.items) ? order.items.reduce((s: number, i: { qty?: number }) => s + (Number(i.qty) || 1), 0) : 1;
  const shipment: Shipment = { from: shipFrom(), to: toAddress(order as OrderRow), parcel: defaultParcel(itemCount) };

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
      const label = await buyLabel(provider, rateId, carrier ? String(carrier) : undefined);
      // Save the tracking + carrier to the order (this triggers the "shipped" email).
      // The postage is already paid at this point, so the order MUST get its
      // tracking info even if the second write fails. Done as two statements
      // because Postgres rejects the whole update over one unknown column, and
      // label_txn only exists once 2026_08_order_cancel.sql is applied —
      // combining them would mean a bought label with an order left unfulfilled.
      await sb.from('orders').update({
        carrier: label.carrier || null,
        tracking_number: label.tracking || null,
        fulfillment_status: 'fulfilled',
      }).eq('id', orderId);

      // Keep the transaction id: it's the only handle a refund accepts, so
      // without it a cancelled order's postage can never be reclaimed.
      if (label.txn) {
        const { error: txnErr } = await sb.from('orders')
          .update({ label_txn: label.txn, label_refund: null }).eq('id', orderId);
        if (txnErr) {
          // Not fatal to the shipment, but it does mean this label can never be
          // refunded automatically — worth a durable record rather than a shrug.
          void reportError('shipping.label.txn_unsaved', txnErr.message, {
            detail: { orderId, txn: label.txn, hint: 'Apply 2026_08_order_cancel.sql' },
          });
        }
      }
      return NextResponse.json({ ok: true, ...label });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : 'Could not buy the label.' }, { status: 500 });
    }
  }

  return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
}
