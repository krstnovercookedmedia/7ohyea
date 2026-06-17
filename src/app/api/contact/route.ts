import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';

async function sendEmail(to: string, subject: string, html: string) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return;
  const from = process.env.RESEND_FROM_EMAIL || 'onboarding@resend.dev';
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject, html }),
  }).catch(() => {});
}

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
      console.error('Inquiry insert error:', error);
    }

    await sendEmail(
      process.env.ADMIN_EMAIL || 'marketing7ohyea@gmail.com',
      `New ${body.type || 'contact'} inquiry from ${body.name}`,
      `<h2>New ${body.type || 'contact'} inquiry</h2><p><strong>From:</strong> ${body.name} (${body.email})</p><p><strong>Subject:</strong> ${body.subject || '—'}</p><p><strong>Message:</strong></p><p>${body.message}</p>`,
    );

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
