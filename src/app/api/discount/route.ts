import { parseBody, discountCheckSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { validateDiscount } from '@/lib/coupons';
import { getProducts } from '@/lib/productsServer';
import { packPrice } from '@/lib/products';

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.discount);
  if (limited) return limited;

  const parsed = await parseBody(req, discountCheckSchema);
  if (!parsed.ok) return parsed.response;
  const { code, subtotal, token, items } = parsed.data;
  if (!code || typeof subtotal !== 'number') {
    return NextResponse.json({ valid: false, error: "Something's not right. Please refresh and try again." });
  }
  const sb = createServiceClient();

  // 🔴 Priced from the CATALOGUE, never from the browser. The cart sends ids
  // and quantities so a product-scoped code knows what it is allowed to
  // discount; if it could send amounts too, a crafted request would decide its
  // own saving — the same rule the subtotal itself follows in `priceOrder`.
  // This answer is only a preview anyway: checkout re-prices everything.
  let lines: { id: string; amount: number; onSale: boolean }[] | undefined;
  if (items?.length) {
    const catalog = await getProducts();
    lines = items.flatMap(it => {
      const p = catalog.find(x => x.id === it.id);
      if (!p) return [];
      return [{
        id: p.id,
        amount: Math.round(packPrice(p, it.pack ?? 1) * it.qty * 100) / 100,
        onSale: Number(p.salePercent) > 0,
      }];
    });
  }

  const result = await validateDiscount(sb, code, subtotal, token, lines);
  return NextResponse.json(result);
}
