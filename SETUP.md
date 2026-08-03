# 7OHYEA — Setup Guide

## Services you need to create (all free tiers work)
1. Supabase (database)
2. Square (card payments)
3. Resend (transactional email)
4. Vercel (hosting)
5. GitHub (code)

## Step 1: Supabase
1. Go to supabase.com, create a free account
2. Click "New project" — name it "7ohyea", choose a strong password, pick Canada region (us-east-1 or closest)
3. Once created, go to Settings → API
4. Copy "Project URL" → `NEXT_PUBLIC_SUPABASE_URL`
5. Copy "anon public" key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
6. Copy "service_role" key → `SUPABASE_SERVICE_ROLE_KEY` (keep this secret — never commit)
7. Go to SQL Editor → click "+ New query" → paste the contents of `supabase/schema.sql` → Run

## Step 2: Square (card payments)
There is no API key or webhook to set up — card payment is a hosted link, and the
order is already saved on our side before the customer is sent to pay.
1. Go to squareup.com and create an account
2. Create a **payment link** (Online → Payment links). Let the customer enter the
   amount; they'll type the order total shown on their order screen
3. Copy the link (looks like `https://square.link/u/...`) → `PAYMENT_LINK`
4. Note the business name on the link — it's what shows on the customer's card
   statement (currently "Ember Peaks Inc.")
5. Optional: if you set a post-payment redirect in Square, point it at
   `https://your-site.vercel.app/checkout/success`

## Step 2b: Shippo (live shipping rates) — optional

Skip this and the store charges a flat $12. With it, customers pick from real
carrier quotes at checkout and you buy labels from `/admin`.

**The key alone is not enough.** Shippo refuses to quote without a complete
origin address, and it returns an empty rate list rather than an error — which
looks exactly like Shippo being switched off, so the store silently keeps serving
the flat rate. Set all of these together:

1. Create an account at goshippo.com
2. Settings → API → generate a **live** token → `SHIPPO_API_KEY`
3. Connect at least one carrier under Settings → Carriers (Shippo's own Canada
   Post/UPS accounts are fine to start)
4. Set your ship-from address — **all five are required**:
   - `SHIP_FROM_STREET`, `SHIP_FROM_CITY`, `SHIP_FROM_PROVINCE`,
     `SHIP_FROM_POSTAL`, `SHIP_FROM_COUNTRY` (`CA`)
   - optional: `SHIP_FROM_NAME`, `SHIP_FROM_PHONE`, `SHIP_FROM_EMAIL`
5. Make sure the carrier account bills in **CAD**. Rates in any other currency are
   discarded on purpose — Shippo quotes in the account's currency, and charging a
   USD number as CAD would undercharge every order.
6. Optional parcel tuning (defaults suit small tablet orders):
   `SHIP_PARCEL_L/W/H` (cm), `SHIP_PARCEL_BASE_KG`, `SHIP_PARCEL_PER_ITEM_KG`,
   `SHIP_PARCEL_MAX_KG`

**Checking it worked:** put a real postal code into checkout — carrier options
should replace the flat rate. If they don't, look at `error_log` in Supabase:
misconfiguration lands under `shipping.shippo.config`, a rejected key or address
under `shipping.shippo.rates`, and a currency mismatch under
`shipping.shippo.currency`.

## Step 3: Local development
1. Copy `.env.local.example` to `.env.local`
2. Fill in all the keys from Steps 1 and 2
3. Run: `npm run dev`
4. Open http://localhost:3000
5. Age gate will appear — click "I'm 19 or older" to enter

## Step 4: Deploy to Vercel
1. Push this repo to GitHub
2. Go to vercel.com → "Add New Project" → import your GitHub repo
3. In the Vercel project settings → Environment Variables, add all keys from `.env.local`
4. Set `NEXT_PUBLIC_SITE_URL` to your Vercel URL (e.g. `https://7ohyea.vercel.app`)
5. Deploy — Vercel detects Next.js automatically

## Admin access
- Visit `/admin` on your site
- Default password: `7ohyea-admin` (change it in `src/app/admin/page.tsx` line 5)
- View all orders, mark e-Transfers as paid, mark orders fulfilled

## Payment flows
### Interac e-Transfer (recommended for Canada)
- Customer completes checkout form and selects e-Transfer
- Order is created in Supabase with `payment_status: 'pending'`
- Customer is shown: send $X to 7ohyea@gmail.com, use order number as reference
- You mark the order as paid in `/admin` once transfer arrives

### Credit / debit card (via Square)
- Order is created in Supabase with `payment_status: 'pending'` first
- Customer is sent to `/pay`, which redirects to the Square hosted link
- There is no webhook: you mark the order paid in `/admin` once Square shows the
  payment (same manual confirmation step as e-Transfer)

## Customizing
- Products: edit `src/lib/products.ts`
- Site copy: edit the static strings in each page component
- Colors / design: edit `src/app/globals.css` CSS variables
- Admin password: edit `src/app/admin/page.tsx` → `ADMIN_PASSWORD` constant
