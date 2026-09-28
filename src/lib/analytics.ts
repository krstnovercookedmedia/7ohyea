/**
 * Google Analytics 4 and Google Search Console, both switched on by an
 * environment variable and INERT until one is set.
 *
 * Owner, 2026-09-28: *"Can we add search console and GA4?"*. The immediate
 * reason is the writing tool — BabyLoveGrowth reads traffic from Search Console
 * *and* GA4, so its dashboard reports nothing at all for this store until both
 * exist, which is the "traffic doesn't show up" half of that message.
 *
 * ## Why an env var and not `SITE.tracking`
 *
 * `src/config/site.ts` already has a generic `tracking: { src, inline }` hook,
 * and GA4 could be pasted into it. It isn't, for one reason: that is a **code
 * change**, so switching analytics on needs a developer, a commit and a review
 * — for a value the owner reads off a Google screen. An env var is a field in
 * Vercel. Both need a redeploy (`NEXT_PUBLIC_*` is inlined at build time), so
 * the deploy is not the difference; who can do it is.
 *
 * ⚠️ The generic hook stays for anything else (Meta Pixel, LeadJourney). This
 * module is deliberately narrow: it knows what a GA4 id looks like, which is
 * the whole point of validating rather than interpolating.
 *
 * ⚠️ **Import-free**, because the component that reads it renders in the root
 * layout on every page. Same rule as `shippingRates.ts` / `fx.ts`.
 */

/**
 * A GA4 measurement id, or null.
 *
 * 🔴 **The SHAPE is checked, and that is not fussiness.** Three values reach
 * this field in practice and only one of them works:
 *   - `G-XXXXXXXXXX` — a GA4 measurement id. The only thing `gtag/js?id=` can
 *     be given.
 *   - `UA-123456-1` — a Universal Analytics property. UA stopped processing
 *     data in 2023, so this loads a script, sets cookies, collects **nothing**,
 *     and reports no error anywhere. It is the one failure that looks exactly
 *     like success from inside the site, and it is a plausible paste because
 *     the two ids sit side by side in old documentation.
 *   - `GTM-XXXXXXX` — Google Tag Manager, a different product with a different
 *     snippet. Loaded this way it silently does nothing.
 * A wrong value is therefore worse than none: nobody would look again for
 * weeks. Refusing it keeps the site in the state the owner can see — no
 * analytics — rather than a state that only Google can see.
 *
 * ⚠️ Uppercased, because the id is case-insensitive to Google and a lowercased
 * paste is otherwise refused for a reason nothing on screen could show.
 */
export function gaMeasurementId(env: Record<string, string | undefined> = process.env): string | null {
  const raw = String(env.NEXT_PUBLIC_GA_ID || '').trim().toUpperCase();
  return /^G-[A-Z0-9]{6,20}$/.test(raw) ? raw : null;
}

/**
 * The Search Console `<meta>` verification token, or null.
 *
 * ⚠️ **This is the URL-PREFIX route, and it is the second-best one.** A
 * **Domain property** (`7ohyea.ca`) is verified by a DNS TXT record at the
 * registrar and covers the apex, `www` and every subdomain at once — which
 * matters here more than usual: every ranking URL in the Search Console
 * exports is on `www.7ohyea.ca` while `sitemap.ts` and every canonical tag
 * commit to the apex, so a URL-prefix property verified on one host treats the
 * other's traffic as outside itself and splits the data at the moment it is
 * most needed. See the `HOST_REDIRECTS` note in CLAUDE.md.
 *
 * It exists anyway because it needs no registrar access, and a tag on the page
 * costs one line and nothing at runtime.
 *
 * 🔑 The token is the CONTENT value — the part inside `content="…"` — not the
 * whole `<meta>` tag Google shows on screen. A pasted tag is refused rather
 * than being emitted nested inside another one, which renders as broken markup
 * that validates nowhere.
 */
export function googleVerificationToken(env: Record<string, string | undefined> = process.env): string | null {
  const raw = String(env.GOOGLE_SITE_VERIFICATION || '').trim();
  if (!raw || /[<>"\s]/.test(raw)) return null;
  return raw;
}

/**
 * The GA4 bootstrap, as an inline script body.
 *
 * ⚠️ **The id is JSON-encoded into it**, not concatenated. It has already been
 * matched against `/^G-[A-Z0-9]+$/` so nothing hostile can be in it, but this
 * string is injected with `dangerouslySetInnerHTML` and an encoding that
 * depends on a validator three functions away is one edit from being wrong.
 *
 * 🔑 `send_page_view` is left at its default. Next's client-side navigation
 * does not reload the document, so in-app page views would need a route
 * listener — deliberately not built: the question being answered is "does this
 * site get traffic", which the landing view answers, and a half-wired
 * pageview hook that double-counts is worse than one that undercounts.
 */
export function gaSnippet(id: string): string {
  const q = JSON.stringify(id);
  return `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config',${q});`;
}
