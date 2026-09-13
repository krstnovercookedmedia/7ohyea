import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { reportError } from '@/lib/report';

/**
 * Serve an order's label PDF from OUR origin.
 *
 * Client, 2026-09-13: *"I'm not sure if it's possible to have it sent to the
 * printer automatically when you hit 'buy label' in the backend"*. A server
 * cannot drive a printer, but the browser can be handed the PDF and told to
 * open the print dialog — and for that the bytes have to be readable by script,
 * which a cross-origin carrier URL is not.
 *
 * 🔴 **THIS IS WHY A PROXY EXISTS AT ALL.** `orders.label_url` points at Shippo
 * or Freightcom. The admin's browser can *display* that in a tab, and cannot
 * **read** it — no CORS headers — so it cannot become a Blob, and without a Blob
 * there is nothing same-origin to call `print()` on. Fetching server-side and
 * streaming it back is the whole mechanism.
 *
 * 🔴 **The session token is NEVER accepted in the query string.** The obvious
 * shortcut is to let an `<iframe src>` carry `?key=…`, since an iframe cannot
 * send the `x-admin-key` header — and it would put a live admin credential into
 * browser history, the Referer header and every server log that records a URL.
 * The client fetches this with `aFetch` (header intact), turns the response into
 * a Blob and points the iframe at the `blob:` URL instead, which is same-origin
 * by construction and carries no credential anywhere.
 */
export async function GET(req: NextRequest) {
  // `orders`, matching the Ship modal that buys the label. A separate section
  // would be a permission no tab maps to — the mistake `/api/admin/content` was
  // re-scoped to fix.
  if (!requirePerm(req, 'orders')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const orderId = req.nextUrl.searchParams.get('orderId');
  if (!orderId) return NextResponse.json({ error: 'orderId required' }, { status: 400 });

  const sb = createServiceClient();
  // 🔴 `.maybeSingle()`, not `.single()`. An order that does not exist and a
  // database that cannot be read are different answers and must not share a
  // message — the rule `/api/blog/[slug]` and the products PATCH already carry.
  const { data, error } = await sb.from('orders').select('label_url, order_number').eq('id', orderId).maybeSingle();
  if (error) {
    void reportError('shipping.label.proxy', error.message, { detail: { orderId } });
    return NextResponse.json({ error: 'Could not read that order.' }, { status: 500 });
  }
  if (!data) return NextResponse.json({ error: `No order ${orderId}.` }, { status: 404 });

  // 🔴 The URL comes from the DATABASE, never from the request. Taking it from a
  // parameter would make this route a general-purpose fetcher running with the
  // service key — anyone holding an admin session could read any URL, including
  // internal ones, with the store's own network position.
  const url = (data as { label_url?: string | null }).label_url;
  if (!url) {
    return NextResponse.json({ error: 'No label saved for this order.' }, { status: 404 });
  }

  let res: Response;
  try {
    res = await fetch(url, { cache: 'no-store' });
  } catch (e) {
    void reportError('shipping.label.proxy', e, { detail: { orderId, url } });
    return NextResponse.json({ error: 'Could not reach the carrier for that label.' }, { status: 502 });
  }
  if (!res.ok) {
    // Worth a durable row: a label URL that has expired is not something anybody
    // discovers until they try to re-print a parcel that has already gone.
    void reportError('shipping.label.proxy', `carrier returned HTTP ${res.status}`, {
      detail: { orderId, url, status: res.status },
      alert: false,
    });
    return NextResponse.json({ error: `The carrier returned HTTP ${res.status} for that label.` }, { status: 502 });
  }

  const body = await res.arrayBuffer();
  const name = (data as { order_number?: string | null }).order_number || orderId;
  return new NextResponse(body, {
    headers: {
      // Trust the carrier's own type when it gave one; both providers serve PDF.
      'Content-Type': res.headers.get('content-type') || 'application/pdf',
      // `inline`, so the browser renders it in the iframe rather than offering a
      // download — an attachment disposition would make the print path save a
      // file instead, which is the opposite of the point.
      'Content-Disposition': `inline; filename="label-${String(name).replace(/[^A-Za-z0-9_-]/g, '')}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
