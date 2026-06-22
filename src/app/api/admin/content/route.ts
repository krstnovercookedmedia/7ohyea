import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { isAdminKey } from '@/lib/admin-auth';

const isAdmin = (req: NextRequest) => isAdminKey(req.headers.get('x-admin-key'));

export async function GET(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  const { data, error } = await sb.from('site_content').select('key,value');
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const content: Record<string, string> = {};
  for (const row of data || []) content[row.key] = row.value;
  return NextResponse.json({ content });
}

export async function PUT(req: NextRequest) {
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { key, value } = await req.json();
  const sb = createServiceClient();
  const { error } = await sb
    .from('site_content')
    .upsert({ key, value, updated_at: new Date().toISOString() }, { onConflict: 'key' });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
