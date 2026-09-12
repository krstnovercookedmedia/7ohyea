# Supabase Auth email templates

🔴 **These are NOT sent by our code.** Everything in `src/lib/email.ts` goes out
through Resend and is wrapped by `emailWrapper()`. The five emails here are sent
by **Supabase Auth** — password reset, signup confirmation, invite, magic link,
email change — and Supabase renders them from templates stored in its own
dashboard, not from this repo.

So a change to `emailWrapper()` does **nothing** to these, and that is exactly
how they came to look like a different company's mail: the order confirmations
carried the logo and a password reset arrived as bare Times New Roman on white.

**These files are the source of truth for what should be pasted in.** They
cannot be deployed — there is no API that sets them — so they are kept here to
be copied, and so the next person editing the brand can see there is a second
set of emails to edit.

## Where to paste them

Supabase → **Authentication → Emails → Templates** → pick the template in the
left-hand list → paste the file's whole contents into the message body → Save.
One at a time; there is no bulk import.

| File | Supabase template | When it is sent |
|---|---|---|
| `confirm-signup.html` | Confirm signup | Someone registers on `/account/register` |
| `reset-password.html` | Reset Password | "Forgot password" on `/account/forgot-password` |
| `invite.html` | Invite user | `admin.inviteUserByEmail` — the Wix member migration |
| `magic-link.html` | Magic Link | Not used by the storefront today; styled so it can't arrive unbranded if it ever is |
| `change-email.html` | Change Email Address | A customer edits their email in `/account` → Profile |

## Rules these all follow

- ⚠️ **`{{ .ConfirmationURL }}` is Go template syntax and the spaces inside the
  braces matter.** `{{.ConfirmationURL}}` also works; `{{ ConfirmationURL }}` and
  `{{ .confirmationUrl }}` do not, and Supabase renders the unresolved text
  straight into the email rather than failing — so the customer receives a
  literal `{{ ConfirmationURL }}` where the link should be.
- 🔴 **The link is rendered as a button AND as a plain URL underneath.** Some
  clients strip the `href` off a styled anchor, and a reset email whose only
  link is dead has no recovery path — the customer cannot even copy the address
  out. The visible URL is the fallback.
- **The logo is an absolute URL on `7ohyea.ca`** (`/logo-email-mark.png`). A
  relative path resolves against nothing outside the site. It also means these
  templates 404 their logo during any future DNS move, the same trap
  `EMAIL_LOGO_URL` exists for on our side — except there is no override here, so
  do not repoint the domain without remembering these.
- 🔑 **The `<img>` carries its own `color`/`font-size`/`font-weight`.** Most
  clients block remote images by default and render the `alt` text using the
  tag's own inline styles, so styling it turns a broken-image box into a legible
  red `7OHYEA` wordmark. Do not "tidy" those properties off an image.
- **The header ground is white, not brand red.** The disc in the mark is
  `#de403f` and the brand red is `#df413f` — one step apart on two channels,
  below the threshold of vision — so on a red band the disc vanishes and leaves
  a white cross floating in a rectangle. Same reasoning as `emailWrapper()`.
- **No loyalty promises, no discount codes, no marketing.** These are
  transactional emails; CASL's implied-consent reasoning does not need to be
  invoked for them and should not be put at risk by adding an offer.
