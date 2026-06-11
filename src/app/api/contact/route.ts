import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = createServiceClient();

    const { error } = await supabase.from('inquiries').insert({
      type: body.type || 'contact',
      name: body.name,
      email: body.email,
      subject: body.subject,
      message: body.message,
    });

    if (error) {
      // Still return 200 — don't expose DB errors to client
      console.error('Inquiry insert error:', error);
    }

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
