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

That last row shapes the whole migration, and it is worth stating without
softening: **whatever else is done, every customer must perform exactly one
action to get into their account.** No amount of migration work removes it,
because no export contains a usable password. The only question is how small
that action is — and the smallest available is "click a link in an email".

### 🔑 The account already follows the EMAIL, not the registration

Read this before planning any account migration, because it is the thing most
of the work would otherwise be trying to buy — and it is already built.

`orders_select_own` (`2026_08_rls_initplan_perf.sql`) is:

```sql
using ( user_id = (select auth.uid())
        or lower(email) = lower((select auth.jwt() ->> 'email')) )
```

**The `or` is the important half.** A signed-in customer sees every order
carrying their email address, whether or not it was placed while they had an
account. So:

- A customer who checks out **as a guest** today and registers next month finds
  that order waiting in `/account` → Orders. Nothing has to be linked up.
- The account a returning customer creates is therefore **not empty**, and
  pre-creating an Auth row is not what makes it populated.
- Any legacy order loaded into `orders` with the right `email` would appear in
  their history automatically, with **no code change** — which is a reason to be
  careful, not a reason to do it. See §3: it also lands in Reports and AOV,
  where it is indistinguishable from real revenue.

The same pattern applies to saved products: the device list merges into the
account on first sign-in exactly once (see CLAUDE.md, Saved products), so a
guest's saves survive registering.

### Two paths, and the owner has asked for the second

**Path A — invite them back (the default, and what §4's email does).** Import
the addresses into `subscribers` only, mail them, let anyone who wants an
account create one. Zero prerequisites beyond working Resend email.

#### The import itself: `scripts/import-wix-customers.mjs`

    node scripts/import-wix-customers.mjs contacts.csv customers.csv > subscribers.sql

Pass **both** exports. Wix → Contacts carries the subscriber status and no order
dates; Wix → Stores → Customers carries the order dates and no status. Neither
file alone can decide consent, and the script merges a person's rows across them
before judging.

It prints who was kept and why to stderr and the SQL to stdout, does the CASL
filtering (§1 below), and writes `--invites out.json` for Path B. Logic is in
`src/lib/wixCustomers.ts` with 52 tests. It **creates no accounts and sends
nothing** — both need SMTP first.

🔴 **The bug it was written to prevent, found by running it rather than by a
test.** Consent was originally decided per row, and duplicates collapsed
afterwards. A contact who was `Not Subscribed` in Contacts *and* had ordered
last month in Stores had their opt-out set aside, then their second row judged
fresh — status unknown, recent purchase — and was **kept**. The refusal was
defeated purely by appearing in a second file. Rows are now merged first, a
stated refusal beats everything including a contradicting "Subscribed", and
`--include-unknown` cannot override it. Every unit test had given each person
one row and sailed straight past it.

**Path B — pre-create Supabase Auth accounts so every old customer *has* one**
(owner's request, 2026-09-03). Achievable, and the mechanics are below, but it
is gated on infrastructure that is not in place yet — see the prerequisites.

#### Path B prerequisites

1. 🔴 **`Supabase custom SMTP is configured` was recorded here as ✅ DONE on
   2026-09-12 — and it was NOT true.** Two days later the client reported that
   password resets were *"not working for anyone, no one is getting the email"*,
   which is the same pipeline. The note asserted a dashboard setting was in
   place; nothing here could see it, and it wasn't.
   🔑 **This is the worst possible place for that class of error.** Creating an
   Auth user is not cleanly reversible, and a pre-created account blocks the
   ordinary "Create account" route — so a run that creates 345 accounts and
   mails a handful leaves hundreds of people holding an account they cannot get
   into and were never told about.
   ✅ **No longer a prerequisite at all.** `send-wix-invites.mjs` stopped asking
   Supabase to send anything on 2026-09-14: it creates the account, mints the
   link with `generateLink` (which sends no mail), and mails it **through
   Resend**, the path every other email in this store uses. What it now needs is
   `RESEND_API_KEY` and `RESEND_FROM_EMAIL` in the shell, and it refuses to
   start without them rather than creating accounts it cannot mail.
2. **The redirect allowlist** must include `https://7ohyea.ca/account/reset-password`
   (Supabase → Auth → URL Configuration), or the link in every invite lands on
   an error. **Still required, and still unverified — check before the run.**
   ⚠️ A URL that is not on the list is not an error: Supabase substitutes the
   project's Site URL, so the customer lands on the homepage already signed in
   and never sees the password form.
3. ✅ **The auth email rate limit no longer applies.** It was the third
   prerequisite because `inviteUserByEmail` sends through Supabase, and the
   limit is tens per hour even on Pro. `generateLink` sends nothing, so the only
   throughput that matters now is Resend's, which the script paces with `--gap`.
4. Send to yourself, then a handful, then the list — the same rule as §4.

#### Path B mechanics — `scripts/send-wix-invites.mjs` (built 2026-09-12)

    node scripts/send-wix-invites.mjs invites.json                      # DRY RUN
    node scripts/send-wix-invites.mjs invites.json --only me@x --send   # yourself
    node scripts/send-wix-invites.mjs invites.json --limit 5 --send     # a handful
    node scripts/send-wix-invites.mjs invites.json --send               # the list

It takes what `import-wix-customers.mjs --invites out.json` writes and, per
address: `admin.createUser` (email pre-confirmed, no password) →
`admin.generateLink({ type: 'recovery' })` → sends that link itself through
Resend.

🔑 **It used to call `inviteUserByEmail`, and the reasoning for that has
inverted.** The argument was that Supabase renders the branded Invite template
from Authentication → Emails, so the template work was already done and one path
beat two. True — but that path is the one that was not delivering, and "one path
is better than two" now points the other way: it should be the path that works,
and that is the same Resend send the password reset was moved onto on
2026-09-14. The Invite template in the dashboard is no longer used by this
script; `supabase/email-templates/invite.html` still matters for anything
invited from the Supabase dashboard by hand.

⚠️ **`recovery`, not `invite`.** An invite link fires `SIGNED_IN` on the landing
page while a recovery link fires `PASSWORD_RECOVERY`. `/account/reset-password`
now accepts either (and an already-established session, which fires nothing),
but recovery is the path the ordinary reset exercises daily, so it is the one
under test.

- 🔴 **Dry run is the DEFAULT; `--send` is required.** This reaches every past
  customer at once and cannot be recalled.
- 🔴 **Every send is recorded in `<list>.sent.json` before the next one starts.**
  Creating an Auth user is not cleanly reversible, so a crash halfway through
  must not let a second run re-invite the first half. Re-running resumes.
- 🔴 **A FAILED send is deliberately not recorded**, so re-running the same
  command retries exactly those. The usual cause is the rate limit above, which
  is temporary — writing it off would drop a real customer from the migration
  with nothing left to say so.
- **"Already registered" is its own outcome, not a failure.** It is the expected
  result for anyone who registered on the new store between the export and the
  run, and counting it as an error would bury the real ones.
- `--redirect` defaults to `/account/reset-password`, which reads the session out
  of the URL hash and calls `updateUser` — so it serves an invite link exactly as
  it serves a reset.
- ⚠️ The service-role key is a full-access credential. Pass it on the command
  line for one run; never in a file in this repo, never pasted into a chat.

#### What Path B costs, stated honestly

1. **The ghost-account collision.** An account with no password is
   indistinguishable from a real one. A customer who ignores the invite and
   later clicks "Create account" is told the address is taken, with no way in
   except the invite they ignored — a *worse* dead end than having no account at
   all. The recovery path is "Forgot password", which does work on a
   pre-created account, but only once custom SMTP is configured. **So
   prerequisite 1 is not a nicety: without it, Path B can strand people.**
2. **Supabase invite links expire** (24h by default). Anyone opening the email
   late needs the reset path, i.e. prerequisite 1 again.
3. **The loyalty signup bonus fires on registration** (`/api/welcome`, 10 points
   = $5). Pre-creating either awards it to people who never signed up or denies
   it to them when they do, and the ledger's idempotency index means the wrong
   outcome is not simply re-runnable. Inert while `loyalty_enabled` is 0 — so
   this cost is currently zero — but it returns the moment loyalty is switched
   back on, and a pre-created account cannot be un-created cleanly.
4. **A pre-created account proves nothing about the address.** Registration is
   the only signal that an address is still live and still wanted; CASL consent
   rests on the purchase history, not on the account.
   ⚠️ This point used to read "the $5 signup bonus becomes the *incentive* to
   come back, which is the migration email's whole hook". That stopped being
   true on 2026-09-03, when every loyalty promise was cut from the draft in §4.
   Restore the original reasoning only alongside the copy.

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

**Send a plain "we've rebuilt the store, come and look" instead** (§4). It does
not ask them to register at all — see the note there.

🔴 **Related dead end, and the reason §4 still mentions logging in.** A customer
who had a Wix Stores account will try their old login, fail, and reach for
"Forgot password" — which sends nothing, because there is no account and
Supabase answers success for an unknown address by design. They then wait for an
email that will never arrive. **Customer password reset is additionally broken
outright** right now (Supabase sends that mail, not us, and custom SMTP is not
configured), so the dead end is doubly silent. One sentence in the email —
"your old login won't work, and you don't need an account to order" — is what
turns it into an understood fact instead of a support ticket.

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

### 🔴 It does NOT ask them to create an account (owner's decision, 2026-09-03)

The draft's single call to action was "create your account again", inherited
from when the signup bonus was worth $5 and paid for the friction. With loyalty
off there is **no payoff for the customer at all**, so the ask became "do a
minute of admin for us, for nothing" — in the first message a rebuilt store
sends. The owner cut it.

✅ **They do not need one. Guest checkout works** — verified in the code, not
assumed: `/api/orders` writes `user_id` conditionally
(`...(loyaltyUserId ? { user_id: loyaltyUserId } : {})`), and every test order
placed on this store so far was a guest checkout. An account buys order history,
saved addresses and cross-device saved products; none of it is required to buy,
and none of it is worth an email's only CTA.

**So the CTA is `/shop`.** One link, no homework. Registering stays available
for anyone who wants it, mentioned once and not sold.
⚠️ **Keep the login sentence anyway.** It is not an ask — it is closing the dead
end in §2: a customer with an old Wix Stores login will try it, fail, hit
"Forgot password", and wait forever for mail that is never sent. Saying plainly
that the old login is gone and isn't needed costs one line and prevents that.

### Draft — subject lines

- `We rebuilt 7ohyea.ca — here's what changed`
- `7OHYEA has a new home`
- `The new 7OHYEA is live`

### Draft — body

> **We've rebuilt 7OHYEA from the ground up.**
>
> Same products, same people — on a faster site with live carrier rates, order
> tracking, and a checkout that tells you the real cost before you pay.
>
> [Shop the range →]
>
> **What's new**
> - Live rates from Canada Post, Purolator and UPS at checkout — no flat guess
> - Order tracking, and an email confirmation on every order
> - Interac e-Transfer, card, and crypto at checkout
> - The batch number on every product, and the full COA on request
>
> **You can order as a guest** — no account needed. If you had a login on the old
> site it won't work here, and you don't need it. Want order history and saved
> addresses? You can create an account any time; it isn't required to check out.
>
> Questions, or an old order you need looked up? Just reply to this email.
>
> — The 7OHYEA team

Keep the body free of an unsubscribe line — the sender appends one, and the
footer now carries the mailing address (§1) on every email.

🔴 **"same batch testing" was CUT from the opening line, 2026-09-11.** It
survived the 2026-09-06 sweep that took the same claim out of ~50 places in the
code, because `testingCopy.test.ts` scans `src/` and this draft is prose in a
markdown file. So the one message that reaches **every past customer at once**
was the last place the store's retired untruth was still standing — the same
shape as the `chat_faqs` rows, which have twice been the final hiding place of a
claim deleted everywhere else.
**The finished tablets are not batch tested** (see CLAUDE.md → WHERE THE TESTING
ACTUALLY HAPPENS): the powders are third-party tested before pressing, and
nothing is tested after. "Same products, same people" carries the reassurance
the line was for without the claim. ⚠️ Do not replace it with "same quality
checks" or "same standards" — that is the identical claim in weaker words, which
is exactly how cutting only the "$5" line would have failed above.
✅ Guarded now: `launchCopy.test.ts` runs the same patterns over **this draft
body only** — the blockquote below, not the surrounding prose, which quotes
every phrase it forbids.

⚠️ **Every claim in that body is checkable, and three were corrected in this
pass — one of them written *by this file's own author* while removing the
others.** "Live Canada Post rates" became all three carriers, because Purolator
and UPS now quote and have each had a label bought. "A rewards program that
actually pays you back" went with the rest of the loyalty copy. And a bullet
reading "batch documents on every product page" was **false**: the product page
shows `Batch #<n> · COA` as a *badge* and offers the PDF through a
`mailto:` "Request PDF" link, with exactly one product carrying a `coa` array in
`products.ts`. Corrected to "the batch number on every product, and the full COA
on request".
🔑 **That is the lesson worth keeping, more than any of the individual fixes:**
marketing copy invents plausible-sounding capability by default, including in
the same edit that is busy deleting someone else's false claims. **Open the page
and look.** Before sending, re-read every bullet against the live site the way
`shippingCopy.test.ts` reads the storefront — this file is prose and no test
guards a word of it.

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
