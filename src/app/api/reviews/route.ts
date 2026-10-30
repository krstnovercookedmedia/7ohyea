import { parseBody, reviewSchema } from '@/lib/schemas';
import { sanitizeReviewImages } from '@/lib/reviewUpload';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { getAllReviewAggregates } from '@/lib/reviewsServer';
import { getProducts } from '@/lib/productsServer';
import { sendEmail, escapeHtml, adminEmails, emailWrapper } from '@/lib/email';
import { reportError } from '@/lib/report';
import { absoluteUrl } from '@/lib/seo';

/**
 * 🔴 This route had NO `maxDuration` and so ran on the platform's 10s default,
 * which stopped being safe the moment the admin notification was added below.
 * The POST now does a catalogue read and a `sendEmail` — and `sendEmail` retries
 * a 429 three times with up to 2s of backoff, which is a real state for this
 * store (it is why that retry exists). Overrun, the function is killed AFTER the
 * review row is already stored: the customer sees a failed submission for a
 * review that saved, writes it again, and the shop gets a duplicate.
 *
 * ⚠️ The notification is deliberately AWAITED rather than left floating — a
 * promise still running when a serverless response returns can be killed, which
 * is the trap the shipped email was fixed for. So the budget has to cover it.
 *
 * ⚠️ `maxDuration` is build output, not an env var: it needs a deploy. Same
 * value and same reasoning as `/api/orders` and `/api/reviews/upload`.
 */
export const maxDuration = 30;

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

    await notifyAdminOfReview({
      product_id, name: name.trim(), role: role?.trim() || '', email: email?.trim() || '',
      rating: Number(rating), comment: comment.trim(),
    });

    return NextResponse.json({ id: data.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * Tell the shop a review is waiting to be approved.
 *
 * Owner, 2026-10-30: *"Add an email notification … when someone leaves a review
 * that needs to be approved"*.
 *
 * 🔑 **Nothing else announces one.** The public POST inserts `approved: false`
 * — always, and `reviewPending.test.ts` pins that, which is what makes the
 * subject line's "needs approval" true rather than a guess — so a review sits
 * invisible until somebody happens to open `/admin` → Reviews. The customer has
 * meanwhile been told it is "waiting to be approved", so the delay is a promise
 * the shop made and had no way of hearing about. It is also not a free wait:
 * approving is what awards the review's loyalty point.
 *
 * 🔴 **It can NEVER fail the submission, and that ordering is the point.** The
 * row is already stored by the time this runs, and the customer's screen is
 * about to say so. Throwing here would tell somebody their review did not send
 * when it did — and they would write it again. So: its own try, its own report,
 * and the response is the same either way.
 *
 * ⚠️ **`adminEmails()`, never a literal.** It resolves `ADMIN_EMAIL`, which is
 * also what the new-order alert and the form inquiries use, so there is one
 * address to change. A hardcoded one would fail `contactEmail.test.ts` anyway,
 * and more to the point it would follow the codebase to a future owner.
 *
 * ⚠️ **`absoluteUrl()`, never a hand-rolled env read.** It is built on the
 * hardcoded `SITE_URL`, so there is no configuration state in which the button
 * degrades to a relative path — which in an email resolves against nothing and
 * is simply dead. `emailLinks.test.ts` exists because the order email's own Pay
 * button once fell back to the preview origin and sent a paying customer to a
 * Vercel login page.
 *
 * ⚠️ **Every customer-supplied value is escaped.** The name, role, address and
 * comment are attacker-controlled text going into an HTML mail — the same rule
 * `/api/contact` follows for the same reason. That this one is read only by the
 * shop is not a mitigation; it is the reason it matters, because the reader
 * trusts it.
 */
async function notifyAdminOfReview(r: {
  product_id: string; name: string; role: string; email: string; rating: number; comment: string;
}) {
  try {
    const to = adminEmails();
    if (!to.length) return;

    // The id is a readable slug, so it is a usable fallback on its own — but a
    // product NAME is what the owner recognises, and `getProducts()` falls back
    // to the bundled catalogue rather than throwing, so this cannot be the thing
    // that stops the mail going out.
    let productName = r.product_id;
    try {
      const found = (await getProducts()).find(p => p.id === r.product_id);
      if (found?.name) productName = found.name;
    } catch { /* the id stands in */ }

    const stars = '★'.repeat(Math.max(0, Math.min(5, r.rating))) + '☆'.repeat(Math.max(0, 5 - r.rating));
    const who = escapeHtml(r.name) + (r.role ? ` · ${escapeHtml(r.role)}` : '');

    const sent = await sendEmail(
      to,
      // The rating is in the SUBJECT because it is what decides how urgently
      // this gets opened — a one-star needs reading today, a five-star does not.
      `New review awaiting approval · ${r.rating}★ · ${productName}`,
      emailWrapper(`
        <h2 style="margin:0 0 14px;font-size:18px;color:#111">A review is waiting to be approved</h2>
        <p style="margin:0 0 16px;color:#374151;line-height:1.6">
          It is <strong>not public yet</strong>. Approve or reject it in
          /admin &rarr; Reviews.
        </p>
        <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Product</td><td style="padding:4px 0;font-weight:600;text-align:right">${escapeHtml(productName)}</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Rating</td><td style="padding:4px 0;font-weight:700;text-align:right">${stars} (${r.rating}/5)</td></tr>
          <tr><td style="padding:4px 0;color:#6b7280;font-size:14px">From</td><td style="padding:4px 0;text-align:right">${who}</td></tr>
          ${r.email ? `<tr><td style="padding:4px 0;color:#6b7280;font-size:14px">Account</td><td style="padding:4px 0;text-align:right">${escapeHtml(r.email)}</td></tr>` : ''}
        </table>
        <p style="margin:0 0 4px;color:#6b7280;font-size:13px"><strong>What they wrote:</strong></p>
        <p style="margin:0 0 18px;padding:12px;background:#f4f2f3;border-radius:6px;color:#374151;line-height:1.6;white-space:pre-wrap">${escapeHtml(r.comment)}</p>
        <a href="${absoluteUrl('/admin#reviews')}" style="display:inline-block;padding:11px 20px;background:#df413f;color:#fff;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">Open Reviews</a>
      `),
      undefined, { kind: 'admin_review' });

    // `sendEmail` RETURNS false rather than throwing, so this has to be read.
    // Unread, the one failure that matters here — the shop never hearing about a
    // review — would look exactly like nobody having written one.
    if (!sent) {
      await reportError('review.notify_unsent', 'Review submitted but the admin notification did not send', {
        detail: { product: r.product_id, rating: r.rating }, alert: false,
      });
    }
  } catch (e) {
    await reportError('review.notify', e, { detail: { product: r.product_id }, alert: false });
  }
}
