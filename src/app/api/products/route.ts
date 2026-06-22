import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { PRODUCTS } from '@/lib/products';
import type { Product } from '@/lib/products';

export const revalidate = 60;

function dbToProduct(r: Record<string, unknown>): Product {
  return {
    id:        r.id as string,
    name:      r.name as string,
    sub:       (r.sub as string) || '',
    cat:       r.cat as Product['cat'],
    strength:  r.strength as Product['strength'],
    tone:      (r.tone as string) || 't1',
    price:     Number(r.price),
    compareAt: r.compare_at ? Number(r.compare_at) : undefined,
    count:     (r.count as string) || '',
    mg:        (r.mg as string) || '',
    purity:    (r.purity as string) || 'Lab-tested',
    form:      (r.form as string) || 'Pressed tablet',
    rating:    Number(r.rating) || 4.8,
    reviews:   Number(r.reviews) || 0,
    badge:     r.badge as string | undefined,
    blurb:     (r.blurb as string) || '',
    use:       (r.use_note as string) || 'Analytical & research use only',
    serving:   (r.serving as string) || 'Not for human consumption',
    img:       r.img as string | undefined,
    batch:     (r.batch as string) || '',
    stock:     r.stock !== undefined && r.stock !== null ? Number(r.stock) : undefined,
  };
}

export async function GET() {
  try {
    const sb = createServiceClient();
    const { data, error } = await sb
      .from('products')
      .select('*')
      .eq('active', true)
      .order('sort_order');
    if (error || !data?.length) {
      return NextResponse.json({ products: PRODUCTS, source: 'static' });
    }
    return NextResponse.json({ products: data.map(dbToProduct), source: 'db' });
  } catch {
    return NextResponse.json({ products: PRODUCTS, source: 'static' });
  }
}
