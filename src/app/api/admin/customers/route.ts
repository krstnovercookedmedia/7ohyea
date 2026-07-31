import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { getLoyaltyConfig } from '@/lib/loyalty';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'customers')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServiceClient();

  // Fetch auth users, orders and the loyalty ledger in parallel
  const [usersRes, ordersRes, loyaltyRes] = await Promise.all([
    supabase.auth.admin.listUsers({ perPage: 1000 }),
    supabase.from('orders')
      .select('id, order_number, email, name, total, payment_status, fulfillment_status, created_at')
      .order('created_at', { ascending: false }),
    supabase.from('loyalty_points').select('user_id, points'),
  ]);

  if (ordersRes.error) return NextResponse.json({ error: ordersRes.error.message }, { status: 500 });

  type OrderRow = NonNullable<typeof ordersRes.data>[number];

  // Sum the ledger into a points balance per account. Best-effort: if the table
  // isn't there yet (migration not applied), everyone just shows 0 points.
  const pointsByUser = new Map<string, number>();
  for (const row of loyaltyRes.data ?? []) {
    pointsByUser.set(row.user_id, (pointsByUser.get(row.user_id) ?? 0) + (Number(row.points) || 0));
  }

  // Outstanding liability = every customer's unredeemed points × the redeem rate.
  const cfg = await getLoyaltyConfig(supabase);
  let outstandingPoints = 0;
  for (const bal of pointsByUser.values()) outstandingPoints += Math.max(0, bal);
  const loyaltySummary = {
    enabled: cfg.enabled,
    redeemRate: cfg.redeemRate,
    outstandingPoints,
    liability: Math.round(outstandingPoints * cfg.redeemRate * 100) / 100,
  };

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
      loyaltyPoints: pointsByUser.get(u.id) ?? 0,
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
        loyaltyPoints: 0,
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

  return NextResponse.json({ customers, loyaltySummary });
}
