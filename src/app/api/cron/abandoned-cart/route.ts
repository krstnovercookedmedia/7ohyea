import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, orderItemsHtml } from '@/lib/email';
import { renderEmail } from '@/lib/emailTemplates';
import { packPrice } from '@/lib/products';
import { getProducts } from '@/lib/productsServer';

const RECOVERY_CODE = 'COMEBACK5';
const RECOVERY_MIN = 25;
const GRACE_MS = 60 * 60 * 1000;            // wait 1h after abandonment before emailing
const WINDOW_MS = 7 * 24 * 60 * 60 * 1000;  // don't email carts older than 7 days

interface CartItem { id: string; qty: number; pack?: number }

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return true; // no secret configured → allow (dev)
  const auth = req.headers.get('authorization');
  const key = new URL(req.url).searchParams.get('key');
  return auth === `Bearer ${secret}` || key === secret;
}

// Vercel Cron hits this daily (see vercel.json). Emails everyone who started
// checkout 1h–7d ago, hasn't ordered, and hasn't already been reminded.
export async function GET(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }

  const sb = createServiceClient();
  const now = Date.now();
  const recentCutoff = new Date(now - GRACE_MS).toISOString();
  const oldCutoff = new Date(now - WINDOW_MS).toISOString();

  const { data: carts, error } = await sb
    .from('abandoned_carts')
    .select('*')
    .is('converted_at', null)
    .is('reminded_at', null)
    .lt('updated_at', recentCutoff)
    .gt('updated_at', oldCutoff)
    .limit(200);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const catalog = await getProducts();
  let sent = 0;

  for (const cart of carts || []) {
    const items = (cart.items as CartItem[])
      .map((i) => {
        const p = catalog.find((x) => x.id === i.id);
        if (!p) return null;
        return { id: i.id, qty: i.qty, name: p.name, price: packPrice(p.price, i.pack ?? 1) };
      })
      .filter(Boolean) as { id: string; qty: number; name: string; price: number }[];

    if (items.length === 0) continue;

    const { subject, html } = await renderEmail('abandoned_cart', {
      itemsTable: orderItemsHtml(items),
      code: RECOVERY_CODE,
      min: String(RECOVERY_MIN),
      cartUrl: `${siteUrl}/cart`,
    });
    await sendEmail(cart.email, subject, html);
    await sb.from('abandoned_carts').update({ reminded_at: new Date().toISOString() }).eq('id', cart.id);
    sent++;
  }

  return NextResponse.json({ ok: true, candidates: carts?.length ?? 0, sent });
}
