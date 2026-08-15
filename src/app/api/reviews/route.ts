import { parseBody, reviewSchema } from '@/lib/schemas';
import { sanitizeReviewImages } from '@/lib/reviewUpload';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { getAllReviewAggregates } from '@/lib/reviewsServer';

export async function GET(req: NextRequest) {
  const productId = req.nextUrl.searchParams.get('product_id');
  const featured = req.nextUrl.searchParams.get('featured');

  // Ratings for every product at once, for the stars on the shop grid. Handled
  // before the product_id check because it deliberately has no product — one
  // request draws the whole grid instead of one per card.
  if (req.nextUrl.searchParams.get('summary') === 'true') {
    return NextResponse.json({ summary: await getAllReviewAggregates() });
  }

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

    // Every approved review across all products, for /reviews. Same approved-only
    // gate as the per-product list; owner replies come along so the page can show
    // the store's answers, which are half the reason a reviews page is worth
    // reading at all.
    if (req.nextUrl.searchParams.get('all') === 'true') {
      const ALL = 'id, product_id, name, role, rating, comment, created_at, verified, helpful_count, owner_reply, owner_reply_at, images';
      const r = await supabase
        .from('reviews')
        .select(ALL)
        .eq('approved', true)
        .order('created_at', { ascending: false })
        .limit(200);
      if (r.error) return NextResponse.json({ reviews: [] });
      return NextResponse.json({ reviews: r.data ?? [] });
    }

    if (!productId) return NextResponse.json({ error: 'product_id required' }, { status: 400 });

    // Try the full field set (Verified / helpful / owner reply). If those
    // columns aren't migrated yet, fall back to the base fields so live
    // reviews never break.
    const EXT = 'id, name, role, rating, comment, created_at, verified, helpful_count, owner_reply, owner_reply_at, images';
    const BASE = 'id, name, role, rating, comment, created_at';
    const extRes = await supabase
      .from('reviews')
      .select(EXT)
      .eq('product_id', productId)
      .eq('approved', true)
      .order('created_at', { ascending: false });
    const res = extRes.error
      ? await supabase
          .from('reviews')
          .select(BASE)
          .eq('product_id', productId)
          .eq('approved', true)
          .order('created_at', { ascending: false })
      : extRes;
    if (res.error) return NextResponse.json({ error: res.error.message }, { status: 500 });

    // Normalize so the UI always has the fields, migrated or not.
    const rows = (res.data ?? []) as Array<Record<string, unknown>>;
    const reviews = rows.map((r) => ({
      id: r.id as string,
      name: r.name as string,
      role: (r.role as string) ?? '',
      rating: Number(r.rating) || 0,
      comment: r.comment as string,
      created_at: r.created_at as string,
      verified: (r.verified as boolean) ?? true,
      helpful_count: Number(r.helpful_count) || 0,
      images: Array.isArray(r.images) ? (r.images as string[]) : [],
      owner_reply: (r.owner_reply as string | null) ?? null,
      owner_reply_at: (r.owner_reply_at as string | null) ?? null,
    }));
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
  const limited = await enforce(req, LIMITS.review);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, reviewSchema);
    if (!parsed.ok) return parsed.response;
    const { product_id, name, role, email, rating, comment, images } = parsed.data;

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
        // Only URLs this server issued survive. The client sends these back to
        // us, so until this runs they are attacker-controlled: without it, a
        // crafted request could attach any image on the internet and we would
        // render it on the product page under our own brand — and the owner of
        // that URL could swap the picture after moderation approved something
        // harmless.
        images: sanitizeReviewImages(images, process.env.NEXT_PUBLIC_SUPABASE_URL || ''),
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
