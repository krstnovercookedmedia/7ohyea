# 7OHYEA — Setup Guide

## Services you need to create (all free tiers work)
1. Supabase (database)
2. Stripe (payments)
3. Vercel (hosting)
4. GitHub (code)

## Step 1: Supabase
1. Go to supabase.com, create a free account
2. Click "New project" — name it "7ohyea", choose a strong password, pick Canada region (us-east-1 or closest)
3. Once created, go to Settings → API
4. Copy "Project URL" → `NEXT_PUBLIC_SUPABASE_URL`
5. Copy "anon public" key → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
6. Copy "service_role" key → `SUPABASE_SERVICE_ROLE_KEY` (keep this secret — never commit)
7. Go to SQL Editor → click "+ New query" → paste the contents of `supabase/schema.sql` → Run

## Step 2: Stripe
1. Go to stripe.com, create a free account
2. Go to Developers → API Keys
3. Copy "Publishable key" → `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`
4. Copy "Secret key" → `STRIPE_SECRET_KEY`
5. Webhooks: go to Developers → Webhooks → "Add endpoint"
   - URL: `https://your-site.vercel.app/api/webhooks/stripe`
   - Events to listen for: `checkout.session.completed`
   - Copy "Signing secret" → `STRIPE_WEBHOOK_SECRET`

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

### Credit / Debit card (via Stripe)
- Customer is redirected to Stripe hosted checkout
- On success, webhook fires → order saved with `payment_status: 'paid'`
- Customer sees confirmation at `/checkout/success`

## Customizing
- Products: edit `src/lib/products.ts`
- Site copy: edit the static strings in each page component
- Colors / design: edit `src/app/globals.css` CSS variables
- Admin password: edit `src/app/admin/page.tsx` → `ADMIN_PASSWORD` constant
