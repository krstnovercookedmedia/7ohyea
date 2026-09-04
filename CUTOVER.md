# Cutover runbook — taking 7ohyea.ca live on this store

One ordered document for launch day. `LAUNCH.md` covers migrating the old Wix
customers (a separate job, mostly *after* this one); `MIGRATE.md` covers moving
onto Kyle's accounts (done); `DEPLOY.md` covers branch and deploy mechanics.

**The shape of the day:** the storefront code is ready and verified. What is left
is configuration in four dashboards — Namecheap, Vercel, Resend, Supabase — and
the DNS move itself. Every remaining risk is in that list, not in the repo.

🔑 **The one ordering rule that matters: prove email BEFORE moving DNS.** Email
lives on `7ohyea.com`, whose DNS you control today; the storefront lives on
`7ohyea.ca`, whose DNS is the cutover. They are independent zones, so email can
be fixed and proven first without touching the launch. Doing it the other way
round means discovering email is broken from a customer who didn't get their
order confirmation.

⚠️ **There is no deadline forcing any particular day.** The Wix Premium plan runs
to **18 September** and the domain renewal is billed independently of it
(confirmed 2026-09-02), so slipping a day or three costs nothing. Every gate
below is a real stop, not a formality.

---

## 0 · What has been verified, and what cannot be

Run before the last commit of the day; all of it is in-repo and takes minutes.

| Check | Command | Last result |
|---|---|---|
| Unit + integration | `npm test` | ✅ 1277 pass, 72 files |
| Types | `npx tsc --noEmit` | ✅ clean |
| Lint | `npx eslint src` | ✅ 0 errors (43 warnings, all `react-hooks/set-state-in-effect`, deliberate) |
| Production build | `npm run build` | ✅ 76 pages |
| **Real browser checkout** | `npm run build && PW_CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome npm run test:e2e` | ✅ 18 pass — desktop + phone, age gate → cart → payment step |

Also swept in a real browser at 1280 and 390 (19 routes × 2 viewports):
every page HTTP 200 with its key content rendered, no page errors, no
horizontal page scroll, every legacy redirect landing correctly,
`/sitemap.xml` serving **47 URLs**, `robots.txt` serving, and an unknown path
returning a true **404** rather than a 200 carrying a 404 page.

Security posture confirmed from outside: **every** `/api/admin/*` route returns
**401** anonymously, **every** `/api/cron/*` route returns **401** anonymously
(the fail-closed change holds), every public POST answers **400** on a bad body
rather than 500, and `/api/shipping-rates` answers `{"rates":[]}` rather than
400 — which is deliberate, since it fires on address keystrokes and a 400 there
would read as a broken checkout.

### 🔴 What the sandbox CANNOT verify — these are the live gates below

Not pessimism; there are no Supabase credentials here and no egress to the live
site, so the following are *unknown* rather than *working*:

1. **Any email actually arriving.** Gate 1.
2. **Blog articles' server-rendered HTML.** With no database, `/blog` correctly
   shows "couldn't load" and `/blog/<slug>` correctly **404s** — `getPost`
   returns null on a database failure rather than inventing an article from a
   hardcoded copy, which is what once left deleted posts on the site. Correct
   behaviour, and it means the 39 imported articles' body HTML has **never been
   seen rendered**. Gate 6.
3. **Anything reading the live database** — real stock, real orders, the loyalty
   config, the admin panel's own data.
4. **A real payment**, a real label purchase, a real customer journey end to end.

### Known and accepted, not launch blockers

- `/api/reviews?product_id=…` answers **500** when the database is unreachable,
  where `?summary=true` degrades to an empty summary. The product page tolerates
  it — it renders "Be the first to review" — so the failure is safe, but during
  an outage that line is false for a product with 22 reviews. Pre-existing;
  worth aligning with the summary path *after* launch, not on launch eve.
- A decorative `.breathe-glow` on the home page overhangs the 390px viewport by
  11px. `html { overflow-x: clip }` clips it, so there is no scrollbar and
  nothing visible. Cosmetic.
- 43 eslint warnings, all one deliberately-`warn` rule. See CLAUDE.md.

---

## 1 · GATE — email works (do this first, and before DNS)

Sending domain is **`7ohyea.com`** (owner's decision 2026-09-03). It is
registered at **Namecheap**, so you can move its nameservers yourself right now;
`7ohyea.ca` cannot host the records because Wix serves that zone and cannot
create the `send.` subdomain MX Resend needs.

🔴 **Moving `.com`'s nameservers kills the Wix-managed `.com` → `.ca` redirect.
Point `.com` at Vercel in the same sitting** or the domain resolves to nothing —
no redirect, no site, and the `.com`'s indexed pages and anyone typing it are
lost. The two jobs do not conflict: Vercel's records sit on the apex and `www`,
Resend's on `send.` and `resend._domainkey`.

1. **Namecheap → Domain List → `7ohyea.com` → Nameservers → Namecheap BasicDNS.**
2. **Vercel → Settings → Domains.** Add `7ohyea.com`, `www.7ohyea.com`, and
   **`www.7ohyea.ca`** — that last one set to **Redirect** to the apex (see §4).
   Vercel prints the DNS records to create.
3. **Namecheap → Advanced DNS** → add the Vercel records.
4. **Resend → Domains → Add `7ohyea.com`** → add its records at Namecheap
   alongside. Copy them exactly; they are generated per account.
5. Wait for Resend to report **Verified**.
6. **Vercel → Environment Variables → `RESEND_FROM_EMAIL` =
   `7OHYEA <orders@7ohyea.com>`** → **redeploy.** Env vars do not reach an
   existing deployment.
7. **Also set `BUSINESS_ADDRESS`** — see §2, decide it now while you are here.

**✅ Gate: submit the contact form on the live site and confirm the email
arrives, in the inbox and not in spam.** If it does not, stop. Do not move DNS.

⚠️ **Nothing receives mail at `@7ohyea.com`** — Resend needs an MX only on
`send.`, so a message sent *to* `orders@7ohyea.com` bounces. `replyTo` carries
`SITE.contactEmail`, so replies are fine. Namecheap's free forwarding closes the
typed-by-hand case; after launch.

---

## 2 · Decide before any campaign — `BUSINESS_ADDRESS`

CASL requires a physical mailing address in every commercial email. The footer
builds one from the `SHIP_FROM_*` vars, which means **Nanaimo appears in every
email** — and Nanaimo was deliberately removed from the public site. Set
`BUSINESS_ADDRESS` in Vercel to a PO box or registered office; it is one
free-text line and it overrides.

**Decide before the announcement, not after:** a campaign reaches every past
customer at once and cannot be recalled.

---

## 3 · Hand to Kyle now (does not block the cutover)

- **`supabase/migrations/2026_08_campaign_recipients.sql`** — until it is
  applied, starting a campaign returns a 500 naming the migration instead of
  sending. Your Supabase connector cannot reach that project, so he has to paste
  it. **It gates only the announcement email**, so if it is not done by cutover,
  go live anyway and mail the customers a day later.

---

## 4 · GATE — `www.7ohyea.ca` must exist in Vercel

🔴 **Every ranking URL is on `www`.** All 132 rows of the Search Console exports,
the homepage alone carrying 4,857 clicks, because that is the host the old Wix
site served. Two ways this breaks:

- **Not configured at all** → every ranking URL fails to resolve, and no
  redirect in the app can help. **This is the expensive one.**
- **Added as an ordinary production domain** → the whole store serves on two
  hosts at once, which is the second-indexed-copy problem the `.com` rules exist
  to close.

Add it as a **Redirect to `7ohyea.ca`**. `HOST_REDIRECTS` also folds it in code,
so the canonical host does not depend on this dashboard setting alone — but the
host still has to *exist*.

⚠️ Do **not** invert it to apex → `www`: `SITE_URL`, the sitemap and every
canonical tag commit to the apex, so inverting points every canonical at a host
that redirects away, and combined with the code rule it is a redirect loop.

---

## 5 · The cutover

Only once §1 and §4 are green.

1. **Confirm the live deployment is current** — Vercel → Deployments, newest
   commit on `clean-main`, status Ready. The redirect map only works if it is
   deployed *before* DNS moves; the moment DNS points here, Wix's own redirect
   manager is irrelevant because Wix no longer answers for the domain.
2. **Move the `7ohyea.ca` nameservers off Wix** (in Wix → Domains → Advanced, or
   at the registrar). **This is the launch.** Wix stops serving as it propagates.
3. Watch propagation. Minutes to a couple of hours.

⚠️ **`7ohyea.ca`'s registrar of record is Tucows/OpenSRS** (Wix resells them),
so the management panel is Wix but a transfer's losing registrar is Tucows. Both
"it's at Wix" and "it's at Tucows" are true statements about different layers.

---

## 6 · GATE — verify the live site, in this order

Each of these is a thing the sandbox could not check. Do them on the real
domain.

1. **`https://7ohyea.ca/robots.txt` says `Allow: /`.** It is keyed on the request
   host against a hardcoded `https://7ohyea.ca` with `www` normalised off both
   sides, so it flips on its own — but confirm. It serves `Disallow: /` on
   `*.vercel.app` by design.
2. **`https://www.7ohyea.ca/` redirects to the apex.**
3. **`https://7ohyea.com/product/lime-30`** lands on the `.ca` **product page**,
   not the homepage. Path-preserving is the improvement over the Wix forward,
   which dumped everything on `/` and read to Google as a soft 404.
4. **Two or three legacy URLs from the exports**, e.g.
   `/product-page/buy-7oh-canada-50mg-tablet-orange` → `/product/orange-50`, and
   `/contact-7ohyea` → `/contact` (1,176 impressions, position 2.26).
5. 🔴 **View Source on one blog article** and confirm the article body is in the
   HTML — not just the title. Never verified from anywhere. Those 39 imported
   posts exist entirely for search traffic.
6. **Place one real order** and take it through to a payment screen. Then, from
   `/admin`, **buy its label**. All three carriers have had a real label bought
   (Canada Post 08-27, Purolator 08-31, UPS 09-03) but not since the last deploy.
7. **`/admin/dev` → Shipping → Run check and Check ClickShip.** Both should
   report rates and **neither should warn about `SHIP_FROM_COUNTRY`** now it is
   `CA`. If that warning is back, the variable was edited or a fresh environment
   was made without it.
8. **`/admin/dev` → Errors.** Anything new since the cutover is a real fault —
   these paths all fail open and were invisible before that log existed.

---

## 7 · If it goes wrong

- **The site is broken but DNS has moved.** Roll the deployment back in Vercel
  (Deployments → an earlier Ready build → Promote). Faster than reverting DNS
  and does not wait on propagation.
- **DNS has moved and the site is unreachable.** Point the `7ohyea.ca`
  nameservers back at Wix (`ns12.wixdns.net` / `ns13.wixdns.net`). The old site
  returns once it propagates. Email is unaffected — it is on `.com`.
- **ClickShip refuses a booking.** Ship Canada Post via Shippo, which is a
  separate provider and was unaffected by the last outage, or buy the label in
  Freightcom's own portal and use "Enter tracking by hand" in the Ship modal.
  The reason is always in `/admin/dev` → Errors under
  `shipping.clickship.buy` → `detail`; the thrown message never names the field.
- **Email stops.** `error_log`, scope `email.rejected`. It fails silently by
  design so a Resend outage cannot 500 a checkout, which is exactly why nobody
  notices — so check it rather than waiting to be told.

---

## 8 · First week

- **`/admin/dev` → Errors, daily.** The fail-open paths — email, loyalty, the
  loyalty config read — are only observable here.
- **Search Console → Coverage, daily for a week.** A 404 appearing there is a
  URL the redirect map missed. Add an exact rule.
- **Add a Domain property (`7ohyea.ca`), not URL-prefix.** The exports came from
  the `www` prefix property and the sitemap lists apex URLs, which that property
  treats as outside itself. A Domain property covers both hosts, so the data
  does not split at the moment it matters most.
- Submit `https://7ohyea.ca/sitemap.xml`; request indexing on `/`, `/shop`,
  `/contact`.
- **Expect a ranking dip.** Rankings move to the new URLs over weeks. Keeping the
  same domain is the single biggest thing in your favour; the redirect map is
  what makes this a dip rather than a reset. **308 and not 301** is Next's
  normal output and Google treats them identically for ranking transfer — not a
  fault to chase.

### Then, in order, once the dust settles

1. **Supabase custom SMTP** (Authentication → SMTP Settings → Resend; host
   `smtp.resend.com`, port 465, username the literal word `resend`, password a
   Resend API key, sender `orders@7ohyea.com`) **plus** the redirect allowlist
   under URL Configuration. This is what fixes **customer password reset**, which
   Supabase sends and our Resend setup therefore does not cover — and it gates
   pre-creating customer accounts (`LAUNCH.md` §1 Path B).
2. **The customer migration** — `scripts/import-wix-customers.mjs`, then the
   announcement in `LAUNCH.md` §4.
3. Clear the test data: `scripts/clear-test-data.sql`. ⚠️ **Cancel any test
   order's label first** — deleting the order deletes the `label_txn` a postage
   refund needs.
4. The loose ends in CLAUDE.md → Open items: the unanswered 19 August customer
   chat, `SHIP_FROM_PHONE` being a personal mobile that prints on every label,
   and the blog rich-text editor.
