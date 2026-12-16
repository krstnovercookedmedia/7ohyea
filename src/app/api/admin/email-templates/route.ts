import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { sendEmail } from '@/lib/email';
import { DEFAULT_TEMPLATES, renderEmail, type TemplateKey } from '@/lib/emailTemplates';
import { SITE } from '@/config/site';
import { RESET_EXPIRY_TEXT } from '@/lib/passwordReset';
import { absoluteUrl } from '@/lib/seo';
import { ABANDONED_CART_EMAIL_KEY, abandonedCartEnabledFrom, abandonedCartValue } from '@/lib/abandonedCartSetting';
import { getEtransferPayment } from '@/lib/etransferPaymentServer';
import { etransferNoticeFor, ETRANSFER_SECURITY_NOTE } from '@/lib/etransferPayment';

const KEYS = Object.keys(DEFAULT_TEMPLATES) as TemplateKey[];

// Sample values so admins can preview / send a test without a real order.
// ⚠️ The e-Transfer question and answer are NOT in here — they are the two
// sample values that must be the LIVE ones, so they are merged in per request
// by `sample()` below.
const SAMPLE: Record<string, string> = {
  firstName: 'Alex', name: 'Alex Chen', orderNumber: 'ORD-DEMO123',
  subtotal: '30.00', shippingAmt: '12.00', taxAmt: '5.04',
  total: '42.00', min: '25', code: 'COMEBACK5',
  addressLine: '123 Main St, Vancouver, BC, V6B 1A1',
  etransferEmail: SITE.etransferEmail,
  carrierText: ' via Canada Post',
  // Absolute, always. These render inside emails, where a relative path has no
  // base to resolve against and the link is dead on arrival.
  shopUrl: absoluteUrl('/shop'),
  cartUrl: absoluteUrl('/cart'),
  // Reorder reminder. The unsubscribe sample carries NO token, so a test click
  // lands on "we couldn't process that request" — true of a sample, and it
  // explains itself, where a fake token would fail like the real thing failing.
  accountUrl: absoluteUrl('/account'),
  unsubscribeUrl: absoluteUrl('/api/unsubscribe'),
  // ⚠️ A PACK line and a powder line, not two singles. A preview built from
  // single tablets is the one shape that cannot show whether the pack wording
  // is right — which is exactly the bug a customer reported on a real receipt
  // 2026-09-14, and which a sample like the old "Berry Cherry × 2" would have
  // gone on hiding.
  itemsTable: [
    '<tr><td style="padding:8px 0;border-bottom:1px solid #eee;color:#374151">15 mg 7OH Tablet - Berry Cherry — 100-pack</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600;color:#111"> · $238.00</td></tr>',
    '<tr><td style="padding:8px 0;border-bottom:1px solid #eee;color:#374151">81% pure 7OH powder — 1 g</td><td style="padding:8px 0;border-bottom:1px solid #eee;text-align:right;font-weight:600;color:#111"> · $97.00</td></tr>',
  ].join(''),
  trackingBlock: '<p style="margin:0 0 6px;color:#374151">Tracking number:</p><p style="margin:0;font-family:monospace;font-weight:700;color:#111">1Z-DEMO-123</p>',
  // 🔴 The two AUTH placeholders need samples or a test send renders the button
  // with an EMPTY href and a blank line where the address should be — an email
  // that looks broken, which is the opposite of what a preview is for. Without
  // these, `fill()` substitutes '' and the person testing reasonably concludes
  // the template is faulty.
  //
  // ⚠️ It points at the real landing page with NO token, so a test click says
  // "this link is invalid" — which is true of a sample and explains itself. A
  // plausible-looking fake token would be worse: it would fail in a way that
  // looks like the real thing failing.
  link: absoluteUrl('/account/reset-password'),
  expiry: RESET_EXPIRY_TEXT,
};

/**
 * The sample set, with the e-Transfer question and answer resolved LIVE.
 *
 * 🔴 **They must be the real stored values, not sample text and not the
 * compiled-in defaults.** This preview is the only place the owner proof-reads
 * the order-confirmation email, and a test send is what they check the wording
 * against — so a hardcoded pair would show them the old password while
 * customers were being sent the new one, which is precisely the drift the
 * editable setting exists to remove. One read per preview is nothing.
 */
async function sampleValues(): Promise<Record<string, string>> {
  const pay = await getEtransferPayment(createServiceClient());
  // ⚠️ The notice follows the SAME live setting, for the same reason. Previewed
  // from a hardcoded sentence, the owner would proof-read one mode while
  // customers were sent the other.
  return {
    ...SAMPLE,
    etransferQuestion: pay.question,
    etransferAnswer: pay.answer,
    etransferNotice: `${etransferNoticeFor(pay)} ${ETRANSFER_SECURITY_NOTE}`,
  };
}

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'emails')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const sb = createServiceClient();
  let saved: Record<string, { subject: string; body: string }> = {};
  try {
    const { data } = await sb.from('email_templates').select('key,subject,body');
    for (const r of data || []) saved[r.key] = { subject: r.subject, body: r.body };
  } catch { saved = {}; }

  const templates = KEYS.map((key) => {
    const def = DEFAULT_TEMPLATES[key];
    const override = saved[key];
    return {
      key,
      label: def.label,
      description: def.description,
      placeholders: def.placeholders,
      subject: override?.subject ?? def.subject,
      body: override?.body ?? def.body,
      customized: !!override,
      defaultSubject: def.subject,
      defaultBody: def.body,
    };
  });

  // The abandoned-cart on/off switch lives beside that email's card. `null`
  // when it could not be read, so the panel shows "unknown" and refuses to
  // offer a toggle — pre-filling a switch with a guess the owner then saves is
  // how a blip would silently flip it.
  const { data: setting, error: settingError } = await sb
    .from('site_content').select('value').eq('key', ABANDONED_CART_EMAIL_KEY).maybeSingle();
  const abandonedCartEnabled = settingError ? null : abandonedCartEnabledFrom(setting?.value);

  return NextResponse.json({ templates, abandonedCartEnabled });
}

// Turn the abandoned-cart reminder on or off. Writes EXACTLY one site_content
// key and nothing else — see abandonedCartSetting.ts for why that matters.
export async function PATCH(req: NextRequest) {
  if (!requirePerm(req, 'emails')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { abandonedCartEnabled } = await req.json().catch(() => ({}));
  if (typeof abandonedCartEnabled !== 'boolean') {
    return NextResponse.json({ error: 'abandonedCartEnabled must be true or false' }, { status: 400 });
  }
  const sb = createServiceClient();
  const { error } = await sb.from('site_content').upsert(
    { key: ABANDONED_CART_EMAIL_KEY, value: abandonedCartValue(abandonedCartEnabled), updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, abandonedCartEnabled });
}

export async function PUT(req: NextRequest) {
  if (!requirePerm(req, 'emails')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { key, subject, body } = await req.json().catch(() => ({}));
  if (!key || !(KEYS as string[]).includes(key) || !subject || !body) {
    return NextResponse.json({ error: 'Missing key, subject, or body' }, { status: 400 });
  }

  // 🔴 The two AUTH templates are the only ones whose body carries something
  // load-bearing. `{{link}}` is the set-password link: edit it out and password
  // reset silently stops working for every customer, and the member migration
  // mails 344 people a dead end — with nothing anywhere reporting either, since
  // the send itself still succeeds. Every other template can lose a placeholder
  // and only look worse.
  if ((key === 'password_reset' || key === 'member_invite') && !String(body).includes('{{link}}')) {
    return NextResponse.json({
      error: 'This email must contain {{link}} — without it the customer has no way to set a password.',
    }, { status: 400 });
  }
  const sb = createServiceClient();
  const { error } = await sb.from('email_templates').upsert(
    { key, subject, body, updated_at: new Date().toISOString() },
    { onConflict: 'key' },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

// Reset one template back to its built-in default.
export async function DELETE(req: NextRequest) {
  if (!requirePerm(req, 'emails')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const key = new URL(req.url).searchParams.get('key');
  if (!key || !(KEYS as string[]).includes(key)) return NextResponse.json({ error: 'Bad key' }, { status: 400 });
  const sb = createServiceClient();
  await sb.from('email_templates').delete().eq('key', key);
  return NextResponse.json({ ok: true });
}

// Send a test of the CURRENT (unsaved-preview) subject/body to an address.
export async function POST(req: NextRequest) {
  if (!requirePerm(req, 'emails')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const { key, subject, body, to } = await req.json().catch(() => ({}));
  if (!to || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) {
    return NextResponse.json({ error: 'Enter a valid test email address' }, { status: 400 });
  }
  const { emailWrapper } = await import('@/lib/email');
  const sample = await sampleValues();
  const fill = (s: string) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, k) => sample[k] ?? '');
  // Use the provided draft if given, else the saved/default render.
  let outSubject: string, outHtml: string;
  if (subject && body) {
    outSubject = fill(subject);
    outHtml = emailWrapper(fill(body));
  } else if (key && (KEYS as string[]).includes(key)) {
    const r = await renderEmail(key as TemplateKey, sample);
    outSubject = r.subject; outHtml = r.html;
  } else {
    return NextResponse.json({ error: 'Nothing to send' }, { status: 400 });
  }
  await sendEmail(to, `[TEST] ${outSubject}`, outHtml, undefined, { kind: 'template_test' });
  return NextResponse.json({ ok: true });
}
