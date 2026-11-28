import { NextRequest } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { verifyUnsubscribeToken } from '@/lib/email';
import { suppress } from '@/lib/emailSuppression';

// One-click unsubscribe from campaign emails. Removes the address from the
// subscriber list and shows a simple confirmation page. Requires the signed
// token every campaign email carries — without it, anyone who knew or
// guessed an address could unsubscribe it themselves.
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const email = url.searchParams.get('e') || '';
  const token = url.searchParams.get('t') || '';
  let ok = false;
  if (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && verifyUnsubscribeToken(email, token)) {
    try {
      const sb = createServiceClient();
      await sb.from('subscribers').delete().eq('email', email.trim().toLowerCase());
      ok = true;
    } catch { ok = false; }
    // 🔴 ALSO remember the "no" (`email_suppressions`), so the admin bulk import
    // and every other path that ADDS addresses skips this person from now on.
    // AFTER the delete and in its own guard: the delete is the unsubscribe, and
    // a missing table or a failed insert must never stop it. `suppress()` never
    // throws and reports its own failures.
    if (ok) await suppress(email, 'unsubscribe');
  }
  const msg = ok
    ? "You've been unsubscribed. You won't receive any more marketing emails from 7OHYEA."
    : "We couldn't process that request. If you keep getting emails, reply to one and we'll remove you.";
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe · 7OHYEA</title></head>
  <body style="margin:0;background:#faf8f7;font-family:system-ui,sans-serif;color:#161215;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:24px">
    <div style="max-width:440px;text-align:center">
      <div style="font-weight:800;font-size:18px;margin-bottom:16px">7OH<span style="color:#df413f">YEA</span></div>
      <h1 style="font-size:22px;margin:0 0 10px">${ok ? 'Unsubscribed' : 'Something went wrong'}</h1>
      <p style="color:#6d656a;font-size:15px;line-height:1.6;margin:0 0 22px">${msg}</p>
      <a href="/" style="display:inline-block;background:#df413f;color:#fff;text-decoration:none;font-weight:700;padding:11px 24px;border-radius:999px">Back to site</a>
    </div>
  </body></html>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
}
