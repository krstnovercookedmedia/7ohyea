import { NextRequest, NextResponse } from 'next/server';
import sharp from 'sharp';
import { createServiceClient } from '@/lib/supabase';
import { enforce } from '@/lib/rateLimitPublic';
import { reportError } from '@/lib/report';
import { MAX_UPLOAD_BYTES, validateUpload } from '@/lib/upload';
import { REVIEW_BUCKET, MAX_REVIEW_IMAGE_EDGE, reviewImageUrl } from '@/lib/reviewUpload';
import { storageKey } from '@/lib/uploadKey';

// Photo upload for customer reviews. PUBLIC — no auth, by design, because
// requiring an account to attach a photo would cost more reviews than the photos
// are worth.
//
// Everything here follows from that. The admin uploader can afford to be
// friendly; this one assumes the caller is hostile until the bytes prove
// otherwise:
//
//   • rate limited per IP, tighter than the review limit itself,
//   • re-encoded through sharp, which is the only check that can't be forged —
//     `file.type` is set by the browser, so a PDF or an HTML file claiming
//     image/png gets a 400 when sharp fails to decode it,
//   • written as WebP only, and the bucket refuses every other MIME type, so
//     even a hypothetical bypass can't land an .html or .svg someone could link
//     a victim to from our domain,
//   • EXIF dropped by the re-encode, which for a customer photo means the GPS
//     coordinates of their home do not become a public URL.
//
// Uploading does NOT publish anything. The URL is returned to the form and only
// becomes visible if the review is submitted AND an admin approves it.

export const dynamic = 'force-dynamic';
// Re-encoding a 5 MB phone photo exceeds the default budget.
export const maxDuration = 30;

/**
 * Tighter than LIMITS.review (5/hour). A review carries up to three photos, so
 * this allows a couple of full submissions plus retries, and no more. It is a
 * separate bucket key from the review limit: a customer who fumbles an upload
 * must not spend the allowance they need to actually post the review.
 */
const UPLOAD_LIMIT = {
  key: 'review-upload',
  max: 12,
  windowMs: 60 * 60_000,
  message: 'Too many uploads from this connection. Please try again later.',
};

async function ensureBucket(sb: ReturnType<typeof createServiceClient>): Promise<string | null> {
  const { data: buckets, error } = await sb.storage.listBuckets();
  if (error) return error.message;
  if (buckets?.some(b => b.name === REVIEW_BUCKET)) return null;

  const { error: createError } = await sb.storage.createBucket(REVIEW_BUCKET, {
    public: true,
    fileSizeLimit: MAX_UPLOAD_BYTES,
    allowedMimeTypes: ['image/webp'],
  });
  if (createError && !/already exists/i.test(createError.message)) return createError.message;
  return null;
}

export async function POST(req: NextRequest) {
  const limited = await enforce(req, UPLOAD_LIMIT);
  if (limited) return limited;

  // Deliberately vague, like the other public endpoints: field-level detail
  // tells a prober how to shape the next attempt. The one exception is size,
  // which a real customer needs in order to act.
  const generic = { error: 'That image could not be uploaded.' };

  try {
    const form = await req.formData().catch(() => null);
    const file = form?.get('file');
    if (!(file instanceof File)) return NextResponse.json(generic, { status: 400 });

    const check = validateUpload(file);
    if (!check.ok) {
      const tooBig = /MB/.test(check.error);
      return NextResponse.json({ error: tooBig ? check.error : generic.error }, { status: 400 });
    }

    const input = Buffer.from(await file.arrayBuffer());

    // The real check. .rotate() applies EXIF orientation before the metadata is
    // dropped, so a portrait phone photo doesn't come out sideways.
    let output: Buffer;
    try {
      output = await sharp(input)
        .rotate()
        .resize(MAX_REVIEW_IMAGE_EDGE, MAX_REVIEW_IMAGE_EDGE, { fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80 })
        .toBuffer();
    } catch {
      return NextResponse.json(generic, { status: 400 });
    }

    const sb = createServiceClient();
    const bucketError = await ensureBucket(sb);
    if (bucketError) {
      void reportError('review.upload.bucket', bucketError);
      return NextResponse.json(generic, { status: 500 });
    }

    // Keyed on a hash of the final bytes: the same photo uploaded twice collapses
    // to one object, and the name carries nothing from the original filename —
    // which is customer-supplied and would otherwise become a public URL.
    const key = storageKey('review', output);
    const { error: uploadError } = await sb.storage
      .from(REVIEW_BUCKET)
      .upload(key, output, { contentType: 'image/webp', upsert: true });
    if (uploadError) {
      void reportError('review.upload.write', uploadError.message);
      return NextResponse.json(generic, { status: 500 });
    }

    const url = reviewImageUrl(process.env.NEXT_PUBLIC_SUPABASE_URL || '', key);
    return NextResponse.json({ url });
  } catch (e) {
    void reportError('review.upload', e);
    return NextResponse.json(generic, { status: 500 });
  }
}
