# Launching 7OHYEA on 7ohyea.ca

Everything between here and a live store on the real domain, in order, with what
to check at each step and how to undo it.

**State verified 2026-08-08** against the live database, Vercel and Resend. Where
something says "verified", it was actually looked at, not assumed.

---

## The headline

**The old Wix site does not have to go down to get ready.** Almost everything
below can happen while it keeps serving normally. The launch itself is one DNS
record change, about five minutes, fully reversible.

The single thing blocking everything else is that the domain's DNS lives at Wix.

---

## Where things stand

| | |
| --- | --- |
| Site | Built and deploying. Latest production deploy READY on Vercel. |
| Domain | `7ohyea.ca` — DNS managed by **Wix**, serving Kyle's old site. |
| `7ohyea.ca` on Vercel | ❌ Not added yet. |
| Email | ❌ **Completely dead.** 11 sends rejected by Resend so far. |
| Shipping | ✅ Shippo live, verified end-to-end 2026-08-05. |
| Payments | ✅ Square link, e-Transfer, crypto all wired. |
| Products | 11 active, 6 inactive. |
| Content | 6 blog posts, 4 approved reviews, 25 `site_content` keys. |
| Admin | 3 users. |

---

## Phase 1 — Move DNS off Wix

**Nothing visible changes. The old site keeps serving throughout.**

This is the blocker. Resend needs an `MX` record at `send.7ohyea.ca`, and Wix
cannot create MX records on a subdomain at all — it says so itself when you try
to verify. Records added at a registrar that isn't the DNS host do nothing, so
until the nameservers move, no amount of work in Namesilo or Resend achieves
anything.

**Get from Kyle first:**
- Where is the domain *registered*? (Namesilo is likely, but confirm — the
  nameserver change happens at the registrar.)
- Are there email addresses on `@7ohyea.ca`? If yes, the existing apex `MX`
  records must be copied across or that mail stops. This is the one step that
  can break something he relies on.
- Should the old site stay up until launch? (Assume yes; it costs nothing.)

**Steps:**
1. In Wix, find the "connect a domain via pointing" records — an `A` record IP
   and a `www` CNAME. Write them down.
2. Write down every existing DNS record on the domain, especially `MX` and any
   `TXT` (SPF, verification tokens for Google/Microsoft, etc.).
3. At the registrar, change the nameservers to Namesilo's
   (`ns1.dnsowl.com`, `ns2.dnsowl.com`, `ns3.dnsowl.com`).
4. At Namesilo's DNS Manager, recreate everything from steps 1–2 **before the
   nameserver change propagates** if possible, or immediately after.

**Verify:** `7ohyea.ca` still loads the old Wix site, and any existing email
still arrives. Give it up to an hour.

**Rollback:** change the nameservers back to Wix's.

---

## Phase 2 — Email

**Still nothing visible changes.** Unblocked the moment Phase 1 lands.

Resend already has `7ohyea.ca` added and is showing the records. They are:

| Type | Name | Content | Priority |
| --- | --- | --- | --- |
| TXT | `resend._domainkey` | the long `p=MIGfMA…` key | |
| MX | `send` | `feedback-smtp.….amazonses.com` | 10 |
| TXT | `send` | `v=spf1 include:amazonses.com ~all` | |
| TXT | `_dmarc` | `v=DMARC1; p=none;` | (optional) |

⚠️ **Namesilo's HOSTNAME field takes the subdomain only** — type
`resend._domainkey`, not the full name. Namesilo appends the domain itself, so
pasting the whole thing creates `resend._domainkey.7ohyea.ca.7ohyea.ca`, which
resolves to nothing and fails verification with no explanation. "Distance" is
Namesilo's word for MX priority.

⚠️ **Only add `_dmarc` if one doesn't already exist.** Two DMARC records make
both invalid, which would affect Kyle's existing mail.

**Then, in Vercel → Settings → Environment Variables (Production):**
- `RESEND_API_KEY` — from Resend → API Keys
- `RESEND_FROM_EMAIL` — `orders@7ohyea.ca` (the mailbox need not exist)
- `RESEND_REPLY_TO` — a real inbox someone reads
- `NEXT_PUBLIC_SITE_URL` — `https://7ohyea.ca`

**Redeploy.** Environment variables do not reach an already-built deployment.

**Verify:** place a test order on the `.vercel.app` URL and confirm the
confirmation email arrives. Then check `error_log` for new `email.rejected`
rows — there should be none. There are currently 11, all
`403 … "You can only send testing email"`, which is Resend refusing because no
domain was verified.

---

## Phase 3 — Prepare (do this at least a day before launch)

**1. Lower the TTL — this is what makes the cutover fast.**

At Namesilo, set the TTL on the `A` and `www` records to **300 seconds**. Do it
**at least 24 hours ahead**, because the *old* TTL has to expire before the new
short one takes effect. Skipping this is the difference between a five-minute
cutover and a day of mixed traffic. Put it back to something larger a week after
launch.

**2. Add the domain in Vercel.**

Project → Settings → Domains → add `7ohyea.ca` **and** `www.7ohyea.ca`. Vercel
will show the records it wants and will complain that they don't match yet —
that is expected and harmless. It cannot issue the SSL certificate until DNS
actually points at it, which happens in Phase 4.

**3. ~~Clear the test orders.~~ ✅ Done 2026-08-08.**

`orders` is empty. Three test orders totalling $73.11, all marked `paid`, were
deleted along with the `coupon_redemptions` row they created and the
`uses_count` they had added to the `TEST PROMOTION` code. Full rows were dumped
before deleting. Reports now starts from zero.

**4. Decide about inventory.**

**No product has `stock` set**, so nothing is tracked and nothing can sell out.
That is a legitimate choice — it just means overselling is possible. If you want
tracking, set "Stock qty" per product in `/admin` → Products before launch.

**5. Final content pass.**
- 6 of 17 products are inactive — confirm that is deliberate.
- `/about` facts were flagged as unverified with the client.
- Real product photos, if they are coming.

---

## Phase 3b — Redirects (Andrew's point, and he's right)

**Do this before the cutover, not after.** Every old URL that Google has indexed
and that 404s on the new site loses whatever it had accumulated. A 301 passes it
to the replacement instead.

**One thing that lowers the risk:** this is a platform migration on the *same
domain*. `7ohyea.ca` stays `7ohyea.ca` and keeps its authority — only the
software behind it changes. So the exposure is limited to individual URLs whose
paths differ, not to the domain as a whole.

**The mechanism is built and live**: `src/lib/redirects.ts`, wired into
`next.config.ts`, checked by `redirects.test.ts` for the failures that are
invisible from a browser — chains, duplicates, destinations that 404, and
patterns that shadow a real route. Wix's standard URL shapes
(`/product-page/…`, `/post/…`, `/category/…`, `/store`) already redirect to the
nearest section and are verified firing 308s.

**What is still needed is the actual mapping**, and it needs data nobody has
pulled yet:

1. **Search Console → Pages** on the existing property, sorted by impressions.
   This is the only source that says which URLs Google indexed *and* which ones
   earn traffic. A URL with no impressions does not need a redirect.
2. `https://www.7ohyea.ca/sitemap.xml` — Wix generates it. Complete but
   undifferentiated.

Then add each one to `EXACT_REDIRECTS` as `{ source, destination, permanent: true }`.
It is deliberately empty rather than pre-filled with guesses: a redirect to the
wrong page is worse than none, because it looks handled.

### Other domains pointing here

`7ohyeah.com` → `7ohyea.ca` (Andrew's request) is a **different kind of
redirect** from everything above. Those are path rewrites inside one site; this
is one hostname handing off to another, and it happens before the app runs.

**Do it in Vercel, not in code.** Project → Settings → Domains → add
`7ohyeah.com` → choose **Redirect to** `7ohyea.ca`, status **308**. Vercel
preserves the path, so `7ohyeah.com/shop` lands on `7ohyea.ca/shop` rather than
dumping everyone on the homepage. Add `www.7ohyeah.com` the same way.

Doing it in `next.config.ts` instead would need host matching, would only work
once the domain already routed to this project, and would run after the request
had reached the app. The Vercel setting is one field and runs at the edge.

`7ohyeah.com` still needs its **own DNS pointed at Vercel** for this to work —
adding it in Vercel does not move it. Same A/CNAME step as the main domain, at
whichever registrar holds it.

⚠️ **Confirm the exact spellings before buying or configuring anything.** Three
similar names have come up and they are not interchangeable:
- `7ohyea.ca` — confirmed, live, Kyle's Wix site. **This is the canonical one.**
- `7ohyeah.com` — with an `h`. Andrew's request. Ownership unconfirmed here.
- `7ohyea.com` — no `h`. Was hardcoded throughout the codebase until 2026-08-08
  and is very likely to have been a wrong assumption by whoever wrote it rather
  than a domain anyone owns. Worth checking whether it exists and who has it,
  because it is the closest possible typo of the real domain.

If more than one is owned, point them all at `7ohyea.ca` the same way. Only one
should ever serve content; the rest redirect. Two live copies of a site compete
with each other in search.

⚠️ **Also settle `www` vs apex.** The old site is `www.7ohyea.ca`. If the new
site only answers on the apex, every indexed URL breaks at the host level before
any path redirect can run. Add **both** in Vercel and let it redirect one to the
other — see Phase 3 step 2.

**Verify after cutover:** for each of the top ten old URLs,
`curl -sI https://7ohyea.ca/<old-path>` should return `308` and a `location`
that is a real page, not `/` and not another redirect.

---

## Phase 4 — Cutover

The actual launch. **About five minutes.**

1. At Namesilo, change the `A` record for the apex and the `www` CNAME to the
   values Vercel gave you in Phase 3.
2. Wait for the TTL (300s) to lap.
3. Vercel issues the SSL certificate automatically once DNS resolves to it —
   usually under a minute. Watch Vercel → Domains until it shows valid.

There is no moment where visitors see an error. During propagation some get the
old site and some the new one; both work.

---

## Phase 5 — Verify immediately after

- [ ] `https://7ohyea.ca` loads the new site, padlock valid
- [ ] `https://www.7ohyea.ca` redirects to the apex (or vice versa — pick one)
- [ ] Age gate appears, then lets you through
- [ ] Add to cart → checkout → a real address returns live carrier rates
- [ ] **Place one real order and pay it.** This is the only test that matters:
      the sandbox has never been able to reach the live site, so no order has
      ever been placed end-to-end with email working.
- [ ] The confirmation email arrives, and its links point at `7ohyea.ca`
- [ ] The order appears in `/admin` → Orders
- [ ] `select * from error_log order by last_seen desc` — nothing new

---

## Rollback

Change the `A` record back to Wix's IP. With TTL at 300 seconds you are back on
the old site in about five minutes. The Wix site is untouched throughout — it
just stops being what the domain points at.

Keep the Wix subscription active until you have been live and taking orders for
at least a week.

---

## Known gaps you would be launching with

None of these block launch. They are things to know rather than fix first.

- **Card payments carry no order reference.** The Square hosted link takes a
  customer-entered amount, so underpayment isn't validated and reconciliation is
  manual. e-Transfer and crypto both carry the order number. Blocked on Square
  API access. Mitigation: tell customers to put the order number in Square's
  note field.
- **No inventory tracking** unless you set stock quantities.
- **UPS is not activated in Shippo**, so labels can only be bought for the
  carriers that are.
- **`error_log` is worth watching for the first week.** Several paths fail open
  by design — email, loyalty, shipping — so a problem there is silent by
  construction. That table is the only place it shows up.
