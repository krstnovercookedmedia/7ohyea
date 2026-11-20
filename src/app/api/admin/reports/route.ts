import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { storeDayKey } from '@/lib/storeTime';
import { reportError } from '@/lib/report';
import { dbToProduct } from '@/lib/productsServer';
import { productSales, type SalesOrder } from '@/lib/productSales';
import { fetchAllRows } from '@/lib/pagedRows';
import { paymentMethodChip } from '@/lib/paymentMethod';

type Item = { id: string; qty: number; pack?: number };
type Order = { items: Item[]; subtotal: number; shipping: number; total: number; created_at: string; source?: string; email?: string | null; payment_method?: string | null; address?: { province?: string; city?: string } };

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
    // 🔴 `email`, and NOT the normalised spelling the sibling tables use.
    // `coupon_redemptions` and `abandoned_carts` both carry a `norm_email`;
    // `orders` does not, and no migration adds one. Naming it here took the
    // whole Reports tab down — PostgREST refuses a select naming a column that
    // does not exist, so `data` came back null and every card read $0 with 0
    // orders, which looks exactly like a shop that has sold nothing.
    // `productSales` lowercases it instead. Pinned by `productSales.test.ts`,
    // which checks this list against the columns the migrations actually add.
    //
    // 🔴 PAGED. PostgREST caps a select at 1000 rows in silence, so a range
    // covering more than a thousand paid orders quietly charted a thousand of
    // them: revenue, the chart, by-source, by-province and the by-product
    // table all understated, all looking completely plausible. A shop that has
    // just passed 1,000 orders reaches this on a 12-month range immediately,
    // and the longer the range the wronger the number — the opposite of what
    // anyone would expect from a date picker.
    fetchAllRows<Order>((from, to) => sb.from('orders')
      .select('items, subtotal, shipping, total, created_at, source, email, payment_method, address', { count: 'exact' })
      .eq('payment_status', 'paid').gte('created_at', fetchSince.toISOString())
      .range(from, to)),
    // 🔴 `select('*')` with NO `active` filter, deliberately. The product
    // breakdown has to show a SKU that sold inside the range and has since been
    // retired, and it prices lines through `packPrice`, which needs the pack
    // ladder and the sale percentage rather than just the cost.
    sb.from('products').select('*'),
  ]);

  // 🔴 A FAILED READ IS AN ERROR, NEVER A HEALTHY ZERO — and this is the fix
  // for the class, not just for the column above. supabase-js returns
  // `{ data: null, error }` rather than throwing, so an unchecked failure fell
  // straight through to `(ordersRes.data || [])` and every figure on the page
  // computed off an empty array: $0 today, $0 this week, $0 this month, an
  // empty chart and an empty breakdown. Nothing on screen said anything was
  // wrong, so a store still taking orders daily reported having sold nothing
  // and it took a screenshot from the owner to notice. That is the same rule
  // `/api/cron/shipping-watch` already states ("0 of 0, all fine" from a broken
  // query is a clean bill of health nobody earned) and the same "empty vs
  // broken" distinction as `dbFallback.ts`.
  //
  // ⚠️ It 500s rather than degrading, deliberately. Reports is a screen you
  // read numbers off to make decisions; a WRONG number that looks right is
  // worse than a screen that admits it is broken, and the admin panel already
  // renders a failed section as "This section couldn't load".
  if (ordersRes.error || productsRes.error) {
    const which = ordersRes.error ? 'orders' : 'products';
    void reportError('admin.reports.read', ordersRes.error || productsRes.error?.message, {
      detail: { table: which, period, custom: !!(fromParam && toParam) },
    });
    return NextResponse.json(
      { error: `Couldn't read ${which}. The figures would have been wrong, so nothing is shown.` },
      { status: 500 },
    );
  }

  // 🔴 A TRUNCATED read is refused on exactly the same grounds as a failed one,
  // and this is the half that a `truncated` flag exists to make possible. The
  // rows are real and they are not all of them, so every total computed from
  // them is understated by an unknown amount while looking entirely credible —
  // which is strictly worse than the 500, because nobody goes looking for a
  // number that seems fine. Narrowing the date range is the way through.
  if (ordersRes.truncated) {
    void reportError('admin.reports.truncated',
      `read ${ordersRes.rows.length} of ${ordersRes.total} paid orders`, {
      detail: { period, total: ordersRes.total, read: ordersRes.rows.length, custom: !!(fromParam && toParam) },
    });
    return NextResponse.json(
      { error: `That range covers ${ordersRes.total.toLocaleString('en-CA')} orders — more than this report can add up at once. Pick a shorter range.` },
      { status: 500 },
    );
  }

  const costMap: Record<string, number> = {};
  for (const p of productsRes.data || []) costMap[p.id] = Number(p.cost || 0);
  const costsSet = (productsRes.data || []).some(p => Number(p.cost || 0) > 0);

  const allOrders = ordersRes.rows;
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

  // 🔴 How much came in on each payment method (Andrew, 2026-11-20: "we need to
  // add the ability to see how much was spent on credit card / and how much was
  // e transfer").
  //
  // 🔑 **These are PAID orders only** — the fetch above is `.eq('payment_status',
  // 'paid')` — so this answers "how much money actually arrived by each route",
  // not "how much was ordered". That is the question asked, and it is also the
  // only honest reading: this store places every order `pending` and marks it
  // paid when the money lands, so an unpaid card order is a Square tab somebody
  // closed, not revenue. ⚠️ It therefore will NOT reconcile against /admin →
  // Overview's "Pending payment", which is deliberately the opposite set.
  //
  // ⚠️ Labelled through `paymentMethodChip`, never a second map here. The
  // Orders table already renders these three names and two copies would
  // eventually disagree about whether it is "e-Transfer" or "E-transfer" — the
  // `trackingUrl()` failure, and the reason `paymentMethodColor` delegates too.
  // It also prints an unrecognised method rather than filing it under Card, so
  // a legacy `stripe` row shows up as its own line instead of silently
  // inflating the one method nobody checks.
  const byMethod = breakdown(o => paymentMethodChip(o.payment_method).label);

  // 🔴 Seeded from the CATALOGUE, so a product that sold nothing is a visible
  // zero row rather than an absent one — which is the only way this answers
  // "which SKUs should I drop?" as well as "what is selling?". See
  // `productSales.ts`.
  const catalog = (productsRes.data || []).map(r => {
    const p = dbToProduct(r as Record<string, unknown>);
    return { ...p, active: (r as { active?: unknown }).active !== false };
  });
  const byProduct = productSales(inRange as unknown as SalesOrder[], catalog);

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
    period, costsSet, series, bySource, byPlace, byMethod, byProduct, rangeTotal,
    custom: !!(fromParam && toParam),
    today: sum(startToday), week: sum(startWeek), month: sum(startMonth),
  });
}
