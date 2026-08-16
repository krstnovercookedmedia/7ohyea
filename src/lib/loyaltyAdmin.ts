// The admin-facing half of loyalty: what the settings ARE, what they mean in
// plain English, and what counts as a valid value.
//
// Dependency-free and free of `node:` imports on purpose — the admin panel is a
// client component and imports this directly, same constraint as upload.ts and
// phone.ts. Nothing here touches Supabase; the route passes values in and out.
//
// WHY THIS FILE EXISTS. Until now the twelve `loyalty_*` rows were editable only
// through /admin → Page content, which is a generic key/value box: no labels, no
// units, no validation. Typing `2%` into loyalty_earn_rate stored the string
// `2%`; getLoyaltyConfig parses with `parseFloat`, which reads the leading number
// and ignores the rest, so the store started earning at 2 points per $1 — a 100%
// return — with nothing on screen or in the logs saying so. Every rule below
// exists to make that impossible.

/** The `site_content` key each setting is stored under. */
export const LOYALTY_KEYS = {
  enabled: 'loyalty_enabled',
  earnRate: 'loyalty_earn_rate',
  redeemRate: 'loyalty_redeem_rate',
  signupBonus: 'loyalty_signup_bonus',
  reviewPoints: 'loyalty_review_points',
  referralPoints: 'loyalty_referral_points',
  minRedeem: 'loyalty_min_redeem',
  maxRedeemPct: 'loyalty_max_redeem_pct',
  tier2Threshold: 'loyalty_tier2_threshold',
  tier2Mult: 'loyalty_tier2_mult',
  tier3Threshold: 'loyalty_tier3_threshold',
  tier3Mult: 'loyalty_tier3_mult',
} as const;

export type LoyaltySettingId = keyof typeof LOYALTY_KEYS;

export interface LoyaltySettings {
  enabled: boolean;
  earnRate: number;
  redeemRate: number;
  signupBonus: number;
  reviewPoints: number;
  referralPoints: number;
  minRedeem: number;
  maxRedeemPct: number;
  tier2Threshold: number;
  tier2Mult: number;
  tier3Threshold: number;
  tier3Mult: number;
}

/**
 * What each setting falls back to when its row is missing or unparseable.
 *
 * `getLoyaltyConfig` imports these rather than keeping its own copies, so the
 * number the settings screen shows for a missing row and the number the store
 * actually transacts at cannot drift apart. They were separate literals in two
 * files first; that is a wrong-price-in-an-append-only-ledger bug waiting to
 * happen, and the ledger cannot be corrected by a later retry.
 */
export const LOYALTY_FALLBACKS: LoyaltySettings = {
  enabled: true,
  earnRate: 0.02,
  redeemRate: 0.5,
  signupBonus: 10,
  reviewPoints: 1,
  referralPoints: 20,
  minRedeem: 0,
  maxRedeemPct: 50,
  tier2Threshold: 0,
  tier2Mult: 1.25,
  tier3Threshold: 0,
  tier3Mult: 1.5,
};

export interface LoyaltyFieldSpec {
  id: Exclude<LoyaltySettingId, 'enabled'>;
  label: string;
  /** Rendered beside the input: `$`, `pts`, `%`, `×`. */
  unit: string;
  /** Plain English, for someone who has never seen the word "multiplier". */
  help: string;
  min: number;
  max: number;
  /** Whole numbers only — points are counted, not measured. */
  integer: boolean;
  /** Grouping in the UI. */
  group: 'rates' | 'bonuses' | 'redeeming' | 'vip';
  /** Input step, so the number spinner moves by something sensible. */
  step: number;
}

/**
 * Every editable setting, in the order it should appear.
 *
 * Bounds are deliberately generous — this is the owner's own store and the job
 * here is to catch a typo, not to second-guess a decision. What they do catch is
 * the class of value that silently breaks something: a zero or negative rate
 * (division by zero when quoting a redemption), a percentage above 100 (points
 * covering more than the whole order), a VIP multiplier below 1 (a "reward" that
 * earns less than the base rate).
 */
export const LOYALTY_FIELDS: LoyaltyFieldSpec[] = [
  {
    id: 'earnRate', label: 'Points earned per $1 spent', unit: 'pts', group: 'rates',
    help: 'Counted on product spend only — shipping and tax never earn points, and neither does the part of an order paid for with a discount code or points.',
    min: 0.0001, max: 100, integer: false, step: 0.01,
  },
  {
    id: 'redeemRate', label: 'What one point is worth', unit: '$', group: 'rates',
    help: 'The discount a customer gets for spending one point at checkout.',
    min: 0.01, max: 100, integer: false, step: 0.05,
  },
  {
    id: 'signupBonus', label: 'Welcome bonus', unit: 'pts', group: 'bonuses',
    help: 'Given once, when someone creates an account. Guests never earn points.',
    min: 0, max: 100000, integer: true, step: 1,
  },
  {
    id: 'reviewPoints', label: 'Review reward', unit: 'pts', group: 'bonuses',
    help: 'Given when you approve a customer’s review. Taken back automatically if you later unapprove or delete it.',
    min: 0, max: 100000, integer: true, step: 1,
  },
  {
    id: 'referralPoints', label: 'Referral bonus', unit: 'pts', group: 'bonuses',
    help: 'Given to the referrer when someone they referred pays for their first order. Nobody can refer themselves.',
    min: 0, max: 100000, integer: true, step: 1,
  },
  {
    id: 'minRedeem', label: 'Fewest points spendable at once', unit: 'pts', group: 'redeeming',
    help: 'A customer with fewer than this cannot spend any. Set 0 for no minimum.',
    min: 0, max: 100000, integer: true, step: 1,
  },
  {
    id: 'maxRedeemPct', label: 'Most of an order points may cover', unit: '%', group: 'redeeming',
    help: 'Keeps some real money in every order. 100 lets points pay for an entire order.',
    min: 0, max: 100, integer: false, step: 5,
  },
  {
    id: 'tier2Threshold', label: 'Silver tier — lifetime spend to reach it', unit: '$', group: 'vip',
    help: 'Set 0 to turn this tier off.',
    min: 0, max: 1000000, integer: false, step: 50,
  },
  {
    id: 'tier2Mult', label: 'Silver tier — earn multiplier', unit: '×', group: 'vip',
    help: '1.25 means these customers earn 25% more points on every order.',
    min: 1, max: 10, integer: false, step: 0.05,
  },
  {
    id: 'tier3Threshold', label: 'Gold tier — lifetime spend to reach it', unit: '$', group: 'vip',
    help: 'Set 0 to turn this tier off. Should be higher than Silver.',
    min: 0, max: 1000000, integer: false, step: 50,
  },
  {
    id: 'tier3Mult', label: 'Gold tier — earn multiplier', unit: '×', group: 'vip',
    help: '1.5 means these customers earn 50% more points on every order.',
    min: 1, max: 10, integer: false, step: 0.05,
  },
];

export const LOYALTY_GROUPS: { id: LoyaltyFieldSpec['group']; title: string; blurb: string }[] = [
  { id: 'rates', title: 'The exchange rate', blurb: 'How fast points are earned, and what one is worth.' },
  { id: 'bonuses', title: 'Free points', blurb: 'Points given for something other than spending money.' },
  { id: 'redeeming', title: 'Spending rules', blurb: 'Limits on how points can be used at checkout.' },
  { id: 'vip', title: 'VIP tiers', blurb: 'Optional. Customers past a lifetime-spend mark earn at a higher rate.' },
];

/** How a ledger row reads to a human. */
export const LEDGER_TYPE_LABELS: Record<string, string> = {
  earn: 'Earned on an order',
  redeem: 'Spent at checkout',
  reverse: 'Reversed — order refunded',
  reverse_referral: 'Reversed — referred order refunded',
  reverse_review: 'Reversed — review taken down',
  signup: 'Welcome bonus',
  referral: 'Referral bonus',
  review: 'Review reward',
  adjust: 'Manual adjustment',
  expire: 'Expired',
};

export function ledgerTypeLabel(type: string): string {
  return LEDGER_TYPE_LABELS[type] || type;
}

/**
 * Read one setting out of a `site_content` key/value map.
 *
 * Uses `parseFloat` deliberately, quirks and all, because that is exactly what
 * getLoyaltyConfig does at transaction time. A stored `2%` therefore reads back
 * as 2 here — not as the fallback — because 2 is genuinely the rate the store is
 * charging at. The settings screen has to show what is really happening; the
 * place to refuse `2%` is on the way IN (see validateLoyaltySettings), not on
 * the way out, where hiding it would just make the bad rate invisible again.
 */
export function settingsFromRows(rows: Record<string, string | undefined>): LoyaltySettings {
  const n = (id: Exclude<LoyaltySettingId, 'enabled'>): number => {
    const parsed = parseFloat(String(rows[LOYALTY_KEYS[id]] ?? ''));
    return Number.isFinite(parsed) ? parsed : LOYALTY_FALLBACKS[id];
  };
  const raw = rows[LOYALTY_KEYS.enabled];
  return {
    enabled: raw === undefined ? LOYALTY_FALLBACKS.enabled : String(raw).trim() === '1',
    earnRate: n('earnRate'),
    redeemRate: n('redeemRate'),
    signupBonus: n('signupBonus'),
    reviewPoints: n('reviewPoints'),
    referralPoints: n('referralPoints'),
    minRedeem: n('minRedeem'),
    maxRedeemPct: n('maxRedeemPct'),
    tier2Threshold: n('tier2Threshold'),
    tier2Mult: n('tier2Mult'),
    tier3Threshold: n('tier3Threshold'),
    tier3Mult: n('tier3Mult'),
  };
}

/** The twelve rows to write back, as `site_content` key/value pairs. */
export function settingsToRows(s: LoyaltySettings): { key: string; value: string }[] {
  const out: { key: string; value: string }[] = [
    { key: LOYALTY_KEYS.enabled, value: s.enabled ? '1' : '0' },
  ];
  for (const f of LOYALTY_FIELDS) {
    out.push({ key: LOYALTY_KEYS[f.id], value: String(s[f.id]) });
  }
  return out;
}

export type ValidationResult =
  | { ok: true; settings: LoyaltySettings }
  | { ok: false; error: string };

/**
 * Turn whatever the browser posted into settings that are safe to store.
 *
 * Names the offending field in the message. This is an admin-only endpoint, so
 * unlike the public routes there is nothing to be gained by being vague — a
 * generic "invalid input" here just means the owner has to guess which of eleven
 * boxes they fat-fingered.
 */
export function validateLoyaltySettings(input: unknown): ValidationResult {
  if (!input || typeof input !== 'object') return { ok: false, error: 'No settings were sent.' };
  const src = input as Record<string, unknown>;

  const settings = { enabled: src.enabled === true || src.enabled === '1' } as LoyaltySettings;

  for (const f of LOYALTY_FIELDS) {
    const rawValue = src[f.id];
    // An empty box is a mistake, not "use the default". Storing '' would make
    // getLoyaltyConfig fall back at transaction time while the screen shows a
    // blank — the same invisible gap this whole file exists to close.
    if (rawValue === '' || rawValue === null || rawValue === undefined) {
      return { ok: false, error: `“${f.label}” can’t be blank.` };
    }
    // NOT parseFloat. parseFloat('2%') is 2 and parseFloat('0.5 dollars') is
    // 0.5 — it reads a leading number and silently discards the rest, which is
    // how a rate typed as a percentage became a rate charged as a multiplier.
    // A value must be a number and nothing else to get past here.
    const text = String(rawValue).trim();
    const value = typeof rawValue === 'number' ? rawValue
      : /^-?\d*\.?\d+$/.test(text) ? Number(text) : NaN;
    if (!Number.isFinite(value)) {
      return { ok: false, error: `“${f.label}” must be a number — just digits, no % or $ sign.` };
    }
    if (f.integer && !Number.isInteger(value)) {
      return { ok: false, error: `“${f.label}” must be a whole number of points.` };
    }
    if (value < f.min || value > f.max) {
      return { ok: false, error: `“${f.label}” must be between ${f.min} and ${f.max}.` };
    }
    (settings[f.id] as number) = value;
  }

  // Gold below Silver isn't a typo the bounds can catch, and it silently makes
  // Gold unreachable: tiers are matched highest-threshold-first, so every Gold
  // customer would already have matched Silver and earned the lower multiplier.
  if (settings.tier3Threshold > 0 && settings.tier2Threshold > 0 && settings.tier3Threshold <= settings.tier2Threshold) {
    return { ok: false, error: 'Gold tier must need more lifetime spend than Silver, or nobody can ever reach it.' };
  }

  return { ok: true, settings };
}

// ── Derived, human-readable consequences ─────────────────────────────────────

/**
 * The return the store is actually offering, as a percentage.
 *
 * This is the number that matters and it is not either rate on its own: it's
 * their product. earn 0.02 points per $1 × $0.50 a point = 1% back.
 */
export function returnPct(s: Pick<LoyaltySettings, 'earnRate' | 'redeemRate'>): number {
  return s.earnRate * s.redeemRate * 100;
}

/** Dollars a customer must spend to earn one point. */
export function spendPerPoint(s: Pick<LoyaltySettings, 'earnRate'>): number {
  if (!(s.earnRate > 0)) return Infinity;
  return 1 / s.earnRate;
}

/**
 * The smallest order that earns anything at all.
 *
 * `awardOrderPoints` floors the points earned, so at 0.02 points per $1 an order
 * under $50 of net product spend earns exactly zero — a $27 three-pack gives
 * nothing. That is a known, accepted consequence of keeping a point worth $0.50
 * (see 2026_08_loyalty_rates.sql), but it is invisible from the rate alone, so
 * the settings screen states it outright.
 */
export function minSpendToEarn(s: Pick<LoyaltySettings, 'earnRate'>): number {
  if (!(s.earnRate > 0)) return Infinity;
  return Math.ceil((1 / s.earnRate) * 100) / 100;
}

export function money(n: number): string {
  return `$${(Math.round(n * 100) / 100).toFixed(2)}`;
}

/** One sentence describing the whole scheme, for the top of the screen. */
export function describeScheme(s: LoyaltySettings): string {
  if (!s.enabled) return 'Loyalty is switched off — no points are earned or spent anywhere on the site.';
  const per = spendPerPoint(s);
  return `Customers earn 1 point per ${money(per)} of product spend, and each point takes ${money(s.redeemRate)} off a later order — a return of ${returnPct(s).toFixed(2).replace(/\.?0+$/, '')}%.`;
}
