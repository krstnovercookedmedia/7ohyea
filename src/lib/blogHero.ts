// Pull an ingested article's hero image onto OUR storage.
//
// 🔴 **Why this exists rather than widening `remotePatterns`.** The publishing
// tool sends a `heroImageUrl` on its own CDN, and the two ways to render that
// are: allow their host in `next.config.ts`, or copy the bytes here. Allowing
// the host is the smaller diff and the wrong answer —
//   · it hotlinks a third party for ever, so the pictures die with their
//     account. This project has already paid that bill once: all 80 Wix blog
//     images lived on `static.wixstatic.com` and had to be rehosted in a hurry
//     (`scripts/rehost-blog-images.js`) precisely because they were about to
//     stop being ours;
//   · it points our image optimizer at somebody else's origin, which is the
//     "general image proxy" `remotePatterns` is deliberately scoped against;
//   · and it makes every future publisher a config change.
//
// ⚠️ **Best-effort, and a failure must never fail the ingest.** The article is
// the thing being published; losing its cover photo costs a brand photo in its
// place (`blogImage()` falls through to `BLOG_IMAGES` / `DEFAULT_BLOG_IMAGE`),
// while throwing here would reject an article that is otherwise perfect. Every
// path returns `null` rather than raising, and the caller stores null.
//
// ⚠️ **Server only** — it reads the service key and imports `sharp`. Never let
// `blogImages.ts` (client-reachable) import this.
import sharp from 'sharp';
import { createServiceClient } from './supabase';
import { storageKey } from './uploadKey';
import { publicUrl } from './upload';
import { reportError } from './report';

/** Matches the product/blog uploader, so one bucket holds one kind of object. */
const BUCKET = 'product-images';
const MAX_EDGE = 1200;

/**
 * How long we will wait, and how much we will read.
 *
 * 🔴 Both are required and they guard different things. Without a timeout a
 * hung CDN holds the ingest request open until the platform kills it, and the
 * publishing tool sees a failed publish for an article that was fine. Without a
 * size cap a mistakenly-linked 200 MB TIFF is pulled into memory on a
 * serverless function, which is an out-of-memory kill rather than an error
 * anyone can read.
 */
const FETCH_TIMEOUT_MS = 8000;
const MAX_BYTES = 25 * 1024 * 1024;

/**
 * Fetch `url`, re-encode it, store it in our bucket and return OUR public URL.
 * Returns null if anything at all goes wrong.
 *
 * 🔑 The re-encode is not cosmetic. It is the same sharp pipeline the admin
 * uploader runs, so it (a) proves the bytes really are an image — a CDN serving
 * an HTML error page with `content-type: image/png` is caught here and nowhere
 * else, (b) strips metadata, and (c) normalises everything to WebP so
 * `storageKey`'s content hash means the same thing for every object in the
 * bucket.
 *
 * ⚠️ `ref` is the **storage-key hint**, not an id to interpret — the caller
 * decides how the object is named, exactly as it does for the multipart
 * uploader. The ingest route passes `blog-<slug>`; the admin's "copy it onto
 * our storage" button passes whatever it is editing. It also labels the
 * `error_log` detail, so make it something a person can look up.
 */
export async function rehostHeroImage(url: string, ref: string): Promise<string | null> {
  const src = String(url || '').trim();
  // Only ever reach out over https to a real host. A `file:` or `http:` URL
  // here would be a request this server makes on behalf of whoever can call the
  // ingest endpoint, which is the shape of an SSRF.
  let parsed: URL;
  try { parsed = new URL(src); } catch { return null; }
  if (parsed.protocol !== 'https:') {
    void reportError('blog.hero.scheme', new Error(`refused ${parsed.protocol}//`), {
      detail: { ref, url: src.slice(0, 200) }, alert: false,
    });
    return null;
  }

  let processed: Buffer;
  try {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(parsed.toString(), { signal: ctl.signal, redirect: 'follow' });
    } finally {
      clearTimeout(timer);
    }
    if (!res.ok) {
      void reportError('blog.hero.fetch', new Error(`HTTP ${res.status}`), {
        detail: { ref, url: src.slice(0, 200) }, alert: false,
      });
      return null;
    }
    const raw = Buffer.from(await res.arrayBuffer());
    if (raw.length > MAX_BYTES) {
      void reportError('blog.hero.toobig', new Error(`${raw.length} bytes`), {
        detail: { ref, url: src.slice(0, 200) }, alert: false,
      });
      return null;
    }
    processed = await sharp(raw)
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer();
  } catch (e) {
    // Covers the abort, a DNS failure, and sharp refusing to decode — all of
    // which mean the same thing to the caller: there is no usable picture.
    void reportError('blog.hero.read', e, { detail: { ref, url: src.slice(0, 200) }, alert: false });
    return null;
  }

  try {
    const sb = createServiceClient();
    const key = storageKey(ref, processed);
    const { error } = await sb.storage.from(BUCKET).upload(key, processed, {
      contentType: 'image/webp',
      // Same bytes ⇒ same key, so an overwrite is byte-identical. That is also
      // what makes re-ingesting the same article cost nothing.
      upsert: true,
      cacheControl: '31536000',
    });
    if (error) {
      void reportError('blog.hero.store', error, { detail: { ref, key }, alert: false });
      return null;
    }
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    if (!base) {
      void reportError('blog.hero.config', new Error('NEXT_PUBLIC_SUPABASE_URL is not set'), {
        detail: { ref }, alert: false,
      });
      return null;
    }
    return publicUrl(base, key);
  } catch (e) {
    void reportError('blog.hero.store', e, { detail: { ref }, alert: false });
    return null;
  }
}
