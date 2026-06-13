import { NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

export const revalidate = 60;

export async function GET() {
  try {
    const sb = createServiceClient();
    const { data } = await sb.from('site_content').select('key,value');
    const content: Record<string, string> = {};
    for (const row of data || []) content[row.key] = row.value;
    return NextResponse.json({ content });
  } catch {
    return NextResponse.json({ content: {} });
  }
}
