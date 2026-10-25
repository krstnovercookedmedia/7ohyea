import { NextRequest, NextResponse } from 'next/server';
import { createServiceClient } from '@/lib/supabase';
import { requirePerm } from '@/lib/admin-auth';
import { getEtransferPayment } from '@/lib/etransferPaymentServer';
import {
  ETRANSFER_KEYS,
  ETRANSFER_DEFAULTS,
  differsFromDefaults,
  etransferRows,
  etransferWarnings,
  validateEtransferPayment,
} from '@/lib/etransferPayment';

// /admin → Emails → "Payment instructions".
//
// 🔴 **ITS OWN ROUTE, not another verb on /api/admin/email-templates.** That
// route already carries GET / PUT / PATCH / DELETE for the templates and the
// abandoned-cart switch, and a fifth operation separated only by a field in the
// body is one mis-shaped request away from being the wrong one — the reason
// `PUT /api/admin/subscribers` is not a flag on its POST.
//
// 🔴 **Gated on `emails`, the permission its own tab maps to.** A guard naming a
// section no tab renders is the `'content'` trap: only the owner could ever save
// it, and the screen would look editable to everyone else. It is deliberately
// NOT a new section — perms are baked into the session token at login, so a new
// one is invisible to every signed-in admin until it is granted AND they sign in
// again, which is how the Form-inquiries view ended up a sub-view rather than a
// fifteenth sidebar item.
//
// ⚠️ **Writes EXACTLY the three `etransfer_*` keys** (`etransferRows`).
// `site_content` must never get a generic editor again; `loyaltyEditor.test.ts`
// fails the build on a route here that upserts an unconstrained key, and
// `ETRANSFER_KEYS` is what satisfies it.

export async function GET(req: NextRequest) {
  if (!requirePerm(req, 'emails')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const pay = await getEtransferPayment(createServiceClient());
  return NextResponse.json({
    pay,
    // 🔴 The screen prints these so a drift is visible to the only person who
    // can create one, at the moment they create it. See etransferPayment.ts:
    // the compiled-in value is what a customer sees when their browser cannot
    // reach the settings, so once it disagrees with the stored one it is a
    // stale password with nothing on any screen to say so.
    defaults: ETRANSFER_DEFAULTS,
    differs: differsFromDefaults(pay),
  });
}

export async function PUT(req: NextRequest) {
  if (!requirePerm(req, 'emails')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  // Read defensively rather than through a schema: a malformed field must come
  // back as a named refusal the owner can act on, not a generic 400.
  const draft = {
    autodeposit: body?.autodeposit === true,
    question: typeof body?.question === 'string' ? body.question : '',
    answer: typeof body?.answer === 'string' ? body.answer : '',
  };

  // 🔴 Validated HERE as well as in the form. The panel's checks are a
  // courtesy; this is what writes the value a customer retypes into a banking
  // app, and it is reachable with any body.
  const errors = validateEtransferPayment(draft);
  if (errors.length) return NextResponse.json({ error: errors.join(' ') }, { status: 400 });

  const rows = etransferRows(draft);
  // 🔴 **Checked at the write itself, against `ETRANSFER_KEYS`.** `etransferRows`
  // is the only producer, so this cannot fire today — which is the point: it is
  // what makes "exactly these three keys" true *here*, in the route the
  // `site_content` guard reads, rather than two files away.
  // ⚠️ It replaced a decorative import. `ETRANSFER_KEYS` was named and never
  // used, so `loyaltyEditor.test.ts`'s allow-list was satisfied by a mention —
  // a mutation aliasing the import away survived, which is the "accepted and
  // ignored" shape this repo already records as its worst kind of survivor.
  const allowed = new Set<string>(Object.values(ETRANSFER_KEYS));
  const stray = rows.find(r => !allowed.has(r.key));
  if (stray) {
    return NextResponse.json({ error: `Refusing to write an unexpected setting: ${stray.key}` }, { status: 500 });
  }

  const sb = createServiceClient();
  const now = new Date().toISOString();
  const { error } = await sb.from('site_content').upsert(
    rows.map(r => ({ ...r, updated_at: now })),
    { onConflict: 'key' },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Read back rather than echoing the draft. Reporting our own intent is how a
  // save that stored nothing still looks successful — the shape the buy-label
  // fulfilment write got wrong.
  const pay = await getEtransferPayment(sb);
  return NextResponse.json({
    ok: true,
    pay,
    defaults: ETRANSFER_DEFAULTS,
    differs: differsFromDefaults(pay),
    warnings: etransferWarnings(draft),
  });
}
