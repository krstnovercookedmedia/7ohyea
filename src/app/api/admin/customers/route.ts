import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { isAdminKey } from '@/lib/admin-auth';

export async function GET(req: NextRequest) {
  if (!isAdminKey(req.headers.get('x-admin-key'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServiceClient();

  // Fetch auth users and orders in parallel
  const [usersRes, ordersRes] = await Promise.all([
    supabase.auth.admin.listUsers({ perPage: 1000 }),
    supabase.from('orders')
      .select('id, order_number, email, name, total, payment_status, fulfillment_status, created_at')
      .order('created_at', { ascending: false }),
  ]);

  if (ordersRes.error) return NextResponse.json({ error: ordersRes.error.message }, { status: 500 });

  type OrderRow = NonNullable<typeof ordersRes.data>[number];

  // Build order map keyed by email
  const orderMap = new Map<string, { count: number; spent: number; last: string; first: string; rows: OrderRow[] }>();
  for (const o of ordersRes.data ?? []) {
    const entry = orderMap.get(o.email);
    if (entry) {
      entry.count += 1;
      if (o.payment_status === 'paid') entry.spent += o.total;
      if (o.created_at > entry.last) entry.last = o.created_at;
      if (o.created_at < entry.first) entry.first = o.created_at;
      entry.rows.push(o);
    } else {
      orderMap.set(o.email, {
        count: 1,
        spent: o.payment_status === 'paid' ? o.total : 0,
        last: o.created_at,
        first: o.created_at,
        rows: [o],
      });
    }
  }

  // Start from auth users — every registered account appears
  const authUsers = usersRes.data?.users ?? [];
  const seen = new Set<string>();

  const customers = authUsers.map(u => {
    seen.add(u.email ?? '');
    const orders = orderMap.get(u.email ?? '');
    return {
      email: u.email ?? '',
      name: u.user_metadata?.full_name || orders?.rows[0]?.name || '',
      joinedAt: u.created_at,
      lastSignIn: u.last_sign_in_at ?? null,
      orderCount: orders?.count ?? 0,
      totalSpent: orders?.spent ?? 0,
      firstOrder: orders?.first ?? null,
      lastOrder: orders?.last ?? null,
      hasAccount: true,
      orders: orders?.rows ?? [],
    };
  });

  // Also include any orders placed by emails not in auth (guest / e-transfer customers)
  for (const [email, orders] of orderMap.entries()) {
    if (!seen.has(email)) {
      customers.push({
        email,
        name: orders.rows[0]?.name || '',
        joinedAt: orders.first,
        lastSignIn: null,
        orderCount: orders.count,
        totalSpent: orders.spent,
        firstOrder: orders.first,
        lastOrder: orders.last,
        hasAccount: false,
        orders: orders.rows,
      });
    }
  }

  // Sort: customers with recent activity first
  customers.sort((a, b) => {
    const aDate = a.lastOrder ?? a.joinedAt ?? '';
    const bDate = b.lastOrder ?? b.joinedAt ?? '';
    return bDate.localeCompare(aDate);
  });

  return NextResponse.json({ customers });
}
