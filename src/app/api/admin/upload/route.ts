import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { reportError } from '@/lib/report';
import {
  BUCKET, MAX_IMAGE_EDGE, MAX_UPLOAD_BYTES, publicUrl, validateUpload,
} from '@/lib/upload';
import { storageKey } from '@/lib/uploadKey';
import { rehostHeroImage } from '@/lib/blogHero';

// Image upload for the admin panel. Admin-only, and guarded by the permission
// for the thing being edited: uploading a product photo is the same authority as
// renaming the product, and uploading an article image is the same authority as
// writing the article.
//
// `scope` picks which permission is required. It is validated against a fixed
// list rather than passed through — an unrecognised value must not fall back to
// "allow", and hasPerm() on a section nobody has would fail closed anyway, but
// an explicit allowlist says so in one place.

export const dynamic = 'force-dynamic';
// Uploading + re-encoding a 5 MB photo takes longer than the default budget.
export const maxDuration = 30;

/**
 * Create the bucket if it isn't there yet.
 *
 * Done here rather than in a migration because Storage buckets aren't part of the
 * SQL schema, and a migration that has to be applied by hand is one more thing
 * that can silently not happen. Idempotent, so it costs one cheap list call.
 */
async function ensureBucket(sb: ReturnType<typeof createServiceClient>): Promise<string | null> {
  const { data: buckets, error } = await sb.storage.listBuckets();
  if (error) return error.message;
  if (buckets?.some(b => b.name === BUCKET)) return null;

  const { error: createError } = await sb.storage.createBucket(BUCKET, {
    public: true,                                  // product photos are public by nature
    fileSizeLimit: MAX_UPLOAD_BYTES,
    allowedMimeTypes: ['image/webp'],              // we only ever write webp
  });
  // A parallel request may have created it between the two calls.
  if (createError && !/already exists/i.test(createError.message)) return createError.message;
  return null;
}

/** Sections allowed to upload, each requiring its own admin permission. */
const SCOPES = ['products', 'blog'] as const;
type Scope = (typeof SCOPES)[number];

/**
 * Copy an image that is already on the web onto our storage, and answer with
 * OUR url. Same resource as the upload below — "give me an image at a url we
 * serve" — same permission, same bucket, same sharp pipeline, so it lives here
 * rather than in a second route that would have to repeat the guard.
 *
 * 🔴 **It exists because a pasted or ingested url renders NOTHING in public and
 * says so NOWHERE.** `next/image` refuses a host outside `remotePatterns`
 * before it fetches — `/_next/image` answers 400 `"url" parameter is not
 * allowed` — so a foreign cover is a broken icon on the blog and a blank tile
 * on the shop, while this panel's own preview (a plain `<img>`, no such rule)
 * loads it perfectly. Andrew reported exactly that on 2026-09-28: the articles
 * the writing tool had published were showing no cover at all.
 *
 * The ingest route now copies a hero image on the way in, so new articles are
 * fine. This is how the ones ALREADY STORED get their real picture back —
 * their original urls are still in `blog_posts.img`, untouched, because the
 * repair that stopped the broken icons only changed what is rendered.
 *
 * ⚠️ It fetches a url the caller supplies, so it is an outbound request made on
 * the store's behalf. `rehostHeroImage` is what bounds it: https only (never
 * `file:` or `http:`), one 8s timeout, a 25 MB ceiling, and sharp has to decode
 * the bytes as an image before anything is stored. The caller must already hold
 * an admin permission to get this far.
 */
async function importFromUrl(req: NextRequest) {
  let url = '';
  let ref = '';
  let scope: Scope = 'products';
  try {
    const body = await req.json();
    url = typeof body?.url === 'string' ? body.url.trim() : '';
    ref = typeof body?.productId === 'string' && body.productId.trim() ? body.productId.trim() : '';
    const s = body?.scope;
    if (typeof s === 'string' && (SCOPES as readonly string[]).includes(s)) scope = s as Scope;
  } catch {
    return NextResponse.json({ error: 'Could not read the request.' }, { status: 400 });
  }

  // The permission for the thing being edited, checked once the scope is known
  // — the same order the multipart path uses and for the same reason.
  if (!requirePerm(req, scope)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!url) return NextResponse.json({ error: 'No image address was given.' }, { status: 400 });

  const sb = createServiceClient();
  const bucketError = await ensureBucket(sb);
  if (bucketError) {
    await reportError('upload.bucket', new Error(bucketError));
    return NextResponse.json({ error: 'Image storage is not available right now.' }, { status: 500 });
  }

  // Prefixed per scope so an article cover cannot collide with a product photo
  // of the same name in the one bucket they share.
  const stored = await rehostHeroImage(url, scope === 'blog' ? `blog-${ref || 'post'}` : (ref || 'product'));
  // 🔴 A null is a REFUSAL, not a quiet no-op. `rehostHeroImage` is deliberately
  // best-effort for the webhook — losing a cover must never reject an article —
  // but here a person pressed a button and is waiting to see the picture
  // change. Answering ok with the old value back would look exactly like the
  // button doing nothing. Each cause already has its own `blog.hero.*` row.
  if (!stored) {
    return NextResponse.json({
      error: "Couldn't copy that image. It may have moved, or it may not be an image.",
    }, { status: 502 });
  }
  return NextResponse.json({ url: stored });
}

export async function POST(req: NextRequest) {
  // Cheap gate first: the exact permission depends on `scope`, which is in the
  // body, but someone holding none of them should be turned away before we
  // parse up to 5 MB of multipart for them.
  if (!SCOPES.some(s => requirePerm(req, s))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  // Two input shapes, one resource. A JSON body means "copy this address"; a
  // multipart body means "here are the bytes". Branching on the content type
  // rather than splitting the route keeps ONE copy of the permission check, the
  // scope allowlist and `ensureBucket` — three things that must not drift.
  if ((req.headers.get('content-type') || '').includes('application/json')) {
    return importFromUrl(req);
  }

  let file: File | null = null;
  let productId: string | undefined;
  let scope: Scope = 'products';
  try {
    const form = await req.formData();
    const f = form.get('file');
    file = f instanceof File ? f : null;
    const pid = form.get('productId');
    productId = typeof pid === 'string' && pid.trim() ? pid.trim() : undefined;
    const s = form.get('scope');
    if (typeof s === 'string' && (SCOPES as readonly string[]).includes(s)) scope = s as Scope;
  } catch {
    return NextResponse.json({ error: 'Could not read the upload.' }, { status: 400 });
  }

  // After parsing, because the permission depends on the scope in the body. The
  // form is read before anything is decoded or stored, so an unauthorised caller
  // still gets no further than a discarded multipart parse.
  if (!requirePerm(req, scope)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const check = validateUpload(file);
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  let processed: Buffer;
  try {
    const input = Buffer.from(await file!.arrayBuffer());
    // `.rotate()` first so EXIF orientation is applied to the pixels; sharp then
    // drops metadata by default, which also strips GPS coordinates. Phone photos
    // routinely carry the location they were taken at, and these become public
    // files — so this is a privacy fix, not just a size one.
    processed = await sharp(input)
      .rotate()
      .resize({ width: MAX_IMAGE_EDGE, height: MAX_IMAGE_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    // sharp failing to decode is the real content check — file.type came from the
    // browser and can say anything.
    return NextResponse.json({ error: "That file isn't a readable image." }, { status: 400 });
  }

  const sb = createServiceClient();
  const bucketError = await ensureBucket(sb);
  if (bucketError) {
    await reportError('upload.bucket', new Error(bucketError));
    return NextResponse.json({ error: 'Image storage is not available right now.' }, { status: 500 });
  }

  const key = storageKey(productId, processed);
  const { error: uploadError } = await sb.storage.from(BUCKET).upload(key, processed, {
    contentType: 'image/webp',
    // Same bytes ⇒ same key, so an overwrite is always identical content.
    upsert: true,
    cacheControl: '31536000',
  });
  if (uploadError) {
    await reportError('upload.store', uploadError, { detail: { key } });
    return NextResponse.json({ error: 'Could not save the image.' }, { status: 500 });
  }

  const base = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
  if (!base) {
    await reportError('upload.config', new Error('NEXT_PUBLIC_SUPABASE_URL is not set'));
    return NextResponse.json({ error: 'Image storage is misconfigured.' }, { status: 500 });
  }

  return NextResponse.json({
    url: publicUrl(base, key),
    bytes: processed.length,
  });
}
