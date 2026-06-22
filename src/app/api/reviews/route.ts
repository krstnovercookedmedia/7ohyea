import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get('product_id');
  const featured = req.nextUrl.searchParams.get('featured');

  try {
    const supabase = createServiceClient();

    if (featured === 'true') {
      const { data, error } = await supabase
        .from('reviews')
        .select('id, product_id, name, role, rating, comment, created_at')
        .eq('approved', true)
        .eq('featured', true)
        .order('created_at', { ascending: false })
        .limit(6);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ reviews: data ?? [] });
    }

    if (!productId) return NextResponse.json({ error: 'product_id required' }, { status: 400 });

    const { data, error } = await supabase
      .from('reviews')
      .select('id, name, role, rating, comment, created_at')
      .eq('product_id', productId)
      .eq('approved', true)
      .order('created_at', { ascending: false });

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const reviews = data ?? [];
    const count = reviews.length;
    const avg = count > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / count : 0;
    const dist = [5, 4, 3, 2, 1].map(star => ({
      star,
      count: reviews.filter(r => r.rating === star).length,
    }));

    return NextResponse.json({ reviews, count, avg: Math.round(avg * 10) / 10, dist });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { product_id, name, role, email, rating, comment } = await req.json();

    if (!product_id || !name?.trim() || !comment?.trim() || !rating) {
      return NextResponse.json({ error: 'product_id, name, rating, and comment are required' }, { status: 400 });
    }
    if (rating < 1 || rating > 5) {
      return NextResponse.json({ error: 'Rating must be 1–5' }, { status: 400 });
    }
    if (comment.trim().length < 10) {
      return NextResponse.json({ error: 'Comment must be at least 10 characters' }, { status: 400 });
    }

    const supabase = createServiceClient();
    const { data, error } = await supabase
      .from('reviews')
      .insert({
        product_id,
        name: name.trim(),
        role: role?.trim() || null,
        email: email?.trim() || null,
        rating: Number(rating),
        comment: comment.trim(),
        approved: false,
        featured: false,
      })
      .select('id')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ id: data.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
