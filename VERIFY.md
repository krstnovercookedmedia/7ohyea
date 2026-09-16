# How to check whether a change is actually live

Written 2026-09-16, after a fix was reported as "still the same as before" when
it was deployed and correct. There was no way to tell the two apart from any
screen, so the only way to answer was to re-quote parcel sizes by hand in
ClickShip until one matched.

**Three different things can be true when something looks unfixed, and they have
completely different fixes.** Work through them in order — each step rules one
out, and stopping at the first one that fails saves the rest.

1. The change never deployed.
2. The change deployed, but something in the hosting environment overrides it.
3. The change is live, and you are looking at a **frozen copy** of the old one.

That third one catches people every time and is explained at the bottom.

---

## Step 1 — Is the deploy live?

**Vercel → the `7ohyea` project → Deployments.**

The top row should be:

- **Status: Ready** (not Building, not Error)
- **Target: Production**
- **Branch: `clean-main`**
- a commit message describing the change you are looking for

If the top row is **older than the change**, nothing else in this document
matters — the code is not on the site. Two reasons that happens:

- **It is still building.** Wait 2–3 minutes and reload.
- 🔴 **The GitHub link silently broke.** This has happened before on this
  project: pushes stop producing deployments with **no error anywhere** — no
  failed build, no queued build, and the project page still shows the repo as
  connected. The fix is **Vercel → Settings → Git → disconnect, reconnect, then
  push once** (reconnecting on its own does not create a deployment).

## Step 2 — Is the setting what you think it is?

A deploy puts the **code** live. It does not change **environment variables**,
and a variable always wins over the code that reads it. A value set once months
ago and forgotten is invisible on every screen in the store.

**`/admin/dev` → Shipping → `Run check`** and **`Check ClickShip`** print what
is actually being sent to the carriers, including:

```
Ships from      3206 Arrowsmith Rd, Nanaimo BC V9T 5V3, CA
Parcel          9 × 6 × 2 in  (22.86 × 15.24 × 5.08 cm)
Billed weight   1 lb — box measures 0.78 lb, contents weigh 0.55 lb (1 pack)
```

⚠️ **Read the values, not just the red text.** This screen used to report only
which fields were *empty*, never what the filled-in ones *said* — which is how
`SHIP_FROM_COUNTRY` sat at `Canada` instead of `CA` for a day while every
Purolator booking was refused, and how the parcel went out at the wrong size
with nothing anywhere showing it. A check that reports only absences cannot
find a wrong value.

If a line here is wrong, the fix is an environment variable in Vercel **plus a
redeploy** — env vars do not reach a deployment that already exists.

## Step 3 — Are you looking at a frozen copy?

🔴 **This is the most common reason a correct fix looks broken.** Some things
are written once and never change again:

| Thing | Frozen? | How to check it properly |
|---|---|---|
| **An email already in an inbox** | **Yes — forever** | The wording, the receipt and every link were baked in when it was sent. A fix can never reach it. **Send yourself a new one.** |
| **The shipping charge on an order** | **Yes** | It was priced at checkout and stored. Re-quoting an old order proves nothing. **Do a fresh checkout.** |
| **The admin panel in an open tab** | Yes, until reloaded | It is a single-page app still running the old code. **Ctrl/Cmd + Shift + R.** |
| **An email template saved in /admin → Emails** | Yes | A saved template **overrides the code**, so the change deploys and nothing happens. Hit **Reset to default**. |
| A page on the site | No | Reload it. |
| The admin panel's data | No | It reloads on every visit. |

---

## The shipping parcel, specifically

The question "is the parcel the right size?" is answered by **Step 2**, in ten
seconds, on the `Run check` screen. It should read `9 × 6 × 2 in`.

The question "is the customer being charged the right amount?" needs a **fresh
checkout** — put something in the cart, enter a real address, and read the rate
on the cart page. An existing order cannot answer it, because its shipping
price was frozen the moment it was placed.

⚠️ **Orders placed before a rate change keep the old price**, and that is
correct behaviour, not a bug: the customer agreed to that figure. If the label
now costs less than they paid, the difference is a refund decision, not a
software one.
