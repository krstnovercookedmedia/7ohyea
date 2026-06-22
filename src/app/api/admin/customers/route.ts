import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { isAdminKey } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  if (!isAdminKey(req.headers.get('x-admin-key'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServiceClient();
  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, order_number, email, name, total, payment_status, fulfillment_status, created_at, items')
    .order('created_at', { ascending: false });

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Group orders by email to build customer profiles
  const map = new Map<string, {
    email: string; name: string; orderCount: number;
    totalSpent: number; firstOrder: string; lastOrder: string;
    orders: typeof orders;
  }>();

  for (const o of orders ?? []) {
    const existing = map.get(o.email);
    if (existing) {
      existing.orderCount += 1;
      if (o.payment_status === 'paid') existing.totalSpent += o.total;
      if (o.created_at > existing.lastOrder) existing.lastOrder = o.created_at;
      if (o.created_at < existing.firstOrder) existing.firstOrder = o.created_at;
      existing.orders.push(o);
    } else {
      map.set(o.email, {
        email: o.email,
        name: o.name || '',
        orderCount: 1,
        totalSpent: o.payment_status === 'paid' ? o.total : 0,
        firstOrder: o.created_at,
        lastOrder: o.created_at,
        orders: [o],
      });
    }
  }

  const customers = Array.from(map.values())
    .sort((a, b) => b.lastOrder.localeCompare(a.lastOrder));

  return NextResponse.json({ customers });
}
