# Go-live: migrating the old Wix customers

The launch checklist for everything that isn't code. `MIGRATE.md` step 0 covers
the DNS move this all depends on; `SETUP.md` step 2c has the Resend records.

**Nothing here can be done until email works**, and email needs DNS off Wix.
That single dependency orders the whole list.

---

## 1 · What can and cannot come across from Wix

**Export:** Wix → Contacts → Export CSV, and Wix Stores → Customers. Keep both;
the contact list includes people who never bought.

| Wix data | Comes across? |
|---|---|
| Email, name, marketing consent | ✅ |
| Order history | ⚠️ Export it, but see §3 — don't import it |
| Product reviews | ✅ Worth doing, see §3 |
| **Passwords** | ❌ **Impossible.** Wix does not export password hashes, and no platform does — they're one-way. |

That last row is what shapes the whole migration: **there are no accounts to
transfer, only people to invite back.**

### Import into `subscribers`, not into Auth

Import the email addresses into the `subscribers` table. **Do not pre-create
Supabase Auth accounts.** Three reasons, and the second is the expensive one:

1. An account with no password is indistinguishable from a real one, so the
   customer's "create an account" attempt collides with a ghost.
2. **The loyalty signup bonus fires on registration** (`/api/welcome`, 10 points
   = $5). Pre-creating accounts either awards it to people who never signed up,
   or denies it to them when they do — and the ledger's idempotency index means
   the wrong outcome is not simply re-runnable. Inert while
   `loyalty_enabled` is 0, but this reason returns the moment it is switched
   back on, and a pre-created account cannot be un-created cleanly.
3. Registering themselves is the only way we learn the address is still live and
   still wanted. A ghost account proves nothing about either.
   ⚠️ This point used to read "the $5 signup bonus becomes the *incentive* to
   come back, which is the migration email's whole hook". That stopped being
   true on 2026-09-03, when every loyalty promise was cut from the draft in §4 —
   the email now stands on the account's own features. Restore the original
   reasoning only alongside the copy.

### CASL (this is a Canadian business emailing Canadians)

- **Implied consent** covers anyone who purchased in the **last 2 years**. That's
  the safe list to email.
- Contacts who never bought and never opted in are **not** covered — filter them
  out of the import rather than mailing them.
- Every commercial email needs a working unsubscribe (the campaign sender adds
  one automatically) **and a physical mailing address**.
- ✅ **The footer now carries a real address** (added 2026-08-14). It was only
  "British Columbia, Canada" — a region, not an address. `businessAddress()` in
  `src/lib/email.ts` builds it from the `SHIP_FROM_*` vars already set in Vercel,
  so it works with no new configuration.
- ⚠️ **That means Nanaimo appears in every email**, and Nanaimo was deliberately
  removed from the public site. Set **`BUSINESS_ADDRESS`** in Vercel to override
  it with a PO box or registered office — one free-text line, and it wins over
  `SHIP_FROM_*`. **Decide before the campaign goes out**, not after: a campaign
  reaches every past customer at once and can't be recalled.

---

## 2 · Do NOT send password resets

The instinct is to send everyone a reset link. It fails twice over:

- **They have no account**, so there is nothing to reset. Supabase returns
  success for an unknown address by design (it must not reveal who has an
  account), so a bulk reset send would look like it worked and deliver nothing.
- An unexpected "reset your password" from a site someone never registered for
  reads as phishing, which is a bad first impression from a rebuilt store.

**Send an invitation to create an account instead** (§4).

### If real resets are needed later

Supabase Auth's built-in SMTP is **rate-limited to a handful of emails per hour**
and is documented as testing-only. Bulk sending through it silently drops most of
the batch. Before any volume of auth email:

1. Supabase → Project Settings → Auth → **SMTP Settings** → point at Resend.
2. Supabase → Auth → **URL Configuration** → add the site URL to the redirect
   allowlist, or the link in the email lands on an error.

This is the long-deferred item; it is Kyle's project settings now.

---

## 3 · Reviews yes, orders no

### 🔴 Order matters: import the reviews BEFORE migrating customers

Decided 2026-08-14. Approving a review in /admin awards the review bonus to the
account matching its email, so importing after the customer migration and then
approving in bulk would credit points for reviews left on a different site.

Two independent things keep that from happening, and it's worth having both:
the importer inserts rows with `approved` already true, so the admin approve
action — the only thing that awards points — never runs for them; and doing this
first means there are no accounts for an email to match yet.

If a later batch is ever imported *unapproved* and approved by hand, that
protection is gone. Import approved, or accept the points.

### ⚠️ Do not transcribe reviews from screenshots

The first batch was read off screenshots of the old product pages and went in
with **nine errors across four reviews**, all caught by the owner before running
the SQL:

- a reviewer's name misspelled (Sheamus → Shearmus),
- **every date a year out** (2025 read as 2026, putting them 13 months ahead),
- whole words misread — "bulky" as "taxing", "c9 and pusdo" as "c3 and pueds",
- helpful counts wrong on all four,
- and typos in the originals silently "corrected" — "wit" → "with",
  "artifical" → "artificial". Those are the customer's own words in a quotation;
  fixing them is not a kindness, it is putting words in their mouth.

Review text is published under a real person's name. **Ask for text or a CSV
export.** If only images are available, transcribe them but treat every field as
unverified and have the owner check it — the average matching the old site's
stated average proves the *ratings* were read correctly and says nothing at all
about the words.

### Reviews — import them

Use **`scripts/import-reviews.mjs`**. It reads a CSV and emits SQL to paste into
the Supabase SQL editor:

```
node scripts/import-reviews.mjs old-reviews.csv > reviews.sql
```

Required columns (header row, any order/case): `product`, `name`, `rating`,
`comment`. Optional: `date`, `email`, `verified`. Extra columns are ignored, so
an unmodified export works if it carries those names.

`product` accepts a product id (`orange-50`), the full catalogue name, or a
flavour (`Orange`). It resolves only on an exact match or **exactly one** partial
match — anything ambiguous is rejected and listed for hand-mapping rather than
guessed. A wrong guess attaches a real review to the wrong product and then
publishes it as `aggregateRating`, which is the expensive kind of wrong.

The generated SQL is **idempotent** on `(product_id, name, comment)`. `reviews`
has no unique constraint, so without that a second paste would silently double
every review — visible on the product page and in the aggregate. It runs in a
transaction and prints per-product counts and average rating before `commit`;
read those and roll back instead if they look wrong.

It writes rows directly rather than going through `/admin`, on purpose:
approving a review in the panel awards loyalty points to the reviewer, and these
were left on a different site by people who have no account here yet.

⚠️ Import only genuine reviews, matched to the product they were actually left
for. Approved reviews feed `getReviewAggregate()`, which feeds the `aggregateRating`
in the product JSON-LD. Publishing ratings that don't correspond to real reviews
of that product is review-snippet spam, and the penalty is the whole site's rich
results — the same reason `products.rating` is never allowed to reach the markup.

### Orders — export and archive, don't import

Keep the Wix CSV somewhere safe. Do **not** load it into `orders`:

- **Reports and AOV would be wrong from day one.** This is exactly why the 8 test
  orders were deleted on 2026-08-04 — five were `paid` and represented $192 of
  phantom revenue that was already feeding Reports.
- The **loyalty ledger has no matching rows**, so balances wouldn't reconcile
  against order history.
- There's no "historical / not ours" flag on `orders`, so nothing downstream can
  tell imported rows from real ones. Adding one is a schema change plus every
  read site, which is a feature, not a migration step.

For the rare "where's my old order?", look it up in the archived CSV. If
customer-visible history is genuinely wanted, build it deliberately later.

---

## 4 · The announcement email

Send from `/admin` → **Campaigns**, which pulls `subscribers`, wraps the body in
the brand template, and appends a signed unsubscribe link per recipient.

✅ **The send-limit problem described here is FIXED** — don't re-plan around it.
A campaign is now sent in resumable **slices**: every recipient is a row in
`campaign_recipients`, the route sends what fits in `CAMPAIGN_BUDGET_MS` (45s of
its `maxDuration = 60`) and returns `remaining`, and the panel calls again until
`done`. Failures are counted from the rows rather than tallied in the loop, so a
killed request cannot leave the summary disagreeing with reality, and a second
click on a `sending` campaign returns 409 instead of queueing the list twice.
⚠️ **`2026_08_campaign_recipients.sql` must be applied**, or starting a campaign
returns a 500 naming the migration rather than sending. Check that before the
announcement, not during it.
**Still send to yourself first, then a handful, before the full list** — that
advice was never about the timeout.

### ✅ The loyalty promises are CUT from this draft (owner's decision, 2026-09-03)

`loyalty_enabled` has been **0 since 2026-08-28** and every award path returns
early on it — `/api/welcome` gates the signup bonus behind `cfg.enabled`, so an
account created today earns **no points at all**. The draft's original hook was
"$5 to get you started". Sending that would have promised every past customer a
credit that silently never arrives, in the same message asking them to trust a
rebuilt store. The owner's call was to cut the points rather than switch the
programme on for the campaign.

🔴 **Three separate promises had to go, not one.** Cutting only the "$5" line
leaves the same false claim in weaker words, which is the failure mode worth
naming here:
1. the subject line's `— and $5 to get you started`;
2. "a rewards program that actually pays you back" in the opening paragraph;
3. the bullet "Earn a point for every $50 you spend — each point is 50¢ off".
**If loyalty is ever switched back on, all three come back together**, and the
earn line must be restated from the live config rather than from this file.

⚠️ **That earn line was also wrong on its own numbers** before it was cut: it
read "a point for every $10 you spend", while `loyalty_earn_rate` is **0.02**,
i.e. one point per **$50** — five times less generous than advertised. Worth
remembering as the reason not to hand-write these figures: the admin can change
them, and prose quoting a rate goes stale silently.

**What replaces the incentive.** Nothing free — there is **no free shipping at
any order value** (owner's instruction 2026-08-29, and `FREE_SHIPPING_MIN` is
deleted rather than zeroed), so that is not available as a substitute either.
The ask now stands on real account benefits, every one of which is a built and
working feature: order history and tracking, saved addresses, and saved products
that follow you between devices. A weaker hook than $5, which the owner accepted
— **a false promise is worse than a weak one.**
⏭️ If a real incentive is wanted for this send, the honest form is a **discount
code** created in `/admin` → Promotions (it supports a start date, an expiry, a
`min_order` and a usage cap) and quoted in the body. That is a pricing decision
nobody has made, so it is not in the draft.

### Draft — subject lines

- `We rebuilt 7ohyea.ca — here's what changed`
- `7OHYEA has a new home`

### Draft — body

> **We've rebuilt 7OHYEA from the ground up.**
>
> Same products, same batch testing, same people — on a faster site with live
> carrier rates, order tracking, and a checkout that tells you the real cost
> before you pay.
>
> **One thing we need you to do:** create your account again. We couldn't bring
> passwords across from the old site — they're stored one-way and can't be moved,
> which is exactly what you'd want from anyone holding your password.
>
> It takes about a minute, and it's worth doing: your orders, your addresses and
> anything you've saved all live in your account, so reordering is a couple of
> taps.
>
> [Create your account →]
>
> **What's new**
> - Live rates from Canada Post, Purolator and UPS at checkout — no flat guess
> - Order tracking, and an email confirmation on every order
> - Save products to your account and find them on any device
> - Interac e-Transfer, card, and crypto at checkout
>
> Questions, or an old order you need looked up? Just reply to this email.
>
> — The 7OHYEA team

Keep the body free of an unsubscribe line — the sender appends one, and the
footer now carries the mailing address (§1) on every email.

⚠️ **Every claim in that body is checkable, and two were corrected in this
pass.** "Live Canada Post rates" became all three carriers, because Purolator
and UPS now quote and have each had a label bought. "A rewards program that
actually pays you back" is gone with the rest of the loyalty copy. Before
sending, re-read the four bullets against the live site the way
`shippingCopy.test.ts` reads the storefront — this file is prose and no test
guards it.

---

## 5 · Confirming email actually works

After Resend verifies the domain, in order:

1. `/admin` → Emails → send a test to yourself. Confirms Resend + the template.
2. Place a real test order → confirms the order confirmation *and* the admin
   notification, which are separate sends.
3. Register a throwaway account → confirms the welcome email and the signup bonus.
4. **Check `error_log`** for scopes `email.rejected` / `email.failed`. Email
   failures deliberately fail open — checkout is never blocked by a mail
   problem — so a broken sender looks like silence, not an error.
5. Delete the test order afterwards (§3, phantom revenue).

---

## 6 · Not losing the #1 ranking

Mostly built already: `src/lib/redirects.ts` (20 old Wix URLs → new paths),
canonical-host `robots.ts`, per-page metadata, real-review-only structured data.

**The one outstanding item is Kyle's Search Console export** — Performance →
Pages (12 months) and Indexing → Pages. The redirect map was assembled from what
we could see of the old site, so any ranking URL missing from it becomes a 404 on
cutover, and 404s are how a #1 position is lost. It's a five-minute export.

Also before cutover:
- Confirm `/product-page/7oh-30mg-single-tablet-assorted-fruit-flavors` really is
  Ice Berry 30 — that one mapping was inferred, and a wrong 301 is worse than none.

After cutover:
- `https://7ohyea.ca/robots.txt` must return `Allow: /`, not `Disallow: /`.
- Submit the sitemap in Search Console and watch Coverage for a week.
- **No Change of Address needed** — the domain isn't changing, only the platform
  behind it. That's the lower-risk case; the risk here is URL shape, which the
  redirects handle.
