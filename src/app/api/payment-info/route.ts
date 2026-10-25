import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { getEtransferPayment } from '@/lib/etransferPaymentServer';

// The e-Transfer payment settings, for the three CLIENT surfaces that show them:
// `/cart`'s pay panel, `/account/orders/[id]`, and `/account`'s pending-order
// line. The order confirmation email does NOT come through here — it reads
// `getEtransferPayment` directly on the server, so it is never stale.
//
// 🔴 **Public on purpose, and it discloses nothing.** Every customer who places
// an order is shown this question and answer, and must be: it is an instruction,
// not a secret. Anyone can also read the compiled-in default out of the client
// bundle. So there is no gate, and adding one would only break the guest
// checkout that needs it most.
//
// ⚠️ **Nothing here may 500.** `getEtransferPayment` already answers with the
// compiled-in defaults when the row set cannot be read, and reports the failure
// itself, so this route has no failure path of its own to invent. A payment
// panel waiting on a 500 is the lost order.
//
// Cached for a minute. These values change roughly never, this is fetched on
// every cart and account page load, and one minute means an admin edit is on
// the site before anyone has finished reading the screen they saved it on.
// ⚠️ The consequence, stated rather than buried: an edit is NOT instant for a
// customer with the response already cached — up to `max-age` for them, and up
// to `max-age + stale-while-revalidate` at the edge. For a value that changes
// once a year that is the right trade; if it ever needs to be instant, the
// number to drop is here.
export const revalidate = 60;

export async function GET() {
  const pay = await getEtransferPayment(createServiceClient());
  return NextResponse.json(pay, {
    headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=120' },
  });
}
