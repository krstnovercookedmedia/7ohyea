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
 * 🔴 **A CLEAN article publishes itself; one making a banned claim is HELD as a
 * draft and says so.** Owner, 2026-09-28: *"1. Published itself"*. This route
 * used to write a draft unconditionally, which was strictly safer and was
 * withdrawn for a reason worth recording: the tool auto-published into Wix, it
 * stopped doing so here, nobody knew a click was outstanding, and a month of
 * articles sat in /admin invisible to Google — so the articles the safety rule
 * protected were the ones nobody ever read either. What remains is the half
 * that matters: the most natural sentence such a tool can write is "our
 * lab-tested tablets", that claim is FALSE here (only the powders are tested),
 * and `bannedClaims()` holds exactly that. It is a filter, not a proof.
 *
 * 🔑 **A hold ALERTS.** A draft appearing silently is indistinguishable from
 * the tool having stopped sending — which is the state being got out of — so
 * `blog.ingest.held` is on `SHOP_ALERT_SCOPES` and reaches the shop's own
 * inbox rather than a developer's.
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
  // failure path. Losing a cover must never reject an article that is otherwise
  // fine.
  if (parsed.post.img) {
    // `blog-<slug>` is the STORAGE KEY HINT, not an id the function reads — the
    // caller names its own object, as it does for the multipart uploader. The
    // prefix is what keeps an article's cover from colliding with a product
    // photo of the same name in the one bucket they share.
    const stored = await rehostHeroImage(parsed.post.img, `blog-${parsed.post.id}`);
    // 🔴 A FAILED COPY KEEPS THE ORIGINAL ADDRESS. Writing null here — which is
    // what this did until 2026-09-28 — destroys the only thing that makes the
    // real picture recoverable, and turns a fixable article into a permanent
    // brand photo with nothing on any screen able to say what it should have
    // been. Kept, `canRenderImage()` still refuses the foreign host so the page
    // shows the brand photo exactly as before, `/admin` → Blog → Edit warns on
    // it, and its "Copy it onto our storage" button can finish the job. The
    // difference is entirely in whether the address survives.
    if (stored) parsed.post.img = stored;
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

  if (parsed.claims.length) {
    // 🔴 This one ALERTS, and it is the only `blog.ingest.*` row that does.
    // Everything else here is a developer's note; a held article is a job for
    // whoever works /admin, it is the *absence* of a published article so there
    // is nothing on any screen to notice, and the tool will not say it again.
    // That is the same shape as `shipping.delivery.problem` — hence its place
    // on `SHOP_ALERT_SCOPES`.
    //
    // ⚠️ The TITLE is in the message on purpose. `record_error` fingerprints on
    // the message, so each held article gets its own row and its own mail
    // instead of the second one joining a count nobody re-reads — and a
    // re-sent copy of the same article still dedups to one.
    void reportError('blog.ingest.held', `article "${parsed.post.title}" was held as a draft — read it before publishing`, {
      detail: { id: parsed.post.id, claims: parsed.claims },
    });
  } else if (parsed.warnings.length) {
    // Sanitiser notes only. These do not hold an article and nobody has to act
    // on them, so they are a count in /admin → Errors and never an email.
    void reportError('blog.ingest.review', `article "${parsed.post.title}" was cleaned up on the way in`, {
      detail: { id: parsed.post.id, warnings: parsed.warnings },
      alert: false,
    });
  }

  // 🔑 Read back from the WRITE, never from `parsed.post`. The two agree today;
  // if a trigger or a policy ever changed the stored value, reporting our own
  // intent would tell the tool an article is live when it is not — which is the
  // failure this whole area exists to end, in the other direction.
  const live = data?.published ?? parsed.post.published;

  return NextResponse.json({
    ok: true,
    id: data?.id,
    status: live ? 'published' : 'draft',
    // Said plainly either way, because a publishing tool reporting "published"
    // when the post is a draft is how a month of articles sat unnoticed.
    message: live
      ? 'Published and live on the blog.'
      : parsed.claims.length
        ? 'Held as a DRAFT in /admin → Blog: it makes a claim this shop cannot make. Reword it and press Publish.'
        : 'Saved as a DRAFT in /admin → Blog, because the payload asked for one. Press Publish to put it live.',
    warnings: parsed.warnings,
    heldFor: parsed.claims,
  });
}
