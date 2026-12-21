import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { hasPerm } from '@/lib/admin-auth';
import { sanitizeBody } from '@/lib/wixImport';

const isAdmin = (req: NextRequest) => hasPerm(req.headers.get('x-admin-key'), 'blog');

/**
 * The columns the Blog panel edits — everything else in the request body is
 * DROPPED rather than written.
 *
 * 🔴 **This route used to do `.insert(body)` and `.update(fields)` with the
 * whole parsed request.** Whatever JSON arrived became columns, so the shape of
 * a write was decided by the caller rather than by this file. That is a
 * mass-assignment hole in the ordinary sense, and it is worse here than the
 * phrase suggests: `blog_posts` is read by the public storefront, so a column
 * nobody meant to expose is a column on a page Google indexes.
 *
 * ⚠️ **It mirrors `DbPost` in the admin panel.** Add a field there and it must
 * be added here, or saving it appears to work and silently changes nothing —
 * the `clearableFields` failure in a new place. A test pins the two together.
 */
const WRITABLE = [
  'title', 'cat', 'read_time', 'date_label', 'tone',
  'excerpt', 'body', 'img', 'featured', 'published', 'sort_order',
] as const;

/**
 * Keep only the writable columns, and run the article body through the SAME
 * sanitiser the webhook ingest uses.
 *
 * 🔴 **`body` renders through `dangerouslySetInnerHTML`** at
 * `blog/[slug]/page.tsx`. `/api/blog/ingest` has sanitised since it was built,
 * and this door never did — so the storefront's protection against stored XSS
 * depended on which route the article came in by. An admin holding only the
 * `blog` permission (grantable to staff, and part of the Marketing role) could
 * put running script on every page of the public site.
 *
 * 🔑 The guard is the INVARIANT — *no HTML reaches `blog_posts.body` without
 * passing the sanitiser* — not a check on one route. Both writers now share
 * `sanitizeBody`, and a test walks every writer to `blog_posts` and fails on
 * one that does not.
 *
 * ⚠️ Sanitising is near-idempotent on bodies already stored: the 39 imported
 * articles and the SEO rewrites use the tag set it allows, so re-saving one
 * does not rewrite it. Pinned by a test over a real stored body, because
 * "opening a post in the editor silently reformats it" would be a far quieter
 * bug than the one being fixed.
 */
function clean(input: unknown): Record<string, unknown> {
  const src = (input ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of WRITABLE) if (k in src) out[k] = src[k];
  if (typeof out.body === 'string') out.body = sanitizeBody(out.body).html;
  return out;
}

export async function GET(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('blog_posts').select('*').order('sort_order');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ posts: data });
}

export async function POST(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();
  // `id` is the slug and the post's public URL, so it is settable only here,
  // on creation — never by PATCH, which would 404 every link the old one
  // earned. Same rule, and the same reasoning, as a product's id.
  const id = String(body?.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'A post id (the URL slug) is required' }, { status: 400 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('blog_posts').insert({ ...clean(body), id }).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ post: data });
}

export async function PATCH(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await req.json();
  const id = String(body?.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'A post id is required' }, { status: 400 });
  const fields = clean(body);
  if (Object.keys(fields).length === 0) {
    return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
  }
  const sb = createServiceClient();
  const { data, error } = await sb.from('blog_posts').update(fields).eq('id', id).select().single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ post: data });
}

export async function DELETE(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { id } = await req.json();
  const sb = createServiceClient();
  const { error } = await sb.from('blog_posts').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
