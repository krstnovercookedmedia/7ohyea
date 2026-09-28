import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { reportError } from '@/lib/report';
import { enforce } from '@/lib/rateLimitPublic';
import { normalizeIngest } from '@/lib/blogIngest';
import { rehostHeroImage } from '@/lib/blogHero';

/**
 * Publish an article sent by an outside writing tool.
 *
 * Built 2026-09-16 for **BabyLoveGrowth**, which had been publishing into the
 * old Wix site. That was never a DNS problem: it posts through the authorised
 * WIX ACCOUNT, so moving the domain could not have redirected it, and every
 * article written since the cutover landed on a site nobody can reach. This
 * storefront is not one of the platforms it supports natively, so the way in is
 * its Webhook integration — pointed here.
 *
 * ## The two things that decide whether this is safe
 *
 * 🔴 **It writes a DRAFT, always, whatever `status` the payload asks for.** An
 * outside tool generating copy about a controlled substance, straight onto a
 * live storefront with nobody reading it first, is not a trade this shop can
 * make: the most natural sentence such a tool can write is "our lab-tested
 * tablets", and that claim is false here (only the powders are tested) and is
 * the one the 2026-09-06 sweep spent a day removing from fifty places.
 * `testingCopy.test.ts` keeps it out of the repo and can say nothing at all
 * about a row that arrives over HTTP. So the article lands in /admin → Blog and
 * goes live on one click, after a human has read it.
 *
 * 🔴 **The secret is a bearer token and nothing else authorises this.** There is
 * no admin session behind a webhook, so `BLOG_INGEST_SECRET` is the entire
 * access control on a route that writes to a public page. Unset means the route
 * is OFF (503), not open — the `cronAuthorized()` rule: a missing secret must
 * fail closed, and the five cron routes are in this codebase because they once
 * did the opposite. It is compared in constant time and the route is
 * IP-throttled, because a bearer check is a guessing game if it can be retried
 * without limit.
 */

// Body sanitising walks the whole article; the platform default (10s) is ample,
// but an unusually long piece plus a cold start should not be killed halfway.
export const maxDuration = 30;

/** Tight: the only reason to repeat a rejected token is to guess another one. */
const LIMIT = {
  key: 'blog-ingest',
  max: 20,
  windowMs: 10 * 60_000,
  message: 'Too many publish attempts. Please try again shortly.',
};

/**
 * Constant-time compare.
 *
 * `a === b` on a secret leaks its length and, in principle, its prefix through
 * timing. Cheap to avoid, and this is the only thing standing between a webhook
 * URL and the store's own blog.
 */
function secretMatches(given: string, expected: string): boolean {
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}

/**
 * The token, from either header.
 *
 * Their WordPress plugin authenticates with `X-API-Key` and their webhook
 * integration with a bearer token, and which one this sends cannot be looked up
 * from here — so both are accepted. It costs nothing: the same secret has to
 * match either way.
 */
function presentedSecret(req: NextRequest): string {
  const auth = req.headers.get('authorization') || '';
  const bearer = /^Bearer\s+(.+)$/i.exec(auth);
  if (bearer) return bearer[1].trim();
  return (req.headers.get('x-api-key') || req.headers.get('x-webhook-secret') || auth).trim();
}

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMIT);
  if (limited) return limited;

  const expected = String(process.env.BLOG_INGEST_SECRET || '').trim();
  if (!expected) {
    // Fails CLOSED, and says why in a way the person configuring the webhook can
    // act on — "Unauthorized" here would send them hunting for a wrong token.
    return NextResponse.json(
      { error: 'Blog publishing over the API is switched off: BLOG_INGEST_SECRET is not set on the server.' },
      { status: 503 },
    );
  }
  if (!secretMatches(presentedSecret(req), expected)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    return NextResponse.json({ error: 'Body was not valid JSON.' }, { status: 400 });
  }

  const parsed = normalizeIngest(raw);
  if (!parsed.ok) {
    // 🔑 Names the keys it actually received. Nothing here has ever seen a real
    // payload from this tool, so a bare "invalid request" would mean one deploy
    // per guess at the field names; this turns it into one round trip.
    void reportError('blog.ingest.shape', parsed.error, {
      detail: { sawKeys: parsed.sawKeys },
      alert: false,
    });
    return NextResponse.json({ error: parsed.error, receivedKeys: parsed.sawKeys ?? [] }, { status: 400 });
  }

  // 🔴 The hero image is COPIED ONTO OUR STORAGE before the row is written.
  // The tool sends a URL on its own CDN, and `next/image` refuses any host
  // outside `remotePatterns` with a 400 — so storing theirs verbatim rendered a
  // broken icon on the index and the article (Andrew, 2026-09-28). Widening
  // `remotePatterns` instead would hotlink a third party for ever, which is the
  // bill this project already paid once when all 80 Wix blog images had to be
  // rehosted off `static.wixstatic.com`.
  //
  // ⚠️ Best-effort by construction: `rehostHeroImage` returns null on every
  // failure path, and null is exactly what `blogImage()` treats as "no picture
  // chosen", so the post falls through to a brand photo. Losing a cover must
  // never reject an article that is otherwise fine.
  if (parsed.post.img) {
    // `blog-<slug>` is the STORAGE KEY HINT, not an id the function reads — the
    // caller names its own object, as it does for the multipart uploader. The
    // prefix is what keeps an article's cover from colliding with a product
    // photo of the same name in the one bucket they share.
    parsed.post.img = await rehostHeroImage(parsed.post.img, `blog-${parsed.post.id}`);
  }

  const sb = createServiceClient();
  // Upsert on the slug, so a tool that re-sends a corrected article updates it
  // instead of leaving two near-identical posts competing for the same search
  // term — which is the one outcome worse for SEO than not publishing at all.
  const { data, error } = await sb
    .from('blog_posts')
    .upsert(parsed.post, { onConflict: 'id' })
    .select('id,title,published')
    .single();

  if (error) {
    // supabase-js RETURNS the error rather than throwing — the shape this
    // codebase keeps getting wrong. Answering ok here would tell the tool the
    // article was published while nothing was written, and it would never
    // re-send it.
    await reportError('blog.ingest.write', error.message, { detail: { id: parsed.post.id } });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (parsed.warnings.length) {
    // Visible in /admin → Errors rather than only in an HTTP response the tool
    // discards. A claim about lab-tested tablets is the reason this route does
    // not auto-publish, and somebody has to be told it was written.
    void reportError('blog.ingest.review', `article "${parsed.post.title}" needs a read before publishing`, {
      detail: { id: parsed.post.id, warnings: parsed.warnings },
      alert: false,
    });
  }

  return NextResponse.json({
    ok: true,
    id: data?.id,
    status: 'draft',
    // Said plainly, because a publishing tool reporting "published" when the
    // post is a draft is how a month of articles sits unnoticed in /admin.
    message: 'Saved as a DRAFT in /admin → Blog. Review it and press Publish to put it live.',
    warnings: parsed.warnings,
  });
}
