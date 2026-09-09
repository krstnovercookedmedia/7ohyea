// CAD → USD for the crypto payment screen.
//
// Client, 2026-09-09: "maybe we could even have it automatically convert their
// total to USD and show that in the instructions box". Orders are priced in CAD;
// USDC is pegged to the US dollar, so a customer paying by crypto has to do a
// currency conversion by hand before they can send anything. This does it for
// them.
//
// ── Why this file is import-free ─────────────────────────────────────────────
//
// `cart/page.tsx` is a client component and renders the figure, so anything
// reachable from here ships to every visitor. Same rule, and the same reason, as
// `shippingRates.ts`, `shipServices.ts` and `uploadKey.ts`. The network call
// lives in `/api/fx`; only the arithmetic and the parsing live here, which is
// also what makes both testable without egress.
//
// ── 🔴 The CAD total remains the amount owed ─────────────────────────────────
//
// The USD figure is a CONVENIENCE, never the price. Three properties follow from
// that and each one exists to stop the store quietly losing money:
//
//   1. It rounds UP (`ceil`), never to nearest. Rounding a $36.00 CAD order to
//      the nearest cent of USD can leave the store a cent short on every single
//      crypto order, which is a systematic leak that nothing reconciles. Up, the
//      customer overpays by at most a cent and the store is never chasing one.
//   2. The rate and its DATE are returned alongside, so the screen can say what
//      it converted at. A bare figure invites "but your site said 26.58".
//   3. Nothing is stored on the order. Quoting a rate at order time would make
//      the store carry the movement until the customer actually pays, which can
//      be days. The screen converts at read time, every time.

/** What `/api/fx` answers with. `ok: false` means "could not convert" — see the route. */
export type FxQuote =
  | { ok: true; cadPerUsd: number; date: string }
  | { ok: false };

/**
 * Bank of Canada's daily USD/CAD observation → CAD per 1 USD.
 *
 * 🔑 The source is the central bank on purpose. It needs no API key, it is the
 * authority a Canadian customer would check against, and naming it on screen
 * ("at the Bank of Canada rate for 8 Sep") turns an opaque number into one that
 * can be verified — which matters more here than freshness, because the figure
 * is explicitly approximate either way.
 *
 * ⚠️ It publishes ONE rate per business day, around 16:30 ET, and nothing at
 * weekends. So the rate can be up to three days old on a Sunday. That is
 * accepted: CAD/USD moves well under 1% in a day, the screen states the date, and
 * the CAD total is what is actually owed. Do NOT swap this for a live crypto
 * exchange feed without deciding who carries the movement.
 *
 * Returns null rather than throwing, and rather than guessing at a shape — a
 * renamed field must read as "no rate" so the screen falls back to asking the
 * customer to convert, not as a wrong number.
 */
export function parseBocRate(body: unknown): { cadPerUsd: number; date: string } | null {
  if (!body || typeof body !== 'object') return null;
  const obs = (body as { observations?: unknown }).observations;
  if (!Array.isArray(obs) || obs.length === 0) return null;
  // Most recent last — `recent=1` returns one, but take the last either way so a
  // wider query cannot silently use a stale row.
  const row = obs[obs.length - 1];
  if (!row || typeof row !== 'object') return null;
  const date = (row as { d?: unknown }).d;
  const cell = (row as Record<string, unknown>).FXUSDCAD;
  const raw = cell && typeof cell === 'object' ? (cell as { v?: unknown }).v : undefined;
  if (typeof date !== 'string' || typeof raw !== 'string') return null;
  const cadPerUsd = Number(raw);
  // A rate outside this range is not a CAD/USD rate — it is a parse landing on
  // the wrong field, or the series changing meaning. CAD/USD has never left
  // 0.9–1.7 in the floating era, so anything outside it is refused rather than
  // used to quote money.
  if (!Number.isFinite(cadPerUsd) || cadPerUsd < 0.9 || cadPerUsd > 1.7) return null;
  return { cadPerUsd, date };
}

/**
 * The USD (i.e. USDC) amount to send for a CAD total, rounded UP to the cent.
 *
 * Returns null for a rate or total that cannot produce a sane figure, because
 * every caller must be able to fall back to "convert it yourself" — showing
 * `0.00` or `NaN` on a payment screen is worse than showing nothing.
 */
export function usdFromCad(cad: number, cadPerUsd: number): number | null {
  if (!Number.isFinite(cad) || cad <= 0) return null;
  if (!Number.isFinite(cadPerUsd) || cadPerUsd <= 0) return null;
  // ceil, not round — see the note at the top of this file.
  //
  // 🔴 The float noise MUST be killed before the ceil. `359.04 / 1.2` is
  // 299.20000000000005 in binary floating point, and `Math.ceil(29920.000000005)`
  // is 29921 — so an exact conversion is quoted a cent high and the figure reads
  // as 299.21 for a true 299.20. Measured by sweeping rates 1.2000–1.6000
  // against 164,041 totals: 18 of them. Rare, and in the safe direction for the
  // store, but a payment amount that is visibly a cent off the arithmetic is
  // exactly the sort of thing a customer queries.
  // Same class of bug as `defaultParcel`'s weight rounding in shipping.ts, where
  // `0.2 + 2 × 0.05` reached the carriers as 0.30000000000000004 and returned
  // zero rates. Six decimals is far below a cent and far above the noise.
  const cents = Number(((cad / cadPerUsd) * 100).toFixed(6));
  const usd = Math.ceil(cents) / 100;
  return Number.isFinite(usd) && usd > 0 ? usd : null;
}

/** "8 Sep 2026" from Bank of Canada's `2026-09-08`, for the on-screen citation. */
export function fxDateLabel(date: string): string {
  // Parsed by hand rather than through `new Date(date)`: that parses a bare
  // YYYY-MM-DD as UTC midnight and then formats it in the VISITOR's zone, so
  // everyone west of Greenwich sees the previous day. The date is a label on a
  // published figure, not an instant, so it must not move with the reader.
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return date;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const mon = MONTHS[Number(m[2]) - 1];
  if (!mon) return date;
  return `${Number(m[3])} ${mon} ${m[1]}`;
}
