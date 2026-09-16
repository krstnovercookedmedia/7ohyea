# 7OHYEA — tester's checklist

For whoever is clicking through the site to check it works. No technical
knowledge needed. Work top to bottom; each section says what to do and what a
**pass** looks like.

---

## Before you start

**This is the real, live store.** Nothing here is a practice copy, so:

- 🔴 **A test order is a real order.** It appears in /admin, it counts in
  Reports, and if it is marked paid it counts as revenue. **Cancel every test
  order when you are done with it**, and tell Kristine which order numbers were
  tests.
- 🔴 **Do NOT press "Buy label" on a test order unless you are told to.** That
  spends real postage money on Kyle's carrier account — roughly $20–35 a click,
  and it is not automatically refundable once the label is scanned.
- Use **your own real address** at checkout. A made-up one gets no shipping
  rates, and you will report a fault that is not there.
- Do not complete a real payment. Placing the order is the end of the test.

**What you need:** a phone, a computer, the /admin login, and access to an email
inbox you can read.

### The golden rule: fresh, not frozen

Some things are written once and never change again. Checking one of those will
show you the **old** version no matter what has been fixed:

| If you are checking… | Don't | Do |
|---|---|---|
| Email wording or a receipt | Open an email you already have | **Trigger a new one** |
| A shipping price | Re-open an old order | **Do a fresh checkout** |
| Anything in /admin | Use a tab you left open | **Ctrl/Cmd + Shift + R** first |

If something looks unfixed, re-check it this way **before** reporting it.

---

## 1. The storefront on a phone

About 99% of customers are on a phone, so test there first.

| # | Do this | Pass looks like |
|---|---|---|
| 1.1 | Open `7ohyea.ca` | Age gate appears. Pass it. It does **not** come back on the next page |
| 1.2 | Look at the top of the page | Red notice bar about prices/tax. It **pulses gently**. There is a clear **×** on it |
| 1.3 | Tap the × | Bar disappears. Close the browser, come back — **it stays gone** |
| 1.4 | Scroll the home page | No big blank gaps. Every product row is fully visible, not half-invisible |
| 1.5 | Tap **Shop** | A product is visible **without scrolling** |
| 1.6 | Check the dispatch timer on /shop | Reads like "Ships today · order and pay within 9h 43m 38s" — **words, not `09:43:38`** |
| 1.7 | Use the two dropdowns (category + strength) | No combination gives an empty grid |
| 1.8 | Tap the bottom bar: Shop / Cart / Account / Menu | All four work. The bar never covers a button |

## 2. A product page

| # | Do this | Pass looks like |
|---|---|---|
| 2.1 | Open any tablet product | Photo, price, pack-size tiles |
| 2.2 | Tap through the pack sizes | Price updates. Nothing is cut off at the edge of the screen |
| 2.3 | Look for a greyed-out pack tile | If one is faded, it says sold out and **cannot** be added |
| 2.4 | Open a **powder** product (e.g. 81% powder) | Sizes read **"0.5 g", "1 g"** — **never** "5-pack" or "10-pack" |
| 2.5 | Scroll down past the buy button | A sticky buy bar appears at the bottom |
| 2.6 | Add to cart | Button confirms, cart number goes up |

## 3. Checkout — the important one

| # | Do this | Pass looks like |
|---|---|---|
| 3.1 | Go to Cart, Continue to checkout | Address form |
| 3.2 | Type only the first 3 letters of a postal code (e.g. `V9T`) and try to continue | **Refused**, with a message showing the full shape (like V9R 1A1) |
| 3.3 | Fill in name, email, **phone**, street, city, province, full postal code | Shipping options appear within a few seconds |
| 3.4 | 🔴 **Write down every shipping price shown** | Report these — they are what we are checking |
| 3.5 | Check which carriers appear | Canada Post, Purolator and/or UPS. **Purolator should be "Express"**, Canada Post "Xpresspost", UPS "Standard" |
| 3.6 | If it says rates could not be fetched | Press **Try again**. Report if it still fails |
| 3.7 | Look at the unit/apartment field label | Says it goes on the shipping label. The notes field says it does **not** |
| 3.8 | Place the order (e-Transfer) | Payment instructions appear with copy buttons |
| 3.9 | Note the order number | You will need it below |

## 4. The order confirmation email

🔴 **Check a NEW email, not one you already had.**

| # | Do this | Pass looks like |
|---|---|---|
| 4.1 | Open the confirmation email | Logo at the top, not a broken image |
| 4.2 | 🔴 **Read the item lines** | A 10-pack reads **"— 10-pack × 1"** with the **pack** price. **NOT "× 1 · $2.65"** |
| 4.3 | 🔴 Check a powder line | Reads **"— 1 g"**, never "10-pack" or "10 units" |
| 4.4 | 🔴 Add the item prices up | They must equal the total at the bottom |
| 4.5 | Check the shipping and tax lines | Match what checkout showed |

## 5. The admin panel

Reload it with **Ctrl/Cmd + Shift + R** first.

| # | Do this | Pass looks like |
|---|---|---|
| 5.1 | Open /admin → Orders | Your test order is there |
| 5.2 | Look at its status badges | **UNFULFILLED is bright yellow with black text** and stands out |
| 5.3 | Expand the order row | Items read the same as the email — packs and grams, not singles |
| 5.4 | Press **Mark paid** | Status changes to PAID |
| 5.5 | Press **Not paid** | Goes back to pending |
| 5.6 | Open the **Ship** modal | Rates load. **Do not buy a label** unless told to |
| 5.7 | Close it, press **Cancel** on the order | Confirm box lists what happens. Order becomes CANCELLED |
| 5.8 | Look at the cancelled row | A red **Delete** button is now there |
| 5.9 | Press Delete | Warns it cannot be undone. Order disappears |

## 6. Shipping setup check — no order needed

**/admin/dev → Shipping → `Run check`**, then **`Check ClickShip`**.

🔴 **Photograph these two lines and send them:**

```
Parcel          9 × 6 × 2 in  (22.86 × 15.24 × 5.08 cm)
Billed weight   1 lb — box measures 0.78 lb, contents weigh 0.55 lb (1 pack)
```

**Pass:** the parcel reads **9 × 6 × 2 in** and billed weight is **1 lb**.
**Fail:** any other size, a billed weight above 1 lb, or an orange warning line.

## 7. Blog

| # | Do this | Pass looks like |
|---|---|---|
| 7.1 | Open `7ohyea.ca/blog` | Articles listed, each with its own photo (not 39 copies of one) |
| 7.2 | Open an article | Real text, headings, no raw `<p>` tags on screen |
| 7.3 | /admin → Blog | Same articles. Drafts marked as drafts |

## 8. Things that need Kyle, not you

Flag these to him rather than testing them yourself — each costs money or
touches a real customer:

- Buying a real shipping label and checking it **prints at the right scale on
  the 4×6 printer**
- The **"your order has been processed"** email and whether its **Purolator
  tracking link opens a real tracking page** (not a login screen)
- Re-quoting a real order in ClickShip to compare against what checkout charged

---

## How to report

For anything that fails, send:

1. **Which number above** (e.g. "4.2")
2. **A screenshot** — it is worth more than a description
3. **Phone or computer**, and roughly how wide the screen is
4. **The order number**, if there is one
5. **What you expected vs what happened**

⚠️ **Don't send passwords, API keys, or anything from a settings screen in a
chat.** If a screenshot would include one, crop it out. Keys pasted into chat
have had to be replaced twice on this project.

⚠️ **Before reporting, re-read "fresh, not frozen" at the top.** Most reports so
far have been correct fixes checked against an old email or an old order.
