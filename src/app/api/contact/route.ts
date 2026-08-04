import { parseBody, contactSchema } from '@/lib/schemas';
import { enforce, LIMITS } from '@/lib/rateLimitPublic';
import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { sendEmail, escapeHtml, adminEmail } from '@/lib/email';

export async function POST(req: NextRequest) {
  const limited = await enforce(req, LIMITS.contact);
  if (limited) return limited;

  try {
    const parsed = await parseBody(req, contactSchema);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;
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

    const adminTo = adminEmail();
    if (adminTo) await sendEmail(
      adminTo,
      `New ${type} inquiry from ${name}`,
      `<h2>New ${type} inquiry</h2><p><strong>From:</strong> ${name} (${email})</p><p><strong>Subject:</strong> ${subject}</p><p><strong>Message:</strong></p><p>${message}</p>`,
    );

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}
