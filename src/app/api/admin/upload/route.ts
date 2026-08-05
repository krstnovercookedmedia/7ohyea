import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { reportError } from '@/lib/report';
import {
  BUCKET, MAX_IMAGE_EDGE, MAX_UPLOAD_BYTES, publicUrl, validateUpload,
} from '@/lib/upload';
import { storageKey } from '@/lib/uploadKey';

// Product image upload. Admin-only; guarded by the same 'products' permission as
// editing a product, since being able to change a product photo is the same
// authority as being able to change its name.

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

export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'products')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let file: File | null = null;
  let productId: string | undefined;
  try {
    const form = await req.formData();
    const f = form.get('file');
    file = f instanceof File ? f : null;
    const pid = form.get('productId');
    productId = typeof pid === 'string' && pid.trim() ? pid.trim() : undefined;
  } catch {
    return NextResponse.json({ error: 'Could not read the upload.' }, { status: 400 });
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
