import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { isOwner, hashPassword, GRANTABLE_SECTIONS } from '@/lib/admin-auth';

const cleanPerms = (p: unknown): string[] =>
  Array.isArray(p) ? p.filter(x => typeof x === 'string' && GRANTABLE_SECTIONS.includes(x)) : [];

export async function GET(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('admin_users')
    .select('id, email, name, perms, active, created_at').order('created_at', { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ users: data || [] });
}

export async function POST(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { email, name, password, perms } = await req.json();
  if (!email || !password) return NextResponse.json({ error: 'Email and password required' }, { status: 400 });
  if (String(password).length < 6) return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('admin_users')
    .insert({ email: String(email).trim().toLowerCase(), name: name || null, password_hash: hashPassword(String(password)), perms: cleanPerms(perms) })
    .select('id, email, name, perms, active, created_at').single();
  if (error) return NextResponse.json({ error: error.code === '23505' ? 'A user with that email already exists.' : error.message }, { status: 400 });
  return NextResponse.json({ user: data });
}

export async function PATCH(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { id, name, perms, active, password } = await req.json();
  if (!id) return NextResponse.json({ error: 'Missing id' }, { status: 400 });
  const patch: Record<string, unknown> = {};
  if (name !== undefined) patch.name = name;
  if (perms !== undefined) patch.perms = cleanPerms(perms);
  if (active !== undefined) patch.active = !!active;
  if (password) {
    if (String(password).length < 6) return NextResponse.json({ error: 'Password must be at least 6 characters' }, { status: 400 });
    patch.password_hash = hashPassword(String(password));
  }
  const sb = createServiceClient();
  const { error } = await sb.from('admin_users').update(patch).eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: NextRequest) {
  if (!isOwner(req)) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  const { id } = await req.json();
  const sb = createServiceClient();
  const { error } = await sb.from('admin_users').delete().eq('id', id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
