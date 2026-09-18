# 7OHYEA — Owner Handoff & Transfer Guide

Everything a new owner (or a buyer's developer) needs to take over, operate, and
rebrand this storefront. Pair this with `SETUP.md` (first-time service setup),
`README.md`, and `CLAUDE.md` (working context + deploy workflow for continued
development).

---

## 1. What this is

A production e-commerce storefront built as a **reusable, config-driven
framework** — it can be re-skinned for a different product line by swapping the
logo, product data, images, and one config file.

- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · plain CSS (no framework)
- **Data/auth:** Supabase (Postgres + auth)
- **Payments:** every method places the order first, then pays — **card via a
  Square hosted link** (`/pay`), **Interac e-Transfer**, or **crypto** (USDC).
  Stripe was removed entirely — no Stripe routes, packages, or env vars remain.
- **Email:** Resend (order confirmations, admin notifications, loyalty emails)
- **Hosting:** Vercel (production branch: `clean-main`)

**Features:** catalog with curated visibility, multi-pack pricing, cart +
checkout, post-order payment-instructions screen (shows only the method chosen),
product reviews (with Verified / helpful / owner replies), a **loyalty points
program** (earn/redeem, signup/referral/review bonuses, expiry + win-back crons —
see `CLAUDE.md`), live Shippo shipping rates (off until keys are set), a
weekend-aware ship-cutoff countdown, blog, admin panel, age gate, sales
attribution, discount codes.

---

## 2. Architecture at a glance

```
src/
  app/                 # routes (App Router)
    page.tsx           # homepage
    shop/ product/     # catalog + product detail (pack selector, reviews)
    cart/              # cart + checkout + post-order payment instructions
    pay/route.ts       # branded card-payment redirect → Square link (PAYMENT_LINK)
    account/ admin/    # customer + admin areas
    api/               # server routes: orders, loyalty, reviews, welcome,
                       #   shipping-rates, content, discount, contact, admin/*,
                       #   cron/* (loyalty-expire, loyalty-winback, abandoned-cart,
                       #   subscriber-digest).
  components/          # Header, Footer, ProductCard, ShippingCountdown, AgeGate, ...
  lib/
    products.ts        # PRODUCT CATALOG + pack tiers + CATALOG_IDS (visibility)
    cart.ts            # cart store (zustand), pack-aware pricing
    loyalty.ts         # loyalty config, earn/redeem, clawback, bonuses, referrals
    shipping.ts        # Shippo/ClickShip rate + label helpers (off until keys set)
    supabase.ts email.ts admin-auth.ts track.ts attribution.ts
  config/
    site.ts            # ← brand/owner values (name, contact, e-transfer email, shipping cutoff)
supabase/
  schema.sql           # full DB schema (run once in Supabase SQL editor)
  migrations/          # incremental migrations (run in order, and apply to the live DB)
```

Pricing is **server-authoritative**: the order total is recomputed server-side
from `packPrice()` in `lib/products.ts` (subtotal, re-validated discount, quoted
shipping, tax, loyalty redemption), so a client can never forge an amount.

---

## 3. Environment variables (the transfer checklist)

Set these in **Vercel → Settings → Environment Variables** (Production +
Preview). On a sale, the buyer should **create their own accounts and rotate
every one of these** — never inherit the seller's keys.

| Variable | Purpose | Where to get it |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL | Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Public client key | Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Server key (secret) | Supabase → Settings → API |
| `PAYMENT_LINK` | **Square** hosted card link the `/pay` route redirects to | your Square account |
| `RESEND_API_KEY` | Sends emails | resend.com → API keys |
| `RESEND_FROM_EMAIL` | "From" address (verified domain) | Resend → Domains |
| `ADMIN_EMAIL` | Where order/contact notifications go (comma-separated list accepted) | your inbox |
| `ERROR_ALERT_EMAIL` | **Optional** — sends the *error* alerts here instead of `ADMIN_EMAIL`, so they stay out of the shop's customer inbox. `off` sends none (they stay in `/admin/dev` → Errors either way). A returned-parcel alert always goes to `ADMIN_EMAIL` regardless | a developer's inbox |
| `ADMIN_PASSWORD` | Admin panel login + token signing | choose a strong secret |
| `CRON_SECRET` | Authorizes the scheduled jobs (loyalty expiry/win-back, abandoned-cart, digest) | choose a strong secret |
| `NEXT_PUBLIC_SITE_URL` | Absolute site URL (email links, redirects) | your domain |
| `SHIPPO_API_KEY` | **Optional** — turns on live shipping rates + labels | Shippo → Settings → API (live token) |
| `SHIP_FROM_*` | **Optional** — ship-from address for accurate rates (`SHIP_FROM_STREET/CITY/PROVINCE/POSTAL/PHONE/NAME`) | your warehouse address |
| `PAYMENT_LINK` | Square hosted payment link `/pay` redirects card customers to | Square → Payment links |

> If a payment/email variable is unset, that feature degrades gracefully
> (e.g. `/pay` redirects to `/contact` instead of erroring; no Shippo key → the
> flat $12 rate is used) — but it won't actually work until set.

---

## 4. Ownership transfer runbook

**Two different situations, and they need opposite answers.** §4 below is the
**arm's-length sale** — a stranger buys the store, so nothing of the seller's is
inherited and every secret is assumed compromised. If instead the hosting is
simply **moving between people on the same team** (both keep access, no adversary),
use **§4a** — transferring the existing projects in place, which changes nothing
the code reads. Running §4 for a same-team move means a needless data migration
and rotating keys nobody needs rotated; running §4a for a real sale leaves the
seller holding live credentials.

### 4a. Same-team move: transfer the existing projects in place

Supabase and Vercel both support handing a project to another org/team without
recreating it. **Nothing in the app changes** — the Supabase project ref stays
the same, so the URL, the anon key, the service-role key and every
`…supabase.co/storage/…` image URL keep working, and the Vercel project keeps its
env vars, domains and deployment history.

Order matters only in one place: **the destination must exist and you must be a
member of it before you can transfer into it** — both platforms only offer
orgs/teams you personally belong to.

1. **Receiver creates the destination and invites the sender.**
   - Supabase: an **organization** (Free tier is fine), then Organization →
     Team → Invite.
   - Vercel: a **team**. ⚠️ **Hobby accounts can't hold team members and the Hobby
     ToS forbids commercial use** — a store selling product needs the destination
     team on a paid plan. Check this *before* transferring; a project sitting in a
     personal Hobby account is the wrong end state.
   Accept both invites before continuing.
2. **Supabase** → Project Settings → General → **Transfer project** → pick the
   destination org. Free-tier orgs are limited to two active projects, so make
   sure there's room.
3. **Vercel** → Project Settings → Advanced (bottom) → **Transfer Project** →
   pick the destination team. Custom domains move with it; a domain *owned* by the
   old account may need re-adding on the new team, so re-check
   Project → Domains afterwards.
4. **Re-grant access the other direction** — the sender is no longer the owner,
   so they need to be a member of both the new Supabase org and the new Vercel
   team to keep deploying and running migrations.
5. **Redeploy once** and load the site. Env vars travel with the project, but a
   deploy is the only way to prove the transfer didn't drop anything.
6. **Update the ids in `CLAUDE.md`** — the Supabase project id is unchanged, but
   the Vercel **team id** in the "Integrations a session needs" section is not.
   A stale team id means the next session's Vercel MCP calls fail.
7. **Reconnect the MCP integrations** to the new org/team (the Claude-side
   Supabase and Vercel connections are scoped to the old ones).
8. **Do NOT rotate secrets for a same-team move.** Rotation exists in §4 step 6
   because a buyer must assume the seller is hostile. Here both parties are meant
   to have access, and rotating means re-entering every Vercel env var and
   redeploying for no security gain. Rotate only if a key was actually exposed —
   and if you do, `ADMIN_PASSWORD` also signs admin tokens (existing sessions log
   out) and `CRON_SECRET` needs a redeploy to take effect.
9. **Do it before the DNS cutover.** While DNS still points at the old site the
   storefront takes no real traffic, so a mistake here costs nothing. After
   cutover, the same mistake is downtime on the live sales channel.

### 4b. Arm's-length sale

Do these in order on completion of a sale:

1. **GitHub** — transfer the repo (Settings → Danger Zone → Transfer) or add the
   new owner and remove the seller.
2. **Vercel** — transfer the project to the buyer's Vercel team, or have the
   buyer import the repo fresh and set env vars. Reconnect the domain.
3. **Supabase** — safest is the buyer creates a **new** project and runs
   `supabase/bundle.sql` (schema + every migration, in order; `supabase/schema.sql`
   alone is not enough). Migrate data (products/orders/reviews) via CSV
   export/import if the sale includes it.
   ⚠️ **Product images do not come along.** `products.img` holds absolute
   `…supabase.co/storage/v1/object/public/product-images/…` URLs pointing at the
   *old* project ref — both in the `products` table and hardcoded for two products
   in `src/lib/products.ts`. On a fresh project every one of those 404s. Re-upload
   the photos through `/admin` → Products → Edit and let it rewrite the URLs, and
   fix the two literals in `products.ts`. Storage buckets are also not in the SQL,
   so `product-images` is created lazily by the first upload.
4. **Square** — the buyer creates **their own** Square account and hosted
   payment link, then sets `PAYMENT_LINK` to it. Nothing else to wire up: there's
   no processor API key or webhook, and card orders are confirmed manually in
   `/admin` the same way e-Transfers are.
5. **Resend** — buyer verifies their own sending domain, sets `RESEND_*`.
6. **Rotate ALL secrets** — new `ADMIN_PASSWORD`, new `CRON_SECRET`, new keys
   everywhere. Assume the seller still knows the old ones.
7. **Domain/DNS** — transfer the domain registration and point DNS at Vercel.
8. **Contact + payout details** — update `src/config/site.ts` and any
   remaining hardcoded contact addresses (see §5).

---

## 5. Rebrand / reskin to a new product line

The framework is built so a re-skin touches **data + config + assets**, not
component logic:

1. **Brand values** → `src/config/site.ts` (name, region, contact + e-transfer
   email, socials).
2. **Colors / type** → `src/app/globals.css` `:root` design tokens
   (`--forest` = primary, `--platinum*`, `--ink*`, radii, shadows).
3. **Products** → `src/lib/products.ts` (`PRODUCTS`, `PACK_TIERS`,
   `CATALOG_IDS` for which are shown, `FEATURED_IDS` for the homepage).
4. **Images** → `public/products/…` (transparent cutouts, ~1000px+) and
   `public/logo.png`.
5. **Copy** → homepage lives in `src/app/page.tsx`; editable text (headline,
   FAQ, about) is also managed from `/admin`.

**Finish the config centralization (recommended before resale):** the contact
email is now read from `SITE` on the checkout path, but is still hardcoded in
these files — point them at `SITE.contactEmail` too:

```
src/app/contact/page.tsx
src/app/wholesale/page.tsx
src/app/learn/page.tsx
src/app/product/[id]/page.tsx        (COA mailto)
src/app/account/page.tsx
src/app/account/orders/[id]/page.tsx
src/app/api/orders/route.ts          (confirmation email HTML + ADMIN_EMAIL fallback)
src/app/api/contact/route.ts         (ADMIN_EMAIL fallback)
src/components/Footer.tsx            (social handles)
```

---

## 6. Security notes

- **No secrets are committed.** Only `.env.local.example` (a template) is
  tracked; `.env.local` is gitignored. Verified.
- **Admin password** is env-based (`ADMIN_PASSWORD`) with **no hardcoded
  default**. Set a strong value — it also signs admin/reset tokens (HMAC), so a
  weak or empty value weakens auth.
- On transfer, **rotate every key** and change `ADMIN_PASSWORD`.

---

## 7. Buyer disclosures (be honest — it protects the sale)

This product category (7-hydroxymitragynine) is **regulated and
payment-processor-sensitive**. A serious buyer will and should diligence:

- **Payment processing risk.** Card payments run through a **Square** hosted
  link (`PAYMENT_LINK`). General processors (Square/Stripe) often prohibit this
  category and can freeze funds/accounts. The `/pay` route only keeps the raw
  URL off the page — it does **not** conceal the product from the processor, and
  attempting to do so would be the account-ending move. Sustainable options are
  e-Transfer/crypto or a processor/high-risk account that permits the category.
- **Regulatory status** varies by jurisdiction and is changing; the buyer must
  confirm they can legally operate.
- **Marketplace limits.** Many site-flipping marketplaces prohibit regulated
  drug/supplement businesses — check the venue's policy before listing.

Disclosing these up front is what keeps a sale from unwinding later.

---

## 8. Local development

```bash
cp .env.local.example .env.local   # fill in the §3 values
npm install
npm run dev                        # http://localhost:3000
npm run build                      # production build / typecheck
```

Production branch is `clean-main` (Vercel deploys it automatically on push).
