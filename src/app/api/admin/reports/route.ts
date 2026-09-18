import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { storeDayKey } from '@/lib/storeTime';

type Item = { id: string; qty: number; pack?: number };
type Order = { items: Item[]; subtotal: number; shipping: number; total: number; created_at: string; source?: string; address?: { province?: string; city?: string } };

// 🔴 Buckets by the STORE's day, not a UTC one. Every getUTC* here meant an
// order placed at 6pm Pacific was charted on the FOLLOWING day — and the same
// boundary made the Overview's "orders today" reset at 5pm. A revenue day
// belongs to the business, and this one is in British Columbia.
function bucket(d: Date, period: string): { key: string; label: string } {
  const key = storeDayKey(d);
  const [y, m, day] = key.split('-').map(Number);
  const label = (iso: string, opts: Intl.DateTimeFormatOptions) =>
    // ⚠️ Rendered from the KEY at UTC noon, not from `d` in the store zone.
    // Formatting `d` directly would be right too, but only if every caller
    // remembered the timeZone option — and the one that forgot is exactly how
    // this drifted. Noon has no boundary near it in any zone.
    new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-CA', { ...opts, timeZone: 'UTC' });

  if (period === 'month') {
    return { key: `${y}-${String(m).padStart(2, '0')}`, label: label(key, { month: 'short', year: '2-digit' }) };
  }
  if (period === 'week') {
    // Monday of the store-local week containing this day. Anchored at UTC
    // noon so adding whole days cannot land on a daylight-saving shift.
    const back = (new Date(Date.UTC(y, m - 1, day, 12)).getUTCDay() + 6) % 7;
    const monday = new Date(Date.UTC(y, m - 1, day - back, 12)).toISOString().slice(0, 10);
    return { key: monday, label: label(monday, { month: 'short', day: 'numeric' }) };
  }
  return { key, label: label(key, { month: 'short', day: 'numeric' }) };
}

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'reports')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const sp = req.nextUrl.searchParams;
  const period = sp.get('period') || 'day';
  const fromParam = sp.get('from');
  const toParam = sp.get('to');
  const buckets = period === 'month' ? 12 : period === 'week' ? 12 : 30;
  const sb = createServiceClient();
  const now = new Date();

  // Selected range (custom dates, or derived from the period).
  let since: Date, until: Date;
  if (fromParam && toParam) {
    since = new Date(`${fromParam}T00:00:00Z`);
    until = new Date(`${toParam}T23:59:59Z`);
  } else {
    until = now;
    since = new Date(now);
    if (period === 'month') since.setUTCMonth(since.getUTCMonth() - buckets);
    else if (period === 'week') since.setUTCDate(since.getUTCDate() - buckets * 7);
    else since.setUTCDate(since.getUTCDate() - buckets);
  }

  // Fetch far enough back to cover both the range and the month cards.
  const startMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const fetchSince = new Date(Math.min(since.getTime(), startMonth.getTime()));

  const [ordersRes, productsRes] = await Promise.all([
    sb.from('orders').select('items, subtotal, shipping, total, created_at, source, address')
      .eq('payment_status', 'paid').gte('created_at', fetchSince.toISOString()),
    sb.from('products').select('id, cost'),
  ]);

  const costMap: Record<string, number> = {};
  for (const p of productsRes.data || []) costMap[p.id] = Number(p.cost || 0);
  const costsSet = (productsRes.data || []).some(p => Number(p.cost || 0) > 0);

  const allOrders = (ordersRes.data || []) as Order[];
  const cogsOf = (o: Order) => (o.items || []).reduce((s, it) => s + (costMap[it.id] || 0) * it.qty * (it.pack || 1), 0);
  const profitOf = (o: Order) => Number(o.subtotal || 0) - cogsOf(o);

  const inRange = allOrders.filter(o => { const t = new Date(o.created_at); return t >= since && t <= until; });

  // Time series over the selected range.
  const map = new Map<string, { key: string; label: string; revenue: number; profit: number; orders: number }>();
  for (const o of inRange) {
    const b = bucket(new Date(o.created_at), period);
    const cur = map.get(b.key) || { key: b.key, label: b.label, revenue: 0, profit: 0, orders: 0 };
    cur.revenue += Number(o.total || 0); cur.profit += profitOf(o); cur.orders += 1;
    map.set(b.key, cur);
  }
  const series = [...map.values()].sort((a, b) => a.key.localeCompare(b.key));

  // Breakdown helper.
  const breakdown = (keyOf: (o: Order) => string) => {
    const m = new Map<string, { name: string; revenue: number; profit: number; orders: number }>();
    for (const o of inRange) {
      const name = keyOf(o) || 'Unknown';
      const cur = m.get(name) || { name, revenue: 0, profit: 0, orders: 0 };
      cur.revenue += Number(o.total || 0); cur.profit += profitOf(o); cur.orders += 1;
      m.set(name, cur);
    }
    return [...m.values()].sort((a, b) => b.revenue - a.revenue);
  };
  const bySource = breakdown(o => o.source || 'direct');
  const byPlace = breakdown(o => o.address?.province || 'Unknown');

  // Cards (always true today / week / month, from the full fetch).
  const startToday = new Date(); startToday.setUTCHours(0, 0, 0, 0);
  const startWeek = new Date(startToday); startWeek.setUTCDate(startWeek.getUTCDate() - ((startToday.getUTCDay() + 6) % 7));
  const sum = (from: Date) => {
    let revenue = 0, profit = 0, orders = 0;
    for (const o of allOrders) if (new Date(o.created_at) >= from) { revenue += Number(o.total || 0); profit += profitOf(o); orders += 1; }
    return { revenue, profit, orders };
  };
  const rangeTotal = inRange.reduce((acc, o) => { acc.revenue += Number(o.total || 0); acc.profit += profitOf(o); acc.orders += 1; return acc; }, { revenue: 0, profit: 0, orders: 0 });

  return NextResponse.json({
    period, costsSet, series, bySource, byPlace, rangeTotal,
    custom: !!(fromParam && toParam),
    today: sum(startToday), week: sum(startWeek), month: sum(startMonth),
  });
}
