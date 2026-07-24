import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, emailWrapper, orderItemsHtml } from '@/lib/email';
import { PRODUCTS, packPrice } from '@/lib/products';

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
  let sent = 0;

  for (const cart of carts || []) {
    const items = (cart.items as CartItem[])
      .map((i) => {
        const p = PRODUCTS.find((x) => x.id === i.id);
        if (!p) return null;
        return { id: i.id, qty: i.qty, name: p.name, price: packPrice(p.price, i.pack ?? 1) };
      })
      .filter(Boolean) as { id: string; qty: number; name: string; price: number }[];

    if (items.length === 0) continue;

    const html = emailWrapper(`
      <p style="margin:0 0 6px;font-size:13px;letter-spacing:0.04em;text-transform:uppercase;color:#a4122b;font-weight:700">Still thinking it over?</p>
      <h1 style="margin:0 0 12px;font-size:23px;color:#111">You left something in your cart</h1>
      <p style="margin:0 0 20px;font-size:15px;line-height:1.6;color:#374151">
        Your cart is still saved. To help you finish up, here's <strong>$5 off</strong> your order.
      </p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:8px">${orderItemsHtml(items)}</table>
      <div style="margin:22px 0;padding:18px 20px;background:#fdf1f2;border:1px dashed #a4122b;border-radius:10px;text-align:center">
        <div style="font-size:12px;letter-spacing:0.06em;text-transform:uppercase;color:#6b7280;margin-bottom:4px">Your discount code</div>
        <div style="font-size:24px;font-weight:800;letter-spacing:0.04em;color:#a4122b;font-family:ui-monospace,monospace">${RECOVERY_CODE}</div>
        <div style="font-size:12px;color:#9ca3af;margin-top:4px">$5 off orders over $${RECOVERY_MIN} · apply at checkout</div>
      </div>
      <div style="text-align:center;margin:8px 0 4px">
        <a href="${siteUrl}/cart" style="display:inline-block;background:#a4122b;color:#fff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 30px;border-radius:999px">Complete your order →</a>
      </div>
      <p style="margin:20px 0 0;font-size:12px;color:#9ca3af;line-height:1.5">
        Prices in ${'CAD'}. If you've already ordered, please ignore this email. Products are for laboratory and research use only.
      </p>
    `);

    await sendEmail(cart.email, `You left something in your cart — here's $5 off`, html);
    await sb.from('abandoned_carts').update({ reminded_at: new Date().toISOString() }).eq('id', cart.id);
    sent++;
  }

  return NextResponse.json({ ok: true, candidates: carts?.length ?? 0, sent });
}
