# Moving 7OHYEA onto Kyle's accounts

> # 🔴 SUPERSEDED IN PART — read this box first (2026-08-14)
>
> **The Supabase project and the Vercel project were transferred to Kyle's
> org/team in place, not rebuilt.** That was the right call — it keeps the
> Supabase project ref, so the keys, the `products.img` storage URLs and all the
> data came along untouched — but it means **most of the middle of this document
> no longer applies**, and two steps would now do damage:
>
> | Step | Status after the in-place transfer |
> |---|---|
> | 0 · DNS off Wix | 🔴 **STILL THE BLOCKER.** Untouched by the transfer. Email waits on this and nothing else. |
> | 1 · GitHub access | Moot — the repo stays on `krstnsclsn/7ohyea` and the Vercel↔GitHub connection moved with the project. |
> | 2 · Inventory the old database | Moot — there is no "old" database; it's the same one. |
> | 3 · Apply schema + migrations | ⛔ **DO NOT RUN.** Aimed at an empty project. This is now the live database with all 32 migrations already applied. |
> | 4 · Copy the content tables | ⛔ **DO NOT RUN.** Would duplicate rows into the tables it was meant to fill. |
> | 5 · Storage bucket / re-upload images | Moot — the bucket transferred with the project. (This step had *become* real when a fresh project was the plan; the in-place transfer makes it a no-op again.) |
> | 6 · Vercel project + env vars | Reduced to **verification**: confirm the env vars are present on the new team and the domain is still attached, then redeploy once. |
> | 7 · Verify before switching | Still worth doing, in its reduced form. |
> | 8 · Resend domain **+ Supabase custom SMTP** | 🔴 **STILL LIVE, and now unblocked by ownership.** Still blocked by step 0. |
> | 9 · Rotate and clean up | **Not applicable.** Rotation is for an arm's-length sale (`HANDOFF.md` §4b step 6); both parties here are meant to hold access. See §4a step 8. |
> | Shippo (inside step 6) | 🔴 **STILL LIVE, but not a transfer** — the Shippo account was always Kyle's (confirmed 2026-08-14). The work left is Canada Post's key/endpoint mismatch and connecting Purolator, both **inside his Shippo dashboard**, not here. |
>
> In short: **steps 0, 8 and Shippo are the remaining work.** Everything else is
> either done or was made unnecessary. The per-step detail below is kept because
> it documents *why* each decision was made, and because it is the correct
> procedure if a fresh project is ever needed after all (`HANDOFF.md` §4b).

Kyle has created Supabase, Vercel and Resend accounts. This is the runbook for
moving the site onto them.

**Do this before launch, not after.** `orders` and `loyalty_points` are empty
right now (the eight test orders were deleted 2026-08-04). That makes this a
copy-four-tables job. After the first real order it becomes a live migration
with a loyalty ledger whose balance *is* the sum of an append-only table, and
Supabase Auth users whose password hashes don't export cleanly. Same work, far
worse odds. **This window closes the day you go live.**

Related docs: `HANDOFF.md` (full ownership transfer, incl. after a sale) ·
`SETUP.md` (first-time service setup) · `DEPLOY.md` (branch/deploy mechanics).

---

## Who does what

| Step | Who |
|---|---|
| 0 · Start the nameserver move | **You** (you have Wix + Namesilo access) |
| 1 · GitHub access | You |
| 2 · Inventory the old database | You |
| 3 · Apply schema + migrations | Either (Kyle's dashboard) |
| 4 · Copy the content tables | You |
| 5 · Storage bucket | You |
| 6 · Vercel project + env vars | Either |
| 7 · Verify before switching | You |
| 8 · Resend domain | You, after step 0 completes |
| 9 · Rotate + clean up | You |

---

## Step 0 — Move DNS off Wix FIRST

This is the long-lead item and everything about email waits on it. Start it
before anything else in this document, then do steps 1–7 while it propagates.

`7ohyea.ca` currently serves Kyle's old **Wix** site and its nameservers point
at Wix. Resend cannot verify the domain because **Wix cannot create an `MX`
record on a subdomain**, and Resend needs one at `send.7ohyea.ca`.

⚠️ **Kyle having a Resend account does not fix this.** His account will fail
domain verification for exactly the same reason yours did. Whose account it is
was never the problem.

🔴 **`7ohyea.ca` IS NOT AT NAMESILO.** Corrected 2026-08-31 from CIRA's WHOIS:
the registrar of record is **Tucows** (Wix resells OpenSRS/Tucows), and the
management panel is **Wix**. Namesilo holds `emberpeaks.ca` and the `7ohyeah.*`
pair — different domains. Looking for `7ohyea.ca` in Namesilo on cutover day
will waste the first twenty minutes of it.

**The fix:** change `7ohyea.ca`'s nameservers **in Wix** (Domains → the domain →
Advanced → nameservers) to a DNS host that can create TXT and CNAME records on
subdomains — Vercel's own DNS is the simplest, since the site is going there
anyway. Wix cannot host Resend's records, which is the entire blocker.

⚠️ On a Wix-managed domain that nameserver change **is the cutover**: Wix stops
answering for the domain the moment it propagates. So it is a launch-day action,
not a preparatory one. See `RUNBOOK` in `LAUNCH.md` §0 for the ordered sequence.

⚠️ Adding records at a registrar that isn't the DNS host does nothing at all.
This is the single most common way this step appears to work and doesn't.

### The Wix site does NOT have to go down

Moving DNS control does not unpublish the Wix site or delete it — the site stays
hosted on Wix. All that changes is *who answers* "where is `7ohyea.ca`?". It only
goes dark if Namesilo has no records pointing at Wix when the nameservers flip.

Two routes, and **A is almost always right**:

- **A — move DNS now, keep the Wix site up.** Recreate the records that keep Wix
  serving (its "connect via pointing" setup publishes an A record and a `www`
  CNAME), add Resend's records alongside. Email gets unblocked without touching
  the launch date; repoint the A record at Vercel when you're ready. This keeps
  "make email work" and "launch the new site" as two separate decisions.
- **B — one cutover.** Point straight at Vercel. The Wix site goes dark
  immediately, so this only works if that *is* the launch — which it isn't while
  email is still the thing being fixed.

### Check three things before moving anything

1. **Is the domain actually registered at Namesilo**, or registered elsewhere
   with DNS merely delegated to Wix? The nameserver change happens at the
   registrar. Namesilo → Domain Manager → is the domain listed?
2. **Is there existing email on `@7ohyea.ca`?** If so its apex `MX` records must
   be copied across or that mail stops — worse than the site blinking, and
   harder to notice. Resend's MX lives at `send`, so the two don't collide, but
   only if the existing one is carried over.
3. **Should the old Wix site stay up?** If it's a brochure site with no traffic,
   letting it go dark removes all of the choreography below.

### Order within the step

Steps 1–2 **before** step 3 is the whole ballgame.

1. In **Wix**: get the "connect via pointing" records (A record + `www` CNAME).
2. In **Namesilo** DNS: add those, plus any existing apex `MX` from check 2.
3. In **Namesilo**: change the nameservers to Namesilo's own (`ns1.dnsowl.com` …).
4. Wait, then confirm `7ohyea.ca` still loads the Wix site.
5. Only then add Resend's records and press Verify.

⚠️ **Don't flip Wix's connection method until Namesilo is confirmed working.**
If Wix releases the zone while the nameservers still point at Wix, the domain
stops resolving. Follow Wix's own instructions for the pointing method.

DNS propagation is up to 48 hours. Don't wait on it — carry on with step 1.

> `SETUP.md` → Step 2c has the exact Resend record table and the Namesilo
> hostname trap that silently breaks verification (the Hostname field takes the
> subdomain **only** — typing the full name creates
> `resend._domainkey.7ohyea.ca.7ohyea.ca`). Read it before adding records.
> Don't re-derive it.

---

## Step 1 — GitHub access (prerequisite for Vercel)

Kyle's Vercel account cannot deploy this repo without access to it. So this is
no longer optional — it blocks step 6.

**Recommended:** add Kyle as a collaborator on `krstnsclsn/7ohyea` now, and
transfer the repo later when the sale completes.

- GitHub → repo → Settings → Collaborators → Add people

Do **not** transfer the repo yet. Transferring changes the URL, which breaks the
Vercel connection on *your* project — and you still need that working as the
fallback until Kyle's deployment is verified.

---

## Step 2 — Inventory the old database

Before copying anything, find out what actually has rows in it. Run this in the
**old** project's SQL editor (Supabase → SQL Editor):

```sql
select table_name,
       (xpath('/row/cnt/text()', xml_count))[1]::text::int as rows
from (
  select table_name,
         query_to_xml(format('select count(*) as cnt from %I.%I',
                             table_schema, table_name), false, true, '') as xml_count
  from information_schema.tables
  where table_schema = 'public' and table_type = 'BASE TABLE'
) t
order by rows desc, table_name;
```

There are 21 tables. Expect only a handful to be non-empty.

**Copy these if they have rows** (step 4):

| Table | Why |
|---|---|
| `products` | The catalogue. Admin-edited, so the DB is the source of truth — not the bundled `PRODUCTS` fallback. |
| `site_content` | Loyalty config *and* page copy, all admin-edited. Losing this resets loyalty rates to defaults. |
| `blog_posts` | Admin-authored posts. |
| `reviews` | Real reviews feed `aggregateRating` in the SEO markup. |
| `subscribers` | Real email signups. Check before assuming it's empty. |
| `email_templates` | Only if the admin has customised any. |
| `admin_users` | Only if there are staff logins besides the owner. Password hashes are our own scrypt format and copy fine. |

**Do NOT copy these** — they should start clean on a fresh project:

`error_log` · `rate_limits` · `used_admin_tokens` · `abandoned_carts` ·
`chat_conversations` · `chat_messages` · `loyalty_notices` ·
`coupon_redemptions` · `inquiries` (unless you want the message history) ·
`discount_codes` — **but see below**

⚠️ **`discount_codes` needs a decision, not a skip.** There are two rows:
`TEST PROMOTION` (inactive, ignore) and **`COMEBACK5`** — a live promo, $5 off
orders over $25, unlimited uses, no expiry, one per account. That one must be
carried across or recreated in Kyle's admin, or a customer who has the code
finds it stops working after cutover.

Note `COMEBACK5` has `login_required = false` with `per_account_limit = 1`, so
the one-per-person limit is enforced purely by `normalizeEmail` in
`src/lib/coupons.ts`. That's the function under test in `coupons.test.ts` — it
is load-bearing on a live code, not theoretical.

⚠️ **`orders` and `loyalty_points` must be 0.** They were emptied on
2026-08-04, and **four more test orders had accumulated by 2026-08-12** — so
check, don't assume. If they aren't zero, work out whether they're test or real
before copying anything. Test orders left in place become phantom revenue in
Reports and skew average order value from the first real sale.

---

## Step 3 — Apply the schema to Kyle's project

In **Kyle's** Supabase project, SQL Editor. Order matters.

**Fastest route:** paste **`supabase/bundle.sql`** — schema plus all 32
migrations in order, in one go. It's generated by
`scripts/build-sql-bundle.sh`; rerun that after adding a migration or the
bundle silently ships a schema missing it. Either way, step 3b below is
still required.

Or one file at a time:

1. Run `supabase/schema.sql` in full.
2. Then run all 32 files in `supabase/migrations/` **in filename order**:

```
 1. 2026_07_abandoned_carts.sql
 2. 2026_07_admin_auth_hardening.sql
 3. 2026_07_admin_users.sql
 4. 2026_07_chat_assign.sql
 5. 2026_07_chat_enhancements.sql
 6. 2026_07_checkout_integrity.sql
 7. 2026_07_coupon_security.sql
 8. 2026_07_email_management.sql
 9. 2026_07_live_chat.sql
10. 2026_07_lock_down_rpcs.sql
11. 2026_07_loyalty_points.sql
12. 2026_07_loyalty_points_v2.sql
13. 2026_07_loyalty_points_v3.sql
14. 2026_07_loyalty_referral_clawback.sql
15. 2026_07_missing_tables.sql
16. 2026_07_order_attribution.sql
17. 2026_07_orders_drop_stripe_payment_method.sql
18. 2026_07_orders_payment_method_crypto_fix.sql
19. 2026_07_orders_select_own_policy.sql
20. 2026_07_orders_tax.sql
21. 2026_07_product_cost.sql
22. 2026_07_review_features.sql
23. 2026_07_reviews_fullspectrum_mint.sql
24. 2026_07_security_harden_rpc_execute.sql
25. 2026_08_admin_rate_limit.sql
26. 2026_08_blog_post_image.sql
27. 2026_08_error_log.sql
28. 2026_08_lock_down_rpcs_v2.sql
29. 2026_08_order_cancel.sql
30. 2026_08_order_shipping_method.sql
31. 2026_08_rls_initplan_perf.sql
32. 2026_08_stock_reservation.sql
```

Filename order is safe even though `lock_down_rpcs_v2` (28th) runs before
`stock_reservation` (32nd) creates two more functions — `stock_reservation`
carries its own `revoke ... from public, anon, authenticated`, and v2 also flips
the schema's default privileges so functions created afterwards aren't born
public. But v2's built-in assertion runs too early to cover them, which is why
step 3b exists.

### 3b — Verify the RPCs are locked down (do not skip)

Every `security definer` function must be service-role only. On Supabase,
`revoke ... from public` alone does **not** achieve that — the named roles keep
their explicit grants. This has silently broken twice.

Run in Kyle's project. **It must return zero rows:**

```sql
select p.proname
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prosecdef
  and has_function_privilege('anon', p.oid, 'execute');
```

If it returns anything, the anon key that ships in every browser bundle can call
those functions directly. `clear_rate_limit` would make admin-login brute-force
protection a no-op; `release_stock` would let anyone invent inventory.

### 3c — Ignore two advisor warnings

- **13 × `rls_enabled_no_policy` (INFO)** — this is the *desired* state for
  server-only tables. RLS on with no policy denies anon outright, and
  `service_role` bypasses RLS. Don't "fix" these by adding policies.
- **Leaked-password protection (WARN)** — Supabase's built-in setting is
  Pro-plan only. The equivalent check lives in `src/lib/password.ts`
  (HaveIBeenPwned k-anonymity) and runs at all three places a password is set.
  This warning can never be cleared on the free tier.

---

## Step 4 — Copy the content tables

For each non-empty table from step 2, run this on the **old** project. It emits
a single `insert` statement — copy the result and run it on **Kyle's** project.

```sql
-- Substitute the table name in all three places.
select format(
  'insert into public.%I select * from jsonb_populate_recordset(null::public.%I, %L::jsonb);',
  'products', 'products', jsonb_agg(to_jsonb(t))
) from public.products t;
```

This is column-order independent and picks up columns added by migrations
(`products.stock`, `products.cost`), which a CSV export/import gets wrong.

**Run them in this order** so foreign keys resolve:

1. `products`
2. `site_content`
3. `blog_posts`
4. `reviews`
5. anything else from step 2

Skip any table with 0 rows — `jsonb_agg` returns null on an empty table and the
generated statement won't be valid.

**Then spot-check** on Kyle's project:

```sql
select count(*) from products;                       -- expect 17
select count(*) from products where active;          -- expect 11 (6 are
                                                     -- deliberately inactive)
select count(*) from products where stock is not null; -- expect 0 (untracked)
select key, value from site_content
 where key like 'loyalty%' order by key;             -- expect loyalty_enabled = 1,
                                                     -- earn 0.1, redeem 0.5, max 50
```

If the loyalty rows are missing, loyalty silently falls back to defaults —
which is a different earn rate than the store is currently advertising.

---

## Step 5 — Storage bucket

Uploaded product images live in a Supabase Storage bucket (`product-images`),
and `products.img` may hold an absolute URL pointing at the **old** project.
Those URLs break on the new project.

Check first:

```sql
select id, img from products where img like 'http%';
```

🔴 **This step is real work now.** It was a no-op earlier on 2026-08-12 — zero
products had an `http` image. Later the same day the owner re-shot the tablet
range and uploaded through `/admin`, so at least ten products now point at the
**old project's** bucket. Those objects do not travel with a `git push`.

- **No rows** → nothing to do; every product references `/products/*.webp`,
  committed in `public/` and shipped with the deploy.
- **Some rows** → for each one, download the file from the old bucket
  (Supabase → Storage → `product-images`) and re-upload via `/admin` → Products
  → Edit → Product image on **Kyle's** site, letting it rewrite `img`.
  Don't hand-edit the URLs: the storage key is a sha256 of the final bytes, so a
  hand-written path will 404 and the CDN will cache that.

⚠️ **Do this before pointing DNS at the new site, not after.** A product with an
`img` URL naming the old project keeps working right up until that project is
paused or deleted, so the breakage arrives later and looks unrelated.

The bucket is created lazily by the upload route, not by a migration, so there's
nothing to pre-create.

---

## Step 6 — Kyle's Vercel project

Only once steps 3 and 4 are done. Pointing Vercel at an empty database serves an
empty catalogue.

1. Kyle's Vercel → Add New → Project → import `krstnsclsn/7ohyea`
   (needs step 1 complete).
2. Production branch: **`clean-main`**.
3. Set the environment variables below for **Production and Preview**.
4. Deploy.

### Required

| Variable | Where to get it |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Kyle's Supabase → Settings → API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | same |
| `SUPABASE_SERVICE_ROLE_KEY` | same (secret) |
| `ADMIN_PASSWORD` | choose a new strong secret — see note below |
| `ADMIN_EMAIL` | where order/contact notifications go, plus a returned-parcel alert |
| `ERROR_ALERT_EMAIL` | optional — routes the *error* alerts off `ADMIN_EMAIL`; `off` sends none |
| `CRON_SECRET` | choose a new strong secret — see note below |
| `NEXT_PUBLIC_SITE_URL` | `https://7ohyea.ca` |
| `PAYMENT_LINK` | Kyle's own Square hosted payment link |

### Required once email works (after step 8)

| Variable | Notes |
|---|---|
| `RESEND_API_KEY` | Kyle's Resend → API keys |
| `RESEND_FROM_EMAIL` | must be on the verified domain |
| `RESEND_REPLY_TO` | optional; where customer replies land |

### Optional — shipping

| Variable | Notes |
|---|---|
| `SHIPPO_API_KEY` | live token. Without it, flat $12. |
| `SHIP_CARRIERS` | `Canada Post,Purolator` — the two the client ships with. Each still needs its own carrier account connected in Shippo; an allowlist entry alone quotes nothing. |
| `SHIP_FROM_STREET` / `_CITY` / `_PROVINCE` / `_POSTAL` / `_COUNTRY` | **all five required** or Shippo returns no rates |
| `SHIP_FROM_NAME` / `_PHONE` / `_EMAIL` | recommended |
| `STORE_CURRENCY` | defaults to `CAD`. Rates not in this currency are dropped. |
| `SHIP_PARCEL_BASE_KG` / `_PER_ITEM_KG` / `_MAX_KG` / `_L` / `_W` / `_H` | parcel estimate; defaults are fine |

### ✅ Shippo is already Kyle's account — nothing to transfer (confirmed 2026-08-14)

Neither this doc nor `HANDOFF.md` used to name whose account `SHIPPO_API_KEY`
comes from, so it read as a fourth account still to be moved. It isn't: the
Shippo account was Kyle's from the start, and the Supabase/Vercel transfer never
touched it. Recorded here because the ownership is what determines **who can fix
the shipping blocker**, and it isn't visible from anything in the repo.

The two reasons it has to be Kyle's, both already satisfied:

- **Shippo charges per label**, against a stored payment method. On anyone else's
  account the developer would be paying for the client's postage, with nothing in
  the setup surfacing it.
- **The Canada Post connection lives inside the Shippo account**, not in an env
  var. Production Canada Post credentials require a Canada Post commercial
  account, which is Kyle's to hold. Carrier accounts are also **per-mode** — one
  connected in test mode does not carry over to live.

🔴 **Consequence: the remaining shipping work is inside Kyle's Shippo dashboard,
not in this repo and not in Vercel.** Canada Post is failing with a
production-vs-test key/endpoint mismatch and Purolator has no carrier account
connected — both are dashboard settings on his account. Whoever is debugging
live rates needs login access to it, or the round trip goes through Kyle every
time. There is no code change that can resolve either.

Until a live token is in place, shipping is flat $12 on every order. That is now
explicit rather than accidental: test-mode rates are discarded and buying a
label throws, because Shippo's test mode returns plausible tracking numbers for
postage that was never bought. So it's safe to leave until the transfer — it
just costs margin on heavy orders in the meantime.

⚠️ **`CRON_SECRET` is not optional.** All five cron routes fail **closed**. With
it unset they return 401 and simply stop — abandoned-cart emails, loyalty
expiry, loyalty win-back, subscriber digest, log pruning. Nothing errors
visibly; the jobs just never run. It reports to `error_log`, which is the only
place you'd ever notice.

⚠️ **`ADMIN_PASSWORD` doubles as the admin token signing key.** Changing it
invalidates every existing admin session, which is what you want here. It must
be *set* — if it's missing, token signing refuses to run rather than signing
with an empty key.

> `HANDOFF.md` §3 is out of date: it omits `SHIP_CARRIERS`, `RESEND_REPLY_TO`,
> `STORE_CURRENCY`, `SHIP_PARCEL_*`, `SHIP_FROM_EMAIL` and `SHIP_FROM_COUNTRY`,
> and lists `PAYMENT_LINK` twice. The table above is from the code.

---

## Step 7 — Verify before switching anything over

On Kyle's deployment URL (`*.vercel.app`), before touching DNS:

- [ ] Home page renders products — not an empty grid
- [ ] A product page loads and shows the right price
- [ ] Add to cart → cart shows shipping and tax once an address is entered
- [ ] `/admin` login works with the new `ADMIN_PASSWORD`
- [ ] `/admin` → Products lists 17 products
- [ ] `/admin` → Page content shows the loyalty values from step 4
- [ ] `/admin` → Overview loads without a blank section
- [ ] Place a test order end to end, confirm it appears in `/admin` → Orders
- [ ] **Then delete that test order** — otherwise it becomes phantom revenue in
      Reports and skews AOV from the first real sale

Only after all of that: point `7ohyea.ca` at Kyle's Vercel project.

### One check that only becomes possible after cutover

- [ ] `https://7ohyea.ca/robots.txt` returns `Allow: /`, **not** `Disallow: /`

`robots.ts` permits crawling only on the canonical host; every other host — the
`*.vercel.app` deploys, any staging copy — returns `Disallow: /`, so a second
public copy of the store can't compete with the real one for ranking. Verified
2026-08-12: nothing was ever indexed at `7ohyea.vercel.app`, so there's no
Search Console removal to do.

The flip side is the expensive one. If `SITE_URL` in `src/lib/seo.ts` doesn't
match the domain actually being served, the **real** site returns `Disallow: /`
and is invisible to search. `www` is normalised, so `www.7ohyea.ca` is fine — a
different domain entirely is not. Nothing else on this checklist would reveal
it, and the symptom is simply no traffic, so read the file rather than assuming.

---

## Step 8 — Resend domain (after step 0 propagates)

Once Namesilo is actually the DNS host:

1. Kyle's Resend → Domains → Add `send.7ohyea.ca`
2. Add the DKIM, SPF and **MX** records at **Namesilo**
3. Wait for verification
4. Set `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in Vercel, then **redeploy** —
   env vars don't reach an existing deployment
5. Place a test order and confirm the confirmation email actually arrives

### ⚠️ Resend alone does not fix password reset

Two separate email pipelines, and only one of them is Resend:

| Email | Path | Fixed by verifying the Resend domain? |
|---|---|---|
| Order confirmation, shipped, contact, admin reset | our code → Resend | **Yes** |
| **Customer password reset / signup confirm** | `supabase.auth.*` → **Supabase's own email** | **No** |

`account/forgot-password` calls `supabase.auth.resetPasswordForEmail`, so the
mail is sent by Supabase, not by us. Supabase's built-in email service is
explicitly development-only and rate-limited to a handful per hour on the free
tier, so on a live store most reset requests simply never arrive.

**Also required, after the Resend domain verifies:**

6. Supabase → **Project Settings → Authentication → SMTP Settings** → enable
   custom SMTP and point it at Resend (`smtp.resend.com`, port 465, user
   `resend`, password = the Resend API key, sender on the verified domain).
7. Supabase → **Authentication → URL Configuration** → make sure the site URL
   and redirect allowlist contain the real domain, or the link in the email
   lands nowhere.
8. Test it end to end: request a reset on a real address and follow the link.

None of this reports to `error_log` — Supabase sends the mail, so our
fail-open reporting never sees it. A customer locked out of their account is
the symptom, which is why it's a checklist item rather than something to
notice later.

Until this is done, email fails **silently** by design: `sendEmail` logs and
returns false when the key is missing, so a Resend outage can't 500 a checkout.
Which also means a customer can order and never hear anything, and nothing
visibly breaks. Don't launch without completing this step.

---

## Step 9 — Rotate and clean up

- [ ] Rotate `ADMIN_PASSWORD` and `CRON_SECRET` (done in step 6 if you chose new
      ones — assume the old ones are still known)
- [ ] Confirm the old Supabase project is no longer referenced anywhere
- [ ] Update `CLAUDE.md`: the Supabase project id, and the Vercel team/project
      under "Integrations a session needs"
- [ ] Keep the old Supabase project **paused, not deleted**, for a couple of
      weeks as a rollback
- [ ] Update `src/config/site.ts` if the e-Transfer address or contact details
      change hands

---

## Traps, in one place

1. **Records at the registrar do nothing if the registrar isn't the DNS host.**
2. **A new Resend account doesn't fix email** — moving DNS off Wix does.
   Wix cannot create an `MX` record on a subdomain, whoever owns the account.
3. **`CRON_SECRET` unset = five jobs silently stop.** No error surfaces.
4. **Don't point Vercel at Kyle's Supabase before the data is copied.**
5. **Don't transfer the GitHub repo yet** — it breaks your fallback deployment.
6. **CSV export/import misses columns added by migrations.** Use the
      `jsonb_populate_recordset` generator in step 4.
7. **Verify the RPC lockdown (3b) returns zero rows.** It has silently failed
      twice, and the anon key is public.
8. **Delete the test order from step 7.** Five test orders once put $192 of
      phantom revenue into Reports.
