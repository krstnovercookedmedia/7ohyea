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
6. **`SHIP_CARRIERS` — offer only carriers you can actually buy labels for.**
   Comma-separated, matched case- and spacing-insensitively against the carrier
   name on the rate (`SHIP_CARRIERS=Canada Post`). Unset means offer everything.

   This is not the same question as which carriers are *connected*. Shippo
   quotes and label purchases are separate permissions: UPS quoted $15.35, a
   customer paid it, and the purchase then failed with "The UPS account is not
   yet registered". Nothing in the rate response predicted that, so it cannot be
   detected automatically — set this to the carriers you have actually bought a
   label with, and add one only after you have.

   If the list excludes every carrier that quoted, the store falls back to the
   flat rate and reports `shipping.carriers` to `error_log`, because otherwise
   that is indistinguishable from Shippo being switched off.
7. Optional parcel tuning (defaults suit small tablet orders):
   `SHIP_PARCEL_L/W/H` (cm), `SHIP_PARCEL_BASE_KG`, `SHIP_PARCEL_PER_ITEM_KG`,
   `SHIP_PARCEL_MAX_KG`

**Checking it worked:** put a real postal code into checkout — carrier options
should replace the flat rate. If they don't, look at `error_log` in Supabase:
misconfiguration lands under `shipping.shippo.config`, a rejected key or address
under `shipping.shippo.rates`, and a currency mismatch under
`shipping.shippo.currency`.

## Step 2c: Resend + DNS (order confirmation email)

**Nothing sends until this is done.** Without `RESEND_API_KEY` the code logs and
skips (`src/lib/email.ts`), so a customer places an order and never hears back —
no confirmation, no tracking mail, no password resets. It fails quietly on
purpose, because a Resend outage must not turn a completed order into a 500, but
that also means "no email" looks like nothing at all going wrong.

You cannot skip the DNS half. Resend will not send from a domain it hasn't
verified, and `onboarding@resend.dev` — the fallback in the code — is Resend's
shared test address, which only reaches your own account's email. Gmail and
Outlook reject or spam-file mail from a domain with no DKIM signature, so this
is the difference between customers getting receipts and not.

### a. Confirm the domain first

The codebase assumes **`7ohyea.ca`** — it's hardcoded in `src/app/robots.ts`,
`src/app/cities/[city]/page.tsx` and `src/app/blog/[slug]/layout.tsx`, and it's
the fallback for `NEXT_PUBLIC_SITE_URL`. If the registered domain is anything
else, change those three files in the same pass or the sitemap and canonical
URLs will point at a domain nobody owns.

### b. Add the domain in Resend

1. Create an account at resend.com
2. **Domains → Add Domain** → enter the domain → pick the region closest to you
3. Resend shows a table of DNS records. **These values are generated for your
   account — copy them exactly, don't reuse any from a guide.** You get three or
   four rows, typically:
   - a **TXT** at `resend._domainkey` (DKIM — a long `p=MIGf…` public key)
   - an **MX** at `send` pointing at an `feedback-smtp.*.amazonses.com` host
   - a **TXT** at `send` (`v=spf1 include:amazonses.com ~all`)
   - optionally a **TXT** at `_dmarc`
4. Leave that page open — you'll come back to press Verify.

### b2. ⛔ The DNS is at Wix, and it has to move first

**Discovered 2026-08-08, and it blocks everything below.** `7ohyea.ca` currently
serves Kyle's old **Wix** site, and its nameservers point at Wix. Resend detects
this and refuses outright:

> Wix doesn't support subdomains for MX records. This means you can't verify
> your domain for Resend if your DNS is managed by Wix.

Resend needs an `MX` at `send.7ohyea.ca` for bounce handling, and Wix cannot
create MX records on a subdomain at all. There is no workaround inside Wix, and
no amount of work in the Namesilo panel helps while the nameservers point
elsewhere — records added at a registrar that isn't the DNS host simply do
nothing.

This is also why a Namesilo sub-account looked empty of anything useful.

✅ **SETTLED 2026-08-31, from CIRA's WHOIS and both accounts.**
- `7ohyea.ca` — registrar of record **`Tucows.com Co.`** (OpenSRS), resold and
  managed through **Wix**. Nameservers `ns12/ns13.wixdns.net`, so Wix serves the
  DNS and the MX-on-a-subdomain wall above is real. Expires **2026-09-30**.
- `7ohyea.com` — **registered at Namecheap (the owner's), but the zone is
  served by Wix** (`ns12/ns13.wixdns.net`). Expires 2027-09-30, auto-renew on.
  🔑 **The asymmetry that matters:** switching the `.ca` nameservers off Wix
  takes the live storefront down the moment it propagates, so that change IS
  the launch. Switching the `.com`'s costs almost nothing — the `.com` is not
  the store, and `HOST_REDIRECTS` exists to fold it into `.ca` anyway. So the
  `.com` is the cheap path to a DNS zone we control.
  ⚠️ Check first whether any mailbox exists on `@7ohyea.com` through Wix — a
  nameserver change would kill it.

🔑 **So email does NOT have to wait for the `.ca` nameserver move.** Resend
verifies a **subdomain**, and the records that connect `7ohyea.com` to Wix live
on the root and `www`. Adding `send.7ohyea.com` and `resend._domainkey` at
Namecheap touches neither, so the `.com` keeps doing exactly what it does today
while sending starts working. `RESEND_FROM_EMAIL` is a standalone variable and
is not tied to `NEXT_PUBLIC_SITE_URL`, so sending from `@7ohyea.com` while the
storefront is `.ca` is purely a configuration choice — and it is the same brand,
so a customer recognises it.

**Checked 2026-08-31: it reads `Custom DNS: ns12/ns13.wixdns.net`** — Wix serves
this zone as well, so Resend cannot be verified on it as things stand.
**The fix is one dropdown, and it is the owner's to make:** Namecheap → Domain
List → `7ohyea.com` → Nameservers → switch `Custom DNS` to `Namecheap BasicDNS`.
Namecheap then serves the zone and the Resend records become possible. The
`.com` going dark for a few minutes costs nothing — it is not the storefront.
⚠️ Unless a mailbox exists on `@7ohyea.com` through Wix, which the change would
kill. Confirm before switching.

⚠️ **Do NOT cancel the Wix Premium plan (expires 18 September) until the
domain's renewal is confirmed as a separate charge.** The domain expires
**30 September**, twelve days later. A domain bundled with a Premium plan can
lapse with the plan, and losing it takes the storefront, the email and every
ranking with it.

**If Namecheap holds it, this whole section gets easier:** full DNS control at
Namecheap means the `send.7ohyea.ca` MX record Resend needs is simply available,
Wix cannot take the domain when the Premium plan is cancelled, and the renewal
worry below does not apply. Read "Namesilo" in the steps that follow as "wherever
the DNS ends up" — the hostname trap described there applies to any registrar
panel that appends the domain for you.

**If Wix holds it:** either set external nameservers inside Wix (Domains → the
domain → Advanced), or transfer the domain out — `.ca` transfers go through CIRA
with registrant approval and take days, so start early if that's the route.

⚠️ **Only if Wix holds it: check whether the domain renews separately from the
Wix plan that expires 18 September.** A domain bundled free with a Premium plan
can lapse with the plan.

💡 **You do not have to solve `.ca` to unblock email** — but mind which domain.
`RESEND_FROM_EMAIL` is a standalone environment variable and is not tied to the
site's domain, so Resend can be verified elsewhere and mail starts working with
`.ca` untouched.

✅ **USE `7ohyea.com`** (owner's decision 2026-09-03). She holds it at
**Namecheap**, so its nameservers can be moved to Namecheap BasicDNS
unilaterally — no Wix involvement and no waiting on the `.ca` cutover, which is
the whole point. Same brand, so a customer recognises the sender.

⚠️ **An earlier version of this section said "not `7ohyea.com` — the owner does
not hold it", and that was wrong.** It was inferred on 2026-08-27 from Wix
listing the domain as "managed by third party" and from its absence in the
owner's *Namesilo* account. Both observations were accurate; the conclusion was
not, because nobody had looked in **Namecheap**. Corrected 2026-08-31 against
the account itself. 🔑 The lesson: "it is not in this account" is not "it is not
theirs", and a registrar you have not checked is not a registrar you have ruled
out.

🔴 **Moving `.com`'s nameservers breaks the Wix-managed `.com` → `.ca` redirect,
so point `.com` at Vercel in the same sitting.** `HOST_REDIRECTS` in
`src/lib/redirects.ts` then serves that redirect from the app, preserving the
path (`:path*`) where a Wix domain-forward dumps everything on the homepage. Add
only the Resend records and the domain resolves to nothing at all. The Vercel
records live on the apex and `www`, Resend's on `send.` and
`resend._domainkey` — different names, no conflict.

**Not `7ohyeah.ca` / `7ohyeah.com`**, which the owner also holds: they carry a
trailing **h**, and sending order confirmations from a domain one letter off the
real one is indistinguishable from a phishing attempt, to customers and to spam
filters alike.

`emberpeaks.ca` was the sending domain from 2026-08-31 to 2026-09-02 — already
the name on customers' card statements, so recognisable rather than suspicious.
It was removed from Resend during the Supabase SMTP attempt and superseded by
`.com`. Its nameservers are at Namesilo (`ns*.dnsowl.com`), so it remains a
working fallback if `.com` ever has to be given up.

**Move the nameservers off Wix.** Two ways, and the choice is the
owner's, not a technical one:

- **A — move DNS now, keep the Wix site up.** Point the nameservers at Namesilo,
  then recreate the records that keep the old site serving (Wix publishes an A
  record and a `www` CNAME for its "connect via pointing" setup) and add
  Resend's records alongside. Email gets unblocked without touching the launch
  date; repoint the A record at Vercel when ready. **Prefer this** — it keeps
  "make email work" and "launch the new site" as separate decisions.
- **B — one cutover.** Move DNS to Namesilo pointed straight at Vercel. Simpler,
  but the Wix site goes dark immediately, so it only works if that *is* the
  launch.

**Check before moving anything:**
- ~~Is the domain registered at Namesilo, or somewhere else?~~ **Answered
  2026-08-27: `7ohyea.ca` is registered through Wix.** So the registrar is Wix
  and the nameserver change is made there.
- Is there existing email on `@7ohyea.ca`? Its apex `MX` records must be copied
  across or that mail stops. Resend's MX lives at `send`, so the two don't
  collide — but only if the existing one is carried over.
- Is the Wix subscription still being paid for, and should the old site stay up?

### c. Add the records at Namesilo

**First check Namesilo is actually the DNS host.** Domain Manager → click the
domain → look at NameServers. If they say anything other than Namesilo's own
(`ns1.dnsowl.com` etc.), the domain's DNS lives elsewhere (Cloudflare, a host's
panel) and the records must be added *there* instead — adding them at Namesilo
will do nothing at all.

Then: **Domain Manager → click the domain → the blue globe icon ("DNS
Records")**.

⚠️ **The one mistake everyone makes at Namesilo: the HOSTNAME field takes the
subdomain only, without the domain.** Namesilo appends the domain for you. For
`resend._domainkey.7ohyea.ca` you type **`resend._domainkey`**. Typing the full
name creates `resend._domainkey.7ohyea.ca.7ohyea.ca`, which resolves to
nothing and verifies as failed with no explanation.

🔴 **Read the records off Resend's own screen — do NOT use a remembered set.**
Resend changed theirs. An account added 2026-08-31 asks for **two CNAMEs** on
their own MTA, not the MX + SPF TXT that older accounts used:

| Resend shows | Namesilo type | Hostname field | Value field |
| --- | --- | --- | --- |
| TXT `resend._domainkey.<domain>` | TXT | `resend._domainkey` | the whole `p=MIGf…` string |
| CNAME `rsend.<domain>` | CNAME | `rsend` | `rsend.forge.rmta.net` |
| CNAME `send.<domain>` | CNAME | `send` | `send.forge.rmta.net` |
| TXT `_dmarc.<domain>` (optional) | TXT | `_dmarc` | `v=DMARC1; p=none;` |

⚠️ **If an MX or TXT was already added on `send`, DELETE it before adding the
CNAME.** DNS forbids a CNAME coexisting with any other record type at the same
name, so leaving them there breaks the zone at that name rather than merely
being redundant. This happened for real on 2026-08-31, from following the table
above in its previous form.

**The older set, kept only so an existing verified domain isn't mistaken for
misconfigured:** MX `send` → `feedback-smtp.<region>.amazonses.com` distance 10,
plus TXT `send` → `v=spf1 include:amazonses.com ~all`.

Notes that save a round trip:
- **Distance** is Namesilo's word for MX priority.
- TTL defaults to 7207. Drop it to 3600 while setting up so mistakes are quick to
  correct, then leave it.
- Don't wrap TXT values in quotes. Namesilo adds them, and the long DKIM key does
  not need splitting by hand.
- Resend's SPF sits on the **`send`** subdomain, so it does **not** collide with
  an existing apex SPF record if the domain already has Google Workspace or
  similar. Only one SPF record may exist per hostname, but these are different
  hostnames.

### d. Verify and wire it up

1. Back in Resend, press **Verify**. Namesilo usually propagates in minutes;
   give it up to an hour before assuming something is wrong.
2. **API Keys → Create** → copy it → `RESEND_API_KEY`
3. Set the rest in Vercel → Settings → Environment Variables:
   - `RESEND_FROM_EMAIL` — e.g. `orders@7ohyea.ca`. **Must be on the verified
     domain.** This mailbox does not need to exist; it's a sending identity.
   - `RESEND_REPLY_TO` — a real inbox someone reads (`7ohyea@gmail.com`).
     Replies have no DKIM constraint, so the owner's existing address is fine
     here even though it can't be used as the `from`.
   - `NEXT_PUBLIC_SITE_URL` — `https://7ohyea.ca`, so links in emails point at
     the real site rather than the vercel.app fallback.
4. **Redeploy.** Environment variables don't reach an already-built deployment.

**Checking it worked:** place a test order and watch for the confirmation. If it
doesn't arrive, look at `error_log` in Supabase — a rejected send lands under
`email.rejected` with Resend's own status and message, which usually names the
problem (unverified domain, bad from address). Those rows are written with
`alert: false`, because emailing someone to tell them email is broken can't work.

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
