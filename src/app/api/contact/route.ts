import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, escapeHtml } from '@/lib/email';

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

    const type = escapeHtml(body.type || 'contact');
    const name = escapeHtml(body.name || '');
    const email = escapeHtml(body.email || '');
    const subject = escapeHtml(body.subject || '—');
    const message = escapeHtml(body.message || '');

    await sendEmail(
      process.env.ADMIN_EMAIL || 'marketing7ohyea@gmail.com',
      `New ${type} inquiry from ${name}`,
      `<h2>New ${type} inquiry</h2><p><strong>From:</strong> ${name} (${email})</p><p><strong>Subject:</strong> ${subject}</p><p><strong>Message:</strong></p><p>${message}</p>`,
    );

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
