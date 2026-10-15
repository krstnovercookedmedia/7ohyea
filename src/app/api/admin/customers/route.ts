import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { getLoyaltyConfig } from '@/lib/loyalty';
import { fetchAllRows } from '@/lib/pagedRows';

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'customers')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabase = createServiceClient();

  type OrderRow = {
    id: string; order_number: string; email: string; name: string; total: number;
    payment_status: string; fulfillment_status: string; created_at: string;
  };
  type LedgerRow = { user_id: string; points: number };

  // 🔴 BOTH reads are PAGED. PostgREST caps a select at 1000 rows silently, and
  // this route is built entirely out of two such reads — so past a thousand
  // orders a customer whose purchases were all older than the newest 1,000
  // showed `0 orders / $0.00 lifetime`, and a GUEST that old vanished from the
  // list altogether (the rows are what create their entry — there is no auth
  // user behind them). Nothing distinguished either from a genuinely new or
  // absent customer.
  //
  // ⚠️ `created_at DESC` is what decided WHICH customers were wrong: the cap
  // always kept the newest, so the loss fell on the oldest and most loyal.
  const [usersRes, ordersAll, loyaltyAll] = await Promise.all([
    supabase.auth.admin.listUsers({ perPage: 1000 }),
    fetchAllRows<OrderRow>((from, to) => supabase.from('orders')
      .select('id, order_number, email, name, total, payment_status, fulfillment_status, created_at', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to)),
    fetchAllRows<LedgerRow>((from, to) => supabase.from('loyalty_points')
      .select('user_id, points', { count: 'exact' }).range(from, to)),
  ]);

  if (ordersAll.error) return NextResponse.json({ error: ordersAll.error }, { status: 500 });

  // Sum the ledger into a points balance per account. Best-effort: if the table
  // isn't there yet (migration not applied), everyone just shows 0 points.
  const pointsByUser = new Map<string, number>();
  for (const row of loyaltyAll.rows) {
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
  for (const o of ordersAll.rows) {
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

  // ⚠️ Passed on rather than swallowed: a customer list that is knowingly
  // short must not read as the whole book. `pagedRows`' own contract.
  return NextResponse.json({
    customers,
    loyaltySummary,
    truncated: ordersAll.truncated || loyaltyAll.truncated,
    totalOrders: ordersAll.total,
  });
}
