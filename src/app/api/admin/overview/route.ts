import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { startOfStoreDay } from '@/lib/storeTime';
import { fetchAllRows } from '@/lib/pagedRows';

type TotalRow = { total: number; payment_status?: string };

// Dashboard summary: KPIs, recent orders (with source), recent chats (with preview).
export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'overview')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const sb = createServiceClient();
  // 🔴 The STORE's day, not a UTC one. `setUTCHours(0,0,0,0)` rolled this over
  // at 5pm Pacific, so from late afternoon the owner's dashboard reported the
  // next day — an evening with thirty orders behind it read "Orders today: 2"
  // and the revenue figure reset while the shop was still taking orders.
  const startToday = startOfStoreDay();
  const iso = startToday.toISOString();

  const [recentOrdersRes, todayOrdersRes, pendingRes, recentChatsRes, activeChatsRes] = await Promise.all([
    sb.from('orders').select('order_number, name, source, total, payment_status, created_at').order('created_at', { ascending: false }).limit(6),
    // 🔴 Both order reads are PAGED, because PostgREST caps a select at 1000
    // rows and reports nothing. Today's is bounded by the business and would
    // take an extraordinary day to reach; the pending one is NOT bounded at
    // all — it is every unpaid order ever, and this shop leaves an order
    // pending until the money lands, so it only ever grows.
    fetchAllRows<TotalRow>((from, to) => sb.from('orders')
      .select('total, payment_status', { count: 'exact' }).gte('created_at', iso).range(from, to)),
    // Selects `total` rather than a head-count so the same query yields both the
    // number of pending orders and what they're worth. The dollar figure is the
    // one that actually gets used: the Square hosted link carries no order
    // reference, so reconciling a deposit means matching it against a total.
    fetchAllRows<TotalRow>((from, to) => sb.from('orders')
      .select('total', { count: 'exact' }).eq('payment_status', 'pending').range(from, to)),
    sb.from('chat_conversations').select('id, name, topic, last_message_at, admin_unread').order('last_message_at', { ascending: false }).limit(5),
    sb.from('chat_conversations').select('id', { count: 'exact', head: true }).eq('status', 'open'),
  ]);

  const todayOrders = todayOrdersRes.rows;
  const paidToday = todayOrders.filter(o => o.payment_status === 'paid');
  const revenueToday = paidToday.reduce((s, o) => s + Number(o.total || 0), 0);

  const pendingRows = pendingRes.rows;
  const pendingValue = pendingRows.reduce((s, o) => s + Number(o.total || 0), 0);

  // Latest message preview per recent chat (single extra query).
  const chatIds = (recentChatsRes.data || []).map(c => c.id);
  const previews: Record<string, string> = {};
  if (chatIds.length) {
    const { data: msgs } = await sb.from('chat_messages')
      .select('conversation_id, body, created_at')
      .in('conversation_id', chatIds).order('created_at', { ascending: false });
    for (const m of msgs || []) if (!previews[m.conversation_id]) previews[m.conversation_id] = m.body;
  }
  const recentChats = (recentChatsRes.data || []).map(c => ({ ...c, preview: previews[c.id] || '' }));

  return NextResponse.json({
    revenueToday,
    paidToday: paidToday.length,
    ordersToday: todayOrders.length,
    pending: pendingRows.length,
    pendingValue,
    activeChats: activeChatsRes.count || 0,
    recentOrders: recentOrdersRes.data || [],
    recentChats,
  });
}
