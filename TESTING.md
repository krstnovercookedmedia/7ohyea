# 7OHYEA — tester's checklist

Desktop browser. Work top to bottom. Each row says what to do and what a pass
looks like.

## Read first

🔴 **A test order is a real order.** It shows in /admin and counts in Reports.
**Cancel every test order when you are done** and send Kristine the order numbers.

🔴 **Never press "Buy label".** That spends real postage on Kyle's account
(~$20–35) and is not refundable once scanned. Kyle does that one.

Use **your own real address** — a made-up one gets no shipping rates and looks
like a fault.

**Fresh, not frozen.** Checking an old copy shows the old version no matter what
was fixed:

- Email wording or receipt → **trigger a new email**, don't open an old one
- A shipping price → **fresh checkout**, don't re-open an old order
- Anything in /admin → **Ctrl/Cmd + Shift + R** first

---

## 1. Shipping setup — do this first, no order needed

**/admin/dev → Shipping → `Run check`**, then **`Check ClickShip`**.

🔴 **Photograph these two lines and send them:**

```
Parcel          8.66 × 5.91 × 1.97 in  (22 × 15 × 5 cm)
Billed weight   1 lb — box measures 0.73 lb, contents weigh 0.55 lb (1 pack)
```

**Pass:** parcel reads `22 × 15 × 5 cm`, billed weight `1 lb`, no orange
warning, on **both** checks.

On the ClickShip check, also photograph **"Freightcom's own weight"** and
**"Fields on a rate"**. Those rows show Freightcom's own figure, so we can see
whether they bill 1 lb too. If the rows are empty, say so. That result counts
as an answer too.

## 2. Storefront

| # | Do | Pass |
|---|---|---|
| 2.1 | Open `7ohyea.ca` | Age gate appears; pass it; it does not return on the next page |
| 2.2 | Tap the **×** on the red notice bar | Gone. Reopen the browser — still gone |
| 2.3 | Scroll the home page | No large blank gaps; every product row fully visible |
| 2.4 | Open **Shop**, use both dropdowns | No combination gives an empty grid |
| 2.5 | Check the dispatch timer | Words, not a clock: "order and pay within 9h 43m 38s" |
| 2.6 | Holiday notice (only in the week before a closed weekday, e.g. from **Oct 5** for Thanksgiving, Mon Oct 12) | A 📅 line **inside** the timer box on Shop and product pages, under a dashed divider, **not** a separate panel. On the home page the sentence ends at "to ship Tuesday." and the notice sits below it, with no repeat of the holiday name |
| 2.7 | Phone width (narrow the window or use a phone) | Nothing runs off the right edge on Shop, a product page or the cart |

| 2.8 | Bottom of any page → footer signup, enter your email, **Join** | Says you're on the list. A welcome email arrives |
| 2.9 | Fresh private window, pass the age gate, browse ~30 s (or on desktop, move the mouse out through the top of the window) | A **"Get 10% off your first order"** window appears. Never on the cart or checkout. Enter an email → it says the code is on its way, and the code arrives **by email only**. Close it → it does not come back on the next page |

## 3. Product page

| # | Do | Pass |
|---|---|---|
| 3.1 | Open a tablet, click through pack sizes | Price updates; nothing cut off |
| 3.2 | Open a **powder** (e.g. 81%) | Sizes read **"0.5 g", "1 g"** — never "5-pack" |
| 3.3 | A faded pack tile, if present | Says sold out, cannot be added |
| 3.4 | Add to cart | Cart count goes up |
| 3.5 | Desktop: where the timer sits | **Directly above "Choose your pack"**, inside the buy box |
| 3.6 | Reviews tab → submit a review | Success panel says it is **waiting to be approved** and will not appear straight away. **Delete it afterwards** in /admin → Reviews |
| 3.7 | Under a product's details | "Get subscriber-only deals + restock alerts" signup box |
| 3.8 | A **sold-out** product (ask Kristine for one, or set Stock qty 0 on a test product) | "Buy it now" is replaced by **Notify me**; entering an email confirms. Within the hour after it's restocked, one "Back in stock" email arrives |

## 4. Checkout

| # | Do | Pass |
|---|---|---|
| 4.1 | Enter only `V9T` as the postal code, continue | **Refused**, message shows the full shape (V9R 1A1) |
| 4.2 | Fill in everything incl. **phone** and full postal code | Shipping options appear |
| 4.2a | Press Place order **straight after** typing the postal code | Button reads **"Checking shipping…"** and does nothing until rates arrive. It must **never** go through at $25 while rates are still loading |
| 4.2b | Pick an Alberta postal code (e.g. `T5G 2L7`) but leave province on BC | **Refused**, and the province box shows the error |
| 4.2c | Type a long unit line | Stops at **30 characters**, and the hint says so |
| 4.2d | The newsletter box ("Get subscriber-only deals + restock alerts") | **Unticked** to start |
| 4.3 | 🔴 **Write down every shipping price shown** | — |
| 4.4 | Check the services | Canada Post **Xpresspost**, Purolator **Express**, UPS **Standard** |
| 4.5 | If rates fail | Press **Try again**; report if it still fails |
| 4.6 | Place the order (e-Transfer) | Payment instructions with copy buttons. Note the order number |
| 4.7 | Below the payment instructions (only if you left the newsletter box unticked) | "…restock alerts?" with **Yes, add me** naming your email |
| 4.8 | Use a first-order code from 2.9 with a **different** email at checkout | Refused: "sent to a different email address" |

## 5. Confirmation email — must be a NEW one

| # | Do | Pass |
|---|---|---|
| 5.1 | Open it | Logo renders, not a broken image |
| 5.2 | 🔴 Read the item lines | A 10-pack reads **"— 10-pack × 1"** at the **pack** price. NOT "× 1 · $2.65" |
| 5.3 | 🔴 A powder line | Reads **"— 1 g"**, never "10-pack" or "10 units" |
| 5.4 | 🔴 Add the item prices up | They equal the total |
| 5.5 | Shipping + tax lines | Match what checkout showed |
| 5.6 | Shipping on the email | The carrier price you picked. **Not $25** unless checkout itself said it couldn't get live rates |

## 6. Admin (hard-reload first)

| # | Do | Pass |
|---|---|---|
| 6.1 | /admin → Orders | Your test order is listed |
| 6.2 | Status badges | **UNFULFILLED is bright yellow, black text** |
| 6.3 | Expand the row | Items read as packs and grams, same as the email |
| 6.4 | **Mark paid**, then **Not paid** | Both work |
| 6.5 | Open **Ship** | Rates load. **Do not buy a label** |
| 6.5a | In Ship → **Delivery address → Edit**, add a unit number, **Save address** | Saves. Rates are **cleared and re-quoted**. Province cannot be changed. A postal code from another province is refused |
| 6.5b | Expanded row → staff note box: type a note, save, reload | Note is still there. Labelled **"not shown to the customer"**. Row shows a ✎ marker. Check it does **not** appear on the customer's own account page |
| 6.5c | Expanded row → email trail | Order confirmation listed. **Resend** it and a new copy arrives at your address |
| 6.6 | **Cancel** the order | Confirm box lists consequences; becomes CANCELLED |
| 6.7 | The cancelled row | Red **Delete** button appears |
| 6.8 | **Delete** | Warns it cannot be undone; order disappears |

## 6b. Admin — other tabs

| # | Do | Pass |
|---|---|---|
| 6b.1 | Messages → **Form inquiries** → send yourself a message from `/contact` first | It appears. **✉ Reply by email** opens a draft addressed to you with "Re: …" and your message quoted. **Reply in Gmail ↗** opens the same in a new tab. Either one marks it read |
| 6b.2 | Emails → the Abandoned-cart card → **Turn off**, then **Turn on** | Asks before turning off; shows Off, then On. 🔴 **Leave it ON** unless Kristine says otherwise |
| 6b.3 | Reports → **By product** | Every product listed, including ones with zero sales. Revenue and cards are **not** $0 on a day with orders |
| 6b.4 | Users → **+ Add user** without choosing a role | **Refused** ("Choose a role…"). Don't create real accounts; cancel |
| 6b.5 | Campaigns → **Send test to myself** | One email arrives, subject starts **[TEST]**. 🔴 **Never press "Send to N subscribers"** |
| 6b.6 | On a phone: Orders, Customers, Subscribers | Rows become cards; the stat boxes sit **two across**, not one per row |

## 7. Blog

| # | Do | Pass |
|---|---|---|
| 7.1 | `7ohyea.ca/blog` | Articles listed, each with its own photo |
| 7.2 | Open one | Real text and headings, no raw `<p>` tags on screen |
| 7.3 | Page through (`Next ›`) | 10 per page; page 2 shows different articles |

## 8. Inform Kyle

These need him — each costs money or touches a real customer:

- Buy a real label and check it **prints correctly on the 4×6 printer**
- The **"your order has been processed"** email, and whether its **Purolator
  tracking link opens a real tracking page** (not a login screen)
- Re-quote a real order in ClickShip against what checkout charged
- Tracking added **after** an order is marked shipped (Orders → expand →
  SHIPMENT). Saving it emails the customer, so only on a real order

## When you are done

Send Kristine: the order numbers you cancelled, the two photos from §1, the
shipping prices from 4.3, and the **row number** of anything that failed, with
a screenshot.
