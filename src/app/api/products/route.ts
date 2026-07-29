import { NextResponse } from 'next/server';
import { getProducts } from '@/lib/productsServer';

// Force-dynamic: this calls Supabase through its own client, not the
// fetch() Next.js instruments for its Data Cache, so `revalidate` alone
// doesn't reliably invalidate it — without this the route gets fully
// static-generated at build time and never reflects a DB change again
// until the next deploy. Confirmed live: a price edit in Supabase didn't
// show up here even 100+ seconds later without this.
export const dynamic = 'force-dynamic';

export async function GET() {
  const products = await getProducts();
  return NextResponse.json({ products });
}
