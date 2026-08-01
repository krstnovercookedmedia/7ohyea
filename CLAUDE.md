# 7OHYEA — context for Claude Code sessions

Read this first. It's the working context for continuing development on this
storefront (for sale-transfer/ownership steps see `HANDOFF.md`; first-time
service setup is in `SETUP.md`).

## Stack
- Next.js 16 (App Router) · React 19 · TypeScript · Tailwind 4
- Supabase (Postgres + auth, RLS) — project id `gqyvpfdxczvzevughqkx` (ca-central-1)
- Resend (transactional email)
- Vercel hosting — GitHub repo `krstnsclsn/7ohyea`, Vercel project **7ohyea**
- Zustand cart store

## Workflow (IMPORTANT)
- **Production branch is `clean-main`. Push straight to it — do NOT open PRs.**
  Vercel auto-deploys `clean-main` to production on every push.
- **`npm run build` must pass before every push.** No CI gate — the build is the gate.
- Site config values (loyalty, page copy) live in the `site_content` table and
  are editable from `/admin` → Page content. Changing them is a DB update, not a
  deploy — they take effect immediately.
- DB schema changes go in `supabase/migrations/` **and** must be applied to the
  live database (via the Supabase MCP `apply_migration`). A committed migration
  that wasn't applied will silently do nothing in prod.

## Integrations a session needs
Connect these to the Claude account before working:
- **GitHub** — repo `krstnsclsn/7ohyea` (read/write).
- **Supabase MCP** — project `gqyvpfdxczvzevughqkx` (apply_migration, execute_sql).
- **Vercel MCP** — team `team_nfUQ2WqjGpL7g7xhF5AIX062`, project **7ohyea**
  (list_deployments, web_fetch_vercel_url for verifying prod).

## Sandbox constraint (how to verify prod)
The dev sandbox **cannot make outbound requests to the live site**
(`7ohyea.vercel.app` is blocked by egress policy — `curl` gets 403 at the proxy;
do not try to route around it). So you cannot place a real checkout order or hit
prod HTTP endpoints from here. Verify instead via:
- **Supabase MCP** `execute_sql` — inspect/simulate against the live DB.
- **Vercel MCP** `web_fetch_vercel_url` — GET pages / static bundles (read-only).
Real end-to-end HTTP + email delivery must be confirmed by the owner on a device.

## Payments (Square; Stripe fully removed)
- **Card:** the order is placed first, then the customer pays via a **Square**
  hosted link. `/pay` (`src/app/pay/route.ts`) redirects to `PAYMENT_LINK` (env)
  or the fallback Square link. Card statement shows **"Ember Peaks Inc."**
- **e-Transfer:** to `7ohyea@gmail.com` (auto-deposit). Address is `SITE.etransferEmail`.
- **Crypto:** USDC (ERC-20), wallet shown on the order screen (`CRYPTO_WALLETS` in
  `src/app/cart/page.tsx`).
- `payment_method` stored on orders is one of `card | etransfer | crypto`, and the
  DB check constraint `orders_payment_method_check` now allows exactly those three
  (`2026_07_orders_drop_stripe_payment_method.sql`). History worth knowing: the
  original constraint only allowed stripe/etransfer/debit and silently blocked
  every card+crypto order until `2026_07_orders_payment_method_crypto_fix.sql`.
- **Stripe is gone.** The checkout route, webhook, verify endpoint, `src/lib/stripe.ts`,
  and both npm packages were deleted; `STRIPE_*` env vars are no longer read
  anywhere. `orders.stripe_session_id` / `stripe_payment_intent` columns remain
  (empty, harmless) since dropping columns is irreversible.
- `/checkout/success` is kept as a plain "payment received" landing page even
  though our own flow never links to it — an external processor's post-payment
  redirect may still point there, and a 404 for someone who just paid is worse
  than a spare page. Our flow shows payment instructions on `/cart` instead.

## Loyalty points (fully built — see src/lib/loyalty.ts)
Account-holders only. All amounts are admin-configurable in `site_content`.
**Current live config:**
- `loyalty_enabled` = 1
- `loyalty_earn_rate` = 0.1  → earn 1 point per $10 net product spend (excl. shipping/tax), on paid orders
- `loyalty_redeem_rate` = 0.5 → each point = $0.50 off
- `loyalty_max_redeem_pct` = 50 → points cover ≤ 50% of an order
- `loyalty_min_redeem` = 0
- `loyalty_signup_bonus` = 10 ($5) · `loyalty_referral_points` = 20 ($10) · `loyalty_review_points` = 5 ($2.50)
- VIP tiers **disabled** (`loyalty_tier2_threshold` / `loyalty_tier3_threshold` = 0)

Mechanics:
- Ledger table `loyalty_points` (append-only; balance = sum(points)). Idempotency
  via unique `(order_id, type)` and `(user_id, ref)` indexes.
- Earn/redeem awarded when an order flips to `paid` (orders PATCH → `awardOrderPoints`).
- **Refund/cancel clawback:** order → `refunded`/`cancelled` writes a `reverse`
  row negating the buyer's earned+redeemed points, **plus a `reverse_referral` row
  negating any bonus paid to the referrer** (a separate account, so it needs its
  own row — the `(order_id, type)` index allows only one row per type per order).
  Re-paying un-reverses both.
- **Signup bonus** in `/api/welcome`; **review reward** when a review is approved
  in admin; **referral** credited on the referee's *first paid order* (no self-referral).
  "First paid order" counts prior orders in `paid` **or `refunded`** state — a
  refunded order still reached paid, so refunding must not reset the guard and let
  the same buyer re-qualify as a fresh acquisition under a new code.
  Migration: `2026_07_loyalty_referral_clawback.sql`.
- **Expiration:** `/api/cron/loyalty-expire` (daily) clears a balance after 12
  months of inactivity, with a warning email ~30 days prior. `/api/cron/loyalty-winback`
  (weekly) nudges inactive customers with a balance. Both use the `loyalty_notices`
  table for dedup and require `CRON_SECRET`.
- Migrations: `2026_07_loyalty_points.sql`, `_v2.sql`, `_v3.sql`.

## Shipping
- Flat $12 fallback. Live rates via **Shippo** (`src/lib/shipping.ts`) are built
  but **OFF until `SHIPPO_API_KEY` + `SHIP_FROM_*` env vars are set** (see SETUP/
  the Shippo section). ClickShip is half-built (needs their API docs).
- Ship-cutoff countdown (`src/components/ShippingCountdown.tsx`) is **weekend-aware**:
  after Friday 2pm PT and all weekend it targets Monday (no Sat/Sun dispatch).

## Product images
- In `public/products/*.webp`, stored **cropped to the photo's own edges** — no
  white border in the file. Sizes vary by photo (828×465 … 828×828); that's
  intentional, `object-fit: cover` uses each one's aspect to fill the tile.
  Tiles are square (`ProductCard` 1:1, `object-fit: cover`, no padding).
- They were previously letterboxed onto a uniform 900×900 canvas at 92% width.
  That's why cards looked padded, and why **switching `contain`→`cover` appeared
  to do nothing**: a square image in a square tile fits exactly, so the two
  render identically and the file's own white border stays visible either way.
  Fix padding by trimming the FILE, not with CSS padding or a `transform: scale`.
- If you re-process images, note there are two different bboxes. The **photo
  rectangle** (crisp edge against pure #fff, threshold ~6) is what to crop to.
  The **pill** is a different, much harder detection — a plain white-difference
  bbox pulls in the grey drop-shadow, and a strict threshold clips light/yellow
  pills. Cropping to the photo rect avoids that problem entirely.

## Open items / notes
- **⚠️ Branch `claude/claude-md-review-dev-ix55w2` is NOT merged, and carries two
  UNAPPLIED migrations.** Written in a session where the Supabase MCP kept
  dropping out, so they were never applied. Both are safely re-runnable.
  - `2026_08_admin_rate_limit.sql` — `rate_limits` table + `check_rate_limit` /
    `clear_rate_limit` / `prune_rate_limits` RPCs. **Apply before merging:** the
    admin limiter falls back to its old in-memory behaviour without these (safe,
    logged, but the fix does nothing).
  - `2026_08_rls_initplan_perf.sql` — wraps `auth.uid()`/`auth.jwt()` in two RLS
    policies. Performance only, no rush.
  Apply via Supabase MCP `apply_migration`, or paste into the dashboard SQL
  Editor. Then merge the branch to `clean-main` and delete this note.
- **Owner TODO: enable leaked-password protection** (Supabase → Authentication).
  Still flagged WARN by the security advisor; there's no MCP tool for it, so it
  must be toggled in the dashboard.
- **Test orders to delete** once someone's at a DB console: `ORD-MS92IFPB`
  (junk data — name "Test", address "dfd"/"qwrqwr"). `ORD-MS8USZQ1` is also a
  card-flow test per the owner but has plausible-looking data, so **confirm with
  the owner before deleting it**. Both are `pending`, so neither affects revenue.
- **Shippo not connected yet** — owner will add keys later.
- Owner TODO: enable Supabase **leaked-password protection** (Auth settings).
- A real test order `ORD-MS8USZQ1` exists in the DB (card flow test) — owner may
  want it removed so it doesn't count toward numbers.
- Purchase analytics (`funnel.purchase` in `src/lib/track.ts`) currently fires
  nowhere — it only ever fired on the Stripe success page. The cart flow tracks
  `begin_checkout` but never `purchase`, so the funnel has no conversion step.

## Attribution
End commit messages with the Co-Authored-By trailer. Don't put internal model
identifiers in commits/PRs. Be frugal with GitHub comments.
