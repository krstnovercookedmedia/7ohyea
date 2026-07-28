import { NextRequest, NextResponse } from 'next/server';
import { isAdminKey, tokenSignature } from '@/lib/admin-auth';
import { createServiceClient } from '@/lib/supabase';

// The only caller of this route is the password-reset landing page — a
// reset link should only ever be redeemable once. The token's signature
// (not the token itself) is recorded on first use; a second attempt with
// the same link is rejected even though the token hasn't expired yet.
export async function POST(req: NextRequest) {
  const { token } = await req.json().catch(() => ({}));
  if (!token || !isAdminKey(token)) {
    return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });
  }

  const sig = tokenSignature(token);
  if (!sig) return NextResponse.json({ error: 'Invalid or expired token' }, { status: 401 });

  const sb = createServiceClient();
  const { error } = await sb.from('used_admin_tokens').insert({ sig });
  if (error) {
    // Unique-constraint violation means this exact token was already redeemed.
    return NextResponse.json({ error: 'This link has already been used. Request a new one.' }, { status: 401 });
  }

  return NextResponse.json({ ok: true });
}
