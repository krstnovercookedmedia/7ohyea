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

**3. Clear the test orders.**

There are **3 orders, all yours, all marked `paid`** — $21.30, $23.73, $28.08.
That is **$73.11 of phantom revenue** which will feed Reports and skew average
order value from the first real sale. Safe to delete: `loyalty_points` is empty,
no product has `stock` set so no reservation is stranded, and there is 1
`coupon_redemptions` row to clear with them.

```sql
-- Check first.
select order_number, email, total, payment_status from orders order by created_at;
-- Then, once you are sure they are all test rows:
delete from coupon_redemptions where order_id in (select id from orders);
delete from orders;
```

**4. Decide about inventory.**

**No product has `stock` set**, so nothing is tracked and nothing can sell out.
That is a legitimate choice — it just means overselling is possible. If you want
tracking, set "Stock qty" per product in `/admin` → Products before launch.

**5. Final content pass.**
- 6 of 17 products are inactive — confirm that is deliberate.
- `/about` facts were flagged as unverified with the client.
- Real product photos, if they are coming.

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
