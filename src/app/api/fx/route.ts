import { NextResponse } from 'next/server';
import { parseBocRate, type FxQuote } from '@/lib/fx';
import { reportError } from '@/lib/report';

// The USD/CAD rate for the crypto payment screen. See src/lib/fx.ts for why the
// figure is a convenience and not the price.
//
// 🔴 THIS ROUTE FAILS OPEN, and that is the whole design. It answers
// `{ ok: false }` for every failure — unreachable, slow, rejected, or a response
// it cannot parse — and the cart then shows the original copy asking the
// customer to convert the total themselves. A payment screen that breaks, blanks
// or shows `$0.00` because a central bank's website is down would cost a real
// order; a screen missing one convenience line costs nothing.
//
// Cached for an hour. Bank of Canada publishes once per business day, so there
// is nothing to gain from asking more often, and a cache also means one rate for
// everyone rather than a figure that shifts between two page loads.
export const revalidate = 3600;

const BOC = 'https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?recent=1';
/** Well under the screen's patience: the line simply does not appear. */
const TIMEOUT_MS = 4000;

export async function GET() {
  const miss = (): NextResponse => NextResponse.json({ ok: false } satisfies FxQuote);

  try {
    // AbortSignal.timeout rather than a hand-rolled race: no timer to leak, and
    // it aborts the socket rather than just abandoning the promise.
    const res = await fetch(BOC, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      // Next's Data Cache keyed by the `revalidate` above.
      next: { revalidate },
      headers: { accept: 'application/json' },
    });

    if (!res.ok) {
      // Reported, not silent: "the crypto screen stopped showing a USD amount"
      // is otherwise invisible until a customer mentions it, and the fail-open
      // behaviour is specifically designed to look like nothing is wrong.
      await reportError('fx.rate', new Error(`Bank of Canada returned HTTP ${res.status}`), {
        detail: { status: res.status, body: (await res.text().catch(() => '')).slice(0, 500) },
      });
      return miss();
    }

    const parsed = parseBocRate(await res.json());
    if (!parsed) {
      // A shape change, or a rate outside the plausible band. Worth a row of its
      // own: this is the failure that could otherwise put a wrong number next to
      // a wallet address.
      await reportError('fx.parse', new Error('Could not read a USD/CAD rate from the response'));
      return miss();
    }

    return NextResponse.json({ ok: true, ...parsed } satisfies FxQuote);
  } catch (e) {
    await reportError('fx.rate', e);
    return miss();
  }
}
