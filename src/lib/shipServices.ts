// Which carrier SERVICES the store actually sells, and the note shown beside
// each carrier at checkout.
//
// ── Why this is separate from the carrier allow-lists ────────────────────────
//
// `SHIPPO_CARRIERS` / `CLICKSHIP_CARRIERS` answer "can we buy a label from this
// carrier at all?" — an account-permissions question, which is why they live in
// environment variables and differ per deployment. This file answers a
// different question: of the services that carrier offers, which do we want to
// put in front of a customer? That is a business decision about the storefront,
// the same on every deployment, so it is code rather than configuration.
//
// 🔴 That distinction is deliberate. An env var that is unset means "allow
// everything", which is the right default for carriers — a fresh deployment
// should not silently ship nothing. It is the WRONG default here: a fresh
// deployment would quietly start offering Canada Post Expedited and Purolator
// Ground again, which is exactly what was asked to be removed, and nothing
// would report it.
//
// ── Why it must stay import-free ─────────────────────────────────────────────
//
// `src/app/cart/page.tsx` is a client component and reads `carrierNote()` from
// here. `shipping.ts` is 2000 lines of Shippo/ClickShip code that pulls in
// `reportError` → `createServiceClient`; importing that from the cart would
// ship the whole carrier integration to every visitor to read one string. Same
// split, and the same reason, as `shippingRates.ts` vs `shipping.ts` and
// `uploadKey.ts` vs `upload.ts`. Pinned by shipServices.test.ts.

/**
 * Services offered per carrier, as case-insensitive substring matches against
 * the carrier's own service name. A carrier that is absent has no restriction —
 * every service it quotes is offered.
 */
export const SERVICE_RULES: { carrier: RegExp; allow: RegExp[]; why: string; rescue?: boolean }[] = [
  {
    // Canada Post quotes Xpresspost, Expedited Parcel, Regular Parcel and
    // sometimes Priority against one address. Only Xpresspost is sold: the
    // slower two arrive late often enough to generate the support load, and
    // Expedited in particular used to be the cheapest option and therefore the
    // pre-selected default on most orders.
    carrier: /canada\s*post/i,
    allow: [/xpresspost/i],
    why: 'Canada Post: Xpresspost only',
  },
  {
    // Purolator Ground and Express both quote. Ground is cheaper and slower and
    // was winning the default slot; Express is what the store wants to sell.
    //
    // 🔴 **PLAIN Express, and only plain Express** (owner, 2026-09-17, asked
    // directly). This was `/express/i`, on the reasoning that the timed variants
    // "are all Express service" — an INFERENCE, and an expensive one. Read off
    // the live account the same day, Nanaimo → Vancouver:
    //
    //     $16.33  Purolator · Express            ← the one that is sold
    //     $34.06  Purolator · Express 10:30 AM   ← 2.1×
    //     $47.12  Purolator · Express 9 AM       ← 2.9×
    //
    // Those two are guaranteed-delivery-*time* products, a different thing from
    // the next-day service the store decided to sell, on a store whose owner was
    // at that moment reporting Purolator as too expensive.
    //
    // 🔑 They were not reaching checkout, and that was LUCK rather than design:
    // `bestRateChoices()` keeps the cheapest per carrier and drops an option
    // beaten on price without being faster, so all three quoting ~1 day meant
    // plain Express won. One rate change, or one address where 9 AM quotes a
    // shorter estimate, and the $47 option is the Purolator a customer sees.
    //
    // ⚠️ This is the SECOND rule in this file to have shipped on an inference
    // about what "Express" covers — see the UPS note below, which was an
    // outright inversion. Both times the safe reading was the narrow one.
    //
    // The regex is ANCHORED, because `norm()` collapses whitespace but keeps
    // it: "Express 9 AM" stays more than one word and fails. `Express
    // Evening` and any future timed tier fail too, which is the point — a new
    // premium variant must be added deliberately rather than inherited by a
    // loose match.
    // ⚠️ The optional `purolator ` prefix is load-bearing and a bare
    // `^express$` broke it: some responses name the service "Purolator
    // Express" rather than "Express", so anchoring without it would have
    // dropped the carrier entirely wherever that spelling is used — and
    // `applyServiceRules` would then have RESCUED its cheapest quote, which is
    // Ground. Tightening the rule would have started selling the exact service
    // it exists to block. Caught by a test that already covered both spellings.
    carrier: /purolator/i,
    allow: [/^(purolator\s+)?express$/i],
    why: 'Purolator: plain Express only (not the timed 9 AM / 10:30 AM tiers)',
  },
  {
    // 🔴 **UPS STANDARD, and only Standard.** Owner, 2026-09-11: *"UPS is wrong
    // again, it has to be UPS Standard not express."*
    //
    // 🔑 Read this before "fixing" it a third time, because the previous fix was
    // an INVERSION and not a drift. UPS had no rule at all until 2026-09-09,
    // when the client reported "UPS Express Saver is showing at checkout, that
    // shouldn't be there". That was read as *keep Express, drop Express Saver* —
    // so the rule shipped as `express(?!\s*saver)`, which offered UPS's
    // expensive air tier and **explicitly blocked Standard**, the one service
    // the store had decided to sell. Exactly backwards, and it passed its own
    // tests because they were written from the same misreading.
    //
    // The decision it should have implemented was already recorded: the owner
    // added UPS on 2026-09-01 **after Kyle asked for UPS Standard**, and the
    // $15.35 quote that justified adding the carrier at all — the one against
    // Canada Post's $18.85 — is a Standard rate. The proof was in CLAUDE.md the
    // whole time.
    //
    // 🔑 The reusable lesson: a client reporting "X shouldn't be there" says
    // what to REMOVE and nothing about what to keep. Removing X and inferring
    // the rest is a guess. The kept service is a separate decision, and here it
    // had already been made in writing.
    //
    // Standard is UPS's ground service. `Express`, `Express Saver`, `Express
    // Early` and `Expedited` are all air tiers and none is sold.
    // ⚠️ `/standard/i` would also match an international "Worldwide Standard",
    // which cannot arise here — checkout hardcodes `country: 'CA'` and offers
    // Canadian provinces only. Revisit with the regex if that ever changes.
    carrier: /ups/i,
    allow: [/standard/i],
    why: 'UPS: Standard only',
    // ⚠️ UPS IS EXCLUDED FROM THE RESCUE, deliberately — and the reason survives
    // the inversion above, though its direction flips. The rescue clause exists
    // for one reason: Canada Post is the only carrier here that delivers to a PO
    // box, so it must never disappear. UPS does not deliver to PO boxes at all
    // (see CARRIER_NOTES), so "never drop this carrier" buys nothing for it —
    // and rescuing would now hand back an Express tier, which is the expensive
    // half of exactly what was just removed.
    // With this off, UPS simply does not appear where it cannot offer Standard.
    // Canada Post and Purolator still quote, and if nothing does the flat rate
    // applies — the designed safe floor, not an outage.
    rescue: false,
  },
];

/** Notes shown under a carrier's option at checkout. */
export const CARRIER_NOTES: { carrier: RegExp; note: string }[] = [
  {
    // 🔴 A real constraint, not marketing. Purolator and UPS do not deliver to
    // a PO box at all, so a customer whose address is a PO box and who picks
    // one of them gets a parcel that cannot be delivered — and finds out days
    // later. Canada Post is the only option here that can. Worth saying on the
    // screen where the choice is made rather than in a shipping FAQ nobody
    // opens mid-checkout.
    carrier: /canada\s*post/i,
    note: 'Must use for PO Boxes',
  },
];

const norm = (s: string) => String(s ?? '').replace(/[\s_-]+/g, ' ').trim();

/**
 * Is this carrier+service one the store sells?
 *
 * A carrier with no rule is unrestricted. A carrier WITH a rule offers only the
 * services its allow-list matches — so a service name that changes on the
 * carrier's side fails closed, disappearing from checkout rather than appearing
 * unvetted. `getRates()` reports when that empties a carrier, because a silent
 * disappearance is indistinguishable from the carrier not quoting.
 */
export function serviceAllowed(carrier: string, service: string): boolean {
  const c = norm(carrier);
  const s = norm(service);
  const rule = SERVICE_RULES.find(r => r.carrier.test(c));
  if (!rule) return true;
  return rule.allow.some(re => re.test(s));
}

/** The note to show beside this carrier's option, if any. */
export function carrierNote(carrier: string): string | null {
  const c = norm(carrier);
  return CARRIER_NOTES.find(n => n.carrier.test(c))?.note ?? null;
}

/**
 * Apply the service rules WITHOUT ever making a carrier disappear.
 *
 * 🔴 This rescue clause is the whole reason this is a function rather than a
 * `.filter()`. Canada Post is the only carrier here that delivers to a PO box —
 * that is why it carries the note above. Filter its services strictly and an
 * address where Canada Post quotes Expedited but not Xpresspost loses Canada
 * Post altogether, leaving a PO-box customer to choose between Purolator and
 * UPS, neither of which can deliver to them. They pay, and find out days later.
 *
 * So: prefer the allowed services whenever the carrier quotes any, and fall
 * back to that carrier's CHEAPEST quoted service when it quotes none. The
 * preference is honoured everywhere it can be, and "no service" never becomes
 * "no carrier".
 *
 * `rescued` is returned rather than logged here so this file stays import-free;
 * getRates() reports it. It is worth reporting: a rescue is the store selling a
 * service it chose not to sell, which is right in the moment and wrong if it
 * becomes the norm.
 */
export function applyServiceRules<T extends { carrier: string; service: string; amount: number }>(
  rates: T[],
): { kept: T[]; rescued: T[] } {
  const byCarrier = new Map<string, T[]>();
  for (const r of rates) {
    const k = norm(r.carrier).toLowerCase();
    byCarrier.set(k, [...(byCarrier.get(k) ?? []), r]);
  }

  const kept: T[] = [];
  const rescued: T[] = [];
  for (const group of byCarrier.values()) {
    const allowed = group.filter(r => serviceAllowed(r.carrier, r.service));
    if (allowed.length) {
      kept.push(...allowed);
      continue;
    }
    // Cheapest, not first: the order rates arrive in is the provider's, and
    // charging a customer more than we had to because of our own service
    // preference is the wrong way to round this off.
    // A carrier whose rule opts out of the rescue is dropped instead. See the
    // UPS rule for why that is safe for it and would not be for Canada Post.
    const rule = SERVICE_RULES.find(r => r.carrier.test(norm(group[0].carrier)));
    if (rule && rule.rescue === false) continue;
    const cheapest = group.reduce((a, b) => (b.amount < a.amount ? b : a));
    kept.push(cheapest);
    rescued.push(cheapest);
  }
  // Preserve the input order; callers downstream sort by price themselves, and
  // a stable order keeps the diagnostics readable.
  return { kept: rates.filter(r => kept.includes(r)), rescued };
}
