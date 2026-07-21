import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { isAdminKey } from '@/lib/admin-auth';

type Item = { id: string; qty: number; pack?: number };
type Order = { items: Item[]; subtotal: number; shipping: number; total: number; created_at: string };

// Bucket key + label for a date under a given period.
function bucket(d: Date, period: string): { key: string; label: string } {
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  if (period === 'month') {
    const key = `${y}-${String(m + 1).padStart(2, '0')}`;
    return { key, label: d.toLocaleDateString('en-CA', { month: 'short', year: '2-digit', timeZone: 'UTC' }) };
  }
  if (period === 'week') {
    // ISO-ish: bucket by the Monday of that week.
    const day = (d.getUTCDay() + 6) % 7; // Mon=0
    const monday = new Date(Date.UTC(y, m, d.getUTCDate() - day));
    const key = monday.toISOString().slice(0, 10);
    return { key, label: monday.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }) };
  }
  const key = d.toISOString().slice(0, 10);
  return { key, label: d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric', timeZone: 'UTC' }) };
}

export async function GET(req: NextRequest) {
  if (!isAdminKey(req.headers.get('x-admin-key'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const period = req.nextUrl.searchParams.get('period') || 'day'; // day | week | month
  const buckets = period === 'month' ? 12 : period === 'week' ? 12 : 30;
  const sb = createServiceClient();

  // How far back to fetch.
  const now = new Date();
  const since = new Date(now);
  if (period === 'month') since.setUTCMonth(since.getUTCMonth() - buckets);
  else if (period === 'week') since.setUTCDate(since.getUTCDate() - buckets * 7);
  else since.setUTCDate(since.getUTCDate() - buckets);

  const [ordersRes, productsRes] = await Promise.all([
    sb.from('orders').select('items, subtotal, shipping, total, created_at')
      .eq('payment_status', 'paid').gte('created_at', since.toISOString()),
    sb.from('products').select('id, cost'),
  ]);

  const costMap: Record<string, number> = {};
  for (const p of productsRes.data || []) costMap[p.id] = Number(p.cost || 0);
  const costsSet = (productsRes.data || []).some(p => Number(p.cost || 0) > 0);

  const orders = (ordersRes.data || []) as Order[];
  const cogsOf = (o: Order) => (o.items || []).reduce((s, it) => s + (costMap[it.id] || 0) * it.qty * (it.pack || 1), 0);

  // Aggregate into buckets.
  const map = new Map<string, { key: string; label: string; revenue: number; profit: number; orders: number }>();
  for (const o of orders) {
    const d = new Date(o.created_at);
    const b = bucket(d, period);
    const cogs = cogsOf(o);
    const profit = Number(o.subtotal || 0) - cogs; // exclude shipping from both sides
    const cur = map.get(b.key) || { key: b.key, label: b.label, revenue: 0, profit: 0, orders: 0 };
    cur.revenue += Number(o.total || 0);
    cur.profit += profit;
    cur.orders += 1;
    map.set(b.key, cur);
  }
  const series = [...map.values()].sort((a, b) => a.key.localeCompare(b.key));

  // Totals for today / this week / this month.
  const startToday = new Date(); startToday.setUTCHours(0, 0, 0, 0);
  const startWeek = new Date(startToday); startWeek.setUTCDate(startWeek.getUTCDate() - ((startToday.getUTCDay() + 6) % 7));
  const startMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const sum = (from: Date) => {
    let rev = 0, prof = 0, n = 0;
    for (const o of orders) {
      if (new Date(o.created_at) >= from) { rev += Number(o.total || 0); prof += Number(o.subtotal || 0) - cogsOf(o); n += 1; }
    }
    return { revenue: rev, profit: prof, orders: n };
  };

  return NextResponse.json({
    period, costsSet, series,
    today: sum(startToday), week: sum(startWeek), month: sum(startMonth),
  });
}
