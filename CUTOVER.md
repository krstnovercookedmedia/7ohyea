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
2. ✅ **Blog articles' server-rendered HTML — VERIFIED 2026-09-04.** The owner
   ran View Source on a live article at `7ohyea.vercel.app` and found the body
   text in the raw HTML. So the 39 imported posts are genuinely
   server-rendered and Google can read them. **This was the last unknown with
   real value behind it** — those articles exist entirely for search traffic,
   and nothing before this had ever looked at their rendered output.
   Why it could not be checked here: with no database, `/blog` correctly shows
   "couldn't load" and `/blog/<slug>` correctly **404s**, because `getPost`
   returns null on a database failure rather than inventing an article from a
   hardcoded copy — which is what once left deleted posts on the site. Correct
   behaviour, and indistinguishable from the bug, which is why it took a real
   database to settle.
3. **Anything reading the live database** — real stock, real orders, the loyalty
   config, the admin panel's own data.
4. **A real payment**, a real label purchase, a real customer journey end to end.

🔑 **Every one of 2–4 can be checked TODAY on `7ohyea.vercel.app`** — same code,
same database, no domain required. See §0b. Only three things genuinely have to
wait for DNS, and they are all in §6a: `robots.txt` flipping to `Allow: /`, and
the two host redirects.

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

## 0b · 🔑 Dress rehearsal on `7ohyea.vercel.app` — do this FIRST

**The store is already live at `https://7ohyea.vercel.app`.** Same code, same
database, same Vercel project — only the domain differs. So most of what looks
like launch-day work can be done today, calmly, with the old Wix site still
serving customers and nothing at stake.

**This is the single best way to not mess up the launch.** Everything you rehearse
here is something that cannot surprise you on the day.

Two properties make it safe:

- 🔴 **`robots.txt` serves `Disallow: /` on `*.vercel.app`** — deliberately, so a
  second copy of the store can never be indexed while you test. Do **not** "fix"
  that; it flips to `Allow: /` on its own once the request arrives on
  `7ohyea.ca`.
- **Path redirects work here; host redirects do not.** `EXACT_REDIRECTS` and
  `PATTERN_REDIRECTS` match on the path alone, so they fire on any host.
  `HOST_REDIRECTS` carry a `has: host` condition, so `www.7ohyea.ca` and
  `7ohyea.com` can only be tested after DNS.

### Can be fully tested today

1. ✅ **View Source on a blog article — DONE 2026-09-04, body found in the raw
   HTML.** Kept because it is worth re-running if the blog pages are ever
   touched: they were converted from client components to server components
   precisely because a crawler was receiving a skeleton, and the regression
   would be silent. The check needs **no domain at all**, because the database
   is the same one production uses: open `https://7ohyea.vercel.app/blog`, click
   any article, **View Source** (not Inspect — Inspect shows the page after
   JavaScript, which is exactly what this has to see past), and search for a
   sentence from the **middle of the body**, never the title, which is in the
   tab either way.
2. **The legacy redirects**, e.g.
   `https://7ohyea.vercel.app/product-page/buy-7oh-canada-50mg-tablet-orange`
   → should land on `/product/orange-50`. Same for `/contact-7ohyea`,
   `/store-policy`, `/affilate-program`, `/blank`, `/7oh-canada-blog`.
3. **A complete real order** — add to cart, real address, place it, reach the
   payment screen. Then `/admin` → the order → **buy its label**. This exercises
   live stock reservation, the carrier quote, the purchase and the tracking
   write, none of which the sandbox can reach.
   🔴 **This is the same database production uses, so a test order here is a
   REAL order.** It occupies a real row, holds a **real stock reservation**, and
   a label bought against it is **real postage on the account's own money**.
   That is not a reason to skip it — it is a launch gate — but it is a reason to
   clean up afterwards:
   - **Cancel the label first** (`/admin` → the order → cancel), *then* run
     `scripts/clear-test-data.sql`. Deleting the order row destroys the
     `label_txn` a postage refund needs, and a scanned label cannot be refunded
     by anyone.
   - That script releases the stock properly rather than stranding the
     reservation, cleans the coupon rows that reference orders by number, and
     refuses to commit if the review count moves. Read its header before running.
   - ⚠️ **Tell anyone else you hand the URL to.** Someone poking around helpfully
     can leave a dozen phantom orders in Reports and a dozen stock holds behind
     them, and nothing on screen marks them as tests.
4. **Email**, the moment §1 is done. The contact form here sends through the same
   Resend configuration production will use.
5. **`/admin` and `/admin/dev`** — sign in, Run check, Check ClickShip, read the
   error log. Confirms `ADMIN_PASSWORD` and `DEVELOPER_PASSWORD` after the
   rotation.
6. **The storefront on your own phone.** ~99% of traffic is mobile and no
   emulator substitutes for the real thing.

### Cannot be tested until DNS moves — these stay in §6

- `robots.txt` reading `Allow: /` (correctly `Disallow` here).
- `www.7ohyea.ca` → apex, and `7ohyea.com` → `.ca`: host rules, so they need the
  real hosts.
- Search Console.

### 🔴 Asked and answered: do NOT buy a domain to test with

Raised 2026-09-04 (Andrew) and declined. The reasoning, so it is not re-proposed
under time pressure:

- **A test domain is not a sandbox.** Point any domain at this Vercel project and
  it serves the same code against the same database, so it is a second doorway
  into production rather than an isolated copy. Every caveat under check 3 above
  still applies to it.
- **It would rehearse the easy half.** The risky step is moving a domain *off
  Wix*, where Wix stops answering the moment it propagates. A freshly-bought
  domain has no Wix site to break.
- **The real rehearsal is already scheduled: `7ohyea.com` in §1.** Same
  registrar mechanics, same Vercel screens, same propagation wait, and it is
  Wix-served today exactly as `.ca` is — but the worst case is a redirect being
  down for an hour instead of the store. If `.com` goes smoothly, `.ca` will.
- **Nothing needs buying anyway.** `7ohyeah.ca` and `7ohyeah.com` (trailing
  **h**) are already owned, at Namesilo with real DNS control, paid to
  2027-07-18. ⚠️ DNS sandbox only — never send mail from them or point customers
  at them; one letter off the real domain is the shape of a phishing lookalike.

**What would actually give a safe place to poke is a separate database, not a
separate domain** — and that is the staging split, which is **already built and
deliberately switched off** until after the client handoff (`promote.yml` is
dormant; `DEPLOY.md` has the two steps to enable it). Turn it on then, not hours
before a launch.

**✅ Gate: get 1–3 above passing on the preview URL before you touch any DNS.**
If a blog article is a skeleton, or a label will not buy, that is a problem to
solve with the old site still up and no clock running — which is worth far more
than finding it at 9am on cutover day.

---

## 0c · ✅ DONE 2026-09-04 — the old site's inventory, and what it found

**Complete: all six Wix sub-sitemaps plus a Screaming Frog crawl of
`www.7ohyea.ca`. 67 unique URLs. Diffed against the redirect map — zero would
404.**

| Set | Count | Unresolved |
|---|---|---|
| Blog posts `/post/*` | 39 | 0 |
| Products `/product-page/*` | 14 | 0 |
| Static pages | 7 | 0 |
| Store category | 1 | 0 |

🔴 **It found one real gap, and it is exactly the class GSC cannot show.**
`/product-page/buy-7oh-canada-50mg-tablet-fruit-punch` is a live indexable page
for a product still sold (`fruit-punch-50`) that has earned **no impressions**,
so it never appeared in the Performance export the other 35 rules were built
from. It was falling to the `/product-page/:slug` pattern and landing on
`/shop`. Fixed with an exact rule.
🔑 **The lesson, worth keeping: GSC lists URLs that earned traffic; a crawl or
sitemap lists URLs that EXIST.** A migration needs both, and the second can only
be taken while the old site is still serving.

Two pages the exports never showed — `/about-7oh` and `/shipping-returns-7ohyea`
— already resolved correctly, so the map's coverage was better than its source.

**Also learned from the crawl, and only obtainable from it:**
- **Six URLs already 404 on the old site**, including
  `buy-7oh-canada-50mg-tablet-orange` and the 83% / 93% powders. Dead already,
  so not this migration's problem; our rules still cover them, correctly, since
  they were once indexed.
- **The old site 301s apex → `www`.** So `www` is its canonical host and the
  cutover **inverts** that (`www` → apex). Right call and already decided, but it
  is a canonical-host change on top of a platform change, not just a platform
  change.
- **`/category/all-products` 301s to `/category/buy-7oh-canada-products`**
  internally. Both are covered by `/category/:slug` → `/shop`.
- **Wix member-profile URLs (`/profile/…`) exist but are deliberately NOT
  mapped.** They are absent from Wix's own sitemap, carry no traffic, and a
  `/profile/:path*` rule would sit in the codebase waiting to shadow a real
  route if customer profiles are ever added. A 404 on a URL with no traffic and
  no links is the honest answer.

**After launch, crawl `https://7ohyea.ca` and compare against the 67** — anything
on the old list missing from the new one is the fix list.

<details>
<summary>The original instructions, kept for the after-launch crawl</summary>

## 0c-orig · Crawl the OLD site before it goes — and do it before the cutover

Raised by Andrew 2026-09-04, and he is right. An earlier version of this file
said a crawl would mostly duplicate the Search Console exports. **That was
wrong**, and the distinction matters:

| Source | What it contains | What it misses |
|---|---|---|
| **Search Console exports** | URLs that earned impressions in 12 months, with clicks and positions | Any page that exists but earned **nothing** — and anything Google has not recrawled lately |
| **A crawl of the live site** | **Every URL that actually exists**, with status, title, H1 | No traffic data, so no way to prioritise |

The redirect map is built from the first and is **complete against all 132
ranking URLs**. The gap is the second: if the Wix site has, say, 200 URLs, the
~70 that never earned an impression have **no rule and will 404**. They carry no
traffic today, but they can carry backlinks, and they will appear in Coverage as
errors either way.

🔴 **Sequencing: this has to happen BEFORE the nameservers move, for two
reasons.** The old site is only crawlable while Wix is still serving it — once
DNS moves it is gone for good and the inventory can never be taken. And anything
the crawl adds is a **code change to `EXACT_REDIRECTS` that must be deployed
before the cutover**, or the rules do not exist when the traffic arrives.

### Do this

1. **Save the old sitemap.** Open `https://www.7ohyea.ca/sitemap.xml` and save
   the file. Costs nothing, and it is the one artefact that cannot be recovered
   afterwards.
2. **Crawl `https://www.7ohyea.ca`** — **Screaming Frog** free tier does 500
   URLs, which is comfortably more than this site has. Crawl the **`www`** host:
   that is what Wix serves and what every ranking URL uses.
3. **Export** the Internal → HTML list with URL, status code, title and H1.
4. **Send me the export.** I will diff it against the 35 exact rules and the
   pattern rules, and write entries for anything unresolved. Fast — the same
   analysis that produced the current map.
5. **After launch, crawl `https://7ohyea.ca` again** and compare. Anything on the
   old list missing from the new one is the fix list.

⚠️ **The sandbox cannot do the crawl** — egress to `7ohyea.ca` is blocked at the
proxy (verified 2026-09-04, `curl` returns nothing at all). It has to be run
from a real machine.

⚠️ **Crawl the old site, not `7ohyea.vercel.app`.** The preview URL is the *new*
site; crawling it tells you what you already have, not what you are replacing.

</details>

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

### 1a — Gather both record lists BEFORE switching anything

🔑 **The order below exists to keep `.com` down for minutes rather than hours.**
The instant the nameservers move, Wix stops answering and the `.com` → `.ca`
redirect is gone; it comes back only once the Vercel records exist at the new
host. So collect every record *first*, while the old setup is still serving, and
paste them all in one sitting.

1. **Vercel → the 7ohyea project → Settings → Domains.**
   - **Add `7ohyea.ca` FIRST**, even though it still points at Wix and you are
     not moving it today. A redirect's destination generally has to be a domain
     the project already knows, so without it the next step may not offer
     `7ohyea.ca` as a target at all. Adding it changes nothing for visitors while
     its DNS is elsewhere — see §4a, which is the same step done properly.
   - Then add **`7ohyea.com`** and **`www.7ohyea.com`**, both as **Redirect** to
     `7ohyea.ca`.
   - Each will show **"Invalid Configuration"** with a panel of DNS records.
     **That is expected** — the domains still point elsewhere. Nothing is broken,
     and it is not a reason to change any setting.
   - **Write down the records** for the two `.com` entries. Typically an **A**
     record for the apex and a **CNAME** for `www`. Copy the exact values off
     the screen; do not use values remembered from anywhere else.
2. **Resend → Domains → Add Domain → `7ohyea.com`** → region **North America**
   if asked. It shows **3–4 records**, generated per account:
   - an **MX** on the `send` subdomain,
   - a **TXT** (SPF) on `send`,
   - a **TXT** (DKIM) on `resend._domainkey`,
   - optionally a **TXT** DMARC on `_dmarc`.
   **Leave this tab open.** You will paste from it and come back to press Verify.

✅ No conflict between the two sets: Vercel's sit on the apex and `www`,
Resend's on `send` and `resend._domainkey`. Different names, one domain serving
both jobs.

### 1b — Switch, then paste everything

3. **Namecheap → Domain List → `7ohyea.com` → Manage → Nameservers** → change
   from **Custom DNS** (currently Wix's) to **Namecheap BasicDNS** → save (the
   green tick).
   - **The `.com` redirect is now dead until step 5 finishes.** This is the few
     minutes of downtime; nothing on `7ohyea.ca` is affected.
4. Same page → **Advanced DNS** tab.
   🔴 **Delete Namecheap's default parking records first.** BasicDNS creates a
   `CNAME` on `www` pointing at `parkingpage.namecheap.com` and often a
   **URL Redirect** record on `@`. Both will fight the Vercel records and the
   domain will keep landing on a parking page — which reads exactly like "the
   DNS hasn't propagated yet", so it can waste an hour. Remove them.
5. **Add the Vercel records from step 1**, then **the Resend records from
   step 2.**

   🔴 **The Host field takes the SUBDOMAIN ONLY, never the full domain.** This
   is the single most common way this fails, and it fails *silently* — the
   record is created, it just answers for the wrong name:

   | Record is for | Host field | NOT |
   |---|---|---|
   | `7ohyea.com` (apex) | `@` | `7ohyea.com` |
   | `www.7ohyea.com` | `www` | `www.7ohyea.com` |
   | `send.7ohyea.com` | `send` | `send.7ohyea.com` |
   | `resend._domainkey.7ohyea.com` | `resend._domainkey` | the full name |

   Typing the full domain creates `send.7ohyea.com.7ohyea.com`, which nothing
   will ever find. Namecheap shows the resolved name after saving — **read it
   back** and confirm it is what Resend asked for.

   - The **MX** record needs a **Priority** as well (Resend states it, usually
     `10`).
   - Leave **TTL** on **Automatic**.
   - DKIM values are long. Paste, don't retype, and check nothing was truncated
     or had a space added at either end.

### 1c — Verify and switch the store over to it

6. **Back in Resend → Verify.** Usually a few minutes; can be up to an hour. It
   is fine to press Verify repeatedly. Wait for every record to read
   **Verified**, not just some.
7. **Vercel → Settings → Environment Variables** → add / edit
   **`RESEND_FROM_EMAIL`** with the value:

   ```
   7OHYEA <orders@7ohyea.com>
   ```

   - The **angle brackets matter** — that shape is what puts `7OHYEA` in the
     inbox as the sender name rather than showing the raw address.
   - ⚠️ **No trailing space or newline.** Vercel keeps whatever you paste and
     does not show it. A stray newline here breaks the mail header, and the same
     invisible-whitespace problem already cost a day on `DEVELOPER_PASSWORD`.
   - Environment: **Production** (tick Preview too if offered; harmless).
8. **Redeploy.** Vercel → Deployments → the top deployment → **⋯ → Redeploy**.
   🔴 **Environment variables do not reach an existing deployment.** Skipping
   this is why a correct value can look like it did nothing.
9. **While you are on the Environment Variables screen, set `BUSINESS_ADDRESS`**
   — see §2. Doing it now saves a second redeploy.

**✅ Gate: submit the contact form on the live site and confirm the email
arrives, in the inbox and not in spam.** If it does not, stop. Do not move DNS.

- Check the **spam folder** as well as the inbox. Arriving in spam is not a pass
  — it means SPF/DKIM are not doing their job and every order confirmation will
  land there too.
- **If nothing arrives at all:** `/admin/dev` → **Errors**, scope
  `email.rejected`. Resend's own refusal is quoted there verbatim, and it names
  the reason — an unverified domain, a bad From address, a bad key. Email fails
  *silently* by design so a Resend outage cannot 500 a checkout, so this log is
  the only place the failure is visible.
- Also confirm **`https://7ohyea.com/product/lime-30`** now redirects to the
  `.ca` product page. That proves step 5's Vercel records took, and that the
  redirect you replaced is genuinely back.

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

### 4a — Step by step, because this is the highest-stakes screen of the launch

Do all of this **before** touching `7ohyea.ca`'s nameservers. Adding a domain in
Vercel while it still points at Wix changes nothing for visitors — Vercel simply
waits for the DNS. That is exactly why it is safe to set up first, and why there
is no reason to do it under time pressure with the site half-moved.

1. **vercel.com** → the **7ohyea** project (team: Kyle's). If you land on a list
   of projects, pick that one — the project id is
   `prj_9hxmq3nsSPKTphmEKZqDTOz0PQ5A` if you ever need to be certain.
2. **Settings** (top nav) → **Domains** (left sidebar).
3. In the **Add Domain** box type **`7ohyea.ca`** → Add.
   - Vercel will offer options for how to handle `www`. Choose the one that
     **adds `www.7ohyea.ca` as a redirect to `7ohyea.ca`** — usually phrased
     *"Redirect www.7ohyea.ca to 7ohyea.ca"*. If it instead offers the reverse
     (apex → www), **do not take it**; see the warning above.
   - If Vercel adds both as plain domains, fix it after: click **`www.7ohyea.ca`**
     → **Edit** → set it to **Redirect** → destination **`7ohyea.ca`** → 307/308,
     whichever it offers.
4. **Repeat for `7ohyea.com` and `www.7ohyea.com`**, both as **Redirect to
   `7ohyea.ca`**. (If you already did this in §1, they are here — check they say
   Redirect and not Valid Configuration as a serving domain.)
5. Vercel now shows, for each domain, either **"Valid Configuration"** or a
   panel of DNS records to create. **Read that panel — it tells you exactly what
   the next step needs.** Two ways to satisfy it, and the choice matters:

   **▸ Recommended: give Vercel the nameservers.** Vercel then serves the whole
   `7ohyea.ca` zone and every record is managed in one place — including the TXT
   record Search Console needs in §6a. Vercel prints its own nameservers on this
   screen (they look like `ns1.vercel-dns.com` / `ns2.vercel-dns.com`).
   **Copy them off the screen rather than from this file** — they are per-account
   in some setups and the screen is authoritative.

   **▸ Alternative: keep DNS at Wix and point records at Vercel.** Vercel gives
   an **A record** for the apex and a **CNAME** for `www`. This works, but leaves
   the zone at Wix, which is the thing that has blocked every DNS job in this
   project so far. Only take this path if something forces it.

**✅ Gate: the Domains screen lists four entries** — `7ohyea.ca` as the primary
serving domain, and `www.7ohyea.ca`, `7ohyea.com`, `www.7ohyea.com` all marked
as **redirecting to `7ohyea.ca`**. Nothing else. If a second domain is *serving*
rather than redirecting, stop and fix it: that is the two-indexed-copies problem,
and Google will find it.

---

## 5 · The cutover

Only once §1 and §4 are green.

1. **Confirm the live deployment is current.** Vercel → **Deployments** → the top
   entry should be the newest commit on `clean-main` with status **Ready** and
   the **Production** label. The redirect map only works if it is deployed
   *before* DNS moves: the moment DNS points here, Wix's own redirect manager is
   irrelevant because Wix no longer answers for the domain.
   ⚠️ **Do not push code between here and §6.** If you do, wait for it to go
   Ready before continuing — a build that fails mid-cutover means the redirects
   in flight are the *previous* deploy's.
2. **Point `7ohyea.ca` at Vercel.** In **Wix → Domains → `7ohyea.ca` → Advanced
   → Nameservers**, choose the option to use **custom / external nameservers**
   and enter the two Vercel gave you in §4a step 5. Save.
   - **This is the launch.** Wix stops answering for the domain as it propagates,
     so the old site goes down and this one comes up. There is no half state to
     preview; the switch is the event.
   - If you took the *alternative* path in §4a, you instead edit the A record and
     the `www` CNAME in Wix's DNS screen to the values Vercel gave, and leave the
     nameservers alone.
3. **Wait.** Usually minutes; can be a couple of hours. Check with
   `https://dnschecker.org` on `7ohyea.ca` — you are looking for the nameservers
   to read Vercel's rather than `wixdns.net`.
   ⚠️ **Your own browser and phone will be the last to notice**, because they
   cache DNS aggressively. A site that looks unchanged to you for an hour is
   normal and is not a reason to start changing settings. Check in a private
   window, or on mobile data with wifi off, before concluding anything is wrong.

⚠️ **`7ohyea.ca`'s registrar of record is Tucows/OpenSRS** (Wix resells them),
so the management panel is Wix but a transfer's losing registrar is Tucows. Both
"it's at Wix" and "it's at Tucows" are true statements about different layers.

### 5a — Two pieces of standard migration advice, and why they do not apply here

Raised by an outside reviewer 2026-09-04. Both are sound in general; recording
what was done with them so neither is re-argued mid-cutover.

**"Lower the DNS TTL to 300s a day before you switch."** Correct advice when you
are editing **records inside a zone you control** — and largely moot here,
because step 2 changes **nameservers**, not records. Which nameservers answer for
`7ohyea.ca` is published by the `.ca` registry with its own TTL (typically a
day), and nothing in Wix or Vercel can shorten it. Wix's DNS editor does not
expose per-record TTL either. So: not something to chase, and **not a reason to
delay** — the practical consequence is only that some resolvers see the old
site for a while, which §5 step 3 already warns about.
✅ It *does* apply if you take the alternative path in §4a and edit the A/CNAME
records in place instead. In that case lower the TTL the day before.

**"Redirect the `.vercel.app` URL to your domain."** Declined, deliberately.
The concern behind it — a second indexable copy of the store — is already closed
a different way: `robots.ts` serves **`Disallow: /`** to any host that is not
`7ohyea.ca`, and every canonical tag is a hardcoded `https://7ohyea.ca` origin
rather than the request host. Redirecting it would additionally destroy the
preview URL as a testing surface, which §0b depends on and which stays useful
long after launch. **Keep it reachable and noindexed.**

---

## 6 · GATE — verify the live site, in this order

Each of these is a thing the sandbox could not check. Do them on the real
domain.

### 6a — The SEO checks, step by step

Six URLs and one View Source. Do them in a **private/incognito window** so no
cached redirect or logged-in state confuses the result, and do them in order —
each one assumes the last passed.

⚠️ **Checks 4, 5 and 7 should already have passed on `7ohyea.vercel.app` in
§0b** — path redirects and the blog View Source need no particular domain. Doing
them again here confirms nothing regressed, but they should not be the *first*
time you look. If one of them fails here having passed there, the cause is DNS
or the deployment, not the code.

**1 · `https://7ohyea.ca/robots.txt`**

- ✅ Right: starts `User-Agent: *` then **`Allow: /`**, and ends with a `Sitemap:`
  line pointing at `https://7ohyea.ca/sitemap.xml`.
- ❌ Wrong: **`Disallow: /`**. That tells Google to crawl nothing and is the one
  mistake here that can undo everything else on this page.
- If wrong: it means the request did not arrive on the canonical host. Check the
  address bar actually reads `7ohyea.ca` and that DNS has finished moving. It is
  keyed on the request host against a hardcoded `https://7ohyea.ca` with `www`
  normalised off both sides, so there is no setting to change — it flips on its
  own once the host is right. It serves `Disallow: /` on `*.vercel.app` by design.

**2 · `https://7ohyea.ca/sitemap.xml`**

- ✅ Right: XML listing roughly **47 URLs**, every `<loc>` beginning
  `https://7ohyea.ca/` — **no `www`**, no `vercel.app`.
- ❌ Wrong: a `www` or `vercel.app` origin in there. Stop and say so; it means
  the canonical origin has drifted from the code.

**3 · `https://www.7ohyea.ca/`** ← *the one that matters most*

- ✅ Right: the address bar **changes to `https://7ohyea.ca/`** and the store
  loads.
- ❌ Wrong, two ways:
  - **The page fails to load / DNS error** → `www` is not configured. **Every
    ranking URL you have is dead.** Go back to §4a and add it. This is the
    expensive failure.
  - **It loads and the address bar STAYS on `www`** → `www` is serving as a
    second copy of the store rather than redirecting. Fix it in §4a step 3;
    Google will otherwise index both and split your rankings.

**4 · `https://www.7ohyea.ca/product-page/buy-7oh-canada-50mg-tablet-orange`**

This is a real ranking URL — the `www` host *and* an old Wix path, i.e. exactly
what a visitor from Google will click.

- ✅ Right: ends on **`https://7ohyea.ca/product/orange-50`**, the Orange 50 mg
  product page. Two hops (host, then path) is expected and fine.
- ❌ Wrong: lands on `/shop`, or a 404. Tell me the URL and it is a one-line fix.

**5 · `https://7ohyea.ca/contact-7ohyea`**

Your best-placed non-product URL — 1,176 impressions at position **2.26**.

- ✅ Right: lands on **`/contact`**.

**6 · `https://7ohyea.com/product/lime-30`**

- ✅ Right: ends on **`https://7ohyea.ca/product/lime-30`** — the *product page*.
- ❌ Wrong: lands on the `.ca` **homepage**. That means something is forwarding
  without preserving the path, which Google reads as a soft 404 and passes
  nothing. Path-preserving is the whole improvement over the old Wix forward.

**7 · 🔴 View Source on one blog article**

Never verified from anywhere, and those 39 imported posts exist entirely for
search traffic. Open **`https://7ohyea.ca/blog/`** → click any article → then:

- **Desktop:** `Ctrl+U` (Windows) or `⌥⌘U` (Mac). Or right-click → *View Page
  Source*. **Not** "Inspect" — Inspect shows the page *after* JavaScript has run,
  which is precisely the thing this check has to see past.
- **Phone:** put `view-source:` in front of the URL in the address bar.

Then `Ctrl+F` / `⌘F` inside that source view and search for **a distinctive
sentence you can see in the middle of the article body** — not the title, which
is in the tab and would be there either way.

- ✅ Right: the sentence is found in the source. The article is server-rendered
  and Google can read it.
- ❌ Wrong: not found, or the source is a short skeleton. That means the body
  arrives only after JavaScript, and those 39 articles are invisible to search.
  **Tell me** — it is a code fix, not a setting.

**8 · Canonicals resolve to `7ohyea.ca`, not `vercel.app`**

View Source on any product page and find `rel="canonical"`.

- ✅ Right: `https://7ohyea.ca/product/…`.
- ❌ Wrong: any `vercel.app` origin. That would tell Google the real page is a
  copy of a preview URL and hand it the ranking.
- **This one is structurally safe** — `metadataBase` in `src/app/layout.tsx` and
  `SITE_URL` in `src/lib/seo.ts` are hardcoded `https://7ohyea.ca` constants,
  not derived from the request host, so a canonical *cannot* come out as
  `vercel.app`. Checked anyway because it is cheap and the failure is invisible.

**9 · Product structured data survived**

On a product page, View Source and search for `application/ld+json`.

- ✅ Right: a block containing `"@type": "Product"` with an `Offer` carrying
  price and availability, and — only where the product genuinely has approved
  reviews — an `AggregateRating`.
- It lives in `src/app/product/[id]/layout.tsx`, so it is in the server-rendered
  HTML rather than added by script.
- ⚠️ **A product with no reviews must show NO `AggregateRating` at all.** It must
  never fall back to `products.rating` / `products.reviews`, which are seeded
  marketing numbers; publishing those as review markup is snippet spam and the
  penalty is the whole site's rich results.

### 6b — Search Console, after the checks pass

🔑 **Add a Domain property, not a URL-prefix one.** Your exports came from the
`www.7ohyea.ca` prefix property, and the sitemap lists **apex** URLs — which that
property treats as outside itself. A Domain property covers both hosts, so your
data does not split at the moment you most need to read it.

1. **search.google.com/search-console** → the property dropdown (top left) →
   **Add property**.
2. Choose the **Domain** box (the left one) → enter **`7ohyea.ca`** → Continue.
3. It gives you a **TXT record** to add to DNS. If you gave Vercel the
   nameservers in §4a, add it at **Vercel → Settings → Domains → `7ohyea.ca` →
   DNS Records**: Type `TXT`, Name `@`, Value the string Google gave. Otherwise
   add it wherever the zone lives.
4. Back in Search Console → **Verify**. It can take a few minutes.
5. **Sitemaps** (left sidebar) → enter `sitemap.xml` → Submit. Expect it to read
   ~47 discovered URLs within a day.
6. **URL Inspection** (top search bar) → paste `https://7ohyea.ca/` → **Request
   indexing**. Repeat for `/shop` and `/contact`. Three is enough — Google rate
   limits this and the sitemap covers the rest.

⚠️ **Keep the old `www` prefix property.** Do not delete it: it holds the
historical data you would want to compare against, and it will keep showing the
`www` URLs redirecting, which is useful evidence the migration worked.

### 6b-2 — Getting a signal FASTER than the Pages report

🔴 **Search Console's Pages report lags 2–3 days and nothing shortens it.** That
is the gap between "the site is live" and "Google agrees the site is fine", and
waiting it out blind is how a `Disallow: /` survives a weekend. Two ways to see
sooner, both free, both from Andrew (2026-09-04):

1. **URL Inspection → TEST LIVE URL.** This is the important one and it is a
   *different button* from the default view: the default shows Google's **cached
   last-crawl**, which for the first days after a cutover is the **Wix site**
   and tells you nothing. **Test Live URL** fetches the page **right now**.
   Run it **within minutes of the switch** on the homepage and three or four key
   product pages. It reports whether Google can fetch it, whether crawling is
   allowed, and the canonical it sees — i.e. exactly checks 1, 8 and 9 of §6a,
   confirmed from Google's side rather than yours.
2. **Bing Webmaster Tools + IndexNow.** Bing responds far faster than Google and
   costs nothing to add. Useful as an early-warning signal even though Bing is
   not where the traffic is: if Bing reports the new URLs fine within hours,
   the migration mechanics are sound.

### 6c — Then the rest of the live checks

1. **Place one real order** and take it through to a payment screen. Then, from
   `/admin`, **buy its label**. All three carriers have had a real label bought
   (Canada Post 08-27, Purolator 08-31, UPS 09-03) but not since the last deploy.
2. **`/admin/dev` → Shipping → Run check and Check ClickShip.** Both should
   report rates and **neither should warn about `SHIP_FROM_COUNTRY`** now it is
   `CA`. If that warning is back, the variable was edited or a fresh environment
   was made without it.
3. **`/admin/dev` → Errors.** Anything new since the cutover is a real fault —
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
