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
Parcel          9 × 6 × 2 in  (22.86 × 15.24 × 5.08 cm)
Billed weight   1 lb — box measures 0.78 lb, contents weigh 0.55 lb (1 pack)
```

**Pass:** parcel reads `9 × 6 × 2 in`, billed weight `1 lb`, no orange warning.

## 2. Storefront

| # | Do | Pass |
|---|---|---|
| 2.1 | Open `7ohyea.ca` | Age gate appears; pass it; it does not return on the next page |
| 2.2 | Tap the **×** on the red notice bar | Gone. Reopen the browser — still gone |
| 2.3 | Scroll the home page | No large blank gaps; every product row fully visible |
| 2.4 | Open **Shop**, use both dropdowns | No combination gives an empty grid |
| 2.5 | Check the dispatch timer | Words, not a clock: "order and pay within 9h 43m 38s" |

## 3. Product page

| # | Do | Pass |
|---|---|---|
| 3.1 | Open a tablet, click through pack sizes | Price updates; nothing cut off |
| 3.2 | Open a **powder** (e.g. 81%) | Sizes read **"0.5 g", "1 g"** — never "5-pack" |
| 3.3 | A faded pack tile, if present | Says sold out, cannot be added |
| 3.4 | Add to cart | Cart count goes up |

## 4. Checkout

| # | Do | Pass |
|---|---|---|
| 4.1 | Enter only `V9T` as the postal code, continue | **Refused**, message shows the full shape (V9R 1A1) |
| 4.2 | Fill in everything incl. **phone** and full postal code | Shipping options appear |
| 4.3 | 🔴 **Write down every shipping price shown** | — |
| 4.4 | Check the services | Canada Post **Xpresspost**, Purolator **Express**, UPS **Standard** |
| 4.5 | If rates fail | Press **Try again**; report if it still fails |
| 4.6 | Place the order (e-Transfer) | Payment instructions with copy buttons. Note the order number |

## 5. Confirmation email — must be a NEW one

| # | Do | Pass |
|---|---|---|
| 5.1 | Open it | Logo renders, not a broken image |
| 5.2 | 🔴 Read the item lines | A 10-pack reads **"— 10-pack × 1"** at the **pack** price. NOT "× 1 · $2.65" |
| 5.3 | 🔴 A powder line | Reads **"— 1 g"**, never "10-pack" or "10 units" |
| 5.4 | 🔴 Add the item prices up | They equal the total |
| 5.5 | Shipping + tax lines | Match what checkout showed |

## 6. Admin (hard-reload first)

| # | Do | Pass |
|---|---|---|
| 6.1 | /admin → Orders | Your test order is listed |
| 6.2 | Status badges | **UNFULFILLED is bright yellow, black text** |
| 6.3 | Expand the row | Items read as packs and grams, same as the email |
| 6.4 | **Mark paid**, then **Not paid** | Both work |
| 6.5 | Open **Ship** | Rates load. **Do not buy a label** |
| 6.6 | **Cancel** the order | Confirm box lists consequences; becomes CANCELLED |
| 6.7 | The cancelled row | Red **Delete** button appears |
| 6.8 | **Delete** | Warns it cannot be undone; order disappears |

## 7. Blog

| # | Do | Pass |
|---|---|---|
| 7.1 | `7ohyea.ca/blog` | Articles listed, each with its own photo |
| 7.2 | Open one | Real text and headings, no raw `<p>` tags on screen |

## 8. Kyle only

- Buy a real label and check it **prints correctly on the 4×6 printer**
- The **"your order has been processed"** email, and whether its **Purolator
  tracking link opens a real tracking page** (not a login screen)
- Re-quote a real order in ClickShip against what checkout charged

---

## Reporting

Send: **the number** (e.g. 5.2), **a screenshot**, **the order number** if any,
and **expected vs actual**.

⚠️ Crop out any password or API key before screenshotting. Keys pasted into chat
have had to be replaced twice here.

⚠️ Re-check against **"fresh, not frozen"** above before reporting. Most faults
raised so far were correct fixes checked against an old email or an old order.
