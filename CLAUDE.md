# 7OHYEA — context for Claude Code sessions

Read this first. It's the working context for continuing development on this
storefront (**for launch day itself see `CUTOVER.md`** — the ordered runbook with
its go/no-go gates; for migrating the old Wix customers see `LAUNCH.md`; for
sale-transfer/ownership steps see `HANDOFF.md`; first-time service setup is in
`SETUP.md`; branch and deploy mechanics are in `DEPLOY.md`).

## Stack
- Next.js 16 (App Router) · React 19 · TypeScript · plain CSS (no framework)
- Supabase (Postgres + auth, RLS) — project id `gqyvpfdxczvzevughqkx` (ca-central-1)
- Resend (transactional email)
- Vercel hosting — GitHub repo `krstnovercookedmedia/7ohyea` (transferred from
  `krstnsclsn` 2026-08-18 — see Integrations), Vercel project **7ohyea**
- Zustand cart store

## Workflow (IMPORTANT)
- **Push straight to `clean-main`. Do NOT open PRs.** That part is unchanged.
- **There is ONE branch: `clean-main`.** Vercel deploys it on every push, same
  as it always has. Nothing is gated.
- **The staging split is built but switched off**, on purpose — the owner wants
  it for after the client handoff, not before. `.github/workflows/promote.yml`
  is dormant (manual `workflow_dispatch` only, no automatic trigger).
  `DEPLOY.md` has the two steps to turn it on. Don't treat the unused workflow
  as a loose end to tidy.
  🔴 **`production` EXISTS AGAIN and is STALE — read before touching Vercel.**
  It was recreated by the promote workflow on 2026-09-30 at `9bbf2cd`, when the
  owner said the handoff was done, and the Vercel Production Branch was **never
  switched** to it (production kept serving `clean-main` — the
  `seo.redirect.drift` alert of 2026-10-13 came from a later commit). So it now
  sits dozens of commits behind. **Run the promote workflow BEFORE pointing
  Vercel at it**, or the cutover rolls the live site back to 30 September.
  (History: the owner deleted it 2026-08-08; the paragraph below explains why a
  stale one is dangerous, and it applies to this one exactly.) Note for future sessions: the sandbox's
  git proxy refuses delete pushes and the GitHub MCP has no branch-delete tool,
  so branch deletion is always an owner action from here.
  🔴 **Its absence is the point, not an oversight.** A `production` branch
  that exists but sits behind `clean-main` will roll the live site *backwards*
  the moment Vercel is pointed at it, and the fast-forward guard can't catch it
  because nothing is being promoted — the cutover itself is the regression.
  That nearly happened: `production` sat at `bc9cfa5` while six commits landed,
  with the docs still asserting "same commit, so flipping changes nothing".
  A branch that doesn't exist can't be stale, and the first promotion always
  creates it current. If one ever exists again, check
  `git rev-list --count origin/production..origin/clean-main` (must be `0`)
  before believing a cutover is safe.
  History, if it's ever wanted back: auto-promote-on-green-CI lived in
  `promote.yml` at `c567c1c` and worked (verified firing on its own push);
  it was removed at the owner's request.
- **`npm run build` must pass before every push** regardless. CI reports after
  the push, so the local build is the fastest gate; once the Vercel setting is
  flipped, a bad push costs a staging deploy instead of a live one.
- CI (`.github/workflows/ci.yml`) runs `tsc --noEmit`, `eslint src`, `npm test`,
  the build, and the **Playwright checkout smoke suite** (`npm run test:e2e`,
  `e2e/checkout.spec.ts` — real Chromium at desktop and phone width, driving the
  journey from age gate to payment options and stopping before submit). Every
  unit test checks a pure function; that suite is the only thing that can tell
  you a customer can actually add to cart and reach a payment screen.
  🔴 **It had been RED since 2026-09-06 and nobody noticed** — repaired
  2026-09-10. Four failures, both of them stale tests rather than site faults:
  the shop-grid test still pressed an "Add to cart" the card deliberately no
  longer has (browse-only, see Product cards), and the packaging test still
  matched copy that `ec5436a` had reworded. So through launch week the one
  check that a customer can reach a payment screen was reporting nothing.
  **A test asserting removed behaviour has to be rewritten in the same change
  that removes it**, or the suite goes red and then goes unread. Three traps
  came out of the repair, all reusable:
  - ⚠️ **Never locate a button by an accessible name that its own success
    changes.** `getByRole('button', { name: /^Add to cart · \$/ })` stops
    matching the instant the label becomes "Added to cart ✓", so it can only
    report the button as missing or unchanged — it looked exactly like a dead
    Add to cart while the item was in fact landing in the cart. Locate by CSS
    (`.buy-row button.btn-primary`) and assert on the text.
  - ⚠️ **`/shop` re-renders its whole grid when `/api/products` lands** (~7s
    here, since there are no credentials and the call waits out its timeout),
    and a click on a node React then replaces is silently lost. The nav click
    is wrapped in `expect(...).toPass()` for that reason. **Waiting for the
    response instead makes it worse** — measured, it pushed the test past the
    30s budget. `test.slow()` covers the remainder.
  - ⚠️ The confirmation label lasts **1400ms**, so assert inside that window.
  **`eslint src` is expected to exit 0** — keep it that way, since
  a permanently-red pipeline is one nobody reads. `react-hooks/set-state-in-effect`
  is deliberately set to `warn` in `eslint.config.mjs` (28 pre-existing hits on
  idiomatic mount-flag / reset-on-param-change effects); every other rule is an
  error, so a new class of failure fails the build instead of joining the noise.
  Clearing those warnings is optional cleanup, not a blocker.
  CI also runs **`npm audit --omit=dev --audit-level=high`**. Production deps
  only: a dev-only advisory is not something a customer can reach, and failing
  the pipeline on one trains people to ignore it. 0 vulnerabilities as of
  2026-09-22.
  🔴 **This step runs BEFORE `tsc`, `eslint`, the tests and the build, so when
  it trips NOTHING ELSE RUNS** — the whole job fails in ~25 seconds and the
  email says "All jobs have failed", which reads as the commit having broken
  everything. **Read the log before believing that.** It happened three
  commits running on 2026-09-20/22 and none of them was the cause.
  🔑 **This is the one gate that can go red with nobody touching the repo**,
  because the advisories are published upstream. That time it was `next`
  (**critical**, two RCEs — one of them the Image Optimization API on AVIF,
  which this store reaches through `next/image` + `remotePatterns`) and
  `sharp` (**high**, libheif). Both fixes were patch bumps *already inside the
  `^` ranges in `package.json`*, so the fix was `npm update next sharp` and a
  **lockfile-only** diff — no version ranges moved, and `git diff --stat`
  showing only `package-lock.json` is what confirms it.
  ⚠️ **Do not reach for `npm audit fix` blind, and do not raise
  `--audit-level`.** Name the packages, then re-run `tsc` / `eslint` / `npm
  test` / `npm run build`: a Next patch bump is still a framework upgrade, and
  the audit step passing is not evidence the site does.
- Running the e2e suite in the sandbox: `npm run build` first (Playwright starts
  `next start`, not `next dev` — dev mode hides bundling/SSR problems and the
  admin panel doesn't even hydrate under it here), then
  `PW_CHROMIUM_PATH=/opt/pw-browsers/chromium npm run test:e2e`.
  The image's Chromium build doesn't match what npm Playwright wants, and
  `playwright install` is not available. No Supabase credentials needed — the
  catalogue falls back to the bundled `PRODUCTS` constant, which is also what
  makes the run deterministic.
  🔴 **Use the UNVERSIONED `/opt/pw-browsers/chromium`, not a numbered path.**
  This line said `chromium-1194/chrome-linux/chrome` until 2026-11-04, when the
  image had moved to **1243** and that path simply did not exist — so every
  browser check died with *"Failed to launch chromium because executable
  doesn't exist"*, which reads as Playwright being broken rather than as a
  stale note. The unversioned path is a stable alias and survives the next
  bump; **a version number written down here goes stale silently.**
- Site config values (loyalty, page copy) live in the `site_content` table and
  are a DB update, not a deploy — they take effect immediately. **Page content was
  removed 2026-08-18** (owner's call): loyalty lives in `/admin` → Loyalty, and
  the page copy (`home_*`, `about_*`) is no longer editable from the admin at all.
  Changing it is a code change to the fallbacks in `src/app/page.tsx` /
  `src/app/about/page.tsx`, or a direct `site_content` UPDATE.
- DB schema changes go in `supabase/migrations/` **and** must be applied to the
  live database (via the Supabase MCP `apply_migration`). A committed migration
  that wasn't applied will silently do nothing in prod.

## Integrations a session needs
Connect these to the Claude account before working:
- **GitHub** — repo `krstnovercookedmedia/7ohyea` (read/write). **Transferred from
  `krstnsclsn` on 2026-08-18.** The repo id is unchanged (1265970289) and GitHub
  redirects the old path, so a remote still pointing at `krstnsclsn/7ohyea` keeps
  working — do not rely on that. Two things it does NOT fix, both of which cost
  hours on the day of the transfer:
  - **The Vercel Git link broke silently.** Vercel's GitHub App is installed
    per-account, so the transfer left it without access. Pushes stopped producing
    deployments with **no error anywhere** — no failed build, no queued build, no
    warning in the dashboard, and the project page still showed the repo as
    connected. Four commits sat undeployed for 21 hours. The fix was
    disconnecting and reconnecting Git in Vercel → Settings → Git, then pushing
    once (reconnecting alone does not create a deployment).
    🔴 **IT HAS HAPPENED AGAIN — 2026-10-12, and the symptom is `git_info_fail`.**
    The last READY production deployment is **`f9abaa7`**; `cd1948f` produced
    **no deployment record at all**, and `05905bb` is `state: ERROR` with
    `errorCode: "git_info_fail"`, three seconds after `buildingAt`. That is
    Vercel failing to read the repository, not the build failing — there are no
    build events to read, and `npm run build` passes locally on that exact
    commit.
    🔑 **So "it is pushed" is NOT "it is live", and this is the second time that
    gap has cost real work.** Two commits' worth of SEO fixes — the canonical
    tags on `/`, `/about` and `/privacy`, and `/api/cron/redirect-watch` — were
    reported as shipped and were not on the site, which turned an accurate
    external audit finding into one that was dismissed as stale.
    ⚠️ **CHECK THE DEPLOYMENT AFTER A PUSH** when anything externally observable
    depends on it: `list_deployments` filtered to `target: production`, and read
    `state` and `githubCommitSha` on the newest row. The alias is unchanged
    while this is broken, so the live site looks completely healthy.
    ⚠️ **A session here cannot fix it** — the remedy is in the Vercel dashboard
    (Settings → Git, disconnect and reconnect, then push once), and the MCP's
    project/deployment write calls are approval-gated from the sandbox.
    ✅ **RECOVERED by 2026-10-13, and the PROOF came from the owner's inbox
    rather than from Vercel.** A `seo.redirect.drift` alert arrived carrying the
    exact message and detail shape of `/api/cron/redirect-watch` — a route that
    **did not exist before `cd1948f`** — so production is running that commit or
    later. ⚠️ That is all it proves: it says nothing about whether `05905bb`
    (the JSON-LD) is live, because that commit added no observable alert. Read
    `list_deployments` for the newest `state: READY` sha before claiming more.
    🔑 **A feature that reports on itself is how a deployment got verified with
    no access to the deployment platform**, which is worth remembering the next
    time the Vercel MCP is unreachable or approval-gated.
  - 🔴 **A PR MERGED FROM GITHUB IS "BLOCKED" BY VERCEL, NOT FAILED (2026-11-28).**
    Merging a PR creates a merge commit AUTHORED BY WHOEVER MERGED — here the
    GitHub user **OvercookedMedia** — and Vercel deploys private-repo commits
    only when the commit author is a team member *with their GitHub linked*
    ("…does not have a Vercel account linked to their GitHub account"). The
    Vercel member hello@overcookedmedia.com (hello-27770197) exists but has no
    GitHub Login Connection, so PRs #4, #5 and #6 all merged and sat "Blocked".
    Commits authored "Claude" deploy normally, which is why direct pushes and
    PR previews always worked. **Fix, once:** signed in to Vercel as that
    member → Account Settings → Authentication → Login Connections → connect
    GitHub (OvercookedMedia). Until then: Redeploy the blocked deployment by
    hand, or merge with **"Rebase and merge"** so no OvercookedMedia-authored
    commit lands on clean-main.
    ⚠️ **Corrected 2026-12-07 — the member is not hello@.** The team's
    members are 7ohyea@gmail.com (owner), kristine@overcookedmedia.com (GitHub
    `krstnovercookedmedia` linked), **a.fisher93416@gmail.com** (accepted) and
    hello@overcookedmedia.com, whose invitation was **never accepted** (still
    pending), so it cannot hold a login connection. The GitHub account
    OvercookedMedia carries BOTH the a.fisher and hello@ addresses (seen on its
    Settings → Emails page), so the fix that works today is to connect GitHub
    (OvercookedMedia) on the **a.fisher** Vercel login. Done 2026-12-07; whether
    a plain **Merge** now deploys is what the PR that edited this paragraph
    tested — if you can read this and it is not recorded below, check the PR's
    merge commit status (`gh api repos/{owner}/{repo}/commits/{sha}/status`
    reads Vercel's result: "Deployment has completed" vs blocked).
    🔑 This session's Vercel connector is signed in as a.fisher (a plain member
    that sees NO projects), so `list_deployments` is 403; the commit status
    above is the way to read a deployment's outcome from here.
  - **A session scoped to the old owner gets 403s** from the GitHub API on some
    endpoints (`actions/runs`, `commits`) while plain `git fetch`/`push` still
    work over the redirect. That asymmetry reads like a permissions bug; it's the
    transfer.
- **Supabase MCP** — project `gqyvpfdxczvzevughqkx` (apply_migration, execute_sql).
  The **project ref is unchanged by the ownership move**: a transfer-in-place
  keeps it, which is why the anon/service keys and every
  `…supabase.co/storage/…` product image URL still work. Only the *org* it sits in
  changed, and the ref is not derived from the org.
  🔴 **But the owner's Supabase connector can no longer reach it** (found
  2026-08-15). `list_projects` on her account returns only her personal project
  (`meqflvvzbsgkvtimeyqr`, an unrelated one), and `execute_sql` against
  `gqyvpfdxczvzevughqkx` fails with *"You do not have permission to perform this
  action"* — authenticated fine, no access to that project, because it lives in
  **Kyle's org** now. The connector is scoped to organisations the account
  belongs to, and the ref surviving the move says nothing about who can read it.
  **Consequence: a session can no longer verify anything against the live
  database.** Until the connector is re-authorised against Kyle's org, every
  "verified live" claim has to come from the owner running SQL and reporting
  back — assume nothing from the migration folder.
  🔴 **ORG MEMBERSHIP IS NECESSARY AND NOT SUFFICIENT — re-tested 2026-09-22.**
  This note used to say the fix "needs the owner added as a member". She **is**
  a member, and the connector is unchanged: `list_projects` still returns only
  `meqflvvzbsgkvtimeyqr` (org `pfxpfktdbmbbkdplhxdp`, her own), Kyle's org is
  absent from the list entirely, and `execute_sql` against
  `gqyvpfdxczvzevughqkx` still answers *"You do not have permission to perform
  this action"*.
  🔑 **The grant is captured when the connector is AUTHORISED, and joining an
  org later does not widen it.** So the remedy is to disconnect and reconnect
  the Supabase connector and tick Kyle's organisation on the authorisation
  screen — membership only makes that option appear. **Don't re-file this as
  "ask Kyle for access"**: that half is done.
  ⚠️ **The symptom is indistinguishable from having no access at all**, which
  is why it was misdiagnosed: the connector authenticates perfectly and simply
  reports one project, so it reads as an account problem rather than a scope
  problem. `list_projects` is the check — if Kyle's org is missing from it, the
  grant is the fault, whatever the membership says.
- **Vercel MCP** — project **7ohyea**, on **Kyle's team** since 2026-08-14
  (`list_deployments`, `web_fetch_vercel_url` for verifying prod).
  - project id `prj_9hxmq3nsSPKTphmEKZqDTOz0PQ5A`
  - team id `team_8SqHtGMDUsk5d5vZREKJZ7eF`
  A project id is **not** owner-scoped — it survived the transfer, so prefer it
  wherever a call accepts either. The team id **did** change: it was
  `team_nfUQ2WqjGpL7g7xhF5AIX062` under the previous owner. That value is dead,
  not a fallback — anywhere it still appears is a leftover to fix.

## Transactional sending domain: `7ohyea.com` (owner's decision, 2026-09-03)

🔴 **`RESEND_FROM_EMAIL` = `7OHYEA <orders@7ohyea.com>`.** This supersedes both
`emberpeaks.ca` (which the owner has removed from Resend) and the plan to move
sending to `7ohyea.ca` at the cutover. It is a **permanent** answer, not an
interim one, so nothing about email depends on the `.ca` cutover any more —
which is the main reason it is the right call two days out.

**Why `.com` works today when `.ca` does not.** `7ohyea.com` is registered at
**Namecheap** and the owner controls it, so its nameservers can be moved to
Namecheap BasicDNS **unilaterally, right now** — no Wix involvement and no
waiting for propagation on the storefront domain. `7ohyea.ca` is the opposite:
Wix serves its zone (`ns12/ns13.wixdns.net`) and Wix cannot create the `send.`
subdomain MX Resend requires, so `.ca` email is gated on the cutover itself.
⚠️ Registrar and DNS host are different layers, and this domain is the example:
Namecheap holds the registration while **Wix serves the zone**. Wix labelling it
"managed by third party, connected by DNS" means only that Wix did not register
it — it says nothing about who answers queries. An earlier note here assumed
Namecheap's DNS from that label and was wrong.

🔴 **Moving `.com`'s nameservers kills the Wix-managed `.com` → `.ca` redirect,
and the replacement must go in the SAME pass.** `7ohyea.com` currently forwards
to `.ca` through Wix. Point its nameservers at Namecheap and add only the Resend
records, and the domain resolves to **nothing**: no redirect, no site, and the
`.com`'s indexed pages plus anyone typing it are simply lost. This is the
`emberpeaks.ca` mistake in a new place — see the browser lesson below.
**The fix is to point `.com` at Vercel in the same sitting**, after which
`HOST_REDIRECTS` in `src/lib/redirects.ts` performs the redirect itself, and does
it *better* than Wix did: `:path*` on both sides means `7ohyea.com/product/lime-30`
reaches the product, where a Wix domain-forward typically dumps everything on the
homepage and Google reads that as a soft 404.
✅ No conflict between the two jobs: the Vercel records sit on the apex and
`www`, the Resend records on `send.` and `resend._domainkey`. Different names,
one domain serving both — the same shape as the Wix POINTING fix below.

**Trade-off accepted:** `emberpeaks.ca` matched the card statement and the
shipping label ("Ember Peaks Inc." on both). `7ohyea.com` matches the **brand in
the inbox** instead, which is the surface a customer actually judges an order
confirmation by, and the display name is `7OHYEA` either way. `replyTo` already
carries `SITE.contactEmail`, so replies reach the Gmail inbox regardless of the
From line.
✅ **The apex now RECEIVES — Namecheap forwarding is configured** (measured
2026-09-18; this section previously said nothing receives at `@7ohyea.com`).
`7ohyea.com` MX is `eforward1–5.registrar-servers.com` and its apex SPF is
`v=spf1 include:spf.efwd.registrar-servers.com ~all`. ⚠️ **That apex SPF is the
FORWARDER's, not Resend's, and that is correct** — Resend's is on the `send.`
subdomain, which is the Return-Path. Do not "fix" the apex by adding Resend's
include: the two records answer different questions and DMARC aligns on the
organisational domain either way.

### ✅ Authentication is correct — all four records measured 2026-09-18
🔑 **Plain DNS resolves FROM THE SANDBOX** (`node:dns` with `setServers(['8.8.8.8'])`),
even though DNS-over-HTTPS is refused at the egress proxy. Several notes in this
file said DMARC "cannot be verified here"; that was true only of the DoH route.
**Check the records rather than assuming.**
- `resend._domainkey.7ohyea.com` — **DKIM present**, so mail signs as
  `d=7ohyea.com` and aligns **exactly** with the From header.
- `send.7ohyea.com` — SPF `ip4:52.3.252.119 ip4:44.222.39.36 ip4:199.249.231.0/24`
  (Resend's), and MX `feedback.forge.rmta.net` for bounce feedback.
- `_dmarc.7ohyea.com` — **`v=DMARC1; p=none;`**
🔴 **So "the mail is being silently filtered for failing authentication" is ruled
OUT, and that is the single most useful thing this rules out** — it is the usual
cause, it is invisible from the sending side, and it is now measured rather than
believed. **Do not re-diagnose deliverability by re-checking SPF/DKIM.**
- ⏭️ **`p=none` carries NO `rua=`, and adding one is the cheapest real win
  available.** `rua=mailto:…` is the address Gmail, Microsoft and Yahoo send
  daily aggregate XML to — how much mail they saw from this domain, from which
  IPs, and whether it passed. It is free, it is one DNS record, and it is the
  **only external view of deliverability** the store can have; without it every
  question about who received what is answered by guessing. Raising `p=none` to
  `quarantine` is a separate decision and should wait until those reports show a
  clean run.
- ⏭️ **`7ohyea.ca` has NO DMARC and no MX.** It sends no mail, so it is not a
  deliverability fault — but it is the *storefront* domain, so a phishing mail
  spoofing `@7ohyea.ca` passes every check today. A `p=reject` on a domain that
  sends nothing is free and strictly correct.

### History: `emberpeaks.ca` (the previous sending domain)
Kept because the failure mode below is easy to recreate on any domain, including
`7ohyea.com` tonight. Registered at Namesilo, expiring 2027-06-23; its
nameservers were moved off Wix to Namesilo's own (`ns*.dnsowl.com`) so the
`send.` subdomain MX + DKIM could exist. It was chosen over `7ohyea.com` on
2026-08-31 on the grounds that switching `.com` would break the `.com` → `.ca`
redirect — true, and now handled in code by `HOST_REDIRECTS` rather than by Wix,
which is what makes the `.com` switch safe where it previously wasn't.
  ✅ **RESOLVED 2026-09-02** (owner's word — the sandbox cannot load the site).
  The Wix site is back up and the Resend records still verify, so one domain is
  serving both. Keep the history below: the failure mode is easy to recreate,
  and the fix is the non-obvious one.
  🔴 **`emberpeaks.ca` HAS a live Wix site on it, and moving its nameservers to
  Namesilo took that site offline** (2026-09-01). This file previously said
  "nothing at all depends on `emberpeaks.ca` — so moving its DNS carries no
  risk", and the advice to move it was given on that basis. That was wrong.
  **The fix is Wix's POINTING method, not reverting the nameservers.** Reverting
  restores the site and destroys the email, since Wix cannot create the `send.`
  subdomain MX that Resend needs. Instead take the A record and the `www` CNAME
  from Wix's own "connect via pointing" screen and add them at Namesilo beside
  the Resend records — different names, no conflict, so one domain serves both.
  🔑 **The reusable lesson: load a domain in a browser before touching its DNS.**
  Ten seconds, and it is the only reliable way to learn what a domain is actually
  doing. A note saying nothing depends on it is not evidence.
- 🔴 **`7ohyeah.ca` / `7ohyeah.com` were considered and REJECTED.** One letter off
  the real domain is the shape of a phishing email — to a recipient who notices,
  and to spam filters that score lookalike domains. They stay as typo defence and
  redirects only. Don't revisit this to save a DNS change.

**Hosting plans: Supabase Pro + Vercel Pro** (2026-08-15). Several decisions in
this file were shaped by the old Free/Hobby limits — the leaked-password advisor
WARN, the combined prune cron, and the risk of a free-tier Supabase project
**auto-pausing** after inactivity, which for a storefront means the site is down
until someone notices. That last risk is gone.

**Ids to re-check after any hosting move** — the Supabase project ref and the
Vercel project id both survive; the Vercel **team** id does not. See
`HANDOFF.md` §4a (same-team, transfer-in-place) vs §4b (arm's-length sale).

## Sandbox constraint (how to verify prod)
The dev sandbox **cannot make outbound requests to the live site**
(`7ohyea.vercel.app` is blocked by egress policy — `curl` gets 403 at the proxy;
do not try to route around it). So you cannot place a real checkout order or hit
prod HTTP endpoints from here. Verify instead via:
- ~~**Supabase MCP** `execute_sql`~~ — **no longer available to the owner's
  account** since the project moved to Kyle's org; see the Integrations note
  above. Database facts now have to be read by the owner and reported back.
- **Vercel MCP** `web_fetch_vercel_url` — GET pages / static bundles (read-only).
Real end-to-end HTTP + email delivery must be confirmed by the owner on a device.

## Payment screen copy buttons
- `src/components/CopyField.tsx` — label + value + Copy, used by **all three
  methods** on `/cart` after an order is placed, and on the order detail page a
  customer returns to when paying later. Card: **amount only**. e-Transfer:
  send-to, amount, message/reference. Crypto: order total, order number, email
  address (the wallet address keeps its own `CryptoRow` copy button).
- 🔴 **The card screen asks for NOTHING BUT THE AMOUNT** (client, 2026-09-09:
  *"for credit card checkout, we can remove the order #. There's no place to put
  the order number on the credit card site and it's been fine so far figuring out
  who's who since the name on credit card almost always matches the order"*).
  It used to show a **Note / memo** field pre-filled with the order number and a
  paragraph insisting *only* that go in it — written on the assumption that
  Square's hosted link has a note field. **It does not.** So the storefront was
  telling the customer to do something the payment page gives them no way to do,
  which reads as our own screen being broken.
  **Nothing was lost by removing it**: an instruction that cannot be followed was
  never carrying the reference anyway. Reconciliation is cardholder name against
  order name, plus the summed **"Pending payment"** figure on `/admin` → Overview.
  ⚠️ **This file argued the opposite for weeks** — "the note field is the only
  thing tying the two together" — and that reasoning is persuasive enough to be
  re-derived by anyone who has not been told there is no field. The
  counter-argument is not "the reference stopped mattering", it is **"there is
  nowhere to put it"**, and that does not change until Square's Payment Links API
  exists. Guarded by **`src/lib/cardPayment.test.ts`** (10 tests, six mutations
  verified), which fails if the field, the instruction, or a synonym of it comes
  back, and separately asserts e-Transfer and crypto **keep** the order number —
  those have real fields for it, so this removal must not spread to them.
- **Why the amount still matters more than it looks:** every one of these values
  is retyped by hand into a bank app or a hosted payment page, and Square's link
  takes a **customer-entered** amount. A wrong amount is an underpayment to
  chase. On e-Transfer and crypto a wrong order number is a payment that can't be
  matched to an order at all.
- 🔴 **"Ember Peaks Inc." is named TWICE on the card screen, on purpose**
  (client, 2026-09-09: *"add to the text 'You'll be taken to a secure payment
  page with vendor labeled Ember Peaks Inc' — you can highlight the ember peaks
  inc"*). They are two different moments and both cost money:
  - **The intro paragraph** names the *payment page*, before the customer
    leaves. An unfamiliar company name on a payment screen is a moment of doubt
    that loses the sale on the spot — the amber note below could not do this
    job, because it is read after the fact.
  - **The amber note** was narrowed to the *card statement*, which is the half
    with a chargeback behind it: an unrecognised line weeks later is how a real
    payment gets disputed. It was **narrowed, not deleted** — leaving it whole
    made the same sentence appear twice 100px apart, the trap the Ship modal
    section describes.
  ⚠️ **The highlight needs an explicit `color: 'var(--ink)'`.** The paragraph is
  `--ink-3`, so a bare `<strong>` inherits it and comes out as bold grey, which
  is not what "highlight" buys. Pinned by `cardPayment.test.ts` — which also
  fails if the name appears more than once, or if the statement warning leaves
  the amber panel for body copy. Four mutations verified.
- ⚠️ **"Copied" only ever appears after the write actually resolved.** The
  clipboard call fails in an insecure context and in some locked-down webviews;
  claiming success anyway is worse than saying nothing, because the customer
  pastes whatever was in the clipboard already and doesn't check. On failure the
  button says "Select it" **and selects the value**, so the label isn't
  instructing them to do something the page didn't do.
- 🔴 **`target="_blank"` is a request, not an instruction.** In-app browsers —
  the webview you get tapping a link inside Instagram, Facebook, Slack or a mail
  client — routinely ignore it and reuse the same view, which is precisely the
  report that led here: the customer lands on Square with the amount and order
  number gone from the screen, and those are the two things they have to type.
  `src/components/PayByCardButton.tsx` calls `window.open` itself and falls back
  to a same-tab navigation **only** when that is refused. Two traps in it:
  - `window.open` must be called **synchronously in the handler**. Awaiting the
    clipboard write first returns control to the event loop, the call stops
    counting as user-initiated, and the popup blocker kills it. The copy is fired
    afterwards, unawaited.
  - **Never pass `'noopener'` in the features string.** Several browsers return
    `null` from `window.open` when it's present *even on success*, which would
    trip the fallback and navigate this tab as well — losing the details anyway,
    the exact bug being fixed. `opened.opener = null` isolates it instead.
  It still renders a real `<a href="/pay">`, so long-press "open in new tab",
  middle-click and a no-JS load all keep working.
- Tapping Pay **copies the AMOUNT** — unformatted (`47.53`, no `$`, no ` CAD`),
  because it is pasted into a number field. It copied the *order number* until
  2026-09-09, on the reasoning that it is the value nobody can retype from
  memory: true, and beside the point once there is no field to paste it into. The
  amount is now the only value keyed in by hand. An in-app browser additionally
  gets a line telling them to reopen in a real browser, gated on the user agent
  **after mount** (branching on it during render is a hydration mismatch).

### 🔴 The billing name is on NO CRAWLABLE PAGE (2026-10-08)
Owner: *"a customers wife googled ember peaks Inc and it came up 7oh related,
search engines must have picked it up from my site. I haven't been able to
replicate that though."*
✅ **It WAS replicable, and it came from the home page.** A search for
`"Ember Peaks Inc" 7ohyea` returned `7ohyea.ca` first and **quoted the
reassurance line back verbatim** — *"Plain unmarked packaging, and card
statements read 'Ember Peaks Inc.' — never 7OHYEA"*. The name sat on three
indexable pages (`/`, `/shipping`, `/about`), each one a sentence putting the
legal entity and the brand in the same breath, which is precisely the
association a search engine exists to make. **Re-run that search before
believing it is fixed; Google needs a recrawl.**
🔴 **He asked for an IMAGE of the name at checkout instead of text. That fixes
nothing, and the reason is worth keeping.** `/cart` is already
`robots: { index: false }` **and** disallowed in `robots.txt`, so it is the one
place the name was never reachable from — the indexed copies were marketing
copy on pages nobody was thinking about. An image also loses screen readers and
copy-paste, and both Google and the AI crawlers read images anyway. **Do not
re-propose rendering text as a picture to hide it from search.**
- ⚠️ **The name is KEPT on `/cart` and in the order email**, where it earns its
  place: an unfamiliar vendor on a payment page loses the sale on the spot, and
  an unrecognised line on a statement weeks later is a chargeback. That is the
  client's own 2026-09-09 instruction and `cardPayment.test.ts` still pins it.
  The fix is **not** "delete it everywhere".
- **What the public pages say now**: the promise is unchanged, only the string
  is gone — *"card statements never read 7OHYEA or name a product"*. `/shipping`
  adds that the exact name is on the payment screen and the confirmation email,
  so the customer still learns it before they pay.
- 🔴 **`/about`'s line is a FALLBACK — check `site_content.about_body_4`.** If
  that row exists it wins and the code edit changes nothing on screen. That is
  the standing `site_content` trap, now recorded for the **fourth** time (free
  shipping, the Standard/Express menu, the chat auto-reply address).
- Pinned by **`billingName.test.ts`** (8 tests, **eleven mutations verified**):
  the entity appears in no file outside `app/cart/` and `lib/orderEmails.ts`,
  `/cart` stays noindex **and** robots-disallowed (the two facts that make that
  allow-list safe), and the discretion promise survives on both the reassurance
  list and the marquee.
  ⚠️ One mutation **survived the first pass**: deleting the reassurance line
  passed, because a whole-file check on `page.tsx` was still satisfied by the
  **marquee's** shorter sentence. They are not interchangeable — the marquee is
  `aria-hidden` and decorative. Sliced to each list now. *Slice to the boundary
  you mean*, for the fifth time this week.
- ⏭️ **Only the owner can finish it**: Search Console → Removals for the three
  URLs, then Request Indexing so the new copy is what Google holds. Until it
  recrawls, the old sentence is still in the index.
- ⚠️ **This does not make the shipment anonymous**, and that should be said
  plainly if it is asked again: the Square account, the carrier accounts and the
  card statement all still carry the entity. What changed is that a search
  engine can no longer join the two from our own pages.

## 🔴 NO CARD-NETWORK LOGO ON THE SITE (2026-12-28)
Owner, over a photo of the home hero: *"we need to take the visa and MasterCard
logo off here asap as well, I dunno why I did this in the first place lol I
should not be advertising this"*.
🔑 **He photographed ONE row and there were TWO**, which is the whole reason
this is a section rather than a two-line diff. The hero's dispatch-timer box
(`src/components/PaymentMarks.tsx`) carried Visa + Mastercard; the **footer's
"We accept" row** (`Footer.tsx`, from the now-deleted `src/lib/paymentMarks.ts`)
carried Visa + Mastercard + **Amex** and rendered on **every page of the site**.
Removing the hero's two alone would have left ~130 pages still advertising it
— the removal looking done while the claim survived.
- 🔴 **CARD IS STILL OFFERED AT CHECKOUT. Nothing about what the store takes
  changed** — only what it advertises about which networks it runs on, which is
  a different claim. Both rows now read **Interac · USDC**.
- 🔴 **Under-claiming is the SAFE direction and is now deliberate.** The old
  rule was "every mark shown must be real"; it is one-way, so showing fewer
  than the truth breaks nothing — a visitor who sees no Visa mark still finds
  the card option on `/cart`. The reverse, a mark for something checkout does
  not take, is the promise these rows must never make, and that half is
  unchanged.
- ⚠️ **The group `aria-label` is part of the claim.** It read *"We accept Visa,
  Mastercard, Interac e-Transfer and crypto"*, so deleting the two SVGs alone
  would have left a screen reader announcing both networks on every visit.
  Pinned, and mutation-verified against exactly that.
- ⚠️ **Do not re-add them as a trust signal.** That was the original reasoning
  (client, 2026-09-08) and it is precisely the reasoning the owner withdrew.
  Interac and USDC still do that job. Likewise the footer comment that invited
  an official `public/payment/interac.svg` — an official kit would now only
  reopen a settled question.
- ⏭️ **STILL LIVE, flagged and NOT changed — three places name the networks in
  PROSE, which is a different thing from a logo.** They were left because
  naming them helps somebody choose how to pay, and because rewriting
  customer-facing copy is the owner's call:
  · `cart/page.tsx` — the picker's sub-label *"Visa, Mastercard, Amex"*
    (`/cart` is noindex and robots-disallowed, so it is not public anyway);
  · 🔴 `lib/cities.ts` — **three city-page FAQ answers**, on crawlable pages,
    which is the one that is genuinely public;
  · `lib/chatDefaults.ts` — a chat FAQ and a canned reply. ⚠️ **These two also
    live in `site_content` (`chat_faqs`, `chat_canned`), so the code is only
    the fallback and the stored rows may differ** — the standing trap, for the
    fourth time. Ask the owner before sweeping any of these.
- ✅ **Verified on a real build, not inferred.** `grep -ril` over
  `.next/server/app` + `.next/static`: **zero** files carry a card-network
  *logo*; the only three hits are the prose above. The rendered footer row is
  `Interac USDC` with **0 logo `<svg>`s**.
- ✅ **Zero layout cost, measured.** `scratchpad/verify-pay-marks.js` injects
  the two marks back into the live DOM and re-reads the geometry **in one page
  load**, so nothing else can differ between the readings. At 320/360/390/1280:
  row height **20px either way** (one line before and after), timer box height
  unchanged, `PHOTO@` unmoved — the number the client's *"don't move her any
  lower"* constraint protects.
- Pinned by `paymentMarks.test.ts` (6 tests, **seven mutations verified** — a
  `<Visa />` rendered again, the old `aria-label` restored, a Mastercard
  component added back, the footer re-importing `PAYMENT_MARKS`, an `Amex` chip
  added to the footer row, the row ceasing to render, and Interac dropped from
  it). ⚠️ It reads the **comment-stripped** source: this change's own notes name
  all three networks while explaining why they are gone, so a raw-source check
  reports the explanation as the bug. `noComments()` again.
- **To restore either half:** `git show <this commit>^:src/components/PaymentMarks.tsx`
  and `git show <this commit>^:src/lib/paymentMarks.ts`.

## Payments (Square; Stripe fully removed)
- **Card:** the order is placed first, then the customer pays via a **Square**
  hosted link. `/pay` (`src/app/pay/route.ts`) redirects to `PAYMENT_LINK` (env)
  or the fallback Square link. Card statement shows **"Ember Peaks Inc."**
  - **Known gap, no fix available yet:** the hosted link takes a customer-entered
    amount and carries **no order reference**, so underpayment isn't validated and
    reconciliation is manual guesswork (two orders with the same total are
    indistinguishable). e-Transfer and crypto both carry the order number; card
    doesn't. The proper fix is a per-order link via Square's Payment Links API —
    **blocked: there's no Square API access for this project.** Don't re-file it as
    a code task until that exists. Partial mitigation **done**: the `/admin`
    Overview "Pending payment" card now shows the summed dollar value of pending
    orders (`pendingValue` from `/api/admin/overview`), so a Square deposit can be
    matched against a total.
  - 🔴 **Asking the customer to carry the reference was REMOVED 2026-09-09** —
    it was built, and there is no field on Square's hosted page to paste it
    into, so the instruction could not be followed. See "Payment screen copy
    buttons" above for the client's wording and the guard. **Do not re-file
    "have the customer put the order number in the note" as work**: it has now
    been both built and withdrawn, and the blocker is Square's page, not our
    copy. What remains genuinely blocked is the per-order Square link.
    ⚠️ **So card reconciliation is by NAME**, and that is the client's accepted
    trade rather than an oversight — the cardholder name has matched the order
    name every time so far. The residual gap is a card in someone else's name
    (a gift, a spouse's card) landing on a total shared with another pending
    order. `/admin` → Overview's summed "Pending payment" is the tool for it.
- **e-Transfer:** to **`support@emberpeaks.ca`**, changed 2026-10-25 (client),
  the same day the account came OFF auto-deposit. ⚠️ With auto-deposit off,
  Interac emails this address a link to accept each transfer, and on
  2026-10-25 `emberpeaks.ca` had **no MX record** — it must receive mail before
  this goes live. Was a Gmail auto-deposit address from 2026-10-09. Address
  is `SITE.etransferEmail`.
  ⚠️ **It was on auto-deposit until 2026-10-25 and is NOT any more** — there is
  a security question now, and nothing may go back to saying otherwise. See
  *"AUTODEPOSIT IS OFF"* below; this line used to read "(auto-deposit)".
  🔴 **It is a BANK DEPOSIT ADDRESS, not an inbox**, on the owner's new business
  account — the customer's bank shows the payee as **`1610968 B.C. LTD.`**, a
  numbered company that is neither the brand nor `Ember Peaks Inc.`
  🔴 **`SITE.contactEmail` did NOT move with it** and is still
  `7ohyea@gmail.com` — asked directly, the answer was *"Just the payment one"*.
  The two had been the **same string for the life of the store**, which is the
  whole hazard: every surface meaning *"write to us"* must read `contactEmail`,
  and two of them did not.
  🔑 **Two crypto surfaces were on the wrong one and nothing had ever shown
  it** — `/cart`'s "Email confirmation to" field and the crypto order email's
  *"then email … with your order number so we can confirm it"*. Both ask for a
  **message**; both read `etransferEmail` because the strings matched. Left
  alone they would have sent every crypto confirmation to an auto-deposit
  address nobody opens: money sent, order stuck, nothing failing anywhere.
  Moved in the same change and pinned.
  ⚠️ **A stale comment on the constant claimed "server order/confirmation
  emails prefer `process.env.ADMIN_EMAIL` when set".** They never have —
  `orderEmails.ts` passes the constant straight through. Acting on it would
  have meant editing `ADMIN_EMAIL`, which also carries the new-order alert, the
  form inquiries, the subscriber digest and the **admin password-reset
  allow-list**, and would still not have changed what a customer pays. Third
  time in this file a note has asserted behaviour the code does not have.
  🔴 **The new address CONTAINS the billing entity** (`…@emberpeaks.ca`), one
  day after it was stripped off every crawlable page. It is safe only because
  every surface that prints it is `/cart`, `/account` or an email — all
  noindex, robots-disallowed or not pages at all — and `billingName.test.ts`
  now **asserts exactly that** rather than allow-listing the string: it strips
  the address before matching, so prose naming the company still fails, and
  separately fails the build if any file rendering `SITE.etransferEmail` sits
  outside those routes. Four mutations verified on that half alone.
  ⚠️ **Not changed, because it was never answered:** whether checkout should
  name `1610968 B.C. LTD.` so a confirmation naming an unknown numbered company
  does not read as a scam. Same reasoning as the card screen naming its vendor.
  Put to the owner 2026-10-09 and still open.
  ⚠️ **It got sharper on 2026-10-25, not milder.** Off auto-deposit the payee
  name is shown to the sender while they are *setting up* the transfer — before
  the money moves rather than after — so an unrecognised numbered company is
  now a doubt at the moment of paying, which is the card screen's own argument
  for naming its vendor twice.
  ⚠️ **The old address's fate is unknown.** Anyone who has paid by e-Transfer
  before has `7ohyea@gmail.com` saved as a payee, and anyone with a pending
  unpaid order was given it. If that auto-deposit is switched off, those
  payments bounce to the customer and nothing here reports it.
  Pinned by **`src/lib/etransferAddress.test.ts`** (8 tests, **eight mutations
  verified**), which checks both directions — the payment panels still reach
  for `etransferEmail`, so a sweep "tidying" the page onto one address fails
  too.

  #### 🔴 The "NEW" chip, and why it is the ONLY mitigation (2026-10-09)
  Owner, of the pay panel: *"Put something in light yellow color maybe that
  says 'new' or existing customers are not going to notice. We can leave it
  like that for a couple weeks"*; of the picker one screen earlier: *"Maybe
  could have this in bold too"* · *"With a 'new' beside it for now"*.
  🔑 **A repeat customer taps a SAVED PAYEE; they do not re-read a field they
  have filled in five times.** So the money reaches the account the owner has
  moved off, and nothing says so — no row, no error, no screen. From the
  store's side it is an order that was simply never paid.
  🔴 **The announcement email was considered and DELIBERATELY NOT SENT** —
  *"I'm thinking it might actually be ok that some existing customers still
  send payments to my personal account to spread things out a bit. We'll see
  how many people switch over, if there's still too many people not getting
  the memo we'll have to send that email out."* **Do not re-file that email as
  outstanding work**; it is a decision. The consequence is that the chip is the
  entire mitigation, which is why all three surfaces are pinned.
  - **`src/lib/etransferNotice.ts`** — import-free (three client components
    read it). `ETRANSFER_ADDRESS_IS_NEW` is the whole switch.
  - 🔴 **A BOOLEAN, never a clock read at render.** `/cart` is a client
    component that is also server-rendered, so a `Date.now()` in the render
    path is either baked in at build time or differs between SSR and
    hydration — the `blogView.ts` trap. **The TEST carries the clock instead**
    and fails the build after `NEW_BADGE_DAYS` (21), which forces somebody to
    decide rather than letting a stale "NEW" sit for months. Same shape as
    `shippingHolidays.test.ts`'s coverage floor. **Flip the switch; do not
    raise the number.**
  - ⚠️ **The chip carries its OWN opaque ground**, which is what lets one style
    serve the dark red `/cart` panel, the cream order-detail panel and the
    white picker. Text-only or translucent would need re-tuning per background
    and be illegible on at least one. Measured in a browser: **11.21:1** on its
    own ground, **3.52:1** against the red panel, opacity 1.
  - ⚠️ **Yellow because every other hue here is spoken for** — red means stop,
    amber means "expected, don't worry" (the card-statement note), green means
    fine. A chip in any of those reads as that message instead.
  🔴 **The browser check found a REAL defect that had nothing to do with the
  chip.** `CopyField` was `nowrap` + `textOverflow: ellipsis`, and the address
  went from **16 characters to 23** the day before — so the one value a
  customer retypes into their banking app was **cut off**: measured 88px short
  at 320px, 48px at 360, 18px at 390, fitting only from 412 up. ~99% of traffic
  is mobile, so that was most customers, and it is silent — **Copy still
  works**, so only somebody typing it by hand sends money to an address that
  does not exist. It wraps now (`overflowWrap: 'anywhere'`).
  ⚠️ **The ellipsis was over-defensive**: it existed to stop the Copy button
  being pushed off, and it cannot be — the button is `flex: 0 0 auto` and the
  value column is `minWidth: 0, flex: 1`, so wrapping grows the row downwards
  and never sideways. Zero overflow at 320/360/390/412/768 after.
  🔑 **A static test could not have found this and did not.** The guard written
  the day before passed throughout; it took rendering the panel and reading
  `scrollWidth` against `clientWidth`. **Run the browser check when a displayed
  VALUE changes length, not just when the markup changes.**
  Pinned by **`etransferNotice.test.ts`** (14 tests, **fourteen mutations
  verified**) — including the truncation bug pasted back, a clock in the
  module, and the badge prop being accepted and ignored.
  ⚠️ That last one **survived the first run** and was the worst hole: every
  other assertion read a CALL SITE, so `CopyField` could have stopped drawing
  the chip and two of three surfaces would go blank with nothing failing. *A
  prop that is accepted and ignored is the `site_content` row nothing ever
  read.*
  ⚠️ **One existing assertion was rewritten in the same change**, per the
  standing rule: `etransferAddress.test.ts` capped the picker entry at 300
  characters and the `sub` went from a template string to JSX. The window guard
  **refused rather than widening**, which is what it is for; the property is
  unchanged and still checked.
  Browser check: **`scratchpad/verify-etransfer-badge.js`** (24 assertions at
  390 and 1280).
  ⚠️ **It opens the pay panel with `?preview=pay`, a route the cart already
  has.** Driving a real checkout reached the orders route, was refused, and
  left every pay-panel assertion **SKIPPED while the script still reported
  PASSED** — a check that silently inspects nothing, which is the one thing
  this repo cannot afford.
  ⚠️ The CopyField label is uppercased by **CSS**, so its DOM text is
  `Send to` — and the chip now lives in that same div, making it `Send toNEW`.
  An exact-text locator finds nothing and reads as the panel being missing.
  Locate the **chip** and check what it sits beside.
  #### 🔴 Kyle's search-engine question — and the route the file guard CANNOT see
  He asked: *"we also need to make sure that search engines can't find that
  email address and associate it with my site if someone were to Google it, I
  think since it's only listed at checkout it should be safe from that? I gotta
  protect my new business account this time"*.
  ✅ **He is right about the PAGES, and it is enforced rather than assumed** —
  `billingName.test.ts` fails the build if any file rendering
  `SITE.etransferEmail` sits outside `/cart`, `/account`, `/api` or `lib`, all
  of which are noindex, robots-disallowed, or not pages. Four mutations
  verified on that half, including printing it on a crawlable page. Measured
  2026-10-10: the address is in **no prerendered HTML at all** — not even
  `/cart`'s, because the pay panel only renders once an order has been placed.
  🔴 **But that guard reads SOURCE FILES, and the BUILD inlines the whole
  `SITE` object into a shared client chunk.** `etransferEmail:"…"` sits in
  `/_next/static/chunks/*.js`, that file is referenced by ~130 prerendered
  pages, it answers **200**, and `robots.ts` disallows `/admin`, `/api/`,
  `/account`, `/cart` and `/checkout` but **not `/_next/`**. So the address
  leaves the allow-listed routes by a path no static check of `src/` could
  notice — **a file-level allow-list says nothing about what the bundler
  inlines where.** An earlier note here read "he is right, and it is enforced",
  full stop; that was an over-claim and is corrected rather than deleted.
  🔑 **What was actually open was narrow.** Google does not attribute text
  inside a JS resource to the page that loads it, so no *page* could ever rank
  for the address. What remained is the chunk URL being indexed as a document
  of its own, which would make the bundle a search result for the address —
  exactly the thing asked about. Closed by **`X-Robots-Tag: noindex` on
  `/_next/static/:path*`** in `next.config.ts`; verified off a real `next
  start` that the header is served on the chunk and **not** on `/shop`.
  🔴 **NEVER close it with a robots.txt `Disallow: /_next/`.** That stops
  Googlebot rendering the storefront at all — every ranking the redirect map
  exists to protect — to hide one string. An indexing directive governs whether
  a URL is *listed*; robots.txt governs whether it is *read*, and the bundle
  must stay readable. `billingName.test.ts` asserts `robots.ts` never mentions
  `_next`, which is the one genuinely dangerous edit here and the one that
  looks like a stronger fix. Three mutations verified (rule deleted, `noindex`
  weakened to `nosnippet`, `/_next/` added to the disallow list).
  ⚠️ **It does not make the address secret and must not be described that
  way.** Every customer who orders sees it and anyone can read the bundle. What
  it buys is that no search engine lists the file.

  #### 🔴 AUTODEPOSIT IS OFF, so there is a SECURITY QUESTION (2026-10-25)
  `src/lib/etransferPayment.ts`. Kyle, relayed by Andrew: *"Let's just change
  it today on the site and I'll take the auto deposit off"* — volume, plus
  *"This bank account is not letting me etransfer out now so ya this has to be
  done."*
  🔑 **THE FAILURE IS ASYMMETRIC, and that is the whole reason this is a
  module rather than a copy edit.** With autodeposit **on**, Interac never asks
  the sender for a security question; with it **off**, Interac *requires* one.
  So showing a password while autodeposit is on is harmless — the bank never
  asks and the money still arrives — while showing **nothing** once it is off
  means the customer invents their own question, **nobody here can answer it**,
  and the transfer expires back to them ~30 days later. No error, no row, no
  screen: from the store's side it is simply an order that was never paid.
  🔴 **THAT DECIDES THE ORDER OF OPERATIONS: the site must say this BEFORE
  Kyle flips the switch, never after**, which is what he asked for in his own
  words (*"Let me know when that's done and I'll take the auto deposit off"*).
  Shipping early is free; shipping late is not.
  🔴 **`ETRANSFER_SECURITY_ANSWER` must match Kyle's bank BYTE FOR BYTE**, and
  it is the one value nothing in this repo can verify — the real copy lives in
  his banking app. Confirmed as **`ember`** on 2026-10-25. His chat had floated
  `embers` and *"at least 6 characters"*; the shorter spelling is the one that
  was confirmed. **Re-confirm against his screen before changing it, never
  from a chat message.**
  - 🔴 **THE GUARD IS THE INVARIANT, NOT ONE CHECK PER SCREEN: *nowhere asks
    for the money without also giving the password*.** A per-screen list only
    covers the screens somebody remembered, and the forgotten one is the one
    that costs a customer their money. `etransferPayment.test.ts` walks every
    surface that names `SITE.etransferEmail` and fails unless it also names
    the question **and** the answer.
    🔑 **It found a second false sentence on its first run**, which is the
    justification for writing it that way: `/cart`'s checkout step said *"Your
    e-Transfer is set to auto-deposit, so no security **answer** is needed."*
    A hand search for "security question" does not find it. The rule did;
    reading would not have.
  - ⚠️ **Import statements are stripped before every check (`noImports()`).**
    Deleting the rendered fields from `/account` while leaving the import at
    the top **passed every assertion** — the file still "named" the constant,
    so the guard was reading an import rather than a render. Same shape as
    `etransferNotice.test.ts`'s worst survivor, a prop accepted and ignored.
    Comments are stripped too, for the eleventh time in this file.
  - 🔴 **`ETRANSFER_AUTODEPOSIT` is ONE boolean every surface branches on.**
    The dangerous state is a *partial* rollout — one screen saying "no
    security question needed" beside another giving a password — because the
    customer follows whichever they read first.
  - **Four surfaces**: `/cart`'s pay panel and `/account/orders/[id]` render
    both values as `CopyField`s (badged **NEW**, the `etransferNotice.ts`
    chip, at Kyle's request that the change be unmissable); `/account`'s
    pending-order line names them inline; the **order-confirmation email**
    carries `{{etransferQuestion}}` / `{{etransferAnswer}}`.
  - ⚠️ **The email placeholders are supplied even while autodeposit is on.**
    An unfilled `{{…}}` renders as literal braces in a customer's inbox, and
    the template is admin-editable, so the row and the code can disagree about
    which placeholders exist.
  - 🔴 **`supabase/migrations/2026_10_order_confirmation_template_reset.sql`
    MUST BE RUN BY HAND or the email change does nothing.** `renderEmail()`
    reads `email_templates` first, so a template ever saved in `/admin` keeps
    sending the saved copy for ever — the trap
    `2026_09_shipped_email_template_reset.sql` already exists for. It is
    near-certain here: Deek said on 2026-10-22 that he was *"changing the
    email coding and wording right now, it will take effect immediately"*, and
    *immediately, with no deploy* is exactly what editing the template in
    `/admin` does. Scoped to that one key; the other templates may have been
    edited deliberately.
  - ⚠️ **The callout is a white panel with a `--warn` border, not a 12.5px
    aside at 65% white.** The sentence it replaces was the most dangerous this
    panel has carried, and the step it describes *looks skippable*, which is
    the entire problem.
  - ⚠️ **`ETRANSFER_CHANGED_ON` moved `2026-10-09` → `2026-10-25`**, four days
    before the 21-day window expired — for a **new customer-facing fact**, not
    to silence the test. A returning customer now has two things to notice
    rather than one. **That is the only legitimate reason to move it.**
  - ⚠️ **No announcement email, deliberately** (same decision as the address
    change): blasting the list risks the store being flagged and reported. The
    details appear only after an order is placed — `/cart` and `/account` are
    noindex and robots-disallowed — and a test asserts they are rendered in no
    file outside `lib/`, `app/api/`, `app/cart/` and `app/account/`, mirroring
    the allow-list `billingName.test.ts` applies to the address itself.
  - **Import-free**, same rule as `shippingRates.ts` / `fx.ts` /
    `etransferNotice.ts`, and **clock-free** — the `blogView.ts` hydration
    trap; the state is a boolean somebody flips.
  - Pinned by `etransferPayment.test.ts` (14 tests, **twelve mutations
    verified**, including the auto-deposit sentence pasted back, the cart
    fields dropped, the template placeholders removed, the sender no longer
    supplying them, `/account` losing the password, a trailing space on the
    answer, the answer blanked, the module growing an import, the placeholders
    left undeclared, the order-detail page losing both fields, autodeposit
    flipped true with the copy unchanged, and the question giving away its own
    answer).
    ⚠️ The `/auto-?deposit/` ban strips `ETRANSFER_AUTODEPOSIT` before
    matching rather than being exempted by a looser pattern — every surface
    imports and branches on it, so a bare pattern fails against correct code.
    What must not survive is the word in **prose**.
  ##### ✅ It is EDITABLE from /admin → Emails → "Payment instructions" (2026-10-25)
  Three `site_content` rows (`etransfer_autodeposit`,
  `etransfer_security_question`, `etransfer_security_answer`), **no migration
  and no env var** — the `abandonedCartSetting.ts` reasoning exactly: every
  migration here is applied by hand, and a setting inert until somebody
  remembers one gets reported as broken.
  🔴 **The constants in `etransferPayment.ts` are now DEFAULTS, not the live
  values** — and they are kept rather than deleted, because they are what a
  client surface renders if the settings request fails and what a store with
  nothing configured has always shown.
  🔴 **WHICH MAKES A DRIFT THE ONE HAZARD, and no code can close it.** Once a
  value is stored, that constant is a *stale fallback*: a customer whose
  browser cannot reach `/api/payment-info` is shown a password their bank will
  refuse. So it is made visible to the only person who can create it — the
  admin screen prints the compiled-in pair, names
  `src/lib/etransferPayment.ts`, and says a code change is still needed.
  **If you edit the stored value, edit the constant to match.**
  ⚠️ **The panel may never say "developer"** — `adminDevSections.test.ts` greps
  the whole file, and the first draft of that warning said it. That guard is
  what caught it.
  - 🔴 **NOT a new sidebar item.** The nav budget is spent, and a new *section*
    needs a new permission — baked into the session token at login, so
    invisible to every signed-in admin until granted **and** they sign in
    again. That is why Form inquiries is a sub-view, and the same answer
    applies here: it lives on **Emails**, on the existing `emails` permission.
    🔑 Emails is the right tab rather than merely the cheapest: these two
    values are the `{{etransferQuestion}}` / `{{etransferAnswer}}` placeholders
    in the order-confirmation template edited three cards below it.
  - 🔴 **`useEtransferPayment()` is ONE implementation for all three client
    surfaces.** Three copies of that fetch would eventually disagree about the
    password a customer types into their bank — the `trackingUrl()` failure for
    the sixth time, on the one value where being wrong loses them the money.
  - 🔴 **`ready` means SETTLED, not succeeded**, and it is what the fields
    render on. Rendering the default immediately and swapping it when the
    response lands is the obvious shape and the dangerous one: somebody who
    copied the first value sends money against a password the store has since
    changed. **A field that appears a moment late is free; one that rewrites
    itself under the customer is not.** It flips true in a `finally`, behind
    `fetchWithTimeout`, so a dead endpoint costs one 4s wait and then the
    defaults — never a field missing for ever.
  - 🔑 **The ORDER EMAIL is the one surface that is never stale** — rendered on
    the server from whatever is stored at send time, with no fallback path. It
    reads `getEtransferPayment()` **inside** `orderPlacedEmail`, not as an
    argument, so neither call site (checkout, the Resend button) can forget it;
    a parameter one of them omits is silent. The `defaultParcel` rule.
  - ⚠️ **The `/admin` email PREVIEW uses the live pair too.** A hardcoded
    sample would show the owner the old password while customers were sent the
    new one — the exact drift the editor exists to remove.
  - ⚠️ **`etransferPaymentServer.ts` is a separate module** because
    `etransferPayment.ts` must stay import-free (three client components read
    it). Same split as `uploadKey.ts` / `upload.ts`; pinned, including that the
    admin panel never imports the server half.
  - ⚠️ **An unreadable `autodeposit` value reads as OFF, which SHOWS the
    password.** Erring the other way hides it, which is the silent failure the
    whole area exists to prevent. An **absent** row is different again and
    keeps the compiled-in default.
  - ⚠️ A failed read anywhere answers with the defaults and **reports**
    (`payment.etransfer.read`). There is no safe "unavailable" here: an email
    that omits the question tells the customer to send money with no password.
  - ⚠️ The brand-ish-answer check is a **warning, not a refusal** — Kyle's
    *"not related to anything 7oh"* is a judgement, not a rule. A question that
    gives away its own answer **is** refused.
  - Pinned by **`etransferAdmin.test.ts`** (28 tests) plus the rewritten
    invariant in `etransferPayment.test.ts`; **twenty-three mutations
    verified**, including the `ready` gate dropped on either screen, the email
    reverting to the defaults, the resolver losing its trim, an unreadable
    switch reading as ON, the route skipping server-side validation, the route
    echoing the draft instead of reading it back, the hook never settling, a
    surface fetching the endpoint itself, and the route writing whatever key
    the body names.
    ⚠️ **Four survived the first run and three were real weaknesses of mine.**
    The `ready` assertion searched the *whole file* and was satisfied by the
    callout's identical gate while the two CopyFields had lost theirs — the
    `billingName.test.ts` marquee survivor exactly; it slices back to the
    previous `/>` now. The email assertion only grepped for
    `getEtransferPayment(`, so a mutant that resolved the value into an unused
    variable and filled the placeholders from the defaults walked through; it
    follows the variable now. And `ETRANSFER_KEYS` was a **decorative import**
    in the route — named, never used — so `loyaltyEditor.test.ts`'s allow-list
    was satisfied by a mention; the route now re-checks its rows against it at
    the write.
  - Browser check: **`scratchpad/verify-payment-settings.js`** (11 assertions).
    🔴 **It DELAYS the stubbed `/api/payment-info` on purpose** — answered
    instantly the `ready` window does not exist and the check passes vacuously,
    the trap `verify-quote-gate.js` already records.
    ⚠️ **Verifying it against a deliberately ungated build reported a clean
    pass the first time, because `next start` served a STALE `.next`** — a
    killed rebuild, not a weak assertion. Rebuild and confirm the build
    finished before concluding a browser check is vacuous.
  ⏭️ **Not done:** the stored value is cached for 60s at the edge, so an edit
  is not instant for a customer holding a cached response. For a value that
  changes once a year that is the right trade; the number to drop is in
  `/api/payment-info`.
- **Crypto:** USDC (ERC-20), wallet shown on the order screen (`CRYPTO_WALLETS` in
  `src/app/cart/page.tsx`).
  - 🔴 **THE ERC-20 WARNING IS THE MOST IMPORTANT TEXT ON THE SITE** (client,
    2026-09-09: *"crypto payment instructions need to make it really clear that
    USDC must be sent using the ERC-20 network only"*). USDC is issued natively
    on a dozen chains and **the address format is identical across every EVM
    one**, so a wallet or exchange will send Polygon or Arbitrum USDC to this
    address without a word of warning of its own. That money does not arrive,
    cannot be credited, and is usually unrecoverable — the worst outcome
    anywhere on this store, and it is the **customer's** loss.
    It was previously stated only as `· Ethereum (ERC-20)` in 11px grey on the
    wallet row, which is a label, not a warning. Now a red panel that **names
    the wrong networks** (Tron/TRC-20, BNB/BEP-20, Solana, Polygon, Arbitrum,
    Base) — "use ERC-20" means nothing to someone who does not know their
    exchange defaults to TRC-20, and seeing their own chain in a list of wrong
    ones is what makes them go and look. It ends on the actionable step: check
    the network the wallet is set to.
    ⚠️ **Red, not amber.** Amber on this screen means "expected, don't worry"
    (the card-statement note); this is the opposite of that.
    ⚠️ **Do not strengthen it into "gone forever" or "we can recover it".**
    USDC at this address on another *EVM* chain may in fact be reachable by the
    wallet's owner, so "permanently lost" is not always true — but it never
    arrives and cannot be credited, which is. `fx.test.ts` fails on either
    over-claim.
  - **The USD amount is converted automatically** (same request). Orders are
    priced in CAD and USDC is USD-pegged, so the customer otherwise has to do
    an FX conversion by hand before they can send anything.
    `src/lib/fx.ts` + `/api/fx`, rate from **Bank of Canada's Valet API**
    (`FXUSDCAD`, no key) — the central bank on purpose, because naming it and
    the date on screen makes the figure checkable.
    🔴 **The CAD total remains the amount owed**, and three properties follow:
    it rounds **UP** (a cent short on every crypto order is a leak nothing
    reconciles), the rate **and its date** are cited with the word
    "Approximate", and **nothing is stored on the order** — quoting at order
    time would make the store carry the rate movement until the customer
    actually pays, which can be days.
    🔴 **`/api/fx` FAILS OPEN to `{ ok: false }`** on every path — unreachable,
    slow, rejected, unparseable — and the block then reverts to the original
    "convert your order total to USD" copy. A payment screen that blanks or
    shows **$0.00** because a central bank's website is down would cost a real
    order. Verified in the sandbox, where egress is blocked: the route answers
    `{"ok":false}` and the screen is correct.
    ⚠️ **Bank of Canada publishes ONCE per business day** (~16:30 ET, nothing at
    weekends), so a Sunday order sees Friday's rate. Accepted — CAD/USD moves
    well under 1% a day, the date is on screen, and the CAD total is what is
    owed. **Don't swap it for a live exchange feed without deciding who carries
    the movement.**
    🔴 **The float trap is real here.** `359.04 / 1.2` is `299.20000000000005`,
    so a naive `Math.ceil(cents)` quotes **299.21** for a true 299.20 — measured
    at 18 offenders across a 164,041-case sweep. `usdFromCad` rounds the cents
    to 6 decimals before the ceil. Same class as `defaultParcel`'s weight, which
    sent `0.30000000000000004` to the carriers and got back zero rates.
    `fx.test.ts` sweeps rates 1.20–1.60 asserting the figure is never short,
    never more than a cent over, and exact when the arithmetic is exact.
    ⚠️ **`fx.ts` must stay import-free** — the cart is a client component and
    renders the figure. Same rule as `shippingRates.ts` / `shipServices.ts`.
- `payment_method` stored on orders is one of `card | etransfer | crypto`, and the
  DB check constraint `orders_payment_method_check` now allows exactly those three
  (`2026_07_orders_drop_stripe_payment_method.sql`). History worth knowing: the
  original constraint only allowed stripe/etransfer/debit and silently blocked
  every card+crypto order until `2026_07_orders_payment_method_crypto_fix.sql`.
- **Stripe is gone.** The checkout route, webhook, verify endpoint, `src/lib/stripe.ts`,
  and both npm packages were deleted; `STRIPE_*` env vars are no longer read
  anywhere. `orders.stripe_session_id` / `stripe_payment_intent` columns remain
  (empty, harmless) since dropping columns is irreversible.
- `/checkout/success` is kept as a plain "payment received" landing page even
  though our own flow never links to it — an external processor's post-payment
  redirect may still point there, and a 404 for someone who just paid is worse
  than a spare page. Our flow shows payment instructions on `/cart` instead.

## Loyalty points (fully built, currently SWITCHED OFF — see src/lib/loyalty.ts)
Account-holders only. All amounts are admin-configurable in `site_content`.

🔴 **`loyalty_enabled` = 0 since 2026-08-28** (owner's call, applied by her in
SQL). The program is **hidden, not removed**. Every customer-facing surface reads
that one flag — the account points panel, the cart's redeem box, the "Earn N
points" line on product pages, the review-reward note, the welcome email bonus
and the points block in order confirmations — and the server stops awarding at
the same time (`quoteRedemption`, `awardOrderPoints`, signup, review, referral
all return early on `!cfg.enabled`).

Nothing was deleted: `loyalty_points` is an append-only ledger, so setting the
flag back to `1` restores every balance exactly as it was. Don't "clean up" the
table or the code while it's off.

⚠️ **The cart has TWO loyalty flags and they are not interchangeable.**
`loyalty.enabled` means "this shopper can redeem points" — it additionally
requires a session. `programOn` means "the program exists at all" and is set
from a `/api/loyalty` call the cart now makes **for guests too**. The referral
field must use `programOn`: a referral code is typed by the person being
*referred*, usually a new customer with no account, while the payout lands on
the referrer's. Gating it on `loyalty.enabled` hides it from nearly everyone it
is for whenever the program is back on. `referral_code` is likewise not attached
to an order while the program is off — a `?ref=` link still prefills the hidden
state, so the order would otherwise carry a code the customer never saw.

Enforced by `storeCopy.test.ts`, which finds the pages calling `/api/loyalty` and
fails if one stops reading `enabled`. One ungated panel would make "off" mean
"off except here", which is the same shape as the blog-deletion bug.
**Read that test's limits before trusting it:** it proves each file *reads* the
flag, not that every element in the file is behind it. That gap was real — the
cart passed it while the "Friend's code" field rendered regardless, and the owner
found it on the live site 2026-08-28. A per-element rule isn't reliably
greppable, so the known surfaces are named individually. **Add a name to that
list when you add a loyalty surface.**

**Config as it stands (unchanged, just inert):**
- `loyalty_enabled` = **0**
- `loyalty_earn_rate` = **0.02** → 1 point per $50 net product spend (excl. shipping/tax), on paid orders
- `loyalty_redeem_rate` = 0.5 → each point = $0.50 off
- **The return is `earn × redeem` = 1% back** (changed 2026-08-14; was 0.1 × 0.5 =
  **5%**, which is high for retail and was never a deliberate choice). Think in
  the product, not either rate alone.
- ⚠️ **Known and accepted: an order under $50 of net product spend earns ZERO
  points**, because `awardOrderPoints` floors the result — a $27 three-pack gives
  nothing. The fix that avoids this is a *smaller point* (`earn 0.1 × redeem
  $0.10` is the same 1% at ten times the resolution); it was implemented, then
  reverted on 2026-08-14 in favour of keeping a point worth $0.50.
  **Don't "fix" the flooring by raising `earn_rate`** — that changes the return,
  which is the number that was actually decided.
- `loyalty_max_redeem_pct` = 50 → points cover ≤ 50% of an order
- `loyalty_min_redeem` = 0
- `loyalty_signup_bonus` = 10 ($5) · `loyalty_referral_points` = 20 ($10) · `loyalty_review_points` = **1** ($0.50, was 5)
- ⚠️ **Bonuses are stored as point counts, so any `redeem_rate` change silently
  revalues all of them.** At $0.10 a point these had to become 50 / 100 / 1 to
  hold the same dollars; back at $0.50 they are 10 / 20 / 1 again.
  **Whenever `redeem_rate` moves, restate every point-denominated bonus in the
  same edit** — the migration now raises if `redeem_rate` isn't 0.5, as a prompt
  to do exactly that.
  ⚠️ **The migration email no longer quotes a dollar figure** — every loyalty
  promise was cut from the `LAUNCH.md` draft on 2026-09-03 (owner's call, since
  `loyalty_enabled` is 0 and the email would have promised a credit that never
  arrives). This note used to say the "$5 off" copy made the signup bonus
  load-bearing; it doesn't any more. **But if loyalty is switched back on and
  that copy returns, the coupling returns with it**, so restate the draft in the
  same edit as any rate change rather than assuming prose is safe.
- 🔴 **The migration seeds were stale and would have been dangerous on a replay.**
  `2026_07_loyalty_points_v2.sql` inserts with `on conflict do nothing`, so its
  values only ever applied on first run; everything since was changed through
  /admin and never written back. It still names `earn_rate` **1** (a 50% return),
  review **50** ($25), signup **100** ($50), referral **200** ($100). Replaying
  the migrations onto a fresh project — the documented recovery path — would have
  built a store giving away half its revenue, silently.
  **`2026_08_loyalty_rates.sql` is now the authoritative statement of the live
  config**: it `update`s rather than inserting, restates every value, and raises
  if the rates aren't what it set. Keep it in step when a rate changes in /admin.
- VIP tiers **disabled** (`loyalty_tier2_threshold` / `loyalty_tier3_threshold` = 0)

Mechanics:
- Ledger table `loyalty_points` (append-only; balance = sum(points)). Idempotency
  via unique `(order_id, type)` and `(user_id, ref)` indexes.
- Earn/redeem awarded when an order flips to `paid` (orders PATCH → `awardOrderPoints`).
- **Refund/cancel clawback:** order → `refunded`/`cancelled` writes a `reverse`
  row negating the buyer's earned+redeemed points, **plus a `reverse_referral` row
  negating any bonus paid to the referrer** (a separate account, so it needs its
  own row — the `(order_id, type)` index allows only one row per type per order).
  Re-paying un-reverses both.
- **Signup bonus** in `/api/welcome`; **review reward** when a review is approved
  in admin; **referral** credited on the referee's *first paid order* (no self-referral).
  "First paid order" counts prior orders in `paid` **or `refunded`** state — a
  refunded order still reached paid, so refunding must not reset the guard and let
  the same buyer re-qualify as a fresh acquisition under a new code.
  Migration: `2026_07_loyalty_referral_clawback.sql`.
- **Review clawback:** unapproving *or deleting* a review writes a `reverse_review`
  row (`reverseReviewPoints`). Before 2026-08-15 approving paid out permanently —
  a review pulled as spam kept its point, and deleting was the fastest way to
  keep it. Three things it gets right and a rewrite must keep:
  - It reverses **the amount actually awarded**, read from the original
    `review:<id>` row — not `cfg.reviewPoints`. The reward is admin-editable, so
    reversing at today's rate after a change leaves the difference paid out.
  - The reversal row uses a **separate ref**, `review-reverse:<id>`. The unique
    index is `(user_id, ref)`, so reusing the award's ref would collide with the
    very row it's meant to negate. That also makes unapproving twice a no-op.
  - `awardReviewPoints` **deletes the reversal first**, so approve → unapprove →
    approve lands where a single approve does (same shape as `awardOrderPoints`).
  In DELETE the reversal runs **before** the row is removed: a failure then leaves
  the review still in admin to retry from, rather than points with nothing on
  screen to tie them to. Migration: `2026_08_loyalty_review_clawback.sql`.
- ⚠️ **A new ledger `type` needs a migration or it silently does nothing.**
  `loyalty_points_type_check` rejects unlisted types, and every caller treats
  loyalty as best-effort, so the rejection is swallowed and the feature looks
  like it worked. This bit `reverse_referral` and would have bitten
  `reverse_review`. Guarded by **`src/lib/loyaltyTypes.test.ts`**, which parses
  the migrations for the constraint *as last defined* and fails if any
  `type: '…'` written near `loyalty_points` in `src/` isn't allowed. Static, so
  it runs in CI. The clawback paths also now `reportError` under
  `loyalty.reviewClawback` / `loyalty.reviewUnreverse` instead of `console.error`.
- **Expiration:** `/api/cron/loyalty-expire` (daily) clears a balance after 12
  months of inactivity, with a warning email ~30 days prior. `/api/cron/loyalty-winback`
  (weekly) nudges inactive customers with a balance. Both use the `loyalty_notices`
  table for dedup and require `CRON_SECRET`.
- Migrations: `2026_07_loyalty_points.sql`, `_v2.sql`, `_v3.sql`.

## Loyalty admin (`/admin` → Marketing → Loyalty)
The twelve `loyalty_*` settings used to be reachable only through **Page content**,
a generic key/value box, and no screen anywhere showed balances, the ledger, or
what the programme owed. Both halves now live in one tab.
- **`src/lib/loyaltyAdmin.ts` is the shared, dependency-free half** — the key map,
  labels, help text, bounds and validation. Free of `node:` imports because the
  admin panel is a client component (same rule as `upload.ts` / `phone.ts`).
- **`getLoyaltyConfig` imports `LOYALTY_FALLBACKS` from it** rather than keeping
  its own literals. They were duplicated first; a drifted copy would show the
  owner one rate while the store transacts at another, into an append-only ledger
  a later retry can't correct.
- **The validator does NOT use `parseFloat`, and that's the point.**
  `parseFloat('2%')` is `2` — it reads a leading number and discards the rest. The
  old raw editor accepted `2%` into `loyalty_earn_rate` and the store started
  earning at 2 points per $1, a **100% return**, with nothing on screen or in the
  logs saying so. `validateLoyaltySettings` requires `/^-?\d*\.?\d+$/`, refuses a
  blank (`''` → fall back at transaction time, blank on screen — the same silent
  gap), refuses fractional points, a rate ≤ 0, a % over 100, a VIP multiplier < 1,
  and a Gold threshold ≤ Silver's (tiers match highest-first, so Gold would be
  unreachable while looking configured). Errors name the field — this is
  admin-only, so vagueness just makes the owner guess which box is wrong.
- **`settingsFromRows` deliberately keeps `parseFloat`**, quirks and all, because
  it must mirror what `getLoyaltyConfig` really does. A stored `2%` reads back as
  `2`, not as the fallback: hiding it would make the bad rate invisible again.
  Refuse on the way in, report honestly on the way out.
- The screen states the **return** (`earnRate × redeemRate`, the number that was
  actually decided), the earn rate as *dollars per point*, and that an order under
  $50 of net product spend earns **nothing** — `awardOrderPoints` floors, which is
  known and accepted (`2026_08_loyalty_rates.sql`) but invisible from `0.02`.
- **GET fails with a 500 if `site_content` can't be read.** `getLoyaltyConfig`
  treats that as "loyalty is off" so a blip can't break checkout — correct there,
  wrong here: this is an editor, and pre-filling a form with "off" that the owner
  then saves would turn the programme off over a transient error.
- Totals are computed over the ledger with an explicit `.range(0, 20000)` and a
  `truncated` flag, because PostgREST caps a select at 1000 rows by default and a
  silently capped **liability is a wrong dollar figure that looks right**.
  Liability floors each account at zero rather than netting negatives — the store
  still owes the customers in credit.
- **Manual grants** (`POST`) require an account (the ledger is keyed by auth user
  id), require a reason, refuse a deduction larger than the balance rather than
  clamping it, and write `type: 'adjust'` with a unique `ref` per grant so two
  goodwill grants to one person are two rows. `note` / `created_by` come from
  **`2026_08_loyalty_manual_adjustments.sql`**; GET falls back to the old columns
  and sets `needsMigration` if it isn't applied, so the tracking half still works.
- ⚠️ **`2026_08_loyalty_rates.sql` asserts the live rates and now drifts more
  easily.** It `update`s every `loyalty_*` key and raises if `earn × redeem ≠ 0.01`.
  Changing a rate through this screen changes the DB only — replaying migrations
  onto a fresh project would reset it, or fail the assertion. Restate that file
  whenever a rate is changed for real.
- `'loyalty'` is in `ALL_SECTIONS` and `USER_SECTIONS`, so it's grantable to staff.
- ⚠️ **`site_content` has no generic editor any more, and must not get one again.**
  Page content edited all three kinds of row in that table — the loyalty rates, the
  page copy, and the chat settings — through one box with no validation. The
  loyalty rows came out of it first, then the tab went entirely (2026-08-18).
  `'content'` is gone from `ALL_SECTIONS` / `USER_SECTIONS` and `ContentSection` /
  `CONTENT_LABELS` are deleted.
  - `/api/admin/content` **survives**, because the chat widget's settings live in
    `site_content` too and the Messages tab reads/writes them there. It was
    re-scoped with the tab: the guard is now `'messages'` (a `'content'` guard
    would be a permission no tab maps to, so only the owner could ever save chat
    settings), and PUT accepts **only the six `chat_*` keys** instead of any
    `{key, value}` — otherwise Messages permission would have been a way to
    rewrite the homepage headline, and a way around the Loyalty tab's validation.
  - Enforced by **`src/lib/loyaltyEditor.test.ts`**: it fails if `CONTENT_LABELS`
    or a Page content tab reappears, if a loyalty key loses its field in
    `LOYALTY_FIELDS` (which would make it editable *nowhere*), or if any route
    under `src/app/api/admin/` writes `site_content` without constraining which
    key. Comments are stripped first, so notes like this one don't read as the bug.

## Shipping copy vs. shipping code (IMPORTANT)
- **What the customer is charged: a flat $12 with no service choice, free at
  $300+.** Both numbers live in **`src/lib/shippingRates.ts`**
  (`FLAT_RATE_FALLBACK`, `FREE_SHIPPING_MIN`, `qualifiesForFreeShipping`), which
  `shipping.ts` re-exports. Carrier options appear at checkout only once
  `SHIPPO_API_KEY` / `CLICKSHIP_API_KEY` is set, and then they are the carrier's
  own service names ("Canada Post · Expedited Parcel").
- **`shippingRates.ts` must stay import-free.** It's read by `cart/page.tsx` and
  the home page, both **client** components, and `shipping.ts` carries 1100 lines
  of Shippo/ClickShip code plus `reportError` → `createServiceClient`. Importing
  that from the cart ships the whole carrier integration to every visitor to read
  two constants. Same split and same reason as `uploadKey.ts` vs `upload.ts`;
  enforced by `shippingRates.test.ts`, which also fails on any `process.env` read
  (an env-configurable threshold can't rewrite the prose that quotes it).
- **Free shipping is measured on the subtotal BEFORE discounts and points.** The
  cart shows shipping live, so measuring it after would show free shipping on a
  $310 cart and take it back the moment a coupon was applied — a charge appearing
  *because* the customer saved money. Applied as `>=`, so a $300.00 cart
  qualifies even though the copy says "over $300"; read strictly that's a support
  ticket every time. It also overrides a picked carrier rate (the offer is "free
  shipping", not "free standard shipping"), while keeping `shippingMethod` so the
  warehouse still knows which service to ship by.
- **Waiving the charge must also take it out of the tax base.** Verified live:
  $300.00 subtotal in BC totals $336.00 (12% of goods only), while $297.60 pays
  tax on its $12. Charging tax on shipping the customer was told was free is the
  bug `checkout.test.ts` guards.
- History worth knowing: the SEO content package promised "free
  shipping on orders over $300" in 13 places and a "2 PM EST" cutoff in 10, and
  seven city entries claimed Saturday dispatch. All three were false and all were
  stripped out. The free-shipping half was then made REAL instead, on the owner's
  decision — so that claim is now true and is advertised again on /shipping, the
  home page, three city pages, the cart and the chat replies. The EST cutoff and
  the Saturday dispatch stay wrong; don't paste that copy back in.
- `/shipping` used to advertise **Standard / Express / Local BC** as three
  pickable tiers, each "calculated at checkout", and the chat widget repeated the
  first two. None has ever existed. The page now states the flat rate, the BC
  origin and the 2:00 PM PT cutoff — facts that stay true after a carrier is
  connected.
- Enforced by **`src/lib/shippingCopy.test.ts`**, which scans every page and
  fails on: a free-shipping claim naming a figure that isn't `FREE_SHIPPING_MIN`,
  a claim while `checkout.ts` applies no threshold at all, the reverse (a
  threshold no page advertises — money given away that nobody was told about), a
  cutoff quoted in any zone but
  Pacific, a Monday-to-Saturday dispatch claim, a flat rate that isn't
  `FLAT_RATE_FALLBACK`, and a named tier with a promised transit time. It strips
  comments first, so the prose describing these bugs isn't read as the bugs. Each
  guard was mutation-checked by pasting the exact original line back.
  - Worth knowing: the tier check's character budget between the tier name and
    its transit claim has to be generous. At 20 it silently passed against the
    real `{ t: 'Express', d: 'Canada-wide · 1–2 business days' }` — the line it
    exists to catch — because the two sat exactly 20 characters apart.
- Cutoff lives in `SITE.shipping` (`cutoffHour` 14, `America/Vancouver`,
  `cutoffLabel` "2:00 PM PT"). Pages should render `cutoffLabel`, not a literal.

## Shipping
- 🔴 **The label carries NO SENDER NAME — `SHIP_FROM_NAME` is a bare `.`**
  (owner, 2026-10-08: *"can you take the 'ember peaks' off the return address on
  both API's, I didn't think I can do this. Just put a '.' in there"*). His
  reason, in his own words: *"imagine this scenario: someone uses the product
  alongside other dangerous opiates/drugs/alcohol (def happens) and they are
  found dead. They find my product with them with my company name all over it….
  Who gets the blame"*.
  🔑 **The street address is UNCHANGED, and that was asked for explicitly.**
  Offered a substitute address, he answered *"Still need the same return
  address, just take the company off it"* — so returns, carrier pickups and
  undeliverable parcels still come back to Nanaimo. **Do not re-propose a ghost
  address**; it was raised and declined.
  🔴 **This supersedes the 2026-08-31 decision**, which made it the legal entity
  `Ember Peaks Inc.` so the parcel and the card statement agreed. That reasoning
  was sound and the owner reversed it for the parcel only. **The card statement
  is untouched and still reads "Ember Peaks Inc."** — a different surface, named
  twice on the card screen on the client's own 2026-09-09 instruction and pinned
  by `cardPayment.test.ts`. Nothing in this change touches that, `/shipping`'s
  bank-statement FAQ, or `SITE.brandName`, which stays `7OHYEA`.
  🔴 **It reaches ClickShip as `name` AND `contact_name`, deliberately.**
  `contact_name` is **required to BOOK and ignored when quoting** — the asymmetry
  this integration has produced five times — so leaving the entity there would
  put the company back on whichever of the two Freightcom prints while every
  rate quote went on looking perfect. On Shippo it is `address_from.name`.
  ⚠️ **One character is the shortest value either carrier has ever been given,
  and a quote proves nothing.** If a booking starts failing with
  `contact-name-required` or any name-validation error, this is the first thing
  to suspect — revert `SHIP_FROM_NAME` in Vercel and redeploy. The standing
  procedure applies in full: **buy one real label immediately after the change**,
  on each provider.
  ⚠️ **Trimmed before use.** Vercel's env field keeps a pasted trailing newline
  and does not show it — the trap that made a correct `DEVELOPER_PASSWORD` read
  as "Incorrect password" — and on a one-character name that is most of the
  value. Unlike `ADMIN_PASSWORD` this signs nothing, so trimming is free.
  🔑 **The check now prints the sender name on BOTH providers.** The Shippo half
  did not, so after this change there was no screen that could show what prints
  at the top of a Canada Post label — the `SHIP_FROM_COUNTRY` shape exactly, where
  the one screen that could have found it reported only which fields were
  *empty*. `/admin/dev` → Shipping → Run check, "Sender name".
  Pinned by `shipping.test.ts` (**six mutations verified**), which asserts the
  property — no company name reaches a carrier — rather than the one string, so
  it survives a change of placeholder and still fails on a revert to either the
  entity or the brand. ⚠️ Four existing assertions were **rewritten in the same
  change that made them false**, per the standing rule.
  ✅ **`SHIP_FROM_NAME` was set to `.` in Vercel Production and redeployed
  2026-10-08** (read back off the API: `updatedAt` moved, deployment READY on
  `76f036a`). The code fallback and the variable now agree, so neither can
  quietly reintroduce the name.
  ✅ **PROVEN 2026-10-11 — a real label was bought on EACH provider** (owner's
  word, in answer to that specific question, which is what makes it evidence —
  see the UPS note below on why a blanket all-clear is not). Both carriers
  accept a one-character sender name at BOOK time, not just when quoting, which
  is the only thing a rate could never have shown: `contact_name` is ignored
  when quoting and required to book, the asymmetry this integration has
  produced five times.
  ⚠️ **It also proves the new `SHIP_FROM_PHONE`**, set the day before, since
  both values were live when those labels were purchased. That is the one
  genuine piece of luck here and it is worth naming: two unverified changes to
  the same address went through on one test, so a failure would not have said
  which. **Change one at a time if there is a next one.**
  ⚠️ **If a booking ever refuses with a name-validation error, this is still the
  first thing to suspect** — put `Ember Peaks Inc.` back in `SHIP_FROM_NAME` and
  redeploy; nothing else needs undoing. Fallbacks the owner has already floated:
  a first name alone, or `Shipping Dept`.

### 🔴 The label's phone is a SECOND LINE, and a period is impossible here (2026-10-10)
Owner, asking for the same trick the name got: *"can you also take my phone
number off the return address and put a period there if it will allow you?"* —
then, after the mechanism was put to him, *"If you have to put a number in
there use this one"* / *"Actually ya might as well just put that number in
there"*. ✅ **`SHIP_FROM_PHONE` = `1-250-848-4079` in Vercel Production**
(set 2026-10-10; `updatedAt` moved). It was `1-250-713-3371`, his personal
mobile, which prints on the label and is therefore visible to every customer.
🔴 **A PERIOD CANNOT WORK HERE, and the reason is not a judgement call.**
`clickshipEstablishment()` strips the phone to digits (`replace(/\D/g, '')`,
the spec's "without any special characters") and then sends `phone_number`
**only if any digits survive**. A period has none, so the field is omitted from
the request entirely — `SHIP_FROM_PHONE = .` is byte-for-byte identical to
deleting the variable. The name could take one because `name` is free text that
is passed through; the phone is not.
⚠️ **Shippo does the OPPOSITE** — `toShippoAddr` passes `phone` through raw, so
a period would reach Canada Post as a literal phone number. So one value, two
different behaviours, and only one of them is a no-op.
🔴 **The dev check would have called it healthy.** `/admin/dev` → Shipping
prints "Origin phone" and flags it red only when the string is empty, so `.`
reads as configured on both providers while being absent on one. **The one
screen that could warn about this would not.**
⚠️ **Whether a carrier actually requires an ORIGIN phone is NOT measured here**
and the older note hedges it ("can refuse"). What *is* measured is the
**destination** phone: when `toAddress()` dropped it, every ClickShip booking
failed with `bad or missing data` while rate quotes stayed perfect. Same shape,
and it fails at label purchase — after the customer has paid.
🔑 **So a second number is strictly better than no number**, and that is what
was chosen. A courier with a problem parcel calls the sender, and the return
address already carries no company name — blank the phone too and it is a bare
street address a courier cannot resolve, on the address the owner explicitly
asked to keep for returns.
✅ **PROVEN ON A REAL LABEL 2026-10-11, on both providers** — see the
`SHIP_FROM_NAME` note above, which the same two purchases settled. ⚠️ Both
unverified changes to the return address rode on one test, so a refusal would
not have said which was at fault. **Change one at a time next time.**
✅ **The subscription was confirmed 2026-10-11.** His screenshot had shown
"Locked In Number · Subscription expires on October 16, 2026" in red — six days
after it went on the labels — and that is worth keeping as the *shape* of the
risk rather than deleting: a sender phone that stops answering is worse than one
nobody calls, because it is printed on parcels already in transit and returns
are exactly when it gets dialled. **Re-check it before any renewal date on a
number used here.**
⚠️ **`SHIP_FROM_PHONE` is NOT trimmed in code** (`process.env.SHIP_FROM_PHONE
|| ''`), unlike `SHIP_FROM_NAME`. ClickShip strips it to digits so whitespace
is harmless there; **Shippo would send it raw**, so a value pasted into Vercel
with a trailing newline reaches Canada Post. Set via the API here, so there is
none today.
- **`SHIP_CARRIERS` gates which carriers a customer is offered** (comma-separated,
  case/spacing-insensitive; unset = all). It exists because **quoting and buying
  are separate permissions in Shippo**: UPS quoted $15.35, a customer paid it,
  and the label purchase failed with "The UPS account is not yet registered".
  Nothing in the rate response predicted that, which is why this is a deliberate
  switch rather than something inferred from Shippo's `active` flag — an
  inference would have let that exact order through. Set it to carriers you have
  actually bought a label with. Excluding every quoted carrier reports
  `shipping.carriers` and falls back to the flat rate.
- 🔴 **Asked and answered 2026-08-30: "can we drop `SHIP_CARRIERS` and just use
  what Shippo and ClickShip report?" No.** Read the reasoning below before
  re-proposing it. The live account is the counter-example on its own — Shippo
  returns 9 rates from Canada Post *and* UPS, and lists `ups (1 of 5 active)`,
  so an auto-detected list contains UPS today. UPS quotes $15.35 against Canada
  Post's $18.85, so it would be cheapest and therefore the pre-selected default
  on every order, and its labels cannot be bought on this account. Moving the
  list into an admin screen (editable without a redeploy) was offered as the
  ergonomic half of the same idea and **declined by the owner** — don't build it
  speculatively.
- ✅ **`SHIP_CARRIERS` is set in Vercel Production and verified** (owner set it
  and redeployed 2026-08-14; confirmed on the live storefront — UPS gone, only
  Canada Post offered). Kept here because it was **unset for the whole time
  Shippo was live**, and the symptom is subtle: checkout offered "UPS ·
  Standard® $15.35" as the cheapest and therefore pre-selected option, and UPS
  quotes but cannot buy a label on this account, so the default choice on every
  order would have taken money for a shipment that couldn't move. An empty
  allow-list means allow-everything by design; it can't be a spelling mismatch,
  since `carrierAllowed()` normalises spacing/underscores/case.
  **If UPS ever reappears at checkout, this variable is the first thing to
  check** — it lives only in Vercel, so a fresh environment starts without it.
  Purolator is safe to list but quotes nothing until a Purolator account exists
  in Shippo; the connected list has none.
- **The check now reports the allow-list, because it didn't and that's how this
  survived.** `diagnoseShipping()` described Shippo's response only, so it said
  "Live rates are working" — true — while checkout offered an unbuyable carrier.
  It now filters the test rates through the same `carrierAllowed()` the rate path
  uses and shows "Shown at checkout" / "Excluded by SHIP_CARRIERS", and an empty
  allow-list raises `test.warning`. **`warning` is deliberately separate from
  `error`**: the rates genuinely work, and a broken setup that still returns
  rates is the dangerous one — nothing looks wrong until a purchase fails.
- **Carrier accounts are listed grouped, one row per carrier.** Shippo returns an
  account per carrier *contract*, so the live account has **five** `ups` rows,
  four inactive and one active. Flat, that printed `ups (inactive)` next to UPS
  quoting live rates and read as a contradiction. Now `ups (1 of 5 active)`, with
  active carriers sorted first (they're outnumbered 9:1). Don't "simplify" this
  back to one row per account.
- ✅ **UPS via ClickShip IS PROVEN — a real label was bought 2026-09-03**
  (owner's word, in answer to the specific question, which is what makes it
  evidence this time). That was the last unproven fulfilment path: **all three
  carriers have now had a label actually purchased** — Canada Post via Shippo
  (2026-08-27), Purolator via ClickShip (2026-08-31), UPS via ClickShip
  (2026-09-03). It is also the second independent confirmation that the
  `SHIP_FROM_COUNTRY` fix below took, on a different carrier from the first.
  Owner's decision 2026-09-01 after Kyle asked for UPS Standard; **recorded as a
  decision, not a defect** — do not remove it as a bug.
  🔑 **The record-keeping lesson from how this went wrong first is worth keeping.**
  This file said "PROVEN" on 2026-09-02 on the strength of a blanket "1-4 is all
  clear" covering four unrelated items. It was not proven: hours later **every**
  ClickShip booking was refusing, UPS and Purolator alike, with
  `data: {"customs_invoice":"required"}` on a domestic shipment. A blanket
  all-clear covering several items is not evidence for any one of them, and
  writing ✅ against a specific claim on that basis put a false statement in the
  file going into launch week. An answer to a named question is a different kind
  of fact from an answer to a list.
  🔑 **It comes from ClickShip, NOT Shippo** — `CLICKSHIP_CARRIERS=Purolator,UPS`
  while `SHIPPO_CARRIERS=Canada Post`. That distinction is the whole point of
  the per-provider allow-lists: the UPS incident below is about **Shippo's** UPS,
  which quotes and still cannot buy on that account. Nothing here retracts it.
  Adding `UPS` to `SHIPPO_CARRIERS` would reinstate the original bug.
  ⚠️ **Why proving this one mattered more than the others**: UPS quoted
  **$15.35** against Canada Post's **$18.85**, so wherever it is cheapest it is
  the PRE-SELECTED option — a broken purchase would have been most orders rather
  than one. **Buy one label immediately after adding a carrier, and revert the
  allow-list entry if it fails.** That is the procedure that caught the country
  bug and then confirmed its fix, and it is the right move for any future
  carrier: quoting and buying are separate code paths against separate carrier
  permissions, and this integration has produced five rate-vs-book asymmetries
  so far.
- **The client ships Canada Post AND Purolator** (updated 2026-08-12; was
  Canada Post only on 2026-08-09). The history worth keeping: UPS quoting rates
  was the original problem, not the solution — see the incident note below.
  ✅ **What is actually in Vercel, verified off the live admin 2026-09-02** (both
  rows print the raw env value): `SHIPPO_CARRIERS=Canada Post` and
  `CLICKSHIP_CARRIERS=Purolator,UPS`. All three carriers reach checkout, and
  each is served by the provider that can actually buy its label.
  ⚠️ **Purolator must stay out of the SHIPPO list**, and not as a style
  preference: that account has **no Purolator carrier account at all** (16
  connected, none of them Purolator), so listing it there advertises a carrier
  Shippo cannot quote or buy. If one is ever connected in Shippo, add it in the
  same pass as buying a test label — the allow-list is meant to name carriers a
  label has actually been bought from, per provider.
  No code change was needed for Purolator, which is worth knowing before anyone
  goes looking: `carrierAllowed()` already matches case- and spacing-insensitively,
  `trackingUrl()` already has a Purolator case, the admin fulfil dropdown already
  offers it, and the shipped email's carrier text is `` ` via ${o.carrier}` ``
  from the order rather than a literal. The `' via Canada Post'` in
  `api/admin/email-templates` is preview sample data for the template editor, not
  a live value. Pinned by tests in `shipping.test.ts` covering a two-entry
  allowlist, the spacings a person actually types, and that neither carrier
  crowds the other out of the picker.
- 🟡 **Purolator comes from ClickShip, not Shippo** (owner, 2026-08-30). The
  Shippo account has 16 connected carriers and **none of them is Purolator**, so
  Shippo quotes nothing for it and never will until an account is added there.
  ClickShip has it. An allowlist entry alone still quotes nothing — the rate has
  to come from *somewhere* — but the somewhere is ClickShip.
  ⚠️ **So the first Purolator order buys a label through a path nobody has ever
  bought a label through.** ClickShip's purchase path has only ever been tested
  against the published spec (no egress to Freightcom from here), and quoting
  and purchasing are separate code paths — the same split that produced the UPS
  incident. Place one real order and buy the label from `/admin` before a
  customer can pick it.
  Adding Purolator to `SHIP_CARRIERS` also doubles as the only clean test of
  whether ClickShip is quoting at all: a Purolator option appearing at checkout
  can only have come from ClickShip. Without it, both providers quote Canada
  Post, `bestRateChoices()` keeps the cheaper per carrier+service, and nothing on
  screen says which provider a rate came from.
  If a Purolator account is ever added to Shippo instead, note carrier accounts
  are per-mode there — one connected in test mode does not carry to live.
- ✅ **RESOLVED 2026-08-27 — Canada Post quotes AND buys.** The owner shipped a
  real order end to end: Canada Post Expedited Parcel, CA$18.98, tracking
  `1028972140765275`, confirmed pre-transit in Kyle's Shippo account. So the
  whole path works — rate, purchase, `orders.carrier` + `tracking_number`
  written, fulfilment flipped. **Live rates are no longer a launch blocker.**
  Purolator is still not connected (an allowlist entry alone quotes nothing);
  that is now an extra-carrier task, not a blocker. History below kept because
  the failure mode is worth recognising if it returns:
- ~~🔴 Canada Post is broken in Shippo, and Purolator isn't connected yet, so
  live rates are still a launch blocker.~~ `shipping.shippo.carrier`, 13 hits, last seen
  2026-08-09: *"There is a mismatch between the endpoints and the authorization.
  Please ensure production keys are used with production endpoints and
  development keys are used with development endpoints."* Test credentials
  against the live endpoint, or the reverse — an account setting in Shippo, not
  code. Until it's fixed every order falls back to the flat $12, which is safe
  (fulfil at cost) but is not a real quote.
  **The Shippo account is Kyle's** (confirmed 2026-08-14; it always was, and the
  2026-08-14 Supabase/Vercel transfer didn't touch it). So both this and the
  Purolator connection are fixed **in his dashboard** — no session here can do it,
  and nobody without login access to that account can even see the carrier state.
  `diagnoseShipping()` is the way to read it from our side without the login.
  History worth keeping: before the allow-list, Canada Post quoting nothing left
  UPS as the only carrier offered — and UPS labels can't be bought, so orders
  took money for shipping that couldn't be fulfilled.
  ⚠️ **`trackingUrl()` is duplicated** — `src/app/account/page.tsx` and
  `src/app/api/orders/route.ts` hold byte-identical copies (the second is
  commented as "server-safe copy"). Both currently handle Canada Post, UPS,
  FedEx, Purolator and DHL. Add a carrier to one and not the other and the
  customer's account page and their shipped email disagree about where to track,
  which nothing would catch.
- 🔴 **Shippo is LIVE. The $12 is only a fallback.** This section used to say
  Shippo was "OFF until the env vars are set"; that stopped being true and the
  stale note is why `/shipping`, `/`, the chat FAQ and three city pages went on
  advertising a flat $12 nobody paid. A real checkout to Niagara Falls quotes UPS
  Standard $15.35, and the owner reports $15–20 typical.
  `FLAT_RATE_FALLBACK` still applies when the address is incomplete, the carrier
  call fails, or every quote is filtered out — a real path, just not the usual
  one. **ClickShip is built to spec too** — see the ClickShip section below.
- 🔴 **The fallback is $25.** It fires exactly
  when the carrier could not be asked, which is when the true cost is least
  knowable, so it sits at the TOP of the observed range rather than below it
  (UPS Standard $15.35 to Niagara Falls; $15–20 typical per the owner). At $12
  every fallback order lost margin silently — the customer pays, the label costs
  more, and nothing reconciles the two. A judgement call, not a measurement, and
  one number in one file: `shippingCopy.test.ts` asserts it stays ≥ 15.35.
  The cart's "couldn't get live rates" notice is the ONLY customer-facing place
  allowed to name a price, and it must **interpolate the constant** — it carried
  a literal "$12" that had already gone stale, which is why the test now checks
  the shape of that mention rather than exempting the file. The checkout and
  shipping tests read the constant too; hardcoded `12`s in them read as verified
  arithmetic while encoding a rate that had moved.
- 🔴 **A PARTIAL FREIGHTCOM RATE LIST IS NOT A FINISHED ONE** — the SECOND
  cause of the flat-$25 order, found 2026-09-20 after the timeout fix below had
  shipped and Kyle reported it continuing: *"One customer chose UPS and then it
  charged the $25 default fee on order confirmation"*, *"still seem to be
  getting at least one of these default $25 shipping orders daily"*.
  🔑 **Freightcom rates ASYNCHRONOUSLY AND INCREMENTALLY**: rates arrive as each
  carrier reports, and `status: {done, total, complete}` counts them in. The
  poll loop's completion test ended `|| Array.isArray(rates)`, so the **first**
  poll carrying one carrier's rate ended it and the rest were never collected.
  🔑 **That makes it a RACE, which is the whole shape of the report.** It is
  intermittent rather than constant; it left **nothing** in `error_log` because
  every step behaved correctly on its own; and the cart and the order disagreed
  because they are two separate quotes seconds apart — the cart caught a list
  with UPS in it, the order's re-quote caught an earlier partial that had not.
  `validateShipping` then matched nothing and fell to `FLAT_RATE_FALLBACK`.
  ⚠️ **`complete >= total` is a THIRD completion signal, never the only one.**
  `status: {done:true, total:0, complete:0}` is a real response — the request
  was rejected before any carrier was asked, which
  `shipping.clickship.norates` already records — and `0 >= 0` would read that
  as "everyone has answered", reintroducing the bug for exactly the requests
  that are already broken.
  ⚠️ **The partial is still taken on the LAST poll, deliberately.** Deleting
  that path outright would mean a renamed completion field turns every quote
  into "timed out, no rates" — strictly worse than the bug being fixed, and
  silent in the same way. The budget is spent first, then the best partial is
  used: today's behaviour, only after waiting for the carriers instead of
  before. It reports **`shipping.clickship.partial`**, and that row **alerts**
  where this integration's other ClickShip rows do not — `.norates` costs a
  customer nothing while Shippo still quotes, and this one can charge the wrong
  price for a carrier that was silently missing.
  🔴 **The poll schedule SUMS to 12s and is bounded above by
  `PROVIDER_QUOTE_TIMEOUT_MS.clickship` (14s).** Raise it past that and
  `capProvider` kills the request mid-poll, which turns "we waited and took a
  partial" into "ClickShip contributed nothing" — the failure that table exists
  to prevent. If more time is genuinely needed the cap moves first, and the
  route backstop (derived) and `maxDuration` follow it.
  Pinned by `shipping.test.ts` (5 tests, **five mutations verified**, including
  pasting the original `|| Array.isArray(rates)` back). ⚠️ One existing test had
  to be rewritten in the same change: it read the round count off the first
  `for (let i = 0; i < N; i++)` in the file, which was the poll loop only by
  coincidence, so naming the constant made it match an unrelated loop and fail
  against correct code.

  #### 🔴 `CLICKSHIP_POLL_MS` backs off — short first, long later (2026-09-22)
  **This is the fix for "the cart is slow"** (Andrew relaying a Kyle meeting,
  2026-09-22: *"The cart is acting buggy and slow most of the time it's messing
  w peoples orders"*), and **the partial-rate fix above is what caused it.**
  Before that change the loop returned on the first poll carrying any rates —
  fast and wrong. The flat 1.5s × 8 that replaced it meant a request Freightcom
  finished at 1.6s was not noticed until 3.0s, and one finished at 3.1s not
  until 4.5s: up to a second of dead waiting on **every** quote, for nothing.
  🔑 **The SHAPE of the schedule is the fix, not its total.**
  `[400, 400, 500, 700, 900, 1200, 1500, 1800, 2200, 2400]` still sums to 12s
  and still spends all of it on a genuinely slow carrier. Checking early costs
  one extra GET on a slow request and saves up to a second on the common fast
  one; backing off keeps a slow request from spending its budget on requests
  instead of on waiting. **Correctness is untouched** — completion is still
  only what Freightcom's own `status` says.
  ⚠️ **`CLICKSHIP_POLLS` is DERIVED from the array's length.** Pinning it back
  to a literal leaves the tail sleeping `undefined` (i.e. 0ms) or leaves the
  tail unpolled, and both are silent.
  ⚠️ **A schedule that is declared and then ignored is the one mutation every
  other assertion passes** — same poll count, same sum, and only the latency it
  exists to fix comes back — so the test reads the `setTimeout` *inside the rate
  loop* by name. It also no longer measures `rounds × interval`: the first bare
  `setTimeout(r, 1500)` in the file is now the **booking** loop, a different
  budget entirely, so that assertion would have gone on passing for the wrong
  reason. Five mutations verified (flat schedule, descending schedule, sum over
  the cap, literal back in the loop body, stale `CLICKSHIP_POLLS`).
- 🔴 **THE ORDER'S RE-QUOTE MUST OUTLAST THE SLOWEST PROVIDER** — the reason
  orders were landing on the flat rate while the cart had shown a real carrier
  price. Kyle, 2026-09-17: *"Still seeing quite a few orders coming through with
  the default $25 shipping charge, calculator is still not working properly all
  the time"*. The calculator was working.
  **The cart and the order asked the same question with different clocks.**
  `/api/shipping-rates` allows 17s, so the customer was shown Purolator or UPS
  and picked it. `validateShipping` then re-quotes to verify that claim and
  capped the whole thing at **7000ms** — below the ~12s ClickShip needs when it
  polls three or four times, which is its NORMAL behaviour. Nothing matched, so
  the order silently recorded `FLAT_RATE_FALLBACK`. Every step was individually
  correct, which is why `error_log` was clean and why the customer's screen
  looked right the whole way through.
  🔑 **It is the same fault recorded two bullets up for the cart route** — *"a
  single 6s cap for both cut ClickShip off while it was working normally, every
  time"* — fixed there 2026-09-01, and this backstop was never moved with it.
  **Fixing one instance of a shared clock and leaving the other is how a symptom
  migrates instead of going away**: it stopped presenting as "no rates at
  checkout" and started presenting as "the wrong price on the order", which
  nobody is looking at a screen to notice.
  🔴 **The orders route had NO `maxDuration`**, so it ran on the platform's 10s
  default — that is what forced the backstop down to 7s in the first place. Both
  move together: `maxDuration = 30`, and `ORDER_QUOTE_BACKSTOP_MS` is **derived**
  from `Math.max(...PROVIDER_QUOTE_TIMEOUT_MS) + 3000`, never a literal. A
  literal goes stale the moment a provider's cap moves, exactly as 7000 did.
  ⚠️ `maxDuration` is build output, not an env var — it needs a deploy.

  #### 🔴 An EXACT-CENT match turned a $1.54 carrier re-price into a $25 charge (2026-09-22)
  **The THIRD cause of the flat-$25 order**, and what was left after the
  timeout fix above and the partial-rate-list fix below it. The cart and the
  order are two *separate* calls to the carriers seconds apart, and
  `validateShipping` accepted the customer's claim only on
  `Math.abs(r.amount - claimedAmount) < 0.01`. Carriers re-price continuously,
  so **any movement at all** matched nothing and recorded `FLAT_RATE_FALLBACK`.
  From the live `error_log` (`shipping.fallback`, 8 occurrences): shown
  **UPS · Standard $11.53**, re-quoted **UPS · Standard $13.07** — same
  carrier, same service, **$1.54** apart — charged **$25**, *more than either
  real figure*.
  🔑 **`SHIPPING_DRIFT_TOLERANCE` is $3.00 ABSOLUTE, and the observed case is
  what rules out a percentage.** 10% of $11.53 is $1.15 and would **not** have
  caught the reported $1.54; rates here run $11–25, so a percentage band is
  narrowest exactly where the drift is proportionally largest. $3 is about
  twice the one drift anyone has measured, and it is a bounded maximum the
  store can give away per order.
  🔴 **The CARRIER AND SERVICE must match exactly — the band is only half the
  rule**, and a claim carrying no label is refused outright. Price alone within
  $3 would let a claim buy a *cheaper carrier the customer never picked*, which
  turns the tolerance into a discount on anything quoted. The anti-tamper
  property is unchanged where it matters: $1 against a $13.07 service is
  nowhere near the band and still falls back.
  ⚠️ **The CUSTOMER'S price is charged, never the re-quote.** They were shown a
  number and agreed to it; billing the carrier's newer figure is a
  bait-and-switch for a dollar. So the store absorbs the movement — the
  accepted trade, and **`shipping.drift`** records every instance (`shown`,
  `requoted`, and a **signed** `absorbed`, because a carrier coming back
  cheaper costs nothing and a bare magnitude cannot tell the two apart).
  `alert: false`, same reasoning as `shipping.services`: nothing is broken.
  🔑 **`shipping.fallback` now carries `sameService` / `drift`, and that is the
  field that says WHICH fault a $25 row is.** A number means the customer's own
  service *was* quoted and only its price moved, so the band may simply be too
  narrow; `null` means the service was not quoted at all — a different problem
  (the carrier dropped out, or the two quotes weighed different baskets) that
  widening the band cannot fix. It is what lets this be tuned from evidence
  rather than guessed at a second time.
  ⚠️ **`getRates` returns rates sorted ASCENDING**, so two providers quoting
  one service (Shippo and ClickShip both sell Canada Post) always arrive
  cheapest-first. The match therefore takes the **closest**, not the first:
  cheapest-first refuses a claim nearer the dearer copy while a rate supporting
  it sits in the same list.
  Pinned by `shipping.test.ts` (8 tests, **eight mutations verified**).
  ⚠️ **Two fixtures here survived mutation before they were corrected**, both
  the same mistake — a case that cannot distinguish the two rules. The
  cross-carrier test first claimed $16.00, which is within $3 of Canada Post's
  *own* $18.85 and so was rightly accepted; and the duplicate-service test
  claimed a price nearest the **cheapest** copy, which the ascending sort makes
  identical to taking the first. **Build a case from the real quote and check
  the mutant actually fails.**

  #### 🔴 The customer could COMMIT to the flat rate while the quote ran (2026-09-24)
  **The FOURTH cause of a $25 order**, reported by Kristine after the three
  above had shipped: *"We're still having issues with 25 dollar shipping
  showing up it showed up on two orders"*.
  🔑 **It is the only one of the four that leaves NOTHING in `error_log`, and
  that is what identifies it.** `validateShipping` returns at its very first
  line when the claim already equals `FLAT_RATE_FALLBACK` — correctly, since
  re-quoting somebody who was shown $25 could only bait-and-switch them — so
  every instrumented path added for the other three is skipped. From the
  database the order is indistinguishable from an address no carrier serves.
  **Check `shipping.fallback` FIRST: no row for a $25 order means this one.**
  🔴 **The window is far wider than "a slow carrier".** The cart's quoting
  effect debounces **900ms before it even asks**, and `setRatesLoading(true)`
  runs *inside* that timeout — so for the first 900ms there is no spinner, no
  notice, no selected rate, just `$25` in the summary and an enabled red
  button. ClickShip then polls for up to ~12s. On a phone (~99% of traffic),
  finishing the postal code and pressing Place order inside that window is the
  ordinary thing to do, not an edge case.
  - **`quotePending` in `cart/page.tsx` holds the button**, and the label says
    *"Checking shipping…"* — a red button that does nothing when pressed reads
    as the checkout being broken, which is the complaint this area keeps
    producing. `handleCheckout` refuses too, for a stray Enter or a double
    click landing on the same tick.
  - 🔴 **It is derived from `quoteAddress.ok`, the SAME memo the effect gates
    on.** That is the load-bearing part: a gate that thinks an address is
    quotable when the effect does not would hold the button **for ever**, on an
    address nobody is asking a carrier about — turning a $25 order into no
    order at all. Two copies of that condition is exactly how that happens, so
    there is one.
  - 🔴 **It lifts on EITHER outcome** — a rate is selected (the effect
    auto-selects `rates[0]`) or `ratesUnavailable` is set, which every path
    including the `catch` reaches. ⚠️ **Not keyed on `ratesLoading`**, which is
    false through the whole 900ms debounce and would leave the original hole
    open.
  - ⚠️ **`FLAT_RATE_FALLBACK` is still the designed floor.** An address no
    carrier prices is never held; measured in a browser, it still checks out at
    $25. What changed is only that nobody pays it while the real answer is in
    flight.
  - 🔴 **The silent early return now reports `shipping.flat`** (`alert: false`,
    its own scope). An unquotable address legitimately pays this so it is a
    *count*, not a failure — and `claimedLabel: null` is the shape worth
    looking at, since it means no rate was ever picked. Sharing
    `shipping.fallback`'s fingerprint would merge the two faults this whole
    section exists to tell apart.
  - Pinned by `shippingQuote.test.ts` + `shipping.test.ts` (**eleven mutations
    verified**). ⚠️ **Three existing assertions had to be rewritten in the same
    change**: they required the trimming and the quotable test inline in the
    effect, i.e. they **pinned the mechanism** that had to move for the gate to
    share it. The property is unchanged and still checked, one level up.
    ⚠️ A fourth, *"still never blocks checkout on a quote"*, was **narrowed to
    the effect** rather than deleted — the effect still only decides whether to
    ask; it is the button that now waits.
  - Browser check: **`scratchpad/verify-quote-gate.js`** at 390 and 1280, plus
    a carriers-quote-nothing run. 🔴 **It DELAYS the stubbed
    `/api/shipping-rates` on purpose** — answered instantly the window does not
    exist and every assertion passes vacuously, which is the one thing that
    cannot be allowed here, because the window *is* the bug.
    ⚠️ The age-gate key is **`7oh_age`**, not `7oh_age_ok`; seeding the wrong
    one leaves the overlay intercepting every click, which reads as the cart
    being broken.

  #### 🔴 Every `shipping.*` row NAMES its order (2026-09-25)
  Kristine, giving the two orders behind the report above: *"Orders with error
  ORD-MUFTDZJ2, ORD-MUFVN43Z"*. **Not one row carried an order number**, so the
  only join available was an approximate one — `error_log.last_seen` against the
  order's timestamp, read off two screens by eye. Four causes of a $25 charge
  now have instrumentation and the first question asked of any of them is
  *which order is this*.
  🔑 **The value already existed at the right moment.** `orderNumber` is minted
  in `/api/orders` **before** `priceOrder` runs, so it needed threading, not
  inventing: route → `priceOrder(sb, input, catalog, orderNumber)` →
  `validateShipping(…, items, orderNumber)`. Nothing about the price depends on
  it, and it is deliberately **not** read from the request body.
  🔴 **It goes in the DETAIL, never in the message.** `record_error`
  fingerprints on the message with digits collapsed to `#`, and an order number
  is base36 — the **letters survive**, so every order would mint its own
  fingerprint, its own row and (on an alerting scope) its own email. The dedup
  is what makes this log readable at all.
  ⚠️ **Consequence, and it must be understood before relying on it:**
  `error_log.detail` holds the **last occurrence only**. A row with 8
  occurrences names the most recent order, not all eight — the same trade
  already recorded for `shipping.clickship.norates`. What it buys is that the
  **newest** complaint is answerable, which is the one that gets reported.
  ⚠️ `order: orderNumber || null` — **`null`, never a placeholder.** The two
  diagnostics call `validateShipping` with no order behind them; a made-up id
  reads exactly like a real one and would be looked for in the orders table.
  Pinned by `shipping.test.ts` (**seven mutations verified**, including the
  number leaking into the message and the route quietly dropping the argument —
  which nothing else would catch, since the field would simply read `null` for
  ever).
  ✅ **The two reported orders were diagnosed BY ABSENCE, and the method is
  reusable.** An order number is `Date.now().toString(36)`, so it **decodes to
  its own timestamp** — `parseInt('MUFTDZJ2', 36)` is 2026-09-24 17:37 UTC — and
  no database is needed to date one. `ORD-MUFTDZJ2` (17:37) and `ORD-MUFVN43Z`
  (18:40) sit in a window where `error_log` holds **nothing at all** between
  02:23 and 20:26 that day. Causes 1–3 all write `shipping.fallback`, a PO box
  writes `shipping.pobox`, a carrier outage writes `shipping.shippo.carrier` —
  so the empty window rules out every other cause and leaves the fourth. The
  fix was committed at 19:30 UTC, i.e. **50 minutes after the second order**.
  🔑 **Sanity-check the decode before trusting it**: `ORD-MU5TO99U` decodes to
  17:47 and its `shipping.clickship.labelshape` row is stamped 18:02, fifteen
  minutes later, which is exactly how long buying a label takes.
  🔴 **The LAST silent $25 is now recorded too** — `!(claimedAmount > 0)` also
  returned the flat rate and wrote nothing. The honest cart cannot reach it (it
  posts `selectedRate.amount` or `FLAT_RATE_FALLBACK`), so today it is a
  crafted body; it is instrumented anyway because a future cart that stops
  sending the field would bring the whole class back in silence. It carries its
  **own message**, not just its own detail — `record_error` fingerprints on the
  message, so sharing wording would merge "no amount was claimed" into "the
  customer agreed to $25" under one count.
  ⚠️ **Recorded, never refused**: it still returns `FLAT_RATE_FALLBACK`. A
  mutation returning **$0** survived the first test here, whose name promised
  the amount and whose body only checked that a row was written — free postage
  on a malformed body, which is worse than the fault being diagnosed. **Assert
  the amount, not the row.**

  #### 🔴 `/api/cron/shipping-watch` — the detector for the FIFTH cause (2026-09-25)
  Kristine, after the four fixes shipped: *"Make sure it wont hapoen again"*.
  🔑 **The four fixes cannot promise that and this does not claim to.** What
  every one of them had in common is not a shared bug — they were four
  unrelated faults in four files — it is that **a customer told Kyle, Kyle told
  Kristine, and days passed.** Three of them wrote nothing to `error_log` until
  instrumentation was added *after* the report that found them; the fourth
  wrote nothing by construction. So what is closed here is the **delay**, not
  the possibility.
  🔴 **It reads the ORDERS table, never `error_log`, and that is the whole
  point.** `error_log` holds the causes somebody already thought to instrument,
  which by definition excludes the next one. `orders.shipping` holds the
  **outcome** — what the customer was actually charged — so it sees a cause
  nobody has imagined yet. That is the only kind left.
  🔴 **It judges a RATE, never a count.** `FLAT_RATE_FALLBACK` is a legitimate
  outcome: an address no carrier will price still has to check out, which is
  the standing rule all four fixes were careful not to break. One flat order in
  a day is the system working; eight of twenty-two is a defect. Only the
  proportion separates them.
  ⚠️ **BOTH thresholds are required and each guards a different false alarm.**
  `MIN_FLAT_TO_ALERT` (4) covers a small sample — two orders that are both PO
  boxes is 100% and perfectly healthy — and `MAX_FLAT_SHARE` (0.25) covers
  growth, since at 200 orders a day a bare count alerts on five genuine
  unquotable addresses every morning. Either alone trains whoever reads it to
  ignore the next one, which is this file's standing rule about a
  permanently-red pipeline.
  ⚠️ **The 25% is a JUDGEMENT CALL, not a measurement, and the code says so.**
  No healthy baseline exists to set it from: every figure in `error_log` before
  2026-09-24 mixes real unquotable addresses with the four bugs. **The first
  firing is what calibrates it** — which is why the counts are in the *message*
  rather than only the detail, so the mail itself says whether the threshold is
  wrong or the store is. If it fires on a day whose flat orders are all genuine,
  raise the number; do not delete the check.
  🔴 **This is the one flat-rate row that ALERTS.** `shipping.flat`,
  `shipping.fallback` and `shipping.drift` are all `alert: false` on purpose,
  because a single occurrence of each is legitimate or already priced
  correctly. A *rate* that climbs is the thing nobody finds on their own —
  the same reasoning as `shipping.delivery.problem`. Its scope is
  `shipping.flat.spike`, deliberately its own: sharing `shipping.flat`'s
  fingerprint would bury the alert inside the silent count it is measuring.
  ⚠️ **A failed read is a 500, never a healthy zero.** "0 of 0, all fine" from
  a broken query is a clean bill of health nobody earned, and it would hide the
  spike for as long as the query stayed broken — the exact shape of failure the
  whole section above exists to end. Reported as `cron.shipping-watch.read`.
  ⚠️ **It matches on the AMOUNT, never on `shipping_method` being null.** The
  fourth cause returns the customer's own label beside the fallback amount, so
  a flat-rate order *can* carry a method — keying on the label would miss
  precisely the cause this was built after. Accepted cost: a carrier quoting
  exactly $25.00 counts as flat, which errs toward alerting.
  Pinned by `shippingWatch.test.ts` (18 tests, **ten mutations verified**),
  including that the route is actually **in `vercel.json`** and on a *daily*
  schedule — a route nothing calls is the same as no route, and nothing else in
  the repo would notice.

  #### 🔴 THE INVARIANT: no exit may charge the flat rate in silence (2026-09-25)
  Kristine: *"Can we prevent a fifth cause"*. The four are four unrelated
  faults in four files, so nothing prevents another — but **what made all four
  expensive is shared and IS preventable**: the order landed in the database
  indistinguishable from an address no carrier serves, so it took a customer,
  then Kyle, then days. Instrumenting causes one at a time only ever covers the
  ones somebody already knows about.
  🔑 **So the test is the rule, not another per-bug guard.** `shipping.test.ts`
  walks **every** `return` in `validateShipping` that hands back the fallback
  and fails unless a `reportError` sits in that branch.
  ⚠️ **Anchored on the PRECEDING report, never on one appearing anywhere in
  the function** — a single call at the top would otherwise satisfy every exit.
  The window back to the previous exit is that branch's own body.
  ⚠️ **It reads the COMMENT-STRIPPED source.** `validateShipping` carries more
  prose than code and that prose names every scope these checks look for, so a
  raw-source version passes against a mutant that deleted the call and left the
  paragraph explaining it. That is `noComments()` for the **seventh** time.
  🔑 **It found TWO more the moment it was written, neither on anyone's list:**
  - 🔴 **`shipping.noproviders` — NO CARRIER CONFIGURED AT ALL.** Every order
    silently charged the flat rate, the whole store quoting nothing while the
    storefront looks completely healthy. Both keys go missing together on
    exactly the events this project has already had — a fresh environment, an
    ownership move, an env var edited in Vercel — and **`getRates()`'s own
    config rows cannot cover it**, because with both providers off
    `validateShipping` returns before `getRates` is ever called. **It ALERTS**,
    alone among the flat-rate rows: the others count something legitimate, this
    one is the store having stopped asking.
  - **`shipping.unquotable`** — counted, not alerted. The orders route already
    refuses an incomplete postal code and a province that contradicts it, so
    reaching here is genuinely unquotable rather than a fault; it still pays the
    flat rate, so it still says so.
  **Four mutations verified**, the one that matters being a **brand-new silent
  exit** added where none existed — which is the case the invariant exists for,
  and the only kind of test that can catch a cause nobody has thought of.
  ✅ **The class it left open is now closed too — see the signed quote below.**

  #### 🔴 THE SIGNED QUOTE: the order stops asking the carriers twice (2026-09-25)
  `src/lib/quoteToken.ts`. Three of the four causes above are **one class**: the
  cart and the order are two separate carrier quotes seconds apart, and they
  disagreed — a clock that cut ClickShip off, a partial Freightcom rate list, a
  $1.54 re-price. All three are fixed. All three existed **only because the
  question was asked twice.**
  🔑 **The re-quote was doing an AUTHENTICATION job with a PRICING call.** All it
  ever needed to establish is *did this number come from us* — and every one of
  those bugs lived in the machinery of asking again. `/api/shipping-rates` now
  signs what it offered (HMAC-SHA256 over the rate list + an address fingerprint
  + the parcel weight + issued-at); the cart posts the opaque string back as
  `quote_token`; `validateShipping` verifies it and **makes no carrier call at
  all**. One quote, so nothing can disagree with it.
  🔴 **It is STRICTER than what it replaces, not a relaxation.** The re-quote
  path accepts any claim within **$3** of a rate the carriers happen to return
  now (`SHIPPING_DRIFT_TOLERANCE`, itself the fix for cause 3). A signature
  accepts **only a rate this server actually issued**. Forged, edited, replayed
  onto another address, or expired buys nothing.
  🔴 **NOTHING here may fail open to the flat rate, and that is the whole safety
  argument.** Every rejection falls **through** to today's re-quote, so a bug in
  this file costs a carrier call and never a customer's $25 — pinned by a test
  that there is no exit at all between the verify and the provider gate.
  🔴 **It verifies BEFORE the provider and address gates**, deliberately: behind
  them, a store with its keys unset would refuse a perfectly good signed quote
  and charge $25, which is the exact failure `shipping.noproviders` exists to
  catch.
  🔴 **It works with NO configuration.** `QUOTE_SIGNING_SECRET` if set, otherwise
  a key **derived from `SUPABASE_SERVICE_ROLE_KEY`** by an HKDF extract (one HMAC
  with a purpose-naming salt — a token leaks nothing about the credential
  underneath it). This project sets its env vars by hand and its own standing
  lesson is that **a feature which stays inert until somebody remembers a setup
  step gets reported as broken** (`subscribers.source`; `CRON_SECRET` unset in
  Production for weeks). A shipping fix that silently does nothing would be that
  trap on the one path that has already cost four rounds of diagnosis.
  ⚠️ **Deliberately NOT `ADMIN_PASSWORD`**, which doubles as the signing key for
  every admin session: rotating it already logs every admin out, and coupling
  checkout to that blast radius makes a routine credential change a shipping
  change. Rotating the service key costs a re-quote and nothing else.
  🔴 **What is bound, and why each one.** The **rate list** (all four, not the
  one the cart pre-selects — the customer may switch, and a token that only works
  if you accept the default is one that mostly does not work); the **address**
  (or a Niagara Falls quote prices a parcel to Iqaluit, *looking exactly like the
  feature working*); the **parcel weight** (or one tablet's quote ships a 5 kg
  box). Weight alone identifies the parcel — `defaultParcel`'s dimensions are
  constant.
  ⚠️ **The fingerprint EXCLUDES the unit line and the phone**, because only one
  end quotes them: `/api/shipping-rates` does not put the unit in its shipment
  while `validateShipping` does. Binding on it would refuse a token for every
  customer living in an apartment — silently, and only for them. Neither changes
  a rate. It also normalises case and whitespace, because the cart posts trimmed
  values and the order posts the raw form fields.
  🔴 **Signed over the address AS POSTED, never over `shipment.to`.** That object
  renames `street` to `street1`, so fingerprinting it hashes an empty street at
  one end and the real one at the other — every token refused, for a reason
  nothing on any screen could show. Both ends must fingerprint the same field
  from the same source. Mutation-verified.
  ⚠️ **Signed AFTER `bestRateChoices()`**, or the token would authorise a service
  the store chose not to sell (`shipServices.ts`) or a carrier the allow-list
  excluded because its labels cannot be bought — the original UPS incident,
  reintroduced with a signature making it authoritative.
  ⚠️ **`QUOTE_TTL_MS` is 60 minutes, and it bounds REPLAY, not freshness.** The
  store already commits to the price the customer was shown (`shipping.drift`
  charges the shown figure, not the carrier's newer one) and the cart displays
  its quote until the address changes — so a token outliving the carrier's
  pricing is the policy already in force. A replay can only buy a price this
  server offered for that exact address and parcel. A test caps it at 4 hours as
  a **tripwire**: raising it is a decision, not a tidy-up.
  ⚠️ **Server-only — the cart must never import it.** It reads the key and
  imports `node:crypto`; the cart holds the token as an opaque string. Same rule
  as `upload.ts` vs `uploadKey.ts`, with a far worse failure. Pinned.
  ⚠️ **The token is cleared everywhere the rates are** (four sites), pinned by a
  count. A token left behind after the rates were cleared describes an address
  the customer has since changed — the server refuses it and re-quotes, so **the
  fix switches itself off with nothing failing**, which is the exact silence this
  area exists to end.
  🔴 **`shipping.quote.token` (`alert: false`) records a token that WAS issued
  and did not hold**, with the reason **in the message** so `record_error` gives
  each reason its own row and its own count. **`absent` and `no-key` are not
  reported**: they are the ordinary state of an older cart or a deployment with
  no key, and a permanent row at the top of a screen headed *"failures the store
  recovered from silently"* is how a log stops being read — the trap the
  ClickShip label row already taught.
  ⚠️ **`validateShipping`'s extras are an OBJECT, not two more positional
  arguments** (`{ orderNumber, quoteToken }`). Both are optional strings, so
  passing them the wrong way round would typecheck perfectly and fail in silence
  — the token never verifying, and every row naming a token where the order
  belongs.
  Pinned by `quoteToken.test.ts` (31 tests) plus five in `shipping.test.ts`,
  **twenty-two mutations verified**. ⚠️ Two survived the first pass, both
  instructive: an `if (!claimedLabel) return …` guard **could never fire** (the
  `find` already requires an exact label match) and was deleted rather than
  tested around — the shape this file already records as worse than nothing; and
  the payload-version check survived until a test **re-derived the key to mint a
  validly-signed payload that is still wrong**, because nothing exported can make
  one and a signature proves the payload is *ours*, not that it is *readable*.
  ⚠️ The invariant above had to be **strengthened in the same change**: this
  function now reports things that are not about the flat rate, and one of them
  sits between two flat-rate exits — so "a reportError somewhere in the window"
  would let an unrelated row stand in for a deleted one. The **last** report
  before each exit must name the flat rate.
### 🔴 A PO BOX is Canada Post only, and it is enforced in `getRates()` (2026-09-22)
`src/lib/poBox.ts`. Canada Post is the only carrier this store sells that
delivers to a PO box — `shipServices.ts` already recorded that, which is why its
option carries "Must use for PO Boxes" and why `applyServiceRules()` never drops
the carrier. **What was missing is anything stopping the other two being
OFFERED**: a PO-box customer could pick Purolator, pay for it, and find out days
later.
🔑 **Freightcom refuses the address outright, which is what made it visible.**
`shipping.clickship.norates` reached **68 occurrences** on one Sechelt box:
`street: "PO BOX 99900 YS 124 995"`, `status: {done:true, total:0, complete:0}`.
`total` is the number of carriers Freightcom **queried** — zero means it
rejected the request before asking anyone, so every PO box order spent ~12s of
its quote budget to be told nothing and wrote the loudest row in the log.
- 🔴 **The rates are filtered POSITIVELY against `PO_BOX_CARRIERS`, never by
  intersecting the allow-lists.** An empty allow-list means *allow everything*,
  so intersecting an unset `SHIPPO_CARRIERS` with it yields empty — which reads
  as allow-everything again and lets UPS straight back through. Mutation-checked
  on exactly that configuration, which is also what a fresh deployment has.
- 🔴 **Skipping a provider is the LATENCY win; the filter is the guarantee.**
  `providerServesPoBox()` is **derived from the provider's own allow-list**, so
  `CLICKSHIP_CARRIERS=Purolator,UPS` is not asked and a future Canada Post
  contract there would be, with nothing to update. A provider with **no**
  allow-list cannot be ruled out and is still asked — the filter is what makes
  that safe.
- 🔴 **`carrierAllowed()` now lowercases BOTH sides.** It normalised only the
  carrier and took allow-list entries as given, which worked solely because
  `parseCarrierList` happens to lowercase what it reads from the environment —
  an invariant nothing stated. `PO_BOX_CARRIERS` is display-cased (the admin
  badge and the error rows print it), so against the old version it matched
  **nothing** and silently dropped every carrier for a PO box. Caught by the
  tests, not by reading it.
- 🔴 **`shipping.pobox` fires on EITHER route to an empty list** — rates came
  back and none could serve the box, *or* every provider was skipped because
  none of their allowed carriers can. The second is the quieter fault: nothing
  is asked, so no provider writes a row of its own. The first version gated on
  `allowKept.length > 0`, i.e. on rates having come back, which is exactly what
  that case does not produce; a test caught it. `notAsked` names the skipped
  providers, because "no rates, nobody asked" is a **configuration** answer and
  looking for a failed request would find none.
- ⚠️ **`shipping.carriers` now tests `allowKept`, the allow-list's own output.**
  It read `rates.length === 0` while those were the same list; with the PO box
  filter between them that spelling reports a postal constraint as a
  `SHIP_CARRIERS` misconfiguration. **The obvious patch — adding
  `&& carrierKept.length > 0` — is a guard that can NEVER fire**, since
  `applyServiceRules()` never empties a non-empty list.
- ⚠️ **Which way to be wrong.** A false positive costs a customer two carrier
  choices and Canada Post still delivers; a false negative sells a parcel that
  will not arrive. So `isPoBox()` leans permissive, but a bare `BOX 45` matches
  **only at the start of the line** (`123 Main St, Box 5` is a unit) and only
  with a digit after it (`Box Hill Road`, `Boxwood Ave`). `CP`/`BP` — the Quebec
  abbreviations — likewise need a digit, or `CP Rail Road` is a PO box.
  **General Delivery / poste restante are in deliberately**: not boxes, but held
  at an outlet for collection, so a courier has nowhere to leave the parcel.
- ⚠️ **It reads the UNIT line too.** `address.unit` goes to both carriers as
  address line 2, so a box named only there is still a box the parcel is
  labelled for.
- **The admin badges it from the ADDRESS, never a stored column** — `getRates()`
  refuses to offer the other carriers, but the Ship modal re-quotes at fulfilment
  and "enter tracking by hand" bypasses the quote entirely, so the person packing
  has to see it. A flag written at order time would be a second copy of one fact.
- **Import-free**, same rule as `shippingRates.ts` / `fx.ts` / `shipServices.ts`.
- ⚠️ **The order is NOT refused.** If Canada Post also quotes nothing the
  customer still checks out at `FLAT_RATE_FALLBACK` — blocking a sale to prevent
  a problem fixable by hand is the wrong trade, and the row is what makes it
  visible.
- Pinned by `poBox.test.ts` + `shipping.test.ts` (23 tests, **twelve mutations
  verified**). ⚠️ One survived the first pass: the false-positive list contained
  no bare `CP` or `BP`, so dropping the digit requirement changed nothing. **A
  list of things that must not match only pins the patterns it actually
  contains.**
- 🔴 **Falling back to the flat rate is REPORTED (`shipping.fallback`).** It used
  to happen in silence, which is why "quite a few orders" could not be turned
  into a list. The row carries the destination, the customer's claim and every
  rate that came back, and separates **"no rates returned"** from **"rates
  returned and none matched"** — a carrier outage and a stale cart need opposite
  fixes. `shipping.clickship.norates` now records the destination too: it fired
  52 times in four days with every row identical, so "no carrier serves this
  pair" could not be checked against a single real address.
- **No customer-facing page may name a shipping price** (added 2026-08-29). No
  page can know whether a live rate or the fallback will apply, so any figure is
  a coin flip. Copy says "calculated from your address at checkout" instead, and
  `shippingCopy.test.ts` fails the build if a price reappears.
- 🔴 **No free shipping, at any order value** (owner's instruction via Kyle,
  2026-08-29). `FREE_SHIPPING_MIN` and `qualifiesForFreeShipping()` are deleted,
  not set to zero, so nothing can quietly re-enable them. This has now moved
  twice: the seeded SEO copy promised "free over $300" while no such rule
  existed, that was closed by making the offer real, and it is now closed the
  other way — rule gone and every mention with it.
- **Turning Shippo on needs the origin address too, not just the key.** Shippo
  rejects a shipment with an incomplete `address_from`, and an empty rate list is
  indistinguishable from "Shippo is off" — so the store would just quietly serve
  the flat $12 forever. `SHIP_FROM_STREET` / `_CITY` / `_PROVINCE` / `_POSTAL` /
  `_COUNTRY` are all required; missing ones now report to `error_log` under
  `shipping.shippo.config`, and API/auth failures under `shipping.shippo.rates`.
- 🔴 **A HYPHENATED POSTAL CODE KILLED THE CANADA POST QUOTE — `carrierPostal()`
  (2026-11-02).** From the live log, 13 × `shipping.shippo.carrier`:
  *"CanadaPost: /rs/ship/price: cvc-simple-type 1: element postal-code is not a
  valid instance of type PostalCodeType. Value is `L5H-0A9`"*. Canada Post's
  schema type is six characters and nothing else, and **Shippo passes the value
  straight through** — so a customer typing `L5H-0A9`, an entirely ordinary
  thing to type, got no Canada Post rate at all.
  🔑 **`CA_POSTAL` accepts `[ -]?` ON PURPOSE** — "rejecting a code the post
  office would have accepted is worse than passing a typo through to the
  carrier, which validates properly anyway". That reasoning is still right; what
  was missing is the **normalisation on the way out**. `normalizePostal()` has
  existed since the postal work and its doc comment says *"what carrier APIs
  expect"* — **it was called on no carrier path at all.** A helper written for a
  job and wired to nothing, for the second time in this file after
  `isCanadianPostal` being used only to decide whether to call a carrier.
  🔴 **The consequence is the FLAT RATE, silently, and the second row proves
  it.** Beside it sat 10 × `shipping.carriers`: *"shippo quoted UPS against
  SHIPPO_CARRIERS=Canada Post; clickship quoted nothing"*. With Canada Post
  refused, Shippo returns **UPS alone** — correctly excluded, since its labels
  cannot be bought on that account — so **every quoted rate is filtered out**
  and the order pays `FLAT_RATE_FALLBACK`. Nothing on the customer's screen is
  wrong; the carrier list is just short.
  ⚠️ **Normalised at the CARRIER BOUNDARY, not at the callers.** Five build an
  address — the cart's quote, the order's re-quote, the admin Ship modal and
  both diagnostics — and a copy at each is the `trackingUrl()` failure, where
  the one that matters is the one that drifts. Both providers go through it:
  one boundary is not a fix, and a test asserts each separately.
  ⚠️ **Only a value that IS a Canadian postal code is touched.** A US ZIP+4's
  hyphen is meaningful (`12345-6789`) and stripping it would corrupt an address
  this store does not ship to today but might — the `normalizeCountry()` rule,
  which passes an unrecognised value through rather than inventing one.
  Mutation-verified on exactly that.
  ⚠️ **It covers the stored form too.** `formatPostal()` writes `A1A 1A1` onto
  the order and the re-quote reads it back, so the space has to survive the same
  boundary; it does.
  ⚠️ **One existing assertion was rewritten in the same change that made it
  false**, per the standing rule: `diagnoseShipping`'s *"sends the origin it
  reports"* compared the sent zip to the reported one, and the sent one is now
  normalised. The property — the check describes the same origin checkout
  transmits — is unchanged and still checked, through `normalizePostal`.
  Pinned by `shipping.test.ts` (4 tests, **three mutations verified**).
- **Rates are filtered to `STORE_CURRENCY` (default CAD).** Shippo quotes in the
  carrier account's currency, so a USD account returns a smaller number that we'd
  charge as CAD and undercharge on every order. Non-matching rates are dropped
  (preferring `amount_local` when it's in our currency); if that empties the list
  it reports `shipping.shippo.currency` rather than looking like "no rates".
- **The parcel weight MUST stay rounded** (`Math.round(kg * 1000) / 1000` in
  `defaultParcel`). It is `base + items × perItem`, and in binary floating point
  `0.2 + 2 × 0.05` is `0.30000000000000004`; `shippoShipmentBody` does
  `String(weight)`, so all 17 digits went to the carriers. Canada Post and UPS
  both reject a weight like that, the shipment returned **zero rates**, and the
  customer silently got the flat $12 — under cost on every one of those orders.
  1 item (0.25) and 4 (0.4) land on exact binaries and worked, so it presented as
  intermittent and got blamed on being signed in. 2 and 3 items were the broken
  ones. Guarded by a test walking counts 1–60 asserting ≤3 decimals.
- 🔴 **The parcel is WEIGHED, not guessed at — `src/lib/parcelWeight.ts`**
  (2026-09-17). It was `SHIP_PARCEL_BASE_KG + itemCount × SHIP_PARCEL_PER_ITEM_KG`,
  and **`itemCount` counts PACKS** — the same `qty`-is-packs confusion that put
  "× 1 · $2.65" on a customer's receipt. So a single tablet and a **100-pack
  declared the same 0.25 kg**, while five small packs in one basket declared
  0.45 kg. Wrong in both directions, tracking nothing that was in the box, and
  it is half of why Purolator's quotes looked too high (the other half was the
  20×15×8 cm box, fixed the same week).
  🔴 **A "unit" means different things for a tablet and a powder**, and reading
  them alike is a **tenfold** error on every powder order: quantities are stored
  in tenths of a gram, so `pack: 500` is 50 g, and counting it as 500 would
  declare half a kilo for a pouch. `products.unit` already carries the divisor,
  so one expression covers both — `kg = units / (per × 1000)`, `per` defaulting
  to 1. A tablet weighs **1 g** (`TABLET_KG`, owner-measured 2026-09-17, and the
  only place that figure lives).
  🔴 **`unit` comes from the CATALOGUE at all three call sites, never from the
  request.** The client sends ids; a body-supplied `unit` would let a hostile
  order declare a featherweight parcel and buy postage the goods cannot ship on.
  It is the same rule as the subtotal, and it is why `/api/shipping-rates` and
  `/api/admin/shipping` both read `getProducts()` — the cart's quote and the
  order's re-quote must weigh the **same** parcel, or `validateShipping` matches
  nothing and the customer silently drops to the flat rate having been shown a
  carrier rate.
  ⚠️ **The old per-pack guess survives as the fallback and must.** The two
  diagnostics have no order behind them, so `defaultParcel(n)` with no lines
  still answers. That makes a **call site which forgets its lines silent**: the
  quote succeeds and the rate looks plausible. `parcelWeight.test.ts` therefore
  parses all three call sites for the argument, and separately that each builds
  `unit` from a catalogue lookup (22 tests, **eleven mutations verified**).
  ⚠️ Rounded to the gram, so the 0.5 g powder tier declares 1 g and 0.4 g
  declares nothing. Immaterial against a 200 g mailer, and the rounding is
  really there to keep a 17-digit float out of `String(weight)` — the fault two
  bullets up.
  ⚠️ **Import-free**, same rule as `shippingRates.ts` / `fx.ts` / `packStock.ts`.
  `SHIP_PARCEL_MAX_KG` (30) still caps it. It used to cap at 2 kg, which
  silently under-declared every large order (100 tablets → 5.2 kg quoted as
  2 kg) — and under-declaring means the carrier bills the store the difference
  after the fact.

  #### 🔴 The parcel is MEASURED at a tier, not weighed into one — `PARCEL_CM`
  Owner, 2026-09-15: *"Should be a 6"x9"x2" package and everything should be
  under 1lb… customer paid $37.67 and my click ship account comes up at $33.92.
  $37.61 is the rate for a 2lb package"*.
  🔑 **Declared size is a PRICE, not a description.** Couriers bill the
  **greater** of actual and volumetric weight, so an oversized box is charged as
  a heavy one however light the contents are — `20 × 15 × 8 cm` is 146.5 in³,
  which is 1.05 lb volumetric and therefore the 2 lb tier on a half-pound
  parcel. **The weight arithmetic could never explain it**, which is why the
  `parcelWeight.ts` work above only fixed half the overcharge and nothing in
  `error_log`, the carrier accounts or the rate code had anything to say.
  🔴 **THE DECIMALS WERE THE REST OF IT, and this is the reusable part** (Kyle
  via Kristine, 2026-09-26: *"those dimensions are coming up with a dimensional
  weight of 2lbs when it really should be 1lb… if I make a quote directly on
  freightcom with those dimensions I get a dimensional weight of 1lb"*).
  🔑 **The same box quoted differently through the API and through Freightcom's
  own screen — nothing about the mailer changed, only how the numbers were
  written down.** 6 × 9 × 2 in is `22.86 × 15.24 × 5.08` cm, and **a carrier
  rounds every dimension UP before it measures anything**. 5.08 → 6 is an 18%
  rise on the shortest side, and the volume goes 1770 → **2208 cm³**, a quarter
  larger, for a box nobody touched:

      22.86 × 15.24 × 5.08  = 1770 cm³ → 0.98 lb at /4000 → 1 lb
      rounded up to 23×16×6 = 2208 cm³ → 1.22 lb at /4000 → 2 lb  ← the bill
      22 × 15 × 5           = 1650 cm³ → 0.91 lb at /4000 → 1 lb

  🔴 **So the rule is WHOLE CENTIMETRES WITH HEADROOM, not "a smaller box".**
  The old size had 22% of margin under the 1 lb line and the rounding ate all of
  it. `22 × 15 × 5` is Kyle's own figure and lands at 1 lb under every divisor a
  Canadian courier bills on (4000 / 5000 / 6000 cm³ per kg, and 139 in³ per lb)
  **and** under every rounding rule — ceiling to whole centimetres, or to whole
  inches. `shipping.test.ts` sweeps exactly that, and it is the one assertion
  the previous size would have failed while every other one passed: the exact
  arithmetic was always under a pound, so the test that checked it was green
  throughout. **A future size must be whole centimetres and must survive that
  sweep.**
  ⚠️ **Declared in centimetres directly, never converted from inches** — the
  conversion is precisely what produced the decimals, and `distanceUnit: 'in'`
  has never been sent to Freightcom (five separate rejections in this
  integration over a field value it had not been given before, each costing a
  deploy). Whole centimetres are also exact in binary, so
  `shippoShipmentBody()`'s `String()` cannot emit a 17-digit float — the trap
  the weight already paid for, one field along.
  ⚠️ **It is ~4 mm shorter and 8 mm shallower than the real mailer**, which a
  carrier may re-measure and re-bill. Accepted on Kyle's measurement against his
  own Freightcom quote, on a mailer that is not packed to its seams.
  ⚠️ **NOT env-overridable** (`SHIP_PARCEL_L/W/H` are gone). Second time in this
  file that a value deciding a carrier's answer sat in Vercel where no screen
  shows it — `SHIP_FROM_COUNTRY` reading `Canada` cost a day of refused
  bookings. The **weight** halves still are, which is why `describeParcel()`
  prints their raw values.
  🔑 **`describeParcel()` exists because no screen could answer "what size are
  we sending?"** — the owner had to reverse it out by re-quoting sizes by hand
  in his own ClickShip account. `/admin/dev` → Shipping now prints the size both
  ways round, the volumetric weight, and **the tier the carrier bills**, which
  is the number the whole fault turned on. Same shape as the
  `SHIP_FROM_COUNTRY` incident: a diagnostic that reports only *absences* cannot
  find a wrong value.
  ⚠️ `billedTierLb()` and `parcelWarnings()` are exported and pinned on
  **synthetic** values, because with the box correctly sized those branches are
  unreachable through the real constants — deleting the oversized-box warning,
  the very line that would have caught the overcharge, fails nothing otherwise.
  ✅ **CONFIRMED LIVE 2026-09-26, on BOTH providers**, off `/admin/dev` →
  Shipping after the deploy. Each check reports
  `Parcel: 8.66 × 5.91 × 1.97 in (22 × 15 × 5 cm)` and
  **`Billed weight: 1 lb — box measures 0.73 lb, contents weigh 0.55 lb`**,
  with no warning on either. ClickShip quoted 23 rates across 7 carriers;
  **Purolator · Express $18.33** and **UPS · Standard $11.79** are what now
  reach checkout.
  ⚠️ **Those are NOT comparable to the $37.67 that was paid** — that was a real
  order to a real address, and these are the diagnostic's own test destination.
  The conclusive figure is the **1 lb** tier, not the prices beside it.
  ⚠️ **The sandbox cannot verify the live rate**, which is why this had to come
  off a screen: `describeParcel()`'s 0.73 lb is **our own** arithmetic on the
  139 in³/lb divisor, not the carrier's. Buy or quote one label after any change
  here; that is the only confirmation there is.

  ##### 🔴 "Is it the API?" — the check could not answer it, and now can
  Kristine, 2026-09-26, of the 2 lb figure: *"is it possible its because of the
  API?"* — the hypothesis Kyle raised first (*"This seems to be an issue with
  freightcom API"*). **It is possible, and nothing in this repo could rule it
  in or out.** The decimal-centimetre mechanism above is a real, measured
  arithmetic explanation, but it is not proof: `Billed weight` on the check is
  **our** calculation, so it reads 1 lb whatever Freightcom charges, and the
  two figures never meet.
  🔑 **The one place their number could be is their own response, and
  `clickshipRates()` was throwing it away.** It maps `total`, `service_id`,
  `carrier_name`, `service_name` and `transit_time_days` off each rate and
  discards every other field — so if Freightcom states a billed or dimensional
  weight, it has been arriving and being dropped since the integration was
  built.
  🔑 **Third time in this integration the answer was already in the
  response** — the 4x6 label size sat five labels deep in a field nobody had
  printed, and both `SHIP_FROM_PHONE` and the `Walmart`/`Amazon` card nicknames
  were read as the vendor's when they were ours. **Read what a provider
  returns before theorising about what to send it**; guessing a request field
  costs a deploy and a booking per attempt, which is what the `customs_invoice`
  day cost.
  - **`ClickshipTrace.rateKeys` / `.rateWeights`** now carry every field on a
    returned rate and any weight-shaped one, rendered on the ClickShip check as
    **"Freightcom's own weight"** and **"Fields on a rate"**.
  - ⚠️ **It rides the TRACE, never `error_log`.** A row written on every
    successful quote is exactly what put `shipping.clickship.labelshape` at
    **125 occurrences** at the top of a screen headed *"failures the store
    recovered from silently"*. Pinned by a test that a healthy quote reports
    nothing at all.
  - ⚠️ **Matched on the NAME (`/weight|dim|billable|chargeable|measure/i`), not
    a list of names we guessed.** Nothing here has ever seen this response, so
    hardcoding `billed_weight` and missing `chargeable_weight` would report
    *"Freightcom sends no weight"* — a false negative on the exact question
    being asked. `rateKeys` is the backstop: it prints every field regardless.
  - ⚠️ **Flattened ONE level**, because the request nests
    `weight: { unit, value }` and a reply almost certainly answers in kind — a
    top-level read would print `[object Object]` for the one field worth
    having.
  - ⚠️ **The defaults belong to the CLICKSHIP normaliser, not Shippo's.** Its
    diagnosis is **flat** (`d.rateKeys`) where Shippo's nests under `d.test`;
    the first version put them on the wrong one, and since both rows render
    with `.length` an older response would have thrown in render and blanked
    **every** view on the dev page. A test reading `d.test` is what caught it.
  - Pinned by `shipping.test.ts` (5 tests, **three mutations verified** —
    top-level-only, a guessed name list, and a trace never filled from the real
    rate path).
  🔴 **What this still does NOT prove.** If the row comes back empty,
  Freightcom states no weight and the question can only be settled by Kyle
  quoting the same shipment on their screen and through the API. **Our 1 lb is
  a prediction until one of those two says otherwise.**
- `buyLabel(provider, rateId, carrier, opts?)` takes the carrier **name** from the
  chosen rate. It must be the name ("Canada Post"), because `trackingUrl()`
  switches on it to build the customer's tracking link. Shippo's transaction
  response returns `tracking_url_provider`, which is a URL — that used to be
  stored in `orders.carrier`, breaking every tracking link. It's now
  `LabelResult.trackingUrl`. `opts` (`{ shipment, reference }`) is for ClickShip
  only; Shippo ignores it.
- **A Shippo 200 carrying zero rates used to be the one silent outcome.**
  `if (!Array.isArray(d.rates)) return []` logged nothing, so a valid key + an
  accepted address + no rates looked exactly like "Shippo is off". It now reports
  `shipping.shippo.norates`, quoting Shippo's own `messages` array when present.
  The usual cause is that **a live key on its own connects no carriers** — carrier
  accounts are enabled separately in the Shippo dashboard.
- **`/admin` → Settings → Shipping → "Run check"** answers "is Shippo working?"
  without a test order. `diagnoseShipping()` (bottom of `src/lib/shipping.ts`,
  exposed by `action: 'diagnose'` on `/api/admin/shipping`) reports key presence
  and **kind** (`live` vs `test` — a test key returns fake carriers that look
  entirely real), the missing `SHIP_FROM_*` fields, the full resolved origin, and
  the live call's HTTP status, rate count, carriers, currencies and messages.
  - It also calls **`GET /carrier_accounts/`** and reports total / active / each by
    name, so "no carriers connected" is a fact from Shippo rather than an inference
    from an empty rate list. This separates three states that look identical:
    **0 accounts** (add one), **accounts but none active** (enable one — a
    different fix), and **active yet still no rates** (coverage or parcel limits,
    and the UI must then stop blaming carrier accounts). The lookup needs only the
    key, so it runs even when the origin is incomplete — otherwise a missing
    `SHIP_FROM_POSTAL` masks a second problem and you fix one per round trip.
  - The admin page gets `ShippingDiagnosis` via **`import type`** from
    `@/lib/shipping` (erased at compile time — verified by grepping the built
    client chunks for `ShippoToken`). It was a hand-copied interface and drifted
    within a single change. The response's nested objects are normalised once
    where the state is set, per the Admin panel note: one missing key would throw
    in render and blank **every** tab, which is reachable mid-rollout.
  - The `diagnose` action is handled **before** the provider and `orderId` checks.
    Gating it behind "a provider is enabled" would make it useless in the exact
    case it exists for.
  - It sends `shippoShipmentBody()`, the **same** builder `shippoRates()` uses. A
    diagnostic that assembles its own near-identical request can pass while
    checkout fails, which is worse than having no diagnostic.
  - `city`/`province`/`country` have fallbacks so they never show as "missing";
    the UI prints the whole origin string instead, which is how you spot a
    defaulted `Vancouver` sitting next to a postal code from elsewhere in BC.
  - `shipping.test.ts` covers each failure mode separately (no key, test key,
    incomplete origin, 401, messages, silent-no-rates, currency mismatch, success,
    network error) by stubbing `fetch` — they're otherwise only reachable by
    misconfiguring a real Shippo account.
- **The customer's chosen service is stored on the order** as `shipping_method`
  ("Canada Post · Expedited Parcel") and shown in the admin Ship modal, with the
  matching rate outlined and tagged CUSTOMER'S CHOICE. `validateShipping()` had
  always derived the label and `priceOrder()` threw it away, so nothing recorded
  what was sold: the modal asked from scratch and nothing stopped a $15 UPS label
  being bought against an $18.85 Canada Post sale, with the shipped email then
  naming a carrier the customer never picked.
  - **Rates are re-quoted at ship time, not replayed** — a carrier's rate token
    goes stale, so the customer's original quote can't be purchased later. The
    choice is *displayed*, which is why the modal still asks.
  - Kept separate from `orders.carrier` (what actually shipped). The gap between
    the two is how a substitution stays visible.
  - The client sends its choice **only as a tie-break**: price alone can't tell
    Canada Post Expedited from Regular when both quote $18.85, so the first match
    won and could record the wrong service and delivery estimate. It can only
    select among rates that already matched the re-quoted price, so it can't
    influence what's charged — pinned by a test that a $1 claim still falls back
    to the flat rate whatever service is named with it.
- 🔴 **Shippo labels are bought as `PDF_4x6`, not `PDF`.** Plain `PDF` is an
  8.5×11 sheet with the label printed on part of it, so sending it to a 4×6
  thermal printer scales the whole page and the label lands small and
  off-centre. Reported on the **first real order** (2026-09-12: *"when I go to
  download the PDF to print it the scale is wrong"*).
  ⚠️ **Nothing else could have caught it.** The label is valid either way, the
  carrier scans it either way, no error is raised anywhere, and the only symptom
  is at a printer no CI machine has — so it is pinned by a test in
  `shipping.test.ts` that reads the request body, mutation-checked against both
  `PDF` and `PDF_A4`. One string, worth a test precisely because it is the kind
  of value a later reader tidies.
  ✅ **ClickShip had the SAME fault and it is FIXED — 2026-09-13.** The owner
  confirmed 2026-09-12 that the mis-scaled label was **Purolator**, i.e.
  ClickShip, and the client asked again on 09-13: *"if we could try to get the
  label scaling correct for clickship/freightcom for 4x6 label printer for the
  PDF download on the backend. Shippo labels are the correct scale"*.
  🔑 **THERE WAS NEVER A FIELD TO SEND. The account was already offering a 4x6
  page and we were taking the wrong one.** The `shipping.clickship.labelshape`
  instrumentation — added precisely because the answer could not be obtained
  from the sandbox — answered it from the first real booking (ORD-MU07HS0L):

      offered: [ {pdf, letter}, {zpl, a6}, {pdf, letter}, {pdf, a6}, {pdf, a6} ]
      firstKeys: ["size", "format", "url", "padded"]
      chosen:  pdf

  Five labels, already built, in two sizes. **`a6` is 105×148 mm — the 4×6
  thermal label.** The old rule was `labels.find(l => l.format === 'pdf')`, and
  the first PDF in that list is **letter**, so an 8.5×11 sheet went to a 4×6
  printer and was scaled down whole. `pickClickshipLabel()` now takes the a6
  PDF.
  🔑 **The reusable lesson is about the diagnosis, not the code.** "We do not
  know how to ask Freightcom for a size" was the wrong question — nothing needed
  to be asked. **Read what a provider actually returns before theorising about
  what to send it.** That is the third time in this integration that a value
  which looked like it must come from the third party turned out to be ours: the
  `Walmart`/`Amazon` card nicknames, `SHIP_FROM_PHONE` on the Purolator label,
  and now this. The instinct to guess a request field would have cost a deploy
  and a booking per attempt — the `customs_invoice` day — and would never have
  worked.
  ⚠️ **ZPL is never picked, even though the a6 ZPL is offered first.** It is raw
  printer language: right for a thermal printer fed directly, and an unreadable
  text file to the `labelPrint.ts` browser path, which renders a PDF in an
  iframe. A label nobody can open is worse than one that prints small.
  ⚠️ **The `padded` tie-break is inference, not evidence.** Two `pdf`/`a6`
  entries are offered and `padded` is the only recorded difference, so the
  unpadded one is preferred on the reasoning that padding is added whitespace
  and a printer scaling to fit would shrink the label by that much. **If the
  scale is still off, that is the first thing to flip** — and `chosen` now
  records size and padding, so the next booking says which one was taken instead
  of costing another round.
  ⚠️ **It falls back the whole way down** — a6 PDF → any PDF → anything. An
  account that stops offering a6 must leave the admin with a label that prints
  badly, never with none: `clickshipBuy()` only returns once it has a tracking
  number or a label URL, so an over-strict filter turns a bought label into a
  thrown purchase with the postage already paid.
  ✅ **The instrumentation STAYS**, with `chosen` widened from `'pdf'` to
  `{format, size, padded}` — `chosen: 'pdf'` is exactly what could not tell
  letter from a6.
  🔴 **But it fires ONLY when the chosen label is not the a6 PDF** (changed
  2026-09-17). It used to fire on every purchase and had reached **125
  occurrences at the top of `/admin/dev` → Errors**, a screen headed "Failures
  the store recovered from silently", describing a success. A log whose loudest
  row is not a failure is one nobody reads — the same rule as the
  permanently-red pipeline and Shippo's UPS advisories.
  🔑 **Reporting the exception loses nothing and gains an alert.**
  `pickClickshipLabel` falls back a6 PDF → any PDF → anything *by design*, so
  the fallback is silent by construction; the one moment worth a row is the
  moment it is taken, because the label then prints at the wrong scale and
  nothing else anywhere would say so. `offered` still rides along, so the row
  that appears is the row that answers it. ⚠️ It **alerts** now — the old
  `alert: false` was a property of the noise, not of the signal.
  ⚠️ Gated on **both** halves (`format === 'pdf' && size === 'a6'`). `size`
  alone passes the a6 **ZPL**, which the browser print path cannot open;
  `format` alone is the letter sheet that started all of this.
  ⚠️ **Still no fabricated size field on the way out**, and the test still fails
  on one. The size comes from the response; inventing `label_size` /
  `label_format` remains the wrong move.
  Pinned by `shipping.test.ts` (six tests, **five mutations verified**),
  including a case built from the real five-label response above. The previous
  test asserted the honest "this is blocked" state and was rewritten in the same
  change that made it false — the standing rule, since a test asserting removed
  behaviour goes red and then goes unread.

### Printing the label from `/admin` (`src/lib/labelPrint.ts`)
Client, 2026-09-13: *"I'm not sure if it's possible to have it sent to the
printer automatically when you hit 'buy label' in the backend, that would be
sweet"*. Buying a label now opens the **print dialog** with the PDF already
loaded, and every order with a label gets a **🖨 Print label** button beside the
existing ⬇ Label PDF link.
- 🔴 **What this is NOT, stated plainly because the gap is the whole answer.**
  No browser will send a document to a printer without a dialog — deliberately,
  and there is no API for it — and a serverless function on Vercel has no route
  to a printer in a warehouse in Nanaimo. What is removed is every step *except*
  the final confirmation: no download, no finding the file, no opening it.
  **Genuinely unattended printing needs software running on the machine the
  printer is attached to** (a local print agent such as PrintNode, or a printer
  with its own cloud-print endpoint). That is a subscription and an install, and
  it should be a decision rather than a surprise. The tickbox says "Open the
  print dialog", never "print automatically" — pinned, because a screen that
  overstates what the next click does is worse than one that does less.
- 🔴 **`/api/admin/label?orderId=` exists because the carrier's URL cannot be
  read by script.** `orders.label_url` points at Shippo or Freightcom, which
  serve no CORS headers — the browser can *display* that and cannot turn it into
  a Blob, and `print()` on a cross-origin frame is refused. So the bytes are
  fetched server-side and streamed back from our own origin.
- 🔴 **The session token is NEVER in the query string.** An `<iframe src>` cannot
  send `x-admin-key`, so `?key=…` is the obvious shortcut and it would drop a
  live admin credential into browser history, the Referer header and every
  access log. Instead the client fetches the proxy with `aFetch` (header
  intact), turns the response into a Blob, and points a hidden iframe at the
  **`blob:` URL** — same-origin by construction, carrying no credential.
- 🔴 **The URL comes from the DATABASE, never from the request.** Taking it from
  a parameter would make this a general-purpose fetcher running with the service
  key: any admin session could read any URL, internal ones included, from the
  store's own network position. Guarded on `orders` (the permission that buys
  the label), before `createServiceClient`, `.maybeSingle()` so a missing order
  and an unreachable database are different answers.
- 🔴 **`printed` and `opened` are different outcomes and are reported
  differently.** Chrome and Firefox print a PDF in an iframe; Safari is
  unreliable, and a refusal falls back to opening the file in a tab. Telling the
  admin the label went to the printer when it did not is how a parcel ships with
  no label on it. A popup blocker refusing even the tab reports `failed`.
- ⚠️ **The print runs AFTER the order is saved and the modal closed, unawaited.**
  The postage is bought by then; a printer problem must not be able to make a
  successful purchase look like a failure. Gated on the provider actually
  returning a PDF, or a 404 from the proxy would read as a fault.
- ⚠️ The object URL is revoked on a **timer**, not straight after `print()` —
  the dialog is modal but the document behind it still has to be readable, and
  revoking immediately empties the preview or prints blank. The iframe stays in
  the document for the same reason: removing it cancels the job in Chrome.
- The preference is per-browser `localStorage`, **on by default** (it is what was
  asked for), read in an **effect** rather than the state initialiser — the
  `blogView.ts` hydration trap — and tolerant of a getter that throws.
- ⚠️ **This does not fix the ClickShip scaling above.** A Purolator label printed
  automatically at the wrong scale is the same wrong label, arriving faster.
  Shippo's (Canada Post, the main carrier) are correct today.
- Pinned by `src/lib/labelPrint.test.ts` (18 tests, **thirteen mutations
  verified**, two of them caught by the existing `inquiries.test.ts` sweep).

- **Label refunds:** `refundLabel()` + `orders.label_txn`. `buyLabel()` used to
  discard Shippo's transaction id, which is the only handle `/refunds/` accepts,
  so unused postage on a cancelled order was simply lost. Shippo refunds
  **asynchronously**, so `queued` is reported as in-progress, not failure. A
  scanned label can't be refunded by anyone — cancel before it ships.
  ClickShip has no refund endpoint: `refundLabel('clickship', …)` does
  `DELETE /shipment/{id}` instead, which is synchronous (so no `queued` state) and
  also releases the `unique_id` so the order can be re-shipped later.

### ClickShip (Freightcom Customer API v2.10.0) — built, not yet run live
Rates **and** label purchase are implemented against the published spec. Kyle's
ClickShip account provided the credentials.
🔴 **`/finance/payment-methods` on the LIVE account returns FOUR methods and no
Net Terms** (read from the admin lookup 2026-08-30): `Walmart`, `Amazon`, and
two typed `credit-card`. This file previously said "exactly one method, Net
Terms" — that was the **`ssd-test` sandbox**, and it is a good illustration of
why a value read from test says nothing about production.
⚠️ **Those names are the owner's own card NICKNAMES, not payment channels.**
`Amazon` is the Mastercard **ending 1836**, exp 09/2029, marked **Primary** and
listed under *Shipping Purchases* in ClickShip's Billing screen — confirmed by
the owner against the dashboard, and it is the id now set in Vercel. The two
`credit-card` rows are simply cards with no nickname, so the label fell back to
their `type`. A session here first read `Walmart`/`Amazon` as marketplace-channel
methods and told the owner to pick one of the other two; that was an inference
from the name and it was wrong. **Don't repeat it** — the label is free text.
To re-derive the mapping, use `/admin` → Settings → Shipping → **Look up ID**;
the detail line under each row carries whatever identifies the card.
- Env: `CLICKSHIP_API_KEY`, `CLICKSHIP_API_BASE`, `CLICKSHIP_PAYMENT_METHOD_ID`,
  optional `SHIP_SIGNATURE`. **`CLICKSHIP_API_BASE` must be set for their test
  environment** — live is `https://external-api.freightcom.com` (the spec's own
  `servers` entry, so the default is right) but test is
  `https://customer-external-api.ssd-test.freightcom.com`, which differs by more
  than the `ssd-test` part. Note the `customer-` prefix; it isn't inferable.
- ⚠️ **The token pasted into chat is the `ssd-test` sandbox one and must be treated
  as exposed.** Get a fresh one from ClickShip before production, and set it as an
  env var only — never in the repo.

#### 🔴 THE TOKEN EXPIRES, AND 403 IS THE WHOLE SYMPTOM (2026-11-02)
Kyle, urgently: *"Purolator and UPS aren't showing up at checkout and I can't
print labels from them. Freightcom account seems ok"*. Both halves, one cause:
**Freightcom answered `403 Forbidden` to every ClickShip call** — the rate
request and the `/finance/payment-methods` lookup alike — so `getRates()` got
nothing from that provider, and the Ship modal re-quotes through the same
function, which is why checkout and fulfilment failed together.
🔑 **Canada Post was unaffected throughout**, because it comes from Shippo.
So the store kept selling and nothing alerted: `shipping.flat.spike` judges
flat-rate orders and there were none to judge. **A dead provider that still
leaves one working provider is silent by construction** — the only screen that
says so is `/admin/dev` → Shipping → Check ClickShip.
🔑 **"The account seems ok" is not evidence about the token.** Logging in to
Freightcom and holding a valid API token are different things, and the dashboard
says nothing about the second. Read the check, not the account.
- ⚠️ **What it was NOT, each ruled out before the check was run:** no ClickShip
  env var had been edited since August (so `providersEnabled().clickship` was
  true and the allow-list was intact); `CLICKSHIP_API_BASE` was unset, i.e. the
  production host; the only shipping commit in six weeks added a comment, a test
  and an `alert: false`. **Read the env var timestamps off Vercel before
  theorising** — it is one call and it eliminates the two cheapest hypotheses.
- 🔴 **`clickshipKey()` TRIMS, and that was the fix worth making on the day.**
  The key went into `Authorization` as `process.env.CLICKSHIP_API_KEY || ''`,
  raw — and **Vercel's env field keeps a pasted trailing newline without showing
  it**, the trap `DEVELOPER_PASSWORD` already cost a day on. Here it is worse:
  an untrimmed token answers **403**, byte-for-byte what a revoked one answers.
  So the one state the check could not distinguish was *"the token is dead"*
  from *"the token is fine and has a newline on it"* — and somebody re-pasting a
  good token would have looped with no way to tell. **The trim did not cause
  this outage and could not have prevented it; it is what makes the outage
  fixable.**
  ⚠️ **Unlike `ADMIN_PASSWORD`, trimming here is free** — that one doubles as
  the HMAC signing key for every admin session, so changing what it resolves to
  logs everyone out. This signs nothing. Same call as `SHIP_FROM_NAME`, and the
  rule `CLICKSHIP_PAYMENT_METHOD_ID` had always followed two lines away.
  ⚠️ **One resolver, seven call sites.** A site left on the raw read sends the
  untrimmed value while every other site reports the key as fine — pinned by a
  count, so a raw read creeping back fails the build.
- **The workaround while it is down** (unchanged from the 2026-09-02 outage):
  ship Canada Post via Shippo, or buy the label in **Freightcom's own portal**
  and use *"Already shipped it yourself? Enter tracking by hand"*, which fills
  carrier and tracking and sends the customer their shipped email as normal.
- Pinned by `shipping.test.ts` (3 tests, **two mutations verified** — the
  resolver losing its trim, and the header reverting to the raw read).
- **Freightcom quotes money in CENTS, as a string.** `total: {currency:'CAD',
  value:'1885'}` is $18.85. The pre-spec code did `Number(total.value)`, so an
  $18.85 quote would have reached checkout as **$1,885.00 of shipping**. Every
  other field mismatch produced an HTTP 400; this one would have produced a sale.
  `clickshipMoney()` is the only place that reads it.
- **`destination` is `Establishment` + three REQUIRED fields** — `ready_at`,
  `ready_until`, `signature_requirement` — which the pre-spec code didn't send at
  all, so every rate request would have 400'd and ClickShip would have looked
  switched off. `residential: true` is deliberate: the courier bills the
  residential surcharge either way, and declaring it puts it inside the price the
  customer pays instead of on the invoice afterwards.
- `SHIP_SIGNATURE` defaults to `not-required`, matching Shippo (which sends
  nothing). A signature on one provider only makes their quotes incomparable, and
  `adult-required` is a surcharge plus a failed delivery when nobody's home — a
  business decision, not a default.
- Phone numbers are **stripped to digits** ("without any special characters"),
  because checkout collects free text and people type `(250) 555-0134`.
- **Booking re-sends the whole shipment** — the rate id is not a token that
  carries it, unlike Shippo. Hence one `clickshipDetails()` for `/rate` and
  `/shipment`, with `reference_codes` (the order number) the only difference, and
  a test that diffs the two bodies so "quote one thing, ship another" can't creep
  back in.
- **`unique_id` is the order number, and that's the safety property.** Booking is
  async (POST → 202, then poll `GET /shipment/{id}`), so the dangerous failure is
  a booking that succeeded while we stopped listening: postage paid, no tracking.
  Re-posting a `unique_id` that matches a shipment already booking/booked returns
  *that* shipment instead of buying another, so **retrying is safe by
  construction** — which is why an empty reference is refused outright rather than
  filled in with a random id (a random one makes every retry a second purchase,
  silently).
- `orders.label_txn` holds the **shipment id**, not `transaction_number`, because
  the id is what `DELETE /shipment/{id}` accepts. The transaction number cannot
  cancel anything.
- The poll gives up after ~18s and the error **names the shipment id** and says a
  retry is safe, because at that point the postage probably is bought.
- Rate ids are `` `${requestId}:${serviceId}` `` and `service_id` is what
  `/shipment` books with, so a rate arriving without one is **dropped as
  unbuyable** rather than shown — a rate that can be chosen and paid for and never
  turned into a label is worse than one fewer option.
- `transit_time_not_available: true` means ignore `transit_time_days` "regardless
  of the value provided". It matters because `bestRateChoices()` deletes an option
  beaten on price *and* speed, so a stale 1-day estimate would wipe out every
  honest slower service.
- Same guards as Shippo: `STORE_CURRENCY` filter (`shipping.clickship.currency`)
  and an incomplete-origin check (`shipping.clickship.config`) that reports
  "`SHIP_FROM_STREET` is empty" instead of leaving a rejected request body in
  `error_log` for someone to go and read.
- `/api/admin/shipping` sets **`maxDuration = 60`**. Both ClickShip calls poll,
  and the platform default (10s) would kill a purchase mid-poll — paid postage,
  nothing written to the order.
- ✅ **ClickShip quotes live, confirmed 2026-08-30** — Purolator · Ground $23.13
  to Niagara Falls, alongside Shippo's two Canada Post rates. Purolator is the
  proof it was ClickShip: the Shippo account has no Purolator carrier account.
- 🔴 **The first real BOOKING failed: `bad or missing data`.** Cause: the admin
  ship route's `toAddress()` rebuilt the delivery address **without the phone**.
  Checkout requires a recipient phone, validates it, normalises it and stores it
  on the order — and this function dropped it, so every carrier request from
  `/admin` went out with no destination phone. Fixed by passing `a.phone`.
  Worth understanding rather than just noting, because the shape recurs:
  **rating does not need a phone and booking does**, so the quote succeeded and
  the failure arrived at the one moment it costs something. Freightcom **omits**
  `phone_number` entirely when it's empty rather than sending a blank, and its
  rejection names no field, so nothing pointed at the absent value. The buy path
  now records `destPhone: MISSING|present` and appends the likely cause to the
  thrown message. Pinned by tests that the phone reaches `destination` as digits
  and that `toAddress` still carries it.
- 🔴 **`email_addresses` is REQUIRED on both parties, and its absence is why
  ClickShip quoted nothing at all** (found 2026-09-01, from the live account's
  own `error_log`). It was sent only when the address happened to carry an
  email — and a *quote* never does: checkout rates a street address, and
  `diagnoseClickship()`'s test destination has no email either. So Freightcom
  400'd **every single rate request**, ClickShip contributed nothing to any
  quote, and the admin check reported "ClickShip is on, but returned nothing".
  The rejection:
  `details.destination.email_addresses: "at least one email address is required
  for **international** shipments"` — on a Nanaimo BC → Vancouver BC shipment.
  🔑 **The wording is what kept the field unsent.** It names a condition this
  store never meets, so the requirement read as inapplicable. Take Freightcom's
  validation at face value and ignore the reason it gives for it.
  `clickshipEmails()` now always sends one, falling back to `SHIP_FROM_EMAIL` →
  `ADMIN_EMAIL` → `SITE.contactEmail` — a real monitored mailbox, and the store
  is genuinely a party to the shipment. At booking the customer's own address is
  already on the order (`toAddress()` passes it, as it now does the phone), so
  the fallback is effectively quote-only; `buyLabel` records
  `destEmail: SUBSTITUTED` when it wasn't, because a booking whose delivery
  notifications go to the store instead of the customer should not be silent.
- 🔴 **Second booking failure, same message: `contact_name` is required to BOOK
  and ignored when quoting.** Freightcom's body was
  `{"message":"bad or missing data","data":{"details.origin.contact_name":
  "contact-name-required"}}` — the only human-readable part is "bad or missing
  data", and the field name sits in `data`. `clickshipEstablishment()` sent
  `name` but not `contact_name`; it now sends both, on the destination too,
  because **Freightcom reports one missing field at a time** so the origin
  failing first says nothing about the destination.
- 🔑 **That is now THREE rate-vs-book asymmetries in this integration** (the
  destination phone, `contact_name`, and address strictness). Treat a successful
  quote as saying **nothing** about whether a label can be bought — it is the
  same split that produced the UPS incident, and it is clearly how Freightcom is
  built. Any future "ClickShip refused the booking" goes straight to
  `error_log` → `shipping.clickship.buy` → **`detail`**, which carries the
  response body; the thrown message never names the field.
  ⚠️ **The email requirement runs the other way** — required to RATE, and a
  booking would have carried it from the order regardless. So the asymmetry cuts
  both directions: a working *booking* says nothing about quoting either. The
  general rule is just that every Freightcom endpoint validates its own field
  set, and the only reliable way to learn one is to read `error_log`.
- ✅ **BOOKING WORKS AGAIN — fixed 2026-09-02, confirmed by two real labels.**
  Purolator bought on 08-31 before the regression, and **UPS bought 2026-09-03
  after the fix**, which is what turns "the code no longer sends `Canada`" into
  "Freightcom accepts what we send". Keep the whole history below: the cause was
  a value nothing on screen would show you, and the diagnosis is the reusable
  part.
  🔴 **The failure, as it presented: BOOKING BROKEN FOR EVERY CARRIER on
  2026-09-02**, having worked on 08-31 — so something changed. Freightcom refused
  with
  `{"message":"bad or missing data","data":{"customs_invoice":"required"}}` on
  `purolatorcourier.ground`, Nanaimo BC → a Canadian address. A **customs
  invoice on a domestic parcel** — the same shape as the `email_addresses`
  rejection that cited "international shipments" on an intra-BC shipment, so
  again: take the validation at face value and ignore the reason it gives.
  - **Nothing in this repo has ever sent a `customs_invoice`**, and it is not in
    the notes taken from the spec, so its shape is unknown here. Guessing a
    nested shape blind produces another 400 naming a different field, one
    deploy per attempt.
  - ⚠️ **What is NOT the cause**: rating is healthy (23 rates, Purolator + UPS
    at checkout) and `CLICKSHIP_PAYMENT_METHOD_ID` is set. Worth stating because
    "every booking fails, every rate works" looks exactly like a bad payment
    method id, and that was the first hypothesis.
  - ✅ **SOLVED 2026-09-02: `SHIP_FROM_COUNTRY` was set to `Canada`, not `CA`.**
    Freightcom stopped recognising the origin as Canadian, decided the shipment
    was international, and refused every booking with
    `{"customs_invoice":"required"}`.
    🔑 **Why it took a day.** Every signal pointed away from it. Rating returned
    **23 rates across 7 carriers** and the ClickShip check said "Live rates are
    working"; Shippo tolerated the same value, so Canada Post kept buying labels
    perfectly; and the one screen that could have shown it printed only which
    `SHIP_FROM_*` fields were **empty** — never what the non-empty ones
    contained. The first two hypotheses were the payment method id (ruled out:
    `1 of 4`, found on the account) and the `email_addresses` change.
  - **Now normalised, not trusted.** `normalizeCountry()` in `shipping.ts` maps
    the long forms and uppercases a bare code, so a label can be bought whatever
    the variable says; anything unrecognised passes through unchanged, because
    inventing a code would be worse than a carrier rejecting it and saying so.
    **Both checks still warn while the raw value is wrong** — the report shows
    what the carrier receives and the warning quotes what is configured, so the
    fix works without hiding the misconfiguration. Pinned by
    `shipping.test.ts`, including that the origin reaches `/rate` as `CA`.
    ✅ **`SHIP_FROM_COUNTRY` was corrected to `CA` in Vercel 2026-09-03**
    (owner's word), so the raw value and the normalised one now agree and
    neither check should warn about it. If that warning ever reappears, the
    variable was edited or a fresh environment was created without it — read the
    check's "Ship from" line, which prints what the carrier actually receives.
    ⚠️ **`normalizeCountry()` stays regardless.** It is what made the labels
    buyable before the variable was fixed, and it is the guard against the next
    person typing a country name into that box. Do not remove it as now-dead
    code: the correct value in Vercel today is a fact about one deployment, not
    a property of the system.
  - **The workaround while it was broken, kept for the next outage rather than
    because it is needed now:** ship Canada Post via Shippo, which was unaffected
    (Shippo tolerates the long country name), or buy the label in Freightcom's
    own portal and use "Enter tracking by hand". Both remain the fallback if
    ClickShip booking ever refuses again.
- ✅ **Purolator was PROVEN END TO END 2026-08-31.** A real Purolator Ground
  label was booked and printed: PIN `520726276105`, `REF: ORD-MTH1AXLP`,
  Nanaimo → Niagara Falls. Quote, book, label PDF and tracking all worked —
  which is what makes the current failure a regression rather than a gap.
  - **The label does NOT appear in the ClickShip dashboard.** We book through the
    *Freightcom Customer API*, and ClickShip is a front-end on Freightcom — so
    look in Freightcom's portal, not ClickShip's. Unconfirmed but it matches the
    evidence; worth settling with the account holder, since it decides where the
    billing for these labels is visible.
  - ✅ **`SHIP_FROM_PHONE` DOES print on a ClickShip label**, confirmed on the
    printed one. It showed `647-914-4186` for both sender and recipient, which
    a session here read as Freightcom substituting its own account number — that
    was an inference and it was **wrong**. It is the owner's number, updated in
    Vercel after the Run check that showed `2507561234`, and it appeared on the
    recipient line too because she placed the test order with the same number.
    🔑 The general lesson, twice in one day after the `Walmart`/`Amazon` card
    nicknames: **a value that looks like it must come from the third party
    usually came from our own configuration.** Check the env var before
    theorising about the vendor.
    ⚠️ So this number is **visible to every customer** who receives a parcel.
    It should be a business line, not a personal mobile. It cannot simply be
    removed — carriers refuse to *sell* a label without an origin phone, which
    is why fulfilment was fragile while it was unset.
- ⚠️ **The rest of ClickShip still hasn't touched the real API.** The sandbox has
  no egress to Freightcom, so the tests pin request/response handling to the
  spec. Auth is the raw token in `Authorization` — no `Bearer`.
- 🔴 **Cancelling a label used the wrong provider, and it cost real money
  silently.** The orders PATCH called `refundLabel('shippo', txn)` **hardcoded**,
  so cancelling an order whose label came from ClickShip sent a Freightcom
  shipment id to Shippo's `/refunds/`. That can only fail, the postage stays
  paid, and the only trace was a `shipping.label.refund` row. The provider is now
  stored on the order (`label_provider`,
  **`2026_08_order_label_provider.sql` — must be applied**) and written in the
  same statement as `label_txn`, because a txn without a provider is a label
  nothing can refund.
  🔴 **The null fallback to `'shippo'` was justified with a claim that was
  already false.** The note said "every label bought before the column existed
  came from Shippo, ClickShip having never bought one" — but the FIRST ClickShip
  label (Purolator, `ORD-MTH1AXLP`) was bought hours before the column shipped.
  So it defaulted to Shippo, whose account has no Purolator, and both tracking
  and refunding went to the wrong provider: tracking returned `Shippo returned
  HTTP 400`, and a cancellation would have failed to reclaim the postage leaving
  only an `error_log` row.
  **Backfilled by `2026_08_order_label_provider_backfill.sql`** — Purolator to
  `clickship`, everything else carrying a `label_txn` to `shippo` — after which
  no row relies on the default. The default stays for new rows, and a Shippo 4xx
  on an order with **no** recorded provider now says so in the error rather than
  presenting as a tracking fault.
  🔑 The general lesson: **"X has never happened yet" stops being true the moment
  X happens**, and a default justified by it keeps applying afterwards.
- 🟡 **The owner is enabling it ALONGSIDE Shippo** (her call, 2026-08-30, after
  the risk below was put to her). `getRates()` runs both providers in parallel
  and merges, so from the moment `CLICKSHIP_API_KEY` is set in Vercel a
  ClickShip rate can be the cheapest — and therefore the pre-selected default —
  on a real order, on a path nobody has ever bought a label through. That is the
  same shape as the UPS bug. Recorded as a decision, **not** a loose end to
  re-file: if ClickShip quotes turn out to be unbuyable, the fix is
  `SHIP_CARRIERS` or removing the key, not re-arguing this.
- 🔴 **`CLICKSHIP_PAYMENT_METHOD_ID` is read at BUY time only, never when
  quoting** — so `providersEnabled().clickship` now **requires both variables**,
  and that is a safety property rather than tidiness. With the key alone,
  checkout quoted ClickShip rates perfectly, the customer paid, and the purchase
  then failed with no account to charge the postage to: money taken, order
  stuck, the exact shape of the UPS bug. Requiring both means the two can be set
  in either order, and the key can be set **on its own** to read the payment
  method id out of `/admin` without any customer seeing an unbuyable rate.
  Don't "simplify" this back to a key check. Pinned by tests in
  `shipping.test.ts`; `clickshipOn()` in that file sets both, because both are
  what "on" means.
  `CLICKSHIP_API_BASE` should stay **unset** for production; it already defaults
  to the live endpoint and only needs setting for their test environment.
- **`/admin` → Settings → Shipping → "Look up ID"** reads the account's payment
  methods from `GET /finance/payment-methods` and prints each id with a Copy
  button. `CLICKSHIP_PAYMENT_METHOD_ID` is generated by ClickShip and exists
  nowhere in this repo, so the only way to learn it is to ask them — which
  previously meant a curl carrying the production token, asked of the person
  least equipped to run it. Two things it gets right:
  - **`extractPaymentMethods()` is deliberately forgiving about the envelope**
    (`payment-methods`, `payment_methods`, `data`, `items`, a bare array, or the
    first array-valued property) and about the id's spelling. Nothing here has
    ever seen the real response — no egress to Freightcom — so guessing one key
    name and failing on the rest would turn "here is your id" into "something
    went wrong" for the one person who needs it. It's pure and separately
    tested against every plausible shape.
  - When nothing parses it **shows the raw body** (truncated) instead of
    pretending. The id is in there; a human can read it.
  It is its own request and its own component, not part of "Run check" — that
  check is about whether rates work, this is one-time setup, and folding them
  together would put a ClickShip failure inside a banner reading "live rates are
  not working" while Shippo quotes perfectly.
- 🔴 **Carriers are allow-listed PER PROVIDER, filtered inside `getRates()`
  before the merge** (changed 2026-09-01). `SHIPPO_CARRIERS` and
  `CLICKSHIP_CARRIERS` each override `SHIP_CARRIERS` for their own provider;
  unset or blank falls back to it, so a deployment setting neither behaves
  exactly as before. `carrierAllowlistFor(provider)` resolves it and reports
  which variable is in force.
  **Why it can't be one list:** the merged list has no provider on it — a
  Purolator rate from ClickShip and one from Shippo are the same string — so a
  single `SHIP_CARRIERS` can only say "Purolator everywhere" or "Purolator
  nowhere". Which provider quoted it is precisely what decides whether the label
  can be bought: Shippo's account has **no Purolator contract**, and UPS quotes
  in Shippo but cannot be *bought* there, while ClickShip sells both.
  Intended live values: `SHIPPO_CARRIERS=Canada Post`,
  `CLICKSHIP_CARRIERS=Purolator,UPS`.
  ⚠️ **Blank means "no override", not "no filter."** To allow everything from
  one provider while `SHIP_CARRIERS` is set, name the carriers explicitly.
  The `shipping.carriers` report now names the provider and the variable, since
  "Purolator was excluded" no longer says which list did it.
- **The ClickShip check reports what the Shippo one does** (brought to parity
  2026-09-02, after the booking failure: the screen said "Payment method ID:
  present" and "ClickShip is quoting" while every label purchase was refused —
  neither statement wrong, and between them unable to describe the fault).
  It now prints the **whole resolved origin** (`missingFrom` says which fields
  are *empty* and nothing about what the rest contain — it cannot tell you the
  country reads `Canada` instead of `CA`, which is exactly the class of value
  Freightcom accepts when rating and rejects when booking), the rate request's
  **HTTP status and poll count** (202 is what success looks like here), the
  **currencies quoted before the `STORE_CURRENCY` filter drops them**,
  Freightcom's **own messages including its field-error map**, and a `warning`
  separate from `error` on the Shippo model.
  - 🔴 **`CLICKSHIP_PAYMENT_METHOD_ID` is now VERIFIED against the account**, via
    the same `/finance/payment-methods` call behind "Look up ID". This is the
    analogue of Shippo's `/carrier_accounts/` lookup: it turns "present" —
    which only ever meant "the variable is not empty" and read as far more —
    into a fact. It matters because the id is read at **buy time only**, so a
    wrong one quotes perfectly and then refuses every booking. A mismatch is a
    **warning, not an error**: rating genuinely works, which is the dangerous
    state.
  - 🔴 **The internals reach the report through a TRACE the real rate path
    fills in** (`ClickshipTrace`), not through a second request. The tempting
    fix was to let the diagnostic build its own body so it could watch the
    response, which is the mistake this file warns about twice — a diagnostic
    that assembles a near-identical request can pass while checkout fails.
    Pinned by a test that `clickshipRates(shipment, trace)` is what it calls and
    that only one place in the file POSTs to `/rate`.
- ⚠️ **`diagnoseShipping()` / admin "Run check" is Shippo-only** — it reads
  `SHIPPO_API_KEY`, calls Shippo's `/carrier_accounts/` and sends
  `shippoShipmentBody()`, so it reports shipping as fine while ClickShip is
  misconfigured. **`diagnoseClickship()` / "Check ClickShip"** is the other half
  (`action: 'diagnose-clickship'`).
  - It calls **`clickshipRates()` itself**, not a near-identical request built
    beside it — a diagnostic with its own body can pass while checkout fails.
  - It runs on the **key alone**, deliberately. Quoting needs the payment method
    id too, and a ClickShip that is off for that reason is off *silently*, which
    is the state most likely to need diagnosing.
  - It reports **"Carriers quoted" vs "Shown at checkout" vs "Excluded by
    `SHIP_CARRIERS`"**. That distinction is the whole point: it is exactly how
    "I can't see Purolator" presents, and nothing at checkout can say which
    provider produced a rate — with both quoting Canada Post,
    `bestRateChoices()` keeps the cheaper and the other provider is invisible.
  - It flags a **`ssd-test` base URL**, which quotes happily and means nothing.
  - `getRates()` now also reports `shipping.clickship.config` when the key is
    set and the payment method id isn't, because that combination otherwise
    produces no request, no failure and no log entry at all.
  - `error_log` remains the detail: `shipping.clickship.config` (incomplete
    origin, or half-configured), `.currency` (quoted in something other than
    `STORE_CURRENCY`), `.rates` (API/auth failure), `.timeout` (accepted but
    never completed within its own poll budget), `.norates` (below), and
    `.slow` (getRates stopped waiting — see the cap below).
- 🔴 **A ClickShip request that COMPLETES with an empty rate list now reports
  `shipping.clickship.norates`.** It used to report nothing, so the admin check
  said "ClickShip is on, but returned nothing — the reason is in Settings →
  Errors" and there was no row to find. Every other path in `clickshipRates()`
  reported; the one outcome the check sent you looking for was the one that left
  no trace. Covers both an empty `rates: []` and a completed response carrying
  no rate list at all (a renamed field would otherwise present as "ClickShip
  quotes nothing", indefinitely). Exactly the same bug, and fix, as the Shippo
  200-with-no-rates case above.
  🔴 **Its detail carries the whole REQUEST, not just the destination, and the
  reason is that the destination ruled itself out.** The first row the `to`
  field produced (2026-09-17) read `Vancouver BC V5X0B6`, `weightKg: 0.23`,
  `status: {done:true, total:0, complete:0}` and **no messages** — a 0.23 kg
  parcel Nanaimo → Vancouver, a lane every carrier on the account serves. So
  the row's own wording ("no carrier serves this pair") was disproved by its
  own detail and there was nothing left to look at.
  🔑 **`total: 0` is the number of carriers Freightcom QUERIED.** Zero means it
  rejected the request before asking anyone, so the cause is the origin, the
  ship date or the parcel — **never coverage**. All of those are on the row
  now (`street`, `from`, `shipDate`, `residential`, `parcel`), because the row
  is deduped by fingerprint and keeps only the **newest** detail: one
  occurrence has to answer it on its own.
  ⚠️ `street` in particular, because the cart's gate only requires it to be
  non-empty — `1` passes — so an unparseable address and a good one produced
  identical rows. Same lesson this integration has paid for twice already:
  **read what is actually being sent before theorising about what the provider
  dislikes** (the `customs_invoice` day, and the label size that was in the
  response all along).
  ⚠️ Still `alert: false`. ClickShip going quiet costs a customer nothing while
  Shippo still quotes; **`shipping.fallback` is the row that means money.**
- 🔴 **The per-provider quote cap MUST stay above ClickShip's poll budget.**
  `PROVIDER_QUOTE_TIMEOUT_MS` is per provider — `shippo: 10000`,
  `clickship: 14000` — and the difference is not tuning. Shippo answers one POST
  in well under a second; ClickShip *accepts* the request and is then polled 8
  times at 1.5s, so its own ceiling is ~12s and three or four rounds is normal.
  A single 6s cap for both (shipped 2026-09-01, fixed hours later) cut ClickShip
  off **while it was working normally, every time** — Purolator and UPS silently
  never reached checkout, and it presented as ClickShip being switched off.
  If that poll loop's length or interval changes, this changes with it; pinned
  by a test that reads both out of the source. The route backstop (17s) and
  `maxDuration` (25) sit above the slowest cap for the same reason.
  ⚠️ **Shippo's half went 6000 → 10000 on 2026-09-17, and it was FREE.** The
  two providers are raced **in parallel**, so the wall clock is the *slowest*
  cap — 14000 either way — not the sum. Anything under ClickShip's number
  therefore costs nothing, and 6000 was set for tidiness rather than against a
  budget: it dropped Canada Post out of five quotes in a day
  (`shipping.shippo.slow`). Canada Post is the only carrier here that delivers
  to a **PO box**, so losing it is not an even trade against four seconds of a
  timeout nobody waits for. **Raise it, never past the route backstop** — above
  17s the outer race pre-empts the cap and restores the all-or-nothing
  behaviour this table exists to prevent.
  ⚠️ The overrun scope is `shipping.<provider>.slow`, deliberately **not**
  `.timeout` — `clickshipRates()` already owns `shipping.clickship.timeout` for
  its own poll loop running out. "The carrier never answered" and "we stopped
  waiting" need opposite fixes, and one fingerprint for both is barely better
  than no row.
- **Which options the customer sees: `bestRateChoices()` in `src/lib/shipping.ts`**,
  called by `/api/shipping-rates`. Cheapest per carrier+service, minus any option
  beaten on both price and speed by another service **from the same carrier**,
  then **every carrier gets a slot before any carrier gets a second one**, top 4.
  - 🔴 That last rule was added 2026-09-01. Straight cheapest-first spent two of
    three slots on Canada Post (Expedited $19.33, Xpresspost $23.21) and pushed
    UPS off the list although it had quoted and passed the allow-list — and from
    the cart that is indistinguishable from UPS not quoting at all, which is the
    failure this whole area keeps producing. It matters more with two providers:
    ClickShip alone returns **23 rates across seven carriers**.
  - A second service from one carrier is still worth showing (Xpresspost ~3d vs
    Expedited ~7d is a real choice about speed), so extras are queued behind the
    first round rather than dropped — hence **4** slots, not 3: three allowed
    carriers plus the best runner-up. Raise it with the allowed-carrier count,
    or a carrier can only appear by displacing another.
  Canada Post quoted Expedited (~7d) and Regular (~8d) at the same $18.85, so
  Regular was identical money for slower delivery while eating one of three slots.
  - **Do not compare across carriers.** UPS was cheaper *and* faster than every
    Canada Post service in that quote, so a global filter deleted Canada Post and
    left one carrier. Carrier identity has value price/speed don't capture — PO
    boxes, rural routes, no brokerage surprises. The first draft did this; the test
    written from the real quote caught it, and a case now pins the two-carrier result.
  - Rates with `days == null` are never dropped (unknown ≠ slow, and hiding a cheap
    option is the worse failure); exact ties on both axes are both kept.
  - Filtering the *display* can't break checkout: `validateShipping()` matches the
    customer's pick against the full unfiltered quote.
- **Live rates are more expensive than the flat $12 for small orders** — a $3.50
  single tablet quoted $18.85 (real Canada Post pricing; the parcel default is
  only 22×15×5 cm at 0.25 kg, so it isn't over-declaration — ⚠️ that reading was
  **wrong when it was written**, quoting 20×15×8 cm, which billed at the 2 lb
  tier; see `PARCEL_CM`). Per-parcel
  cost is near-fixed regardless of how many tablets are inside. **A pricing
  decision the owner has deferred** — free-shipping threshold, flat subsidised
  rate, order minimum, or live rates as-is. Not a bug; don't "fix" it in code.
- Ship-cutoff countdown (`src/components/ShippingCountdown.tsx`) is **weekend-
  AND holiday-aware**: after Friday 2pm PT and all weekend it targets Monday (no
  Sat/Sun dispatch), and it steps over statutory holidays too.
  🔴 **The holiday half was added 2026-09-04, two days before it mattered.** On
  the Friday before Labour Day the countdown said "ships Monday" for a day the
  post office is shut — while the old Wix site was carrying a banner saying
  exactly the opposite. Noticed only because Kyle's partner screenshotted that
  banner for an unrelated reason.
  - Dates live in **`src/lib/shippingHolidays.ts`**, which like `shippingRates.ts`
    **must stay import-free** — a client component reads it, so anything
    reachable from there ships to every visitor. Pinned by a test.
  - Scope is **British Columbia**, because that is where parcels are handed over.
    BC Family Day and BC Day are in; provincial days BC doesn't keep are not.
  - **Holidays already past are deliberately absent.** They cannot affect a
    future dispatch, and adding them breaks `shipCutoff.test.ts`, which uses the
    week of BC Day 2026 as an ordinary one.
  - ⚠️ **The list is hand-maintained and WILL run out**, failing silently —
    holidays would just stop being skipped. `shippingHolidays.test.ts` fails the
    build once coverage drops below **120 days**. That is a deliberate alarm with
    four months of warning: **add the next year, don't raise the threshold.**
  - `computeCutoff()` returns `holidayName`, so the copy can say *why* dispatch
    slipped. "We don't ship weekends" on the Friday before Labour Day is true and
    is not the reason. It is seeded with **today's** holiday, not just the days
    ahead — someone browsing *on* Labour Day is delayed by a holiday the
    look-ahead loop never examines, and fell back to the weekend wording on a
    Monday. Found by a test, not by reading it.
  - The search runs **9 days, not 7**: Christmas 2026 closes Fri 25, the weekend,
    and Mon 28 (Boxing Day observed), and a 7-day window can miss the far side of
    a cluster and fall through to the "ships today" fallback — promising same-day
    dispatch on a closed day.

### 🔴 `clickshipShipDate()` did NOT know about holidays, and that is a REFUSED BOOKING (2026-10-14)
Kristine, forwarding `shipping.clickship.buy` occurrence **5**:
`booking failed: bad or missing data`, `fields: ["rate (not found)"]`,
`order: ORD-MV73IGWD`.
🔑 **Freightcom ACCEPTED the submit and failed the booking afterwards** — the
message carries the `booking failed:` prefix, which is the **poll** path, and
the row has a `shipmentId`. So the rejection is not about the address or the
parcel: it is *"there is no rate for that `service_id` with the details you just
sent"*, seconds after it quoted that exact service.
🔴 **`clickshipDetails()` is shared by `/rate` and `/shipment` and a test diffs
the two bodies, so only ONE field can differ between quoting and booking —
`expected_ship_date`, because it is a CLOCK READ.** That is where to look first
on any future `rate (not found)`. **Both ways it could move are now closed** —
the holiday list below, and the cutoff replay at the end of this section.
- 🔴 **It skipped Sat/Sun and NOT statutory holidays.** `shippingHolidays.ts` has
  been import-free since 2026-09-04 precisely so a server file can share it, and
  `shipping.ts` never picked it up — so the countdown and the carrier request
  disagreed on exactly the days that matter: **the Friday before a long
  weekend**, every time. Thanksgiving (Mon 2026-10-12) sits inside the window
  those five occurrences fall in.
- 🔑 **Rating tolerated what booking refused**, which is the **sixth**
  rate-vs-book asymmetry in this integration — and the first one that is OURS
  rather than Freightcom's. That is why five rounds of diagnosis went looking at
  the provider. **A quote proves nothing about a booking; check what we SEND
  before theorising about what they dislike.**
- ⚠️ **The loop went 7 → 9 to match `computeCutoff()`**, and the bound is now
  **read out of both sources and compared**. Today's list cannot test it: the
  longest closed run in `NO_SHIP_DATES` is four days, so 7 and 9 behave
  identically and reverting it survived every other assertion
  (mutation-checked). It starts to matter the moment a longer closure is added,
  silently, with the fallback returning a **closed** day — one rule in two
  implementations drifting apart, which is this bug's own shape.
- ⚠️ One existing test was **rewritten in the same change that made it
  insufficient**: `never returns a weekend` swept 21 days of **August 2026**,
  which carries no holiday at all, so it could not have failed. All seven named
  fixtures were August too — *a rule about closed days needs a closed day in the
  fixtures.* It is `never returns a closed day` now, over 140 days covering
  every shape in the list, plus three holiday cases in the agreement set.
  **Four mutations verified** (either `isShippingDay` call reverted to a weekday
  test, and the loop bound moved on either side).
- ⚠️ **Shippo is unaffected** — it sends no ship date at all.
- ⚠️ **Standing procedure applies: buy one real label on ClickShip** after this
  deploys. Nothing here has egress to Freightcom, so a passing test says only
  that we send a day parcels move on.

#### ✅ The other half: the quoted ship date is REPLAYED at book time
Same field, same day. The date was **recomputed at every call**, so a Ship modal
left open across the **2pm PT cutoff** booked against a day its own rates were
never quoted for — quote at 13:55, buy at 14:05, and `expected_ship_date` has
rolled to tomorrow; on a Friday it jumps to Monday.
🔑 **The rate id is the only thing that survives the round trip**, so that is
what carries it: `${YYYYMMDD}|${requestId}:${serviceId}`. Nothing else changed —
not `buyLabel`'s signature, not `/api/admin/shipping`, not the panel.
- 🔴 **The stamp goes in FRONT of the request id.** `clickshipServiceId` splits
  on the **last** colon, so a prefix is invisible to it and a rate id minted
  before this deploy still books. Putting it on the tail instead would feed
  Freightcom a service id with a date glued to it — every booking the wrong
  service, which is far worse than the bug being fixed. Mutation-verified both
  ways.
- 🔴 **It comes back through the client, so it is CHECKED, not trusted.** The
  caller is an admin spending the store's own money, so there is no privilege to
  escalate — what there is, is a stale tab. 8 digits, a real calendar date, not
  a day that is over, and no further out than `MAX_QUOTED_SHIP_AHEAD` (14;
  `clickshipShipDate()`'s own look-ahead spans at most 9). Any refusal falls
  back to computing the date now, which is exactly today's behaviour — the fix
  can only ever do nothing, never something wrong.
- 🔴 **The floor is the CALENDAR day, never `clickshipShipDate()`.** That is the
  mutation that silently switches the whole fix off: after the cutoff the
  dispatch day is already tomorrow, so using it as the floor refuses *today's
  own quote* — i.e. refuses precisely the case this exists for. Freightcom rated
  that service for today and it is still today; a date is stale only once its
  day is over. Pinned by its own test, because every other assertion passes
  against it.
- 🔑 **`shipping.clickship.shipdate` fires ONLY when the two differ**
  (`alert: false`). A row on every successful purchase is what put
  `shipping.clickship.labelshape` at 125 occurrences on a screen headed
  "failures the store recovered from silently". It is also the **only evidence
  that would ever confirm the cutoff was a real cause** rather than a plausible
  one — if it never fires, the holiday half was the whole story.
- ✅ **`/admin/dev` → Shipping now prints "Ship date sent"**, off the trace. It
  was the one field in the request that no screen could show, which is the
  `SHIP_FROM_COUNTRY` shape exactly: the check reported which `SHIP_FROM_*`
  fields were *empty* and never what the rest contained.
  ⚠️ The `shipping.clickship.norates` detail now reports the stamp that was
  **sent** rather than re-reading the clock — a row that recomputes can print a
  different day from the request it describes, which is this bug one function
  along.
- Pinned by `shipping.test.ts` (9 tests, **nine mutations verified**).
  ⚠️ **Two existing assertions were rewritten in the same change**, both because
  they pinned a spelling: `toBe('req_1:svc_xpresspost')` fixed the rate id's
  exact shape, and the `norates` guard required the literal
  `shipDate: clickshipShipDate()` — which *is* the second clock read. Both
  properties are unchanged and now checked more strictly.

### 📅 The timer warns about a closed weekday a week ahead (2026-09-30)
Client: *"a notification or a banner in the timer ... that there's an upcoming
holiday"*. `upcomingHolidays()` / `holidayNotice()` in `shippingHolidays.ts`
(still import-free) → a `.ship-holiday` row on **all three** timer variants
(home hero, product page, /shop). `HOLIDAY_NOTICE_DAYS` = 7.
- Judged on the **store's** calendar (`SITE.shipping.timeZone`), never the
  visitor's — a closure is a fact about the Nanaimo post office.
- **Weekend holidays are left out** (Boxing Day 2026 is a Saturday; the
  observed Monday is its own entry and is the one shown).
- 🔴 **ONE box, two rows — the holiday line sits INSIDE the dispatch strip**
  on /shop and the product page (client, same day: *"can you combine the two
  messages instead?"*). It shipped first as a separate amber panel under the
  strip, which read as two unrelated alerts stacked up. `.has-holiday` turns
  the box into a column with a dashed divider; `.ship-strip-main` keeps the dot
  and the sentence on one row so the dot can never be stranded alone.
  Ink text, not amber — a third colour inside the red tint competes with the
  red digits. The hero keeps its own row inside its dark panel.
- 🔴 **While the notice shows, the hero sentence STOPS at "to ship Thursday."**
  (client: *"Just retain the notice below. Remove the 'closed Truth and
  Reconciliation Day · from British Columbia'"*). The closure was being said
  twice 100px apart. With no notice the old tail stays — "we don't ship
  weekends · from British Columbia" is still the only explanation on an
  ordinary Friday night.
  Accepted cost: the box grows after hydration (390px: 49 → 78px), **only** in
  the week before a closed weekday; an ordinary week is unchanged.
- Pinned by `holidayNotice.test.ts`; browser check
  `verify-holiday-combined.js` fakes the clock (Fri Oct 9 → Thanksgiving) and
  asserts no holiday row renders outside a box.

### The checkout's quoting effect — "rates keep flashing rates not available"
Reported by the client 2026-09-11. **Three causes, none of them in the rate
code**: `getRates()`, both providers and `/api/shipping-rates` were working
correctly throughout, which is why nothing was in `error_log` and why the
obvious places to look were all clean. All three are in the debounced effect in
`src/app/cart/page.tsx`, guarded now by `src/lib/shippingQuote.test.ts` and
`buyNow.test.ts` (seven mutations verified).
- 🔴 **`const items = buyNow ? [buyNow] : cartItems` was an INFINITE REQUEST
  LOOP in express mode.** `[buyNow]` is a fresh array literal every render and
  `items` is a dependency of two effects that both set state — so the express
  ("Buy it now") checkout ran render → effect → fetch → setState → render →
  effect → fetch, about once a second, for ever. The panel cycled "Getting live
  shipping rates…" → rates → back again, which is precisely the reported
  flashing, and the abandoned-cart POST was on the same loop.
  **The normal cart path was unaffected**, because zustand hands back a stable
  array — which is why this only ever appeared after Buy it now, and why it
  looked like a carrier problem rather than a React one. Now `useMemo`.
  🔑 The general shape: **a derived array in a dependency list is a re-render
  loop whenever the effect writes state.** Deriving `items` once is right and is
  what stops the two modes drifting; memoising it is what makes that safe.
- 🔴 **Two quotes can be in flight at once and complete OUT OF ORDER.** That is
  routine here rather than a rare race: ClickShip is accepted and then polled,
  ~14s of budget with a 17s route backstop, while Shippo answers in under a
  second. A slow earlier response landing last overwrote good rates with the
  "couldn't get live carrier rates" warning, and its `setRatesLoading(false)`
  cleared the spinner *underneath* a newer request that was still running, so
  the warning appeared over a quote that was about to succeed.
  `rateReq` is a ref counter stamped per request; the success path, the catch
  **and** the loading reset all check it, and every early return bumps it so a
  request from the previous keystroke cannot repopulate rates for an address the
  customer has since changed. A counter and not an `AbortController`
  deliberately — aborting throws away a quote that is very likely the one wanted
  a second later.
- 🔴 **It quoted before the address could be priced, then blamed the wrong
  field.** The gate was postal code + province, which autofill and ordinary
  typing both complete before the street line. A carrier rejects an address with
  no street, so the quote came back empty and the panel said "double-check the
  postal code and province" — accusing the one part the customer had finished.
  The street and city are required now, and the effect sends the same trimmed
  values it gated on (gating on one and posting another makes the guard look
  enforced while it isn't).
- 🔴 **It also refuses a province that CONTRADICTS its own postal code**
  (`provinceMismatch`, added 2026-09-17). The form pre-selects **BC** and ~99%
  of traffic is a phone, so "Alberta postal code, province still BC" is the
  ordinary half-finished state rather than a rare one — it filled `error_log`
  on its own with `UPS: Hard: The postal code T5G2L7 is invalid for BC Canada`
  (Edmonton), plus Toronto, Quebec and Nova Scotia codes.
  🔑 **Both outcomes of quoting anyway are wrong, in opposite directions.** UPS
  refuses outright, so the rate list comes back empty and the panel accuses the
  address the customer got *right* — the same failure as the missing street
  above. Canada Post does **not** refuse, so the alternative is a rate priced
  for the wrong province, shown as though it were real.
  This is the cheap half of one rule: the **orders route** refuses the same
  pairing before writing anything (see Request validation), which is what stops
  an Alberta customer being charged BC's 12%. Don't fix one and leave the
  other — that is how a symptom migrates.
- ⚠️ **None of this may block checkout.** `FLAT_RATE_FALLBACK` stays the
  designed floor for an address no carrier will price; the effect only decides
  whether to *ask*.

### The express-purchase banner renders ONLY against a non-empty cart
Reported 2026-09-22: *"why is there 'Buying this item on its own. Checking out
this item only.' in checkout???"*
🔑 **The panel has one job and the branch she photographed was not doing it.**
After Buy it now the customer sees a single item at checkout while the header
badge still counts their basket, which reads as the cart having lost something —
so the banner says the cart is safe and offers to check out everything instead.
With an **empty** cart there is no discrepancy: the badge says one, checkout
shows one. The message answered a question nobody could have had, and "checking
out this item only" beside a single visible item carries nothing.
- `cartItems.length > 0` is now the **gate** rather than a branch inside it, so
  no wording is left that can render without the contrast that justifies it.
  Pinned on the gate, not on the absence of the old sentence — a reword would
  satisfy a string check while the panel went on rendering.
- 🔑 **The absence check must run on the COMMENT-STRIPPED source.** The comment
  beside the gate quotes the removed sentence, so the raw-source version failed
  against correct code and reported the explanation as the bug. That is the
  `noComments()` rule for the **sixth** time in this file; `buyNow.test.ts`
  already had a stripped copy (`code`) and the first draft simply used the wrong
  variable.

## CSS: no framework, and the reset is layered (IMPORTANT)
- **Tailwind was removed.** It was in `package.json` but the site never used a
  single utility class — every style is a hand-written class in
  `globals.css` or one of ~1,900 inline `style={{}}` objects. What
  `@import "tailwindcss"` actually contributed was the preflight reset plus
  ~2.8 KB of utilities matching nothing: Tailwind v4 scans source files for
  candidate strings, and a CSS *value* in an inline style object looks exactly
  like a class name, so `'absolute'`, `'flex'`, `'italic'` all generated rules.
  `.order-1`…`.order-5` came from the mock order ids in `loyalty.test.ts`.
- The reset it was really there for is now vendored verbatim in
  **`src/app/reset.css`**, imported on line 1 of `globals.css`.
- ⚠️ **It must stay wrapped in `@layer base`.** Everything in `globals.css` is
  unlayered, and unlayered CSS beats *any* layer regardless of specificity —
  which is exactly how the reset was losing to the site's own rules before.
  Un-layering it would silently flip the cascade site-wide with no error.
  Pinned by `src/lib/css.test.ts`, which also asserts Tailwind stays out of
  `package.json` and that no stylesheet uses `@apply` / `@tailwind`.
- Verified by rendering: 12 pages × desktop+mobile, **all 24 pixel-identical**
  before and after. Emitted CSS went 47.3 KB → 40.1 KB. The only behavioural
  change is that Lightning CSS no longer emits `@supports` fallbacks for
  `color-mix()`; both call sites are under `[data-theme="restraint"]`, which
  nothing sets.
- 🔴 **An unterminated `/*` silently deletes the rules after it.** The build
  does not fail and the file does not look broken: the parser runs on to the
  *next* comment's `*/`, so everything between them is dropped. It cost an
  afternoon on the newsletter panel — four rules of its phone layout vanished
  while the two after them applied, leaving the panel half in one layout and
  half in the other, and the compiled chunk was the only place you could see it.
  **Counting `/*` against `*/` does not catch this** — the totals stay balanced,
  which is why it still parses. `css.test.ts` now fails on a `/*` found while
  already inside a comment, since that opener can only belong to the next
  comment. Given how much prose this stylesheet carries, treat it as a likely
  suspect any time a rule "isn't applying".
- ⚠️ **`/api/products` takes ~7 seconds in the sandbox** (no real Supabase, so
  the call waits out its timeout before falling back to the bundled catalogue).
  `/shop` shows skeletons until then, so a browser check with a fixed
  `waitForTimeout` under that measures an empty grid and reports zero products —
  which reads as "the change broke the shop". Wait for `.product-card-hover`
  instead. The home page is prerendered and doesn't have this delay, which makes
  the discrepancy look even more like a real bug.
- **Comparing two builds by screenshot needs care** — the `next start` trap in
  `playwright.config.ts` bites here too, and worse, because it fails *silently*.
  A server left running while you `rm -rf .next && npm run build` keeps serving
  HTML that references a CSS chunk the rebuild deleted: the stylesheet 500s and
  every page renders unstyled, which reads as "removing the framework broke the
  entire site". Kill every `next-server`, use a fresh port per build, and
  **assert the served `/_next/static/chunks/*.css` returns 200** before trusting
  a single screenshot.

## Which carrier SERVICES are sold (`src/lib/shipServices.ts`)
Owner's instruction via the client, 2026-09-06. **Canada Post: Xpresspost only.
Purolator: Express only. UPS: Standard only.** Expedited, Regular, Priority and
Ground are no longer offered. Expedited mattered most — it was usually the
cheapest Canada Post rate and therefore the pre-selected default on most orders.

🔴 **Purolator is PLAIN Express only — the timed tiers were removed
2026-09-17** (owner, asked directly). The rule was `/express/i`, on a code
comment reasoning that the timed variants *"are all Express service"* — an
inference, and an expensive one. Read off the live account that day, Nanaimo →
Vancouver: plain **Express $16.33**, **Express 10:30 AM $34.06** (2.1×),
**Express 9 AM $47.12** (2.9×), while the owner was reporting Purolator as too
expensive. It is `/^(purolator\s+)?express$/i` now.
- 🔑 **They were not reaching checkout, and that was luck.** `bestRateChoices()`
  keeps the cheapest per carrier and drops an option beaten on price without
  being faster, so all three quoting ~1 day meant plain Express won. One rate
  change, or one address where 9 AM estimates a shorter time, and the $47 option
  is the Purolator a customer sees.
- 🔴 **The optional `purolator ` prefix is load-bearing.** Some responses name
  the service "Purolator Express" rather than "Express", so a bare `^express$`
  drops the carrier entirely there — and `applyServiceRules` then **RESCUES its
  cheapest quote, which is Ground**. Tightening the rule would have started
  selling the exact service it exists to block. Mutation-verified.
- ⚠️ **This file has now shipped TWO rules on an inference about what "Express"
  covers**, this one and the UPS inversion below. Both times the narrow reading
  was the right one.
- ⚠️ The equally-priced tie-break fixture in `shipping.test.ts` has been moved
  **twice** for this reason — Canada Post Expedited/Regular, then Purolator's
  timed variants. Each carrier now sells exactly one service, so a same-carrier
  tie cannot arise through the rules at all and the tie is expressed across two
  carriers. **A fixture naming a service the store does not sell tests a path no
  customer can reach.**

🔴 **The UPS rule was INVERTED for two days and shipped that way — read this
before changing it a third time.** Owner, 2026-09-11: *"UPS is wrong again, it
has to be UPS Standard not express."*
- **What happened.** UPS had no rule at all until 2026-09-09 (and
  `serviceAllowed()` returns true for a carrier without one, so every UPS
  service was offered unvetted). The client reported *"UPS Express Saver is
  showing at checkout, that shouldn't be there"*, which was implemented as
  `express(?!\s*saver)` — **keep Express, drop Express Saver**. That sold UPS's
  expensive air tier and explicitly blocked **Standard**, which is the service
  the owner asked for on 2026-09-01 when UPS was added at all.
- 🔑 **A report of "X shouldn't be there" names what to REMOVE and says nothing
  about what to keep.** Removing X and inferring the rest is a guess — and here
  the answer was already written down twice in this very file: "Owner's decision
  2026-09-01 after Kyle asked for **UPS Standard**", and the **$15.35** quote
  that justified the carrier is a *Standard* rate. Check the record before
  inferring intent from a complaint.
- ⚠️ **The tests agreed with the bug**, which is why nothing caught it: they were
  written from the same misreading, and asserted `serviceAllowed('UPS',
  'Standard') === false`. So did `okService()` in `shipping.test.ts`, the
  per-provider harness, which returned `'Express'` for UPS — **a fixture that
  encodes the rule standing next to it cannot contradict it.** Keep that helper
  in step with `SERVICE_RULES`.
- `rescue: false` on UPS survives the correction, but **its reasoning flips**:
  rescuing would now hand back an Express tier rather than Standard. The PO-box
  half is unchanged — UPS cannot deliver to one, so "never drop this carrier"
  buys nothing for it.
- Pinned by `shipServices.test.ts` (23 tests, four mutations verified),
  including a case built from the real two-carrier quote — UPS Standard $15.35
  against Canada Post $18.85 — so a rule that drops the carrier the owner asked
  for fails the build.
- **Applied inside `getRates()`, not in the cart's display.** Filtering only what
  is shown would leave the service purchasable: `validateShipping()` matches
  against what `getRates()` returns, so a crafted request could still buy
  Purolator Ground at its own price.
- 🔴 **`applyServiceRules()` NEVER drops a carrier entirely, and that is the
  point.** Canada Post is the only carrier here that delivers to a PO box —
  which is why its option carries **"Must use for PO Boxes"**. A strict filter
  removed it from any address where Xpresspost was not quoted, leaving a PO-box
  customer choosing between Purolator and UPS, neither of which can deliver to
  them; they pay and find out days later. So: prefer the allowed services
  wherever the carrier quotes any, and fall back to that carrier's **cheapest**
  quoted service when it quotes none. Cheapest rather than first — arrival order
  is the provider's, and charging more on account of our own preference is the
  wrong way to round it off. **That hole was created by combining the PO box
  note with the Xpresspost-only rule in one change.**
- A fallback reports `shipping.services` with what was quoted. It is the store
  selling a service it chose not to sell: right in the moment, wrong if it stops
  being rare.
  🔴 **`alert: false` since 2026-10-28 — it EMAILED the owner until then, and
  the flag's absence was a defect rather than a decision.** Kyle forwarded
  **occurrence 9** on one Purolator fingerprint, headed like a failure, about a
  branch whose own comment reads *"Not an error: nothing is broken"*. Same trap
  as `shipping.clickship.labelshape` at **125 occurrences** at the top of a
  screen headed *"failures the store recovered from silently"*: a log whose
  loudest row is not a failure is one nobody reads.
  🔑 **The omission is PROVABLE, not a matter of taste.** The sentence above the
  call names the ROW as the mechanism (*"which is what a fingerprinted row makes
  visible"*), never the mail — and `shipping.drift` a few hundred lines below
  writes *"`alert: false` for the same reason as `shipping.services`"*, citing
  this call as its precedent for a flag it did not carry. **A comment asserting
  behaviour the code does not have, for the fourth time in this file.**
  ⚠️ **Nothing is lost and the count is unchanged** — `/admin/dev` → Errors is
  where "has this stopped being rare" is read. The house pattern for a trend is
  a cron judging a **rate** (`shipping.flat` counts silently,
  `shipping.flat.spike` alerts), never a mail per occurrence, which cannot tell
  one rescue from forty. ⏭️ If this needs to become loud again, that is the
  shape to build, not `alert: true`.
  Pinned by `shipping.test.ts` (**three mutations verified**). ⚠️ The assertion
  reads the **comment-stripped** source and slices to the call's own argument
  object: eleven other `alert: false` occurrences survive the mutant, and both
  paragraphs around this one now contain the string while explaining it, so a
  whole-file match passes against a deletion. `noComments()` for the eighth
  time, with *slice to the boundary you mean* beside it.
  🔑 **What that occurrence 9 actually said, which is the part worth acting
  on:** Purolator quoted **Ground alone** — one service, against Canada Post's
  four and UPS's five — so the Express-only rule matched nothing and the rescue
  sold **Purolator · Ground $21.53**. Purolator *was* quoting Express as
  recently as 2026-09-26 (`$18.33` off the ClickShip check, and `$16.33` plain
  against the timed tiers on 09-17). **`/admin/dev` → Shipping → Check
  ClickShip is what separates the two readings**: Express listed there means the
  loss is lane-specific, Ground alone means it is the Freightcom account and
  every Purolator order is now being sold a service the owner chose not to sell.
- 🔴 **The rules are CODE, not an env var.** An unset variable means "allow
  everything", which is the right default for `SHIPPO_CARRIERS` /
  `CLICKSHIP_CARRIERS` — a fresh deployment must not silently ship nothing — and
  the wrong one here, where it would quietly start selling Expedited and Ground
  again with nothing to report it.
- **Import-free**, because `cart/page.tsx` is a client component and reads
  `carrierNote()` from it. Importing `shipping.ts` there ships 2000 lines of
  carrier integration to every visitor. Same rule as `shippingRates.ts`.
- ⚠️ The existing shipping tests used `Expedited Parcel` and `Ground` as
  incidental fixtures for **carrier** filtering. They were moved onto services
  the store sells. The per-provider harness needs a service PER CARRIER: no one
  name works now that Canada Post sells only Xpresspost and Purolator only
  Express.

## Products switched off, and the redirects that pointed at them
🔴 **Eight products are `active = false` on purpose** (owner confirmed
2026-09-06): `lime-30`, `orange-50`, `ice-berry-30`, `mixed-berry-30`,
`fullspectrum-lemonade-15`, `powder-7oh-93`, `powder-mit-95`, `powder-7oh-83`.
They are listed in **`RETIRED_PRODUCT_IDS`** in `redirects.ts`.
- **Seven exact redirects pointed straight at those pages.** An inactive product
  is dropped by `getProducts()`, so `/product/<id>` renders "This product isn't
  available" — and these are URLs Google already ranks. A 308 into a dead page
  is worse than no redirect: it spends the ranking on nothing. They go to
  `/shop` now.
- ⚠️ **`redirects.test.ts` cannot derive this.** Its existing check asserts every
  destination is a real product, and these ARE real products — just switched
  off, which lives in the database. The list is maintained by hand and the test
  reads it. **To put one back: set `active = true`, delete the id from the list,
  repoint its redirect.** The test fails if you do one and forget the other.
- ⚠️ `powder-7oh-90` and `powder-7oh-fullspectrum-65` are in
  `2026_09_products_from_wix_powders.sql` but **absent from the database
  entirely** — a different problem from the eight above. Re-running that
  migration would add them; it is guarded.
- ⚠️ The static fallback in `products.ts` still carries all 25, so a Supabase
  outage would show the retired ones. That is the existing outage-fallback
  trade-off, not a new bug.

### ✅ RESOLVED: `ice-berry-30` is retired again (found 2026-10-10, closed 2026-10-11)
Measured off the live deployment, not inferred — `/product/ice-berry-30` serves
`<title>Product not found — 7OHYEA</title>`, **zero** `application/ld+json`
blocks, no canonical, no `og:` tags and no meta description.
🔑 **That means the database ANSWERED and the row was not in the answer**, which
is the decisive step: `getProducts()` goes through `rowsOrFallback`, so an
outage would fall back to `PRODUCTS` — which *contains* `ice-berry-30` — and the
page would render. A successful "not found" can only be `active = false` (or
`null`), or the row being gone.
🔴 **So the drift recorded above has happened AGAIN, in the other direction.**
On 2026-09-12 three products were switched back ON in /admin and left in
`RETIRED_PRODUCT_IDS`; `ice-berry-30`'s id was removed and its redirect
repointed at `/product/ice-berry-30` (`redirects.ts:153`, commented *"back on
sale"*). It is off again, and nothing moved back. **`/product-page/30mg-7oh-tablet-ice-berry`
— 82 impressions — now 308s into a dead page**, which this file already records
as worse than no redirect: it spends the ranking on nothing.
🔑 **The page LOOKS fine in a browser, which is why nobody reported it.**
`page.tsx` is a client component seeding `useState(PRODUCTS)`, so the SSR HTML
renders the real product title, price and pack picker from the bundled
catalogue; only the metadata and the JSON-LD come from the server, and those are
the not-found stub. **The body says the product exists and the head says it does
not.** Treat a "not found" title over a populated page as this, every time.
✅ **Answered 2026-10-11: it is meant to be OFF.** `'ice-berry-30'` is back in
`RETIRED_PRODUCT_IDS` and its redirect now goes to `/shop`, in the same edit —
`redirects.test.ts` fails if you do one and forget the other, mutation-verified
by pasting the product destination back.
🔑 **So one product has now drifted in BOTH directions within a month**, and
that is the number worth carrying rather than the incident: 2026-09-12 it was
switched on and left in the list, 2026-10-11 it was switched off and left out of
it. Read that as the rate this list goes stale at. The only mechanism that
catches it is somebody running
`select id, active from public.products where not active order by id;` — or
loading the URL, which is what found it this time.
⚠️ **`redirects.test.ts` cannot catch this on its own** and is not broken for
failing to: `active` lives in the database, the list is maintained by hand, and
the test reads the list. The check that *can* see it is loading the URL.

### 🔴 `/api/cron/redirect-watch` — the detector, because it happened a THIRD time (2026-10-12)
An external SEO crawl of 20 Wix URLs reported `Product not found — 7OHYEA` as
the title of **three** product pages. `ice-berry-30` was the one already fixed;
the other two were new and are confirmed live off the deployment:
**`mojito-15`** (39 impressions) and **`fruit-punch-50`** (sitemap only). Both
still have exact redirects pointing straight at them, i.e. two more ranking URLs
308ing into a dead page.
🔑 **Every occurrence so far was found by a person loading a URL** — twice by an
outside tool, once by a session that happened to look. That is the thing worth
fixing, not the three instances: `active` is a database column, the list is
hand-maintained, and a test that reads the list can only confirm the list agrees
with itself.
- 🔴 **It reads `getProducts()` — the catalogue actually being served — never
  `RETIRED_PRODUCT_IDS`.** Same shape and same reason as
  `/api/cron/shipping-watch` reading the orders table rather than `error_log`.
  Daily, `seo.redirect.drift`, and it catches **both directions**: a redirect
  aimed at a product the shop no longer serves, and an id listed as retired that
  the shop is selling.
- 🔴 **AN EMPTY CATALOGUE IS REFUSED, NOT JUDGED.** `getProducts()` falls back
  to the bundled list on an outage, so an empty answer means the database
  replied with nothing — and judged against that, **every** product redirect
  looks dead at once. The mail would name fifteen healthy URLs on the one
  morning the store is already broken, which is how a check gets ignored by its
  second week. `findRedirectDrift` throws; the route reports
  `cron.redirect-watch.empty` and answers 500. Same refusal, same reasoning, as
  `setCatalog` declining to prune a cart against an empty list.
- ⚠️ **A failed read is a 500, never "no drift"** — the `dbFallback.ts` rule,
  and the one the Reports route had to learn live.
- ⚠️ **Deliberately NOT on `SHOP_ALERT_SCOPES`.** That list is short on purpose
  and means "the fix is a shop action nobody else will find". Here the *decision*
  is the owner's (should this be on sale?) but the *repair* is usually a code
  change to the map, so it belongs with the developer mail. Adding it dilutes a
  list whose whole value is being small.
- ⚠️ **A destination carrying `:` is a pattern placeholder, not an id.** Nothing
  points at `/product/:slug` today, so the guard is insurance — but without it a
  future pattern rule would report a dead product called `:slug` every morning
  for ever.
- Pinned by `redirectWatch.test.ts` (19 tests, **ten mutations verified**,
  including the empty-catalogue refusal deleted, the placeholder guard weakened,
  a failed read answering ok, and the cron entry removed from `vercel.json`).
#### ✅ It fired on its SECOND run and found TWO the audits had not (2026-10-13)
`seo.redirect.drift`, occurrence 2, from the owner's own inbox:
**`4 redirects point at products the catalogue no longer serves; 0 retired ids
are live`**, `checked: 14`.

    mojito-15                 39 impr   — already named by the SEO crawl
    fruit-punch-50            sitemap   — already named by the SEO crawl
    wild-berry-50             indexed   ← NEW, nobody knew
    fullspectrum-lemonade-15  57 impr   ← NEW, nobody knew

🔑 **That is the justification for having built a detector rather than fixing
the three instances.** Half of what it reported was invisible to two external
crawls and to every check in this repo, and one of them carries more
impressions than either of the known two.
🔑 **`fullspectrum-lemonade-15` is the SECOND product to drift in BOTH
directions**, after `ice-berry-30`: switched ON 2026-09-12 with its redirect
repointed at the product, off again by 2026-10-13 with nothing moved back. So
the rate recorded above is not one forgetful product — it is the ordinary
consequence of `active` living in the database while the map lives in code.
⚠️ **`wild-berry-50` is the case the Search Console exports structurally
cannot show**: indexed, no impressions yet, so it appears in no Performance
report. Only a sitemap crawl or this cron sees it. Same lesson as the note on
its own redirect line.
✅ **All four are in `RETIRED_PRODUCT_IDS` with their redirects repointed at
`/shop`**, in one edit, mutation-verified by pasting a product destination back.
⏭️ **The owner has still not said whether they are meant to be off.** `/shop`
is the right holding position either way — a 308 into "This product isn't
available" spends the ranking on nothing — and putting one back is one line:
`active = true`, delete the id, repoint the redirect.

🔴 **KNOWN GAP, recorded rather than closed: the QUIETER direction is covered
by NEITHER the test nor the cron.** Mutation-checked — deleting an id from
`RETIRED_PRODUCT_IDS` while its redirect still says `/shop` **passes
everything**. `redirects.test.ts` only refuses a redirect aimed at a *listed*
id, and `findRedirectDrift`'s `retiredButLive` only reads ids still on the
list, so a product switched back on and unlisted without repointing its
redirect is invisible to both. The cost is real but soft: the ranking URL keeps
landing on a listing instead of the product it was earned by.
🔑 **It is left open deliberately, because nothing can derive the fix.** Once
the id is off the list, no code connects `/product-page/…-wild-berry` to
`wild-berry-50` — most `/shop` redirects are powders with no product at all, so
a rule like "a `/shop` redirect whose slug names a live product is wrong" would
fire on the eight that are correct by design. **The check that can see it is a
person reading the map when they switch a product back on**, which is what the
`TO PUT ONE BACK` instruction on the list is for.

## Shop order: the arrows in /admin → Products (`products.sort_order`)
Client, 2026-09-10: *"how can I move products up and down on the shop page? For
example I want to move the pineapple 15mg tab I just made into the 15mg tab
area"*. The answer was "you can't", and the reason is worth knowing: **the
column already existed and the storefront already sorted by it.**
`getProducts()` has always done `.order('sort_order')` and the admin list has
always defaulted to the same sort — there was simply **no input for it
anywhere**, and `EMPTY_PRODUCT` starts it at 0. So every product ever added
through /admin landed on the same value, and a table where every row ties comes
back from Postgres in whatever order it likes.
- **Up/down arrows per row**, in their own narrow column ahead of the thumbnail.
  ⚠️ **Not two more buttons in `.admin-prod-actions`** — that row needed ~415px
  inside a ~320px card once (see the mobile-row trap below), and this is exactly
  how it gets clipped again. Measured after adding: no overflow at 320/360/390.
- 🔴 **The sizing is in `.admin-prod-move` in `globals.css`, not inline**, because
  the buttons have to GROW on a phone (21px → 30px, where the row is already
  ~139px tall and the height is free). An inline style outranks a media query —
  the same trap `.buy-row`, `.nl-copy`, `.ship-countdown` and the pack tiles each
  shipped with.
- 🔴 **The whole new order goes in ONE request** (`PATCH { reorder: [...ids] }`).
  The first move has to renumber the entire catalogue, because everything ties on
  0, and a PATCH per row would be 25 round trips for one click of an arrow.
  Applied row by row server-side, so a partial failure is *reported* with how far
  it got and the panel reloads from the database — a transaction would mean a
  `security definer` function and the grant rules that come with it, which is
  disproportionate for a cosmetic ordering.
- 🔴 **`inStoredOrder()` breaks ties on `id`, and that is load-bearing.**
  `.order('sort_order')` over an all-equal column lets Postgres return rows in a
  different order on each fetch, and `Array.prototype.sort` being stable does not
  help — it faithfully preserves whatever arbitrary order arrived. Without a
  deterministic second key the list reshuffles on reload and an arrow moves a
  different product than the one under the cursor. Mutation-checked; an earlier
  version tie-broke on array position, which is an **equivalent mutant** under a
  spec-stable sort and caught nothing.
- 🔴 **A move swaps with the VISIBLE neighbour, not the globally adjacent row.**
  Filtered to 15 mg — the case that prompted this — those are different products,
  and swapping against a hidden one looks precisely like the button doing
  nothing, which is the complaint being fixed. But the renumbering is still
  computed across **all** products: `sort_order` is global, and numbering only
  the filtered rows 0..n would drag every one of them to the front of /shop.
- **Arrows only in the default sort.** Under "Price: high→low" an arrow moves a
  row that springs straight back, which reads as a broken button rather than as
  the sort overriding it. A line above the table says so.
- Logic is pure in **`src/lib/productOrder.ts`** with `productOrder.test.ts`
  (40 tests, eight mutations verified) — an off-by-one here reorders the shop,
  and the admin page has no browser test setup to catch it.

### Drag and drop (desktop), added 2026-09-10
Asked for right after the arrows shipped: *"in desktop can we do drag and drop
for the position of products?"* Both controls go through the **same**
`reorderVisible()` and the same single `PATCH { reorder: [...] }` — an arrow is
literally a one-step drag, and two code paths would eventually disagree about
where a filtered move puts a product with only one of them right. Pinned by a
test that loops every row and direction asserting the two agree.
- 🔴 **The row is draggable ONLY while the grip is held** (`draggable={armed ===
  p.id}`, armed on the grip's `onMouseDown`). The row carries Edit, Delete and
  an end-sale button, and an always-draggable row turns a click that slid two
  pixels into a reorder of the shop. Arming this way still gives the whole row
  as the drag image, which is what a grip-only `draggable` loses.
- 🔴 **`dropGap` is a position BETWEEN rows (0..n), not a row index**, and
  `gapToIndex(gap, from)` converts it: removing the dragged row shifts
  everything below it up one, so a gap below the row's own position is one lower
  after the splice. Using the gap directly is an off-by-one that appears **only
  when dragging downwards** — the row lands one place short of the line that was
  drawn. Verified in a browser both ways round.
- **No indicator is drawn where a drop would change nothing** — the two gaps
  either side of the row's own position. A line there reads as a drop target and
  then does nothing on release.
- 🔴 **The indicator is an inset `box-shadow`, not a border.** The row's
  `borderTop` is an **inline** style, which outranks any class — the trap this
  file already records on `.buy-row`, `.nl-copy`, `.ship-countdown`, the pack
  tiles and these very arrows. Only a property the inline style does not set can
  win. `css.test.ts`'s sibling check in `productOrder.test.ts` fails if it
  becomes a border.
- ⚠️ **The grip is `display: none` below 640px, and the arrows are why that is
  safe.** HTML5 drag-and-drop does not fire for touch at all, so on a phone a
  handle would be a control that visibly does nothing. The arrows are also the
  keyboard and screen-reader path, so the grip is `aria-hidden` rather than a
  second labelled control saying the same thing. The hint line names dragging as
  the "on a computer" half for the same reason — telling a phone user to drag a
  handle that is not on screen reads as the page being broken.
- `onDragEnd` clears the state however the drag ends. Escape, or a release
  outside the list, fires only that — without it the row stays greyed with an
  indicator drawn and nothing in flight. `dataTransfer.setData` is required or
  Firefox starts no drag at all.
- ⚠️ **Verify with `scratchpad/verify-product-drag.js`, and note it dispatches
  the DOM events directly.** Chromium's CDP will not synthesise a native
  dragstart from `mouse.move()`, so a Playwright drag silently does nothing —
  which reads as the feature being broken. The script fires
  dragstart/dragover/drop/dragend on the real elements with a shared
  `DataTransfer`, which is what the React handlers read; what it proves is the
  wiring and the arithmetic, not the browser's own drag implementation.

## 🔴 A product's ID is FIXED after creation
Same message, second half: *"it also won't let me save after I change the
product ID, I changed this one from the previous grape 15mg tab"*. The field was
ordinary and editable, and **editing it could never work**: the PATCH route uses
`id` as its WHERE key and never writes it, so a renamed product matched no row,
`.single()` reported that as an error, and the owner got the raw PostgREST
string *"JSON object requested, multiple (or no) rows returned"* as a 500.
🔑 **Making the rename WORK would have been the wrong fix.** The id is the
product's web address and the key that `reviews.product_id`, `saved_products`,
past orders, `EXACT_REDIRECTS` / `RETIRED_PRODUCT_IDS` and its uploaded image
filenames are all filed under — none of which follow a rename. `grape-15` is the
single largest entry in the Search Console export (**2402 impressions, 73
clicks**) and carries reviews from the 135-review import; renaming it would have
404'd that URL and orphaned them. **The failing save was accidentally protecting
the catalogue.**
- The field is **read-only when editing**, editable only on a new product, and
  says why plus what to do instead ("to sell something different, add a new
  product"). Pinned by a test that asserts the **condition** (`{isNew ? (`), not
  just source order — an earlier version compared the positions of `set('id'` and
  `readOnly`, which an inverted ternary does not change, so it could not have
  caught the backwards case.
- The route now uses **`.maybeSingle()`** and returns a readable 404 naming the
  id, so any future id mismatch says something a human can act on. Same rule as
  `/api/blog/[slug]`: an empty result and a broken database are different answers
  and must not share a message.
- ⚠️ **Worth confirming once against the live DB:** the failed save means nothing
  was written, so `grape-15` should be intact. If a pineapple product was created
  separately it exists on its own id, which is correct. The sandbox cannot read
  this database.

## Top Picks is chosen in /admin (`products.featured`)
Which products appear on the home page was a code constant, so changing them
meant a developer and a deploy — and it went stale exactly as such lists do: it
named `orange-50` after that product was switched off, so the row rendered three
cards in a four-column grid, which reads as a layout fault rather than a missing
product. Now a **`featured` boolean** ticked in /admin → Products
(`2026_09_product_featured.sql`), with a "Top pick" marker in the product list.
- **A column, not a `site_content` row.** That table must not get a generic
  editor again (see the Loyalty admin section); a boolean on the product it
  describes goes through the `products` permission and the PATCH validation that
  already exist.
- 🔴 **`undefined` and `false` are different answers.** undefined means the
  column does not exist, so the built-in `FEATURED_IDS` stand in and an
  unmigrated database still renders a sensible row; false means the owner did
  not pick this one, and an empty Top Picks correctly disappears. Same
  distinction as `dbFallback.ts`. `dbToProduct` preserves it and a test fails on
  `Boolean(r.featured)` — mutation-checked, because **nothing else in the suite
  catches that**, and it is the same silent shape as the `unit` column being
  written by a migration and never read back.
- 🔴 **The migration seeds ONLY on the run that creates the column.** The first
  version guarded with `and featured = false`, which is exactly the state of a
  product the owner has just unticked — so re-running re-featured it and undid
  their choice. Caught by replaying against a scratch Postgres. Checking the
  value cannot tell "never set" from "deliberately off"; checking whether the
  column already existed can.
- `FEATURED_LIMIT` is 4. An admin ticking a dozen would turn the home page's
  most valuable space into a second copy of the shop.
- 🔴 **RETIRING A PRODUCT TOUCHES THREE COPIES OF THE FEATURED LIST, and only
  the first is obvious** (found 2026-10-13, when `fruit-punch-50` went off):
  `FEATURED_IDS`, the `featured: true` flag **inline on that product's entry in
  `PRODUCTS`**, and the seed in `2026_09_product_featured.sql`.
  `shopFilters.test.ts` caught the first two in one run — it asserts the list
  holds no retired id *and* that the inline flags match the list — which is why
  this is a line in CLAUDE.md rather than a missing card on the home page.
  ⚠️ **The migration is self-correcting and the other two are not.** Its seed
  carries `and active = true`, so a replay simply skips a dead id and seeds
  three; the code copies have no such guard, and a retired id there is
  *silently dropped* by the home page's filter — a four-column grid rendering
  three cards, which reads as a layout fault rather than a missing product.
  🔑 **The 50 mg slot has now swapped twice between `orange-50` and
  `fruit-punch-50`**, each time because the other one was switched off. Neither
  swap was a merchandising decision. **Don't read that slot as a preference** —
  it holds whichever 50 mg tablet is on sale.

### A rail shorter than its columns: `.product-rail` (added 2026-09-10)
🔴 **This was NOT the fault the client photographed** — see "AnimateIn must fail
VISIBLE" below, where the real cause is recorded. The ultrawide photo showed
*four* cards with two of them at `opacity: 0`, and this section originally
attributed it to a two-product row. The short-row defect below is real, was
measured, and is worth having; it just wasn't what was reported, and the fix
changed nothing the client could see. **Diagnosing a screenshot by geometry
alone is how that happened**: an invisible-but-laid-out card and an empty grid
track look identical in a photograph, and the question that separates them —
"can you click the blank space?" — was not asked until afterwards.

The defect itself: two products are ticked and `.grid-4col` is `repeat(4, 1fr)`,
so the two cards sat at a quarter of the row with **598px of nothing** beside
them — measured, a hole wider than two cards. Same shape the stale
`FEATURED_IDS` produced at three-in-four above; the list became editable then,
and **the grid was never taught to handle a short row.**
- 🔴 **FOUR rails have this shape, not one**, which is why the fix is a shared
  class and not a home-page tweak: Top Picks, the city pages' rail, **"Pairs
  well with"** (`related` is a category filter `.slice(0, 3)`, so one or two is
  routine) and **"Recently viewed"** — a browsing history, which is one or two
  products far more often than four, and has therefore been the one that was
  wrong on nearly every page view.
- 🔴 **The row is capped to the width its cards occupy in a FULL row, then
  centred. The CAP is the fix, not the centring.** Letting two cards fill
  instead makes each 578px, and the card's photo is square — half a page of
  tablet. Capped, every count renders the same 279px card: 1 → 279 · 2 → 578 ·
  3 → 877 · 4 → 1176 (flush, unchanged), symmetric at every width from 1025 to
  3440.
- **`--rail-n` is passed inline; every dimension stays in CSS.** That split is
  the point — an inline style outranks a media query (`.buy-row`, `.nl-copy`,
  `.ship-countdown`, the pack tiles, the shop-order arrows), and this rule has
  to change at a breakpoint. What goes inline is a **count**, which is data the
  stylesheet cannot obtain. `railVars()` in `src/lib/productRail.ts` owns it so
  no call site invents the property name: a typo there falls back through
  `var(--rail-n, var(--rail-cols))` to a full row, i.e. silently to the bug.
- ⚠️ **It cannot be one media query, because the two rails have different
  breakpoints.** `.grid-4col` drops to two columns at **1024px** and
  `.grid-3col-related` at **768px**; below those the cap would *halve* a row
  that is already correct. Hence `@media (min-width: 1025px)` and
  `@media (min-width: 769px)`, each naming its own grid. Verified either side
  of 1024: 2-up, `max-width: none`, full width — mobile is untouched.
- ⚠️ **Known and left alone: one item in a two-up row still strands a track**
  (at ≤1024, a single card with ~490px empty). Fixing it means making
  `--rail-cols` and `--rail-gap` responsive across three more breakpoints, on
  the ~99%-of-traffic path, for an edge case — not a trade worth making in
  launch week. Revisit with the count, not the column, if it ever matters.
- `railVars` clamps **up to 1 as well as down to the column count**: `repeat(0, …)`
  is invalid, and an invalid `grid-template-columns` is *dropped*, so the row
  would silently become one full-width column rather than nothing.
- Measure with **`scratchpad/measure-picks.js`** — it stubs `/api/products` with
  `featured` set on exactly N products and sweeps 1–4 across seven widths.
  ⚠️ Two traps in it: the sandbox has no Supabase, so the page falls back to
  `FEATURED_IDS` and renders **four**, the one healthy case that cannot
  reproduce this; and dead space must be measured against the **heading row**,
  not the grid — once the grid caps itself its own right edge is flush with its
  last card, so the obvious reading reports 0 for a row that is still stranded.
- Pinned by `productRail.test.ts` (12 tests, four mutations verified),
  including that the rail's `--rail-gap` matches the gap of the grid it
  modifies — disagree and the row sits a few pixels off centre, invisibly, by
  an amount that grows with the item count.

## AnimateIn must fail VISIBLE (`src/components/AnimateIn.tsx`)
🔴 `.animate-in` starts at `opacity: 0`, so anything that stops the component
adding `visible` leaves **real content invisible while still occupying its full
height** — which reads as a huge blank gap, not as a broken animation. Reported
on the home page: Top Picks showed two products and then ~630px of nothing,
because the second row never got the class. An IntersectionObserver callback is
not guaranteed to arrive — a phone's scrolling-screenshot capture jumps the
scroll faster than callbacks are delivered, a restored scroll position can skip
it, and an element can fail the threshold.
Three ways in now: the observer, a synchronous check at mount, and a passive
scroll/resize listener re-checking the same geometry.
⚠️ **The backstop must NOT be a timer.** The first fix was a 4s unconditional
reveal — it guarantees the content and also reveals everything below the fold
four seconds after load (measured: 19 of 19 wrappers visible while 4 were more
than two screens down), silently switching the whole scroll animation off. The
backstop has to answer "is this on screen?", not "has enough time passed?".
Verified by scrolling in 400px steps with a settle wait: zero visible-but-hidden
elements, both normally and with `IntersectionObserver` replaced by a no-op.
Measuring **without** the settle wait reports 5, which is the transition in
progress, not a fault.

### 🔴 `visible` is REACT STATE, never `classList.add` (fixed 2026-09-10)
The fourth way this component has left content invisible, and the one that
actually reached a customer's screen. Client, via Signal: *"I can actually
click on the missing items but they arent showing"* · *"they show for a sec when
refreshing the page"* · *"only happened after I tried to change the top picks"*.
- **The mechanism.** `reveal()` was `el.classList.add('visible')` — a class
  React does not know it is holding, on an element React also writes
  `className` to. The home page seeds `useState(PRODUCTS)`, so the first paint
  renders the built-in `FEATURED_IDS` and reveals them; when `/api/products`
  lands, `featured` is recomputed from the owner's real picks. A product that
  **survives the swap at a different index** gets a new `delay-N`, React
  rewrites the whole `className` attribute, `visible` goes with it, and the
  effect's `[]` deps mean nothing ever puts it back. The card keeps its full
  279×461 box and keeps taking clicks.
- 🔑 **Every word of the report is explained by that**, which is what
  identifies it: "click the missing items" (laid out, `opacity: 0`), "show for a
  sec when refreshing" (revealed from the seed, then un-revealed by the swap),
  "only after I changed the top picks" (an unchanged list re-renders identical
  classNames and nothing is stripped — the bug cannot fire until the indices
  move).
- **The general rule: anything React renders on an element has to be something
  React is holding.** An imperative DOM write to a React-managed attribute
  survives exactly until the next unrelated re-render, so it fails long after
  the change that caused it and nowhere near the code that did.
- Reproduced by **`scratchpad/verify-picks-visible.js`**, which stubs
  `/api/products` with picks that shift a surviving product's index and reads
  each wrapper's computed `opacity`. ⚠️ An unstubbed run in the sandbox renders
  the built-in four — the one healthy case that cannot reproduce this, the same
  trap `measure-picks.js` carries.
- Pinned by **`src/lib/animateIn.test.ts`** (6 tests, three mutations verified):
  no `classList` in the component at all, `visible` rendered from state, the
  reveal guarded so the scroll backstop cannot re-render per frame, all three
  reveal paths still present, no timer backstop, and `.animate-in` still
  `opacity: 0` — because that last one is *why* the rest matter.

## The product taxonomy (`CATEGORIES` / `STRENGTHS`)
🔴 **`/shop` HAS NO FILTERS ANY MORE — removed 2026-11-17 at Kyle's request**
(see "/shop above the fold"). This section is about the **taxonomy**, which is
still live and still enforced: `/admin` derives its Category and Strength menus
from these two, `product/[id]` reads them, and `gaEcommerce.ts` sends
`item_category` from them. Everything below still applies to those surfaces;
only `/shop`'s two dropdowns are gone.
History, because it is the reason the lists are derived rather than written
out: the chips were two literal arrays and the catalogue outgrew them —
`powder` (5 products), `sr17018` (2) and the 80 mg tablet had **no chip at
all**, so they existed, had pages, were in the sitemap, and there was no way to
click to them.
- 🔴 **Strength options are scoped to the selected category.** That is the fix
  for "50 mg + Mitragynine shows nothing": Mitragynine sat in the STRENGTH row
  as `pure`, matching one product, so the pair matched nothing and the grid went
  blank — which a customer reads as "sold out". A strength only appears if the
  chosen category has products at it, so no pair of clicks can empty the grid.
- Mitragynine is a **category** now; `pure` is relabelled **100 mg** after the
  one product on it, so the same word no longer names two different filters.
- **MGM-15 has its own category** (`2026_09_product_categories.sql`). Filing it
  under "7OH tablets" tells someone filtering for 7OH that it is one — the
  confusion `redirects.ts` refuses to make with the sr17018 slug.
- ~~**Dropdowns, not chips** (client, 2026-09-06)~~ — superseded by the removal.
  The reasoning is kept because `/admin`'s two menus face the same pressure: at
  thirteen options chips ran to five wrapped rows on a phone, so a native
  `<select>` was chosen — it opens the OS picker and is keyboard and
  screen-reader correct for free.
- `shopFilters.test.ts` fails if a product's category or strength has no label,
  if a category selects nothing, or if any reachable category+strength pair is
  empty — **and now also fails if a search box or a `<select>` reappears on
  `/shop`** while the product count, the dispatch countdown or the Liked toggle
  stops rendering there.
  ⚠️ The "no pair can empty the grid" check is no longer reachable from the
  storefront and is **deliberately kept**: `/admin` still files every product
  under a category and a strength, and a category selecting nothing there is
  the same dead end one screen back.

## Wix redirect map (`src/lib/redirects.ts`)
The old Wix site ranks **#1** for the head terms. Rankings attach to URLs, so the
entire risk of the cutover is whether the URLs that rank today still resolve
afterwards. The redirects must be **deployed before DNS moves** — the moment DNS
points at Vercel those URLs are served by this app, and Wix's own redirect
manager is irrelevant because Wix no longer answers for the domain.
- ✅ **`EXACT_REDIRECTS` is now built from the real Search Console exports**
  (Performance → Pages, 12 months, plus Indexing → Pages; Andrew sent them
  2026-09-02). 35 exact rules, 15 of which land on a real product. Verified
  against the exports: **zero ranking URLs left unresolved.** Impressions and
  clicks are written beside each entry so a later reader can judge what one is
  worth without re-exporting.
  - 🔴 **Five ranking pages had NO rule of any kind** and would have 404'd on
    cutover — 2231 impressions between them, no Wix pattern covering them
    because they are not products, categories or posts, just pages with
    hand-made slugs: `/contact-7ohyea` (1176 impressions at **position 2.26**),
    `/7oh-canada-blog`, `/affilate-program` (Wix's own typo — that is the URL
    that ranks, so it is kept verbatim), `/store-policy`, `/blank`.
  - 🔴 **Three ranking `/post/` URLs were never imported**, so `/post/:slug` →
    `/blog/:slug` would have 301'd them into a 404 — the exact failure this file
    warns about, and one that passes any checker reading only the first hop.
    `/post/mgm-15-vs-7-oh` is a typo variant of a real article and points at it;
    the other two go to `/blog`, because their originals cannot be read from
    here and a wrong 301 is worse than none.
  - **The largest single loss is Grape** — `/product-page/buy-7oh-canada-15mg-tablet-grape`,
    2402 impressions and 73 clicks, sent to `/shop` because no grape product
    exists any more. Named in `redirects.test.ts` so restocking it is a one-line
    change someone can find.
  - ⚠️ **SR17018 is a different compound.** `/product-page/50mg-sr17018-tablet-orange`
    goes to `/shop`, not `/product/orange-50` — matching on the word "orange"
    would put a visitor on the wrong chemical.
  - `redirects.test.ts` now reads the **import migrations** for the 39 post ids,
    so a redirect naming a post that was never imported fails the build. That
    replaced a blanket ban on naming individual posts, which forbade the wrong
    thing: the pattern rule carries identical exposure for all 35 imported
    posts, so what actually matters is whether the named slug exists.
- Wix slugs are keyword-stuffed and unguessable
  (`/product-page/buy-7oh-canada-50mg-tablet-orange` → `/product/orange-50`), so
  every one not listed falls to `/shop` and loses page-level relevance.
- The **83% and 93% powder pages still rank** but those products are retired.
  They go to `/shop`; they must never 404.
- `/post/:slug` → `/blog`, not `/blog/:slug`: Wix post slugs aren't ours, so
  one-to-one forwarding 301s into a 404 — which passes any checker that only
  reads the first hop.
- **`HOST_REDIRECTS` folds `7ohyea.com`, `www.7ohyea.com` and `www.7ohyea.ca`
  into the apex `.ca`.**
  `.com` is a *second indexed copy of the store* competing with the real one.
  Kept separate from `ALL_REDIRECTS` because cross-host destinations are absolute
  URLs, and the path-shape assertions in the test apply to the same-host map.
  Host rules run **first** in `next.config.ts`. A `.com` legacy URL therefore
  takes two hops (host, then path); the apex `.ca` URLs take one.
  🔴 **`www.7ohyea.ca` is the entry with the traffic behind it, and it was
  missing until 2026-09-03.** Every URL in Andrew's Search Console exports —
  **all 132 rows across both reports**, the homepage alone carrying 4,857 clicks
  — is on `www`, because that is the host the old Wix site served. So `www` is
  where every ranking this migration exists to protect actually lives, and the
  apex is the host with none of it.
  ⚠️ **Two ways that breaks at cutover, and only one of them is fixable in
  code.** If `www.7ohyea.ca` is not configured in Vercel at all, every ranking
  URL fails to resolve and no redirect can help — **the host has to exist in
  Vercel, check it before Friday.** If it is added as an ordinary production
  domain rather than a redirect, the whole store serves on two hosts at once,
  which is exactly the second-indexed-copy problem the `.com` rules close.
  Vercel normally handles it at the edge (add the domain, set it to redirect to
  the apex), in which case this rule never fires; it is in the map so the
  canonical host doesn't depend on a dashboard setting nobody verified.
  ⚠️ **Do not invert it to apex → `www`.** `SITE_URL`, `sitemap.ts` and every
  canonical tag commit to the apex, so inverting would point every canonical at
  a host that redirects away — and combined with this rule it is a redirect
  loop. `isCanonicalHost()` normalises `www` off both sides deliberately, so
  `robots.txt` still serves `Allow: /` on `www` while it resolves.
  🔑 **Consequence for Search Console: use a Domain property, not a URL-prefix
  one.** The exports came from the `www.7ohyea.ca` prefix property, and the
  sitemap lists apex URLs — which that property treats as outside itself. A
  Domain property (`7ohyea.ca`) covers both hosts, so post-cutover data isn't
  split across two properties at the moment it matters most.
- `redirects.test.ts` additionally asserts every `/product/<id>` destination is a
  **real product**. The pre-existing "route exists" check can't catch this —
  `/product/[id]` is dynamic, so it matches any id, and a mistyped one 301s a
  ranking URL straight into a 404.
- ⚠️ `7oh-30mg-single-tablet-assorted-fruit-flavors` ("Mixed Berry") → `ice-berry-30`
  is mapped **by inference from the name**; confirm against the live Wix product.
- Next emits **308**, not 301, for `permanent: true`. Google treats them
  identically for ranking transfer — not a bug to "fix".

## Mobile navigation + product buy bar (IMPORTANT)
~99% of traffic is mobile. Measured at 390×844 before this change: every nav
control lived in the 69px sticky header (the hardest place on the screen for a
thumb), the product page's Add-to-cart sat **1.58 screens down** with no way to
buy after scrolling past it, and no file in the repo used a safe-area inset.
- **`--bottom-nav-h` in `globals.css` is the single source of the bar's height**
  (`58px + env(safe-area-inset-bottom)`, and `0px` at ≥769px so the same
  expressions are safe on desktop). Anything stacking above the bar reads it.
  `.bottom-nav` carries a matching `min-height: 58px` — the tabs' own height came
  to 52px, so the variable over-reserved by 6px and left a hairline gap that read
  as a rendering fault. **Change one, change the other.**
- Tabs are **Shop · Cart · Account · Menu**, four on purpose: a fifth makes each
  target narrower than a fingertip. Search is deliberately not a tab — `/shop`
  opens with a search field, so it would be a second route to one input.
- **The mobile sheet's open flag lives in `src/lib/ui.ts` (zustand), not in
  Header.** It is opened from `BottomNav` and rendered by `Header`; local state
  would mean two sheets, two link lists, and both able to be open at once.
- `src/lib/nav.ts` holds `NAV_LINKS` / `MORE_LINKS` for both components. Two
  copies drift silently: a link added to the desktop header just never appears on
  mobile.
- `.bottom-nav` is `z-index: 101` — above the header (100) **and** above the sheet
  (99), so Close stays tappable. This is the same trap the admin drawer shipped
  with (panel stacked over its own toggle, Escape the only way out).
- ⚠️ **`StickyBuyBar` is portalled to `document.body`, and that is load-bearing.**
  The product page's outer element is an `AnimateIn` wrapper carrying `transform`,
  and a transformed ancestor becomes the containing block for `position: fixed` —
  rendered in place the bar pinned to the bottom of the *page* (2756px down), not
  the viewport. Silent, and mobile-only. **Fixed chrome must not live inside
  animated content.**
- The buy bar shows whenever the inline row is off screen in *either* direction,
  via `IntersectionObserver`. Only-after-scrolling-past would leave the first
  screen and a half with no buy affordance, which is the gap it exists to close.
  It mirrors the inline control — same `qty`, same `handleAdd` — so the two can't
  disagree. Retracted it sets `visibility: hidden` and `aria-hidden`, or it would
  keep catching taps and announce a second Add-to-cart.
- Mobile header is **56px, logo only**: the cart pill is `hide-mobile` and the
  hamburger is gone, both now being tabs.
- The chat FAB is lifted to `calc(var(--bottom-nav-h) + 76px)` on mobile. At its
  old `bottom: 20px` it sat on top of the tab bar, and before that it was
  covering product body text.
- Verified in a real mobile browser, 29 assertions (`scratchpad/verify-mobile.js`
  pattern): target sizes, bar/nav flushness, sheet z-order, badge updates from the
  bar, qty shared with the inline control, and desktop unchanged (no bar, cart
  pill kept, 68px header, no reserved padding).
- **Still outstanding from the mobile review** (not done here): the home page's
  first product is 3.45 screens down; 25–38 sub-44px tap targets per page remain
  (worst are footer links at 34×19); the chat FAB still floats over content; and
  the sheet repeats Shop and Cart, which are now tabs.
- ⚠️ **The `/shop` and home-page fixes above were built and then reverted at the
  owner's request** — built in `707dcc9`, reverted in the commit right after it.
  They worked (shop's first
  product row 640px → 370px, home's 2903px → 1051px, desktop untouched, all
  checks green), so the revert was a preference call, not a defect. **Don't
  rebuild them without asking first**, and if you do, `git show 707dcc9` is the
  whole implementation rather than a starting point.
  ✅ **The `/shop` half was asked for and done on 2026-09-06** — see "/shop above
  the fold" below. The home page's is still the reverted one; it stays reverted
  until asked for.

## /shop above the fold (IMPORTANT — measure, don't eyeball)
🔴 The client's brief, verbatim: *"here's the product right in your face… people
have no attention span, they want product and price right there and when am I
gonna get it, when will it ship"*. Measured at 390×844 before this, the first
product card sat at **556px** — past the bottom of a phone's visible viewport
(~600px once the browser's own chrome and the tab bar are taken off), so `/shop`
opened on a headline, a paragraph and three form fields and **no product at
all**. It is **385px** now at 360/390 and **381px** at 320 (measured
2026-11-17; see the control removal below).
⚠️ **This figure has been restated THREE times and the middle one went stale
without anyone noticing.** It read "421px, measured 2026-09-11" until
2026-11-17, and the page measured **557px** on the morning of the removal —
because the **sticky notice bar** landed two days after that measurement
(2026-09-13) and takes ~55px off the opening screen of every page, and nothing
re-ran the script. **A number in this file describes the day it was measured.**
Re-measure the *before* rather than subtracting from what is written here: a
stashed build and two runs cost ten minutes and are the only honest comparison.

### 🔴 The search box and the three dropdowns are GONE (2026-11-17)
Kyle, over a screenshot of `/shop`: *"I'm thinking we can as also just get rid
of this search function and these drop down menus, I've only got 16 products
and there probably won't be any more, I don't think anyone really needs this or
uses it"* · *"Keep a copy of that stuff as well just in case"*.
🔑 **Recovery is `git show 0aa04a8:src/app/shop/page.tsx`** — that is the "copy
of that stuff", named here because a deleted file in a repo is only findable if
somebody wrote down where it went. Same house pattern as `git show 707dcc9` for
the reverted mobile work, and as `WelcomePopup`, where only the render was cut.
**What it cost, measured either side on one machine** (`measure-shop.js`):

    320px  553 → 381   ·  360/390  557 → 385   (−172px)
    768px  436 → 304   (−132)      ·  1280  598 → 450  (−148)

- 🔴 **THREE things in that row are NOT what he asked about and had to
  survive**, which is the whole reason this was not a one-line deletion: the
  **product count**, the **Liked** chip, and `<ShippingCountdown variant="inline" />`
  — separately requested twice ("add the shipping time in the Shop", "make sure
  it is noticeable") and anchored on `.shop-filter-meta` by
  `shipCutoff.test.ts`. Deleting the row wholesale is the obvious way to do
  this job and takes all three with it, silently.
- 🔴 **`CATEGORIES` / `STRENGTHS` stay in `products.ts` and are NOT dead code.**
  `/admin` **derives** both of its menus from them (the hand-written copies that
  drifted are exactly what `productUnit.test.ts` pins), `product/[id]` reads
  them, and `gaEcommerce.ts` sends `item_category` from them. The taxonomy is
  load-bearing; it is just no longer a control on `/shop`.
- 🔴 **The grid is now in `sort_order` and nothing re-sorts it here.** That is
  the order set by the arrows and the drag handle in `/admin` → Products, which
  a "Featured" default nobody chose had been overriding. A second ordering in
  this file would be one no screen can see or change.
- ⚠️ **The hero lede lost its second sentence** ("filter by strength…"), which
  described controls that no longer exist. The first is kept and is still hidden
  on a phone by the ≤768 rule below.
- ⚠️ **The footer's "7OH Tablets" row pointed at `/shop?cat=tab7oh`, and that
  parameter never did anything** — `/shop` reads no query parameter at all
  (grep for `useSearchParams|searchParams|location.search`). It now points at
  `/shop`, which removes a second crawlable `/shop` URL from ~130 page footers.
  ⚠️ The two rows then share an href, so the list is **keyed on the label**;
  `key={href}` would be a duplicate React key.
- ⚠️ **`shopFilters.test.ts`'s Mitragynine test pinned the MECHANISM** — it
  grepped `/shop` for `strengthsPresent`, the derived list inside the page —
  and was rewritten in the same change that made it false, per the standing
  rule. The property (the taxonomy files `mit` as a category, not a strength)
  is unchanged and still checked. A new absence guard fails the build if a
  search box, a `<select>` or the filter classes come back, **and** asserts the
  count row, the countdown and the Liked toggle are still rendered.
  ⚠️ That last assertion **survived its first mutation**: `/setLikedOnly/` over
  the whole file is satisfied by the `useState` declaration, so the chip could
  stop rendering entirely and it still passed. It reads the rendered
  `onClick={() => setLikedOnly(v => !v)}` and the gate around it now. *Anchor on
  the handler, not the setter's name.*
- **The ORIGINAL pass deleted nothing** — every element stayed in the HTML on
  every device and the phone breakpoint just decided which were worth their
  share of the opening screen. The savings, in order of size: the whole hero
  lede, the eyebrow, the hero band's padding, the section's top padding, the
  filter fields' leading.
  ⚠️ **That is no longer true of the page as a whole**: the controls those
  rules were tuning were removed outright on 2026-11-17 at Kyle's request (see
  above), so the hero rules below are now doing the work on a much shorter
  page. The breakpoint rules themselves are unchanged and still apply.
- ⚠️ **The H1 stays and must stay.** It is the page's only H1 and it is the
  research-use framing the age gate and `/legality` rest on. It is *sized* down
  on a phone (20px), not hidden.
- 🔴 **The whole lede is hidden on a phone** (client, 2026-09-11: *"on mobile at
  the top of the shop page, let's delete 'every item links to....' and then move
  everything up"*), so the band there is now the headline alone. It **was** two
  sentences in two elements, and half of it was already gone: the second
  ("filter by strength…") explained two dropdowns three inches below it, and
  `.shop-hero-lede-2` had been hiding it since the above-the-fold work. This
  dropped the first with it — `.shop-hero-lede { display: none }` in the ≤768
  block, so **desktop is untouched and both sentences still render there.**
  ⚠️ "Every item links to its certificate of analysis" is a real claim, not
  filler — it survives on the phone in the place it is acted on, which is the
  COA request link on every product page. Don't read this as the claim being
  retired; see "WHERE THE TESTING ACTUALLY HAPPENS" for the ones that were.
- ~~**Filter fields are ~47px on a phone, and that floor is deliberate**~~ —
  there are no filter fields any more (2026-11-17). Kept because the rule
  behind it is general and still governs the Liked chip and anything added to
  this row: **the height came out of padding and leading, never out of the tap
  target**, which stays above the 44px guideline. Don't buy pixels there.
- 🔴 **The dispatch panel answers the other half of that brief, and it lives in
  the RESULTS ROW.** "Can you also add the shipping time in the Shop?" then
  "make sure the shipping time in shop is noticeable" (client, both 2026-09-09) —
  `<ShippingCountdown variant="inline" />` in `.shop-filter-meta`, beside the
  product count, in space the row already had — so on desktop it is a **pill
  inside an existing row** rather than a band of its own.
  - 🔴 **Aligned LEFT, immediately after the count** (client, 2026-09-11:
    *"align the timer to the left side on PC on shop page"*). It carried
    `margin-left: auto`, which put it at the far end of a 1200px row —
    diagonally opposite the count it qualifies, and outside the column the eye
    is already tracking down into the grid. **There is now no `margin-left:
    auto` at any width**, and `shipCutoff.test.ts` asserts its absence rather
    than its presence, which is only safe to state because the phone rule gives
    the strip its own full-width row anyway.
  - 🔴 **It is a tinted panel, not quiet text, and the first attempt was the
    wrong call.** It shipped as 13px `--ink-2` with a small dot — the same voice
    as the "25 products" count beside it, so it read as metadata about the list
    and the eye went straight past it. It now carries `--forest-tint` /
    `--forest-line`, 13.5px, a breathing dot and red digits: the same treatment
    as `.ship-compact` on the product page, which also means the surfaces
    quoting this cutoff **look** like one thing rather than merely agreeing.
  - **Cost of being noticed: 12px on the phone** (403 → 415) and **12px on
    desktop and tablet** (466 → 478, 342 → 354), where the bare line had been
    free — the results row went 20px to 32px. Bounded because `flex: 1 0 100%`
    lives only in the ≤560px block; in the base rule it would be a full-width
    band at every width.
  - **Why not the hero band:** anything added there is a new row of its own at
    every width, and the page's own history is that the hero was where the
    savings came from. The results row already existed and already had the space.
    It is also where it is read — "25 products · ships today, order in 3:24" sits
    at the point the eye reaches the grid.
  - ⚠️ **No wording fits beside the count at every width AND every dispatch
    state.** Measured at 320px: 193px goes spare and the widest state ("Ships
    Wednesday · order in 03:24:11") needs 259px. So on ≤560px it takes its own
    row — and **`.ship-inline-ph` must carry the same `flex: 1 0 100%`**, or the
    row renders one line and reflows to two the moment the clock mounts.
  - 🔑 **The placeholder SHARES the rule rather than restating a height.** It
    was written as its own `min-height` and that is exactly how it drifted: the
    real line box measures **31.55px** and the hand-copied 32px was 0.45px
    taller, which rounded to a visible 1px jump on mount. One selector
    (`.ship-inline, .ship-inline-ph`), one `min-height: 32px`, and the live box
    rounds up to meet it — nothing to re-measure when the padding changes. Same
    shape and same reason as `.ship-compact, .ship-compact-ph`.
  - 🔴 **It says "order AND PAY within", and both halves are load-bearing**
    (client, 2026-09-11: *'the timer on the shop/product page should say "order
    and pay within....."'*).
    - "order", never a bare "in": "Ships today in 3:24:11" reads as the parcel
      moving in three hours, which turns a deadline into a delivery promise.
    - **"and pay" because nothing is charged at checkout here.** Card goes out
      to a Square hosted link, e-Transfer and crypto are sent by hand, and the
      order sits `pending` until the money lands — so a countdown to *placing*
      the order promised a dispatch the store cannot make for someone who orders
      at 1:55pm and pays at 6pm. From their side the clock had lied.
    ⚠️ **It costs a second line on a phone, and that was measured, not
    guessed.** Rendered height of the /shop strip by state
    (`scratchpad/measure-states.js`, which swaps each sentence into the real
    element — the clock only ever shows one state at a time):
    `320px` all states 49px · `360px` today 32, everything else 49 ·
    `390px` only "Ships Wednesday" 49 · `412px+` all 32. The previous wording
    fit on one line down to 320. So `.ship-inline` / `.ship-compact` and **both
    placeholders** reserve two lines in the ≤560px block (49px and 51px) — a
    wrap that happens only on mount is the jump the placeholder exists to
    prevent, and which states wrap depends on the day name and on whether the
    clock has reached three digits of hours, neither of which CSS can know.
    Net first-product cost 6px, paid for several times over by the hero lede
    coming out in the same change.
  - 🔴 **The remaining time carries UNITS, never colons — `9h 43m 38s`**
    (client, 2026-09-09: *'can we add the word "Hours" they might mistaken it
    with time'*). `09:43:38` is exactly the shape of a clock time, so the
    countdown read as "order by 9:43" — a deadline a customer then misses by
    nine hours, or panics about nine hours early. `formatCountdown()` in
    `ShippingCountdown.tsx` is the one place that builds it, so both paper
    surfaces change together.
    ⚠️ **The literal ask — `09:43:38 hours` — was measured and does NOT fit**:
    261px for the shortest dispatch state against 249px of text space at 320px,
    and 304px for the widest ("Ships Wednesday"), so it wraps the strip to two
    lines at *every* phone width. `9h 43m 38s` is 238px, carries the same unit
    information, and fits every state from 360px up. **Re-measure before
    lengthening this line** rather than assuming a word will fit — that is
    exactly what "order and pay within" then cost, and knowing the number is
    what made it an accepted trade rather than a surprise.
    The hours slot drops its leading zero and disappears entirely under an hour
    (`43m 12s`) — a unit labelling a zero has thrown away what the unit was for.
    Minutes and seconds stay padded; `tnum` holds the width steady, so `9h 03m`
    costs no jitter while `9h 3m 8s` reads as a glitch. Pinned by
    `shipCutoff.test.ts` (5 tests, four mutations verified).
  - **One sentence, built once, for `compact` and `inline` both.** Three surfaces
    now quote this cutoff (home hero, product page, /shop) and the failure mode
    is not a crash — it is two of them drifting into different promises about the
    same parcel. Pinned by `shipCutoff.test.ts`, four mutations verified.
- ⚠️ **Re-measure with `scratchpad/measure-shop.js` after touching any of it.**
  The number that matters is `firstProductTop` against `viewportH`, not how tidy
  the band looks on its own. Two sandbox traps in that measurement: `/api/products`
  takes ~7s here, so wait for `.product-card-hover` rather than a fixed timeout
  (a `waitForTimeout` shorter than that measures an empty grid and reports the
  change as having broken the shop); and the failed fetch raises the "Live prices
  couldn't be loaded" notice, which adds **79px** that production does not have —
  subtract it, or every reading here is 79px pessimistic.
- 🔴 **`.shop-grid` needs `minmax(0, 1fr)`, and this is where that trap is
  hardest to see.** `1fr` is `minmax(auto, 1fr)`, so a track will not shrink
  below its content's min-content width — a product card's is about 172px. At
  360px the grid has 328px for two tracks plus a 12px gap, i.e. 158px each, so
  both tracks stayed at min-content and the second card painted 5px past the edge
  of the screen. `<html>` is `overflow-x: clip`, so the page reported **zero**
  horizontal overflow the whole time. It only bites at **≤360px** — 390px happens
  to leave enough room — so a sweep at 390 alone will not find it. Same trap as
  `.grid-cart-layout` and `.grid-2col-product`.

## SEO / server rendering (IMPORTANT)
- 🔴 **Both blog pages are SERVER components (2026-08-29). Do not convert them
  back.** `/blog` and `/blog/[slug]` each held their posts in `useState` and
  fetched them in an effect, so the HTML a crawler received was a skeleton on the
  article and a listing with no articles on the index — the age-gate failure
  again, on the 39 imported posts whose entire value is search traffic, and on
  the page that is the main internal route to all of them. Reads go through
  `src/lib/blogPost.ts`, wrapped in React `cache()` so `generateMetadata` and the
  render share one query. The index's interactive half (chips, sort, newsletter)
  is `src/components/BlogIndex.tsx` and takes the posts as a **prop** — it must
  not fetch them.
- 🔴 **Article metadata comes from the row.** `blog/[slug]/layout.tsx` used a
  hardcoded map of the six shipped posts; those were deleted and 39 imported, so
  it named nothing that existed and every article resolved to `{ title: 'Blog' }`
  with no description and no canonical. `/blog` had no `layout.tsx` at all and so
  no metadata of its own. Both now set title, description and canonical.
- **No `datePublished` on an imported article, deliberately.** `created_at` is
  the import timestamp, so it would date all 39 to the same afternoon; Google
  takes a stated date at face value and treats a missing one as unknown.
  `date_label` holds the real month as display text only.
- Enforced by `blogSeo.test.ts` — server component, metadata from the row,
  canonical present, no invented date. Grep assertions on purpose: the pages read
  Supabase and the sandbox has no credentials, so a rendered-page test would need
  a fake database to prove something whose whole point is the real one. **The
  rendered output has never been verified from here** — the owner checking View
  Source on one article is what closes that.
- **The storefront used to render nothing on the server.** `ClientWrapper` held
  `ageVerified` in state initialised to `null` and returned a splash screen while
  it was null — always the case during SSR — so `children` never rendered. A
  product page was 17 KB of HTML containing only the `<title>`.
- Fixed by **overlaying** the age gate instead of replacing content:
  `ageVerified` starts `false`, children always render, `<AgeGate>` is a
  `position: fixed` overlay on top. Product page HTML went 17 KB → 53 KB, `/` →
  79 KB, and the JSON-LD is finally a real element in the markup.
- **The gate is therefore in the HTML for everyone**, including people who already
  passed. An inline script in `layout.tsx` sets `data-age-ok="1"` on `<html>`
  before first paint and `globals.css` hides `.age-gate` on that attribute, so a
  returning visitor never sees it flash. Verified: `display: none` already at
  DOMContentLoaded. `ClientWrapper` sets the same attribute when the gate is
  passed, so CSS and React agree.
- Scroll lock lives in `AgeGate`'s own effect, **not** global CSS — a stylesheet
  rule keyed on the attribute would also lock `/admin`, which has no gate.

### 🔴 EVERY page had TWO `<h1>`s — the age gate's (2026-10-10)
Found by an SEO audit of **one** product page reporting *"Multiple H1 tags found
on this page"*, which is how a defect in shared chrome always presents: as a
fault on whichever page somebody happened to audit.
🔑 **The gate is in the HTML for everyone** — a returning visitor is hidden by
CSS (`html[data-age-ok]`), not left out of the markup, which is the whole point
of the server-rendering fix two bullets up. So its heading is a heading on all
~130 prerendered pages, beside each page's own. Confirmed off a real `next
start` HTML: `<h1 …>30 mg 7OH Tablet - Ice Berry` and
`<h1 …>This site is for adults 19+ only.` in one document.
- 🔴 **It is an `<h2>` inside a labelled dialog now, and the label is the half
  that makes that an IMPROVEMENT rather than a trade.** The overlay was an
  unlabelled `<div>` whose only accessible structure was that `<h1>`; demoting
  the heading without `role="dialog"` + `aria-modal` + `aria-labelledby` would
  have been a real loss. A heading inside a named dialog reads better than a
  bare `<h1>` did.
- ⚠️ **Visually identical BY CONSTRUCTION, not by luck.** `globals.css` styles
  `h1, h2, h3, h4` with one shared rule, and every size on this element is
  inline anyway. `.article-body h2` is scoped and never reaches it.
- 🔑 **The guard is the RULE, not this one component**: `pageHeadings.test.ts`
  **derives** the chrome from `ClientWrapper`'s own `./X` imports and fails if
  any of them declares an `<h1>`. A hand-written list is the `okService()`
  failure — a fixture standing next to the code it checks — and would stop
  covering the thing it names the moment a component is added. It self-checks
  that the derived list is non-empty, because a list that silently came back
  empty passes against anything.
  **Five mutations verified**, including the `<h1>` pasted back, the label
  deleted, an `<h1>` added to `Footer`, and the import parse broken.
- `title` — the root layout sets `template: '%s — 7OHYEA'`, so a page must return
  the **bare** title. Returning `'X — 7OHYEA'` renders `X — 7OHYEA — 7OHYEA`,
  which is what all 17 product pages did.
- 🔴 **"Buy 7OH Canada" is carried by exactly TWO titles — the home page and
  `/shop` — and must not spread** (client's ask via Andrew, done 2026-09-22).
  It is the **head term the old Wix site ranked #1 for**, and the Wix product
  slugs said so literally (`/product-page/buy-7oh-canada-15mg-tablet-grape`;
  see `redirects.ts`). Putting it on a third page splits the signal between
  pages that then compete with each other — the same failure as serving the
  store on `www` and the apex at once, which `HOST_REDIRECTS` exists to close.
  - The root `title.default` **is the home page's headline in Google**, and it
    read a bare `7OHYEA` until this change. One string serves the browser tab
    and the search snippet with no way to differ them, so a brand-only title
    spends the most valuable line on the site on a word nobody is searching
    yet. `default` is **not** templated, so whatever it carries is the whole
    string.
  - 🔴 **The home title is now `Buy 7oh Canada | Buy MGM 15 Canada` — set
    VERBATIM by the owner 2026-09-22, two head terms and no brand.**
    "Buy MGM 15 Canada" is the second term and is a true claim: `cherry-30` is
    a live MGM-15 product with its own `/shop` category. 34 characters, well
    inside where Google truncates. **Don't "restore" `| 7OHYEA` to match the
    other pages** — that is the state it was deliberately changed away from,
    and the template still appends the brand everywhere else (verified off the
    build: `/shop` and `/about` are unchanged).
    ⚠️ The casing is the owner's as well (`7oh`, `MGM 15`, where the site
    writes `7OH` and `MGM-15` everywhere else). Google matches case- and
    hyphen-insensitively, so that is how the result **looks**, not what it
    ranks for — a tidy-up would change appearance only, and it is not ours to
    make.
  - **Product titles were deliberately left as the bare product name.** They
    already rank on their own names, they are the distinguishing string, and
    the longest is 59 characters — appending the head term would push it past
    where Google truncates on exactly the pages it would be for.
- 🔴 **Two banned testing claims were found in metadata during that pass**, both
  of which had survived the 2026-09-06 sweep because of *how the guard matches*
  rather than because anyone judged them safe:
  - the root `description` read *"Lab-tested … tablets. Independently verified
    purity."* — `testingCopy.test.ts` requires `lab-tested` within **30**
    characters of `tablets` and these sat 60 apart, so the pattern read past it;
  - `product/[id]/layout.tsx`'s fallback description was
    `` `${p.name}. Lab-tested and shipped from British Columbia.` `` — the two
    words the guard looks for with a product name between them. It fires for
    the **eleven products with an empty `blurb`**, so it was the description
    Google held for them.
  🔑 **A guard with a character budget is a tripwire, not a proof.** Both of
  these were inside `metadata` objects rather than page copy, which is the same
  reason the city pages' JSON-LD and eyebrow survived that sweep. **Read the
  metadata too when a claim is retired.**
- `/shop` and `/product/[id]` are client components and cannot export metadata;
  it lives in a `layout.tsx` beside each.
- 🔴 **EVERY PAGE IN THE SITEMAP STATES ITS OWN CANONICAL — three did not**
  (2026-10-12). An external crawl reported `/` and `/about`; the sweep written
  to close them found **`/privacy`** as well, which nothing had ever looked at.
  Fourteen routes already set `alternates.canonical` and these three simply
  never did.
  🔑 **The guard DERIVES its route list from `sitemap.ts`** rather than writing
  one out — the `okService()` failure twice recorded here is a fixture standing
  beside the code it checks, and the page most likely to be forgotten is exactly
  the one most likely to be missing a canonical. Adding a route to the sitemap
  enrols it in the check on the same line. It self-checks that the parse found a
  real list, because one that silently came back empty would pass against
  anything.
  ⚠️ **Scoped to the sitemap deliberately.** `/cart`, `/account` and `/admin`
  are noindex and robots-disallowed; a sweep over every `page.tsx` would fail on
  those and get loosened until it caught nothing.
  ⚠️ **The root canonical is RELATIVE** (`'/'`), resolved by `metadataBase`.
  `7ohyea.ca` is already written out in four files and an absolute string here
  is a fifth place to edit if the domain moves — correct-looking either way,
  which is what makes it dangerous. Pinned both ways.
  🔑 **It matters most on `/`.** `HOST_REDIRECTS` folds `.com` and both `www`
  hosts into the apex, but a redirect is a request the crawler has already made,
  and the home page is additionally reachable with a trailing slash and with
  whatever `?utm_*` an ad or an email appends. Without a canonical Google picks,
  on the storefront's most valuable URL.
  Pinned by `canonicalCoverage.test.ts` (16 tests, **four mutations verified**).
- **Image URLs must go through `absoluteImageUrl()`** (`src/lib/seo.ts`).
  `products.img` is either a local path or an absolute Supabase Storage URL, and
  the old `` `https://7ohyea.ca${p.img}` `` produced
  `https://7ohyea.ca https://xyz.supabase.co/...` for uploads.
- **`aggregateRating` must come only from `getReviewAggregate()`** — the `reviews`
  table, approved rows. It must NEVER fall back to `products.rating` /
  `products.reviews`: those are seeded marketing values (e.g. 4.8 from 47 reviews)
  and publishing them as review markup is review-snippet spam, which costs a whole
  site's rich results. The product page's on-page rating now also shows only real
  reviews, or "Be the first to review".

## Product cards (`src/components/ProductCard.tsx`)
- 🔴 **The card is BROWSE-ONLY — one "View details" button, no add to cart**
  (owner's instruction, 2026-09-06). Image, title and button all go to the same
  place. Used by `/shop`, `/`, `/cities/[city]`, and the related /
  recently-viewed rails, so a change here hits five surfaces.
  **Why, and why it should stay that way:** every product is sold by a pack size
  chosen on its own page, so a card could only ever add a quantity the customer
  never picked, at a price that isn't the one beside the button. It reads worse
  on a powder — those sell by weight from a 0.5 g minimum, so an add from the
  grid committed someone to half a gram from a button showing a per-0.1 g price.
  `smallestPackFor()` made that arithmetic correct without making it
  comprehensible, which is the tell that the button was in the wrong place.
  **Don't reinstate an add button here without a pack picker beside it.**
  History, if it's wanted back: `Add to cart` (one unit) plus `Buy it now`
  (`?checkout=1`) lived here until `ProductCard.tsx` at that date.
- **Out of stock LINKS, it does not disable.** The button used to be disabled
  with no way through to the page at all, so a temporarily out-of-stock product
  couldn't be read about or shared — and a retired product's page is where a
  ranking URL in `redirects.ts` lands. The label still reads "Out of stock", so
  nothing is oversold.
- ⚠️ **Consequence for Reports:** the grid no longer fires `funnel.addToCart`,
  because it no longer adds anything. Add-to-cart events now come only from the
  product page. A drop in that number on 2026-09-06 is this change, not a
  conversion problem.
- **The card is deliberately NOT one big `<a>` any more.** It used to be, with the
  button a `<span>` carrying `pointer-events: none` — a real `<button>` inside an
  anchor is invalid HTML and breaks keyboard and screen-reader navigation. The
  image and the title are now separate links and the button is their sibling.
  Don't "simplify" it by wrapping the card in a link again.
- The button's `aria-label` names the product — "View details" repeated down a grid
  of 25 near-identical tablets says nothing about which one. The image link is
  `aria-hidden` + `tabIndex={-1}` because the title link beside it goes to the same
  place, and two adjacent links per product makes a screen reader announce
  everything twice.
- The card now holds **no component state at all**, so the statically prerendered
  pages have nothing that can hydrate mismatched. **This project has no browser or
  DOM test setup** (vitest is `environment: 'node'`, `*.test.ts` only) — the check
  available is that `/` and the city pages prerender, and grepping
  `.next/server/app/index.html` for the rendered button. After the browse-only
  change that file carries 8 × "View details" and no "Add to cart".

## Photography: `/banner-*.jpg` vs `/photos/*`  (IMPORTANT)
- The four `public/banner*.jpg` files are **2400×1200 hero plates**: a black
  gradient panel fills the left 40–70% as a bed for the headline, and the subject
  is pushed hard right. They are correct for the hero and **wrong for anything
  narrower**, which is not obvious until you see it — a centre crop keeps the
  text bed, so blog cards, the newsletter panel and the `/about` portrait all
  rendered as near-black rectangles with a shoulder at one edge.
- `object-position` cannot fix it. A 3:2 window on a 2:1 source keeps 75% of the
  width, so even pinned hard right the crop still reaches into the gradient.
- **`public/photos/*.webp` are subject-tight 3:2 crops of those same
  photographs.** Use them anywhere that isn't the hero; a plain centre crop then
  works at any aspect. Generated from the banners with `sharp().extract()` —
  the rectangles are recorded in the commit that added them.
- The hero itself (`HERO_SLIDES` / `HERO_SLIDES_MOBILE` in `src/app/page.tsx`,
  `SITE.bannerImage`) keeps the raw banners. Don't "unify" those onto `/photos`:
  the black panel is what the headline is legible against.

## Newsletter panel: the photo is BEHIND the copy on a phone
`src/components/NewsletterSignup.tsx` + `.nl-copy` / `.nl-photo` / `.nl-scrim` in
`globals.css`. Shared by the home page and `/shop`, so it is one change in two
places. Andrew, 2026-09-07: *"any way we can wrap this image better maybe behind
text or something"* — stacked as two grid rows it read as two blocks with a join
across the middle of the card, a red box and then a strip of photograph. Both
children now sit in the **same grid cell** on ≤768px, so the picture runs up
underneath the copy and the fade happens over the text's own bottom margin;
there is no edge left to see. Card 554px, down from ~630.
- 🔴 **The photo is anchored to the bottom at a fixed height (320px), not
  stretched to fill the panel.** Stretched, the crop is a portrait slice of a
  wide scene — all dark trees and black pouch — and behind the copy it reads as
  a brown smudge rather than a picture. Two earlier attempts did exactly that;
  the screenshots are what settled it, not reasoning.
- 🔑 **The reveal is `photo height − padding-bottom`, and it does NOT depend on
  how long the copy is.** The photo hangs off the bottom of a card whose height
  the copy sets, so the gap between the last line and the top of the photo is
  the same at 320px as at 390px. Change either number and the scrim stops move
  with it; editing the wording changes nothing. Pinned in `css.test.ts`.
- ⚠️ **The text stays on flat red — the scrim is opaque wherever a line falls.**
  White on `--forest` is already only 4.23:1 (see `src/config/brand.ts`), and a
  red wash thin enough to show the photograph measures **~2.7:1** over the bright
  half of it. Measured from the rendered pixels, not eyeballed:
  `scratchpad/verify-newsletter.js` hides the text, screenshots the panel and
  prints the worst white-on-background contrast under each line (4.1–4.3:1 now,
  i.e. unchanged from the flat panel).
- ⚠️ **A screenshot taken too early shows a near-black band and reads exactly
  like a broken image** — that is `.nl-photo`'s own `background: var(--forest-deep)`
  showing while the lazy photo decodes. Wait on `img.complete && naturalWidth`.
- ✅ **The photo was REPLACED 2026-09-09 and the wash is gone** — the client
  supplied a clean version of the same BC lake/pouch scene (1644×920; the asset
  is its centre 3:2 window, `extract 132,0 1380×920`, deliberately the same
  dimensions as the file it replaced so every tuned number below still describes
  the same geometry).
  🔑 **Two values existed ONLY because of that wash, and both moved with it.**
  The old comment ended "check both if it is ever replaced with a photo that
  lacks the wash", and that is exactly what happened:
  - **The desktop seam went 14% → 6%.** The wide stop was hiding a *colour
    mismatch*: the baked wash was ~`#ec4e45` against the panel's `#df413f`,
    close enough to read as a mistake rather than a gradient. With no wash the
    photo's left edge is green foliage, so there is no mismatch to hide and 14%
    of red over foliage is a smear, not a blend. Compared at 14 / 6 / 0 on
    screen before choosing; 6% still ties the halves into one card, which is
    what the seam is for.
  - **Mobile `object-position` went 80% → centre.** 80% was never composition —
    it pushed the wash out of frame. Now it only crops the pouch off-centre in
    favour of more sun flare. `cover` shows 75% of the width at this aspect, so
    at centre the pouch and its rock land dead centre. Kept as an explicit rule
    even though it restates the default: the value was deliberate before and is
    deliberate now, and a silent default would leave the next reader unsure
    whether anyone had looked.
  ✅ **Contrast re-measured, unchanged: 4.07–4.19:1** under every line — the
  scrim is opaque where the copy falls, so what is underneath cannot affect it.
  That is the design working, not luck.
  ⚠️ **`scratchpad/verify-newsletter.js` had its port hardcoded to 3123** and
  died with `ERR_CONNECTION_REFUSED` on any other one, which reads as the script
  being broken rather than the port being wrong. It takes `PORT` now, like the
  rest of `scratchpad/`. Same trap `measure-shop.js` had.
- Padding lives in `.nl-copy`, **not inline on the component** — an inline style
  outranks a media query, which is why it could not be brought down for a phone
  while it was written in the JSX. Same trap as `.buy-row`.
- Desktop is untouched: two columns, the 14% seam gradient, 334px tall.

## Brand logo (IMPORTANT — two colourways, no filters)
The logo is a horizontal **lockup**: red disc + wordmark, roughly 4.3:1.

✅ **The vector sources are in the repo: `brand/Light.svg` and `brand/Dark.svg`**
(owner supplied them 2026-09-12), and **every raster is now generated from them
by `scripts/render-logo.mjs`.** Change the artwork by replacing the SVG and
re-running the script — never by editing a PNG.

    node scripts/render-logo.mjs            # rewrite the six rasters
    node scripts/render-logo.mjs --check    # verify, write nothing, exit 1 on drift

- 🔴 **What hand-cutting cost, so nobody goes back to it.** The old assets were
  rendered from a PDF brand sheet at 900 dpi and cut to transparency by hand,
  which produced a disc one step off the brand red (see Brand red above) and
  **two lockups three pixels apart in width** — 1093 and 1096, for artwork that
  is the same shape in both colourways. The generated pair is identical by
  construction. Every file also got smaller: the email mark 4.3 → 2.1 KB, the
  512px mark 29.4 → 24.1 KB, the lockups 41.5/49.7 → 27.8/28.4 KB.
- 🔑 **The mark is extracted by narrowing the viewBox, not by cropping.** The
  disc is `cx=50.15 cy=50.15 r=50.15`, so it occupies exactly the first
  100.3 × 100.3 of the 429.28 × 100.3 artboard and every wordmark path starts
  beyond x=115. `viewBox="0 0 100.3 100.3"` isolates it with no rectangle to
  measure or re-derive. The script **raises if that artboard ever changes**,
  because the square stops being valid the moment it does.
- **Two guards, both mutation-verified.** `assertBrandRed()` samples the
  *rendered* disc rather than trusting the SVG's text, so it catches a drifted
  source and a renderer that shifts colour — it reproduces the historical
  `#de403f` failure exactly when pointed at a drifted file. The viewBox check
  covers the other half.
- ⚠️ **`src/app/favicon.ico` is deliberately NOT regenerated.** It is a real
  multi-size ICO (6 entries from 16×16) and sharp cannot write that format, so
  it would mean a second encoder for an asset whose only flaw is invisible at
  16px — and browsers cache favicons hard enough that a malformed one is worse
  than a slightly-off one. The geometry is unchanged, so it still matches.
- ⚠️ **The SVGs live in `brand/`, not `public/`, on purpose.** `public/` is
  served, and this codebase refuses SVG on every upload path because it is XML
  that can carry script. These are ours rather than an upload, so the rule does
  not strictly apply — but they are a build input, and nothing should point an
  `<img>` at them.
- ⚠️ **The dark colourway differs from the light one by exactly six
  `class="cls-1"` attributes** on the wordmark paths; the disc and cross are
  byte-identical. Rendering Dark from Light by forcing `fill="#fff"` on the root
  produces a **byte-identical** file (verified). Use the real `Dark.svg`
  regardless — the equivalence is a fact about today's artwork, not a property.

- `public/logo-lockup-light.png` — **black** wordmark, for light backgrounds
  (header, age gate, admin login). `public/logo-lockup-dark.png` — **white**
  wordmark, for dark ones (footer, homepage hero).
- **Never apply a CSS filter to it.** The old logo was a single-colour silhouette
  and every render site forced it with `brightness(0)` or `invert(1)`; those are
  all removed. Applied to this logo they flatten a red-and-white mark to a solid
  black or white blob. Pick the right colourway instead — that is what two files
  are for.
- **The lockup contains the wordmark, so nothing should type "7OHYEA" beside it.**
  Header, hero and admin each used to render the symbol then the word in Hanken
  Grotesk; that text is gone. Re-adding it says the name twice, in a typeface that
  isn't the brand's.
- `public/logo-mark.png` — the disc alone, 512×512 square. Used for the favicon
  (`src/app/icon.png` + `favicon.ico`), because a 4.3:1 lockup is illegible at
  32px. `public/logo.png` is kept as a copy of the mark rather than deleted: it is
  the conventional path anything external would already point at, and serving the
  *old* logo there after a rebrand is worse than either alternative.
- The white cross sits **inside** the disc, so transparency could not be done by
  colour-keying white — that would have punched the cross out. The disc is made
  opaque from a computed circle and the surrounding background keyed separately.
- `public/og-image.png` (1200×630) was rebuilt: it still carried the pre-rebrand
  **green and orange** palette. Now near-black with the hero's red radial, the
  dark lockup, and type set in the real fonts (Hanken Grotesk + Space Mono).

## Catalogue: 25 products, and the powders are sold BY WEIGHT

✅ **The full Wix catalogue was imported 2026-09-05** — twelve products were
missing and all twelve are now live. `2026_09_product_unit.sql`,
`2026_09_products_from_wix_tablets.sql` and
`2026_09_products_from_wix_powders.sql` were **run by the owner and confirmed
working**. Four tablets (Grape, Strawberry Lemonade full-spectrum, Mixed Berry,
SR17018 Orange) and eight powders.

🔴 **Powder quantities are in TENTHS OF A GRAM.** `pack_prices` is keyed `5` for
0.5 g, `10` for 1 g, `500` for 50 g, and `products.unit` —
`{"label":"g","per":10}` — tells the storefront to divide when labelling. NULL
means sold by the item, which is every tablet, so nothing about them changed.

**Why scaled rather than storing 0.5 directly:** `pack` is not only a display
value. It feeds `unitsFor()` and the stock reservation RPC, and
`cleanPackPrices()` requires a whole quantity for exactly that reason — a
fractional pack corrupts inventory arithmetic. Scaling keeps every quantity an
integer while still selling a half gram. The largest size, 50 g, is `500`,
inside the 1000 cap both the order schema and `cleanPackPrices` enforce.

- ⚠️ **`smallestPackFor(p)`, never a hardcoded 1.** A powder's ladder starts at 5
  (0.5 g) or 1 (0.1 g). The product page's picker and `ProductCard`'s add-button
  both used a literal 1, which on a powder preselects a quantity with no tier
  button — `packPrice()` falls through to `qty × price` and quotes a figure
  nothing on screen matches. Correct for tablets too, whose smallest tier *is* 1.
- ⚠️ **Tablets carry no ladder in `products.ts`; powders MUST.** The tablet
  ladders live only in the database (`2026_08_pack_prices.sql`) because the file
  is an outage stand-in, and its fallback `qty × price` can only *over*charge.
  A powder without its ladder falls back to `PACK_TIERS` and offers
  "0.1 g, 0.3 g, 0.5 g" at tablet prices. A tablet degrades to a dearer price; a
  powder degrades to nonsense. Both behaviours are pinned by
  `productUnits.test.ts`.
- 🔴 **`dbToProduct` must read every column the storefront needs.** `unit` was
  written by the migration and silently dropped on the way back out, because
  `productsServer.ts` never read it — and **every test passed**, since they
  exercise the static fallback which carries `unit` inline. The powders would
  have read "5-pack" instead of "0.5 g" in production and nowhere else. Guarded
  now by a test that greps that mapping for each column.
  ✅ **Confirmed live 2026-09-05**: with the migrations applied, the owner loaded
  `/product/powder-7oh-81` and it renders **0.5 g**, from a database row rather
  than the fallback. Worth recording because that is the one check the sandbox
  cannot make — with no Supabase credentials here, every local run reads the
  static catalogue, which is precisely why the bug was invisible to CI.
- 🔴 **The DB column is `use_note`, not `use`.** The insert was written from the
  TypeScript interface and failed on Run. `productUnits.test.ts` now asserts the
  migration names the columns the mapping reads — the SQL and the mapping are in
  different languages in different files and nothing else connects them.
- ⚠️ **SR17018 is its own `cat`,** not `tab7oh` or `mit`. It is a different
  compound, the same care `redirects.ts` takes in refusing to send the
  `50mg-sr17018-tablet-orange` slug to `/product/orange-50` on the strength of
  the word "orange". The two ids differ only by a prefix.
- ⚠️ **`powder-7oh-83` is stocked 0 on purpose** — its own Wix description reads
  "*Out of stock*, restock date unknown".
- ⚠️ **11 of the 12 have NO photograph** (`img` NULL → placeholder tile). An
  earlier draft pointed them at *other products'* pictures — the SR17018 tablet
  at the 7OH Orange tablet's — which is the same compound confusion. A missing
  photo says "no photo"; a borrowed one asserts something false. Two tests now
  fail on an `img` path with no file, and on two products sharing one image.

## 🔴 A powder could not be ADDED from /admin — `products.unit` had no input (2026-10-28)
Kyle, via Kristine: *"I'm trying to add some MGM powder to the site but I can't
make it powder instead of tablets"*. He was right, and it was three faults at
once — the panel did not merely lack the control, it offered two that **looked**
like it.
🔑 **`products.unit` is the only thing that makes a product sell by weight.**
The storefront has read it since 2026-09, eight powders carry it, the admin
PATCH passes it straight through to Postgres — and the only way to set one was
SQL. The `sort_order` and `featured` shape exactly: a column the shop already
honoured with no control in the panel.
- 🔴 **The Category menu offered "7OH powder" and the Strength menu offered
  "Powder", so a product read as a powder in both filters while still selling
  packs of tablets at a per-tablet price.** Those two are filter facets; `unit`
  is what changes what is sold. Picking them is the obvious move and it cannot
  work.
  🔴 **Worse, that Strength option was a LIE.** Both menus were hand-written
  lists standing beside `CATEGORIES` / `STRENGTHS`, and both had drifted:
  `pure` was labelled **"Powder"** when `pure` is the 100 mg Mitragynine
  **tablet** — renamed by dose in 2026-09 precisely because the same word in two
  filter rows produced an empty grid — while the real `powder` strength and
  `s80` were absent. So the option that said Powder set a tablet strength.
  🔴 **`mgm` and `sr17018` were in NEITHER menu**, so the two compounds this
  shop is careful not to file under 7OH could not be chosen at all, and a
  product added for either was left a 7OH tablet — the confusion
  `2026_09_product_categories.sql` exists to undo. Both menus are **derived**
  now; adding a category enrols it on the same line. ⚠️ `all` is filtered out:
  stored on a product it matches the All chip and no other, so the product is
  unreachable from every real filter.
  ⚠️ **There were TWO hand-written copies and the staler was the product-list
  FILTER BAR** — it called `mit` "Mit blend" and omitted `mgm`/`sr17018`, on the
  screen somebody goes to when they cannot find a product. Fixing one and
  leaving the other is how a symptom migrates; a test pins both as derived.
- 🔴 **GRAMS ON SCREEN, TENTHS IN THE DATABASE — `src/lib/productUnit.ts`.**
  `pack_prices` is keyed `5` for 0.5 g because `pack` feeds `unitsFor()` and the
  stock RPC, where a fraction corrupts the arithmetic. The owner must never know
  that: typing `0.5` stores `5`. Without the conversion they type 0.5, the row
  is refused as "not a whole number", and typing `5` instead sells half a gram
  at the price meant for five.
- 🔴 **A weight between steps is REFUSED, never rounded.** `Math.round` on
  0.55 g lands on 0.5 or 0.6 — one sells less than was priced, the other more,
  and neither says so. It now says *"Sizes go in steps of 0.1 g"*, in the
  product's own unit: "must be a whole number" is wrong advice on a powder.
  ⚠️ A refused size is **reported**. The box commits on blur, so a rejected
  value otherwise sits there looking saved — the "it won't let me save" shape
  the Product ID field produced.
- ⚠️ **The float guard CANNOT FIRE at `per: 10` — measured, not assumed.**
  Multiplying a decimal by ten is exact here, so `0.3 * 10` is exactly `3`; the
  comment this file would naturally carry ("binary floating point refuses 0.3")
  is simply **false** at this scale. It bites at `per: 100`, where
  `0.07 * 100` is `7.000000000000001`, so the guard stays and is pinned on a
  **synthetic** hundredths unit — the `billedTierLb()` precedent. *A guard
  justified by a fiction is one the next reader deletes for the wrong reason.*
- ⚠️ **The per-unit column divides by the AMOUNT, not the stored quantity.** On
  a powder `q` is tenths, so `price / q` is the price per tenth under a heading
  reading "Per g" — a tenth of the real figure, in the one column a ladder is
  sanity-checked against.
- ⚠️ **Switching an existing product REINTERPRETS its ladder, deliberately.**
  1 / 10 / 100 becomes 0.1 g / 1 g / 10 g at the prices it already held.
  Converting would guess intent and rewrite a live price list — the one-way door
  `sale_percent` exists to avoid. The grid relabels itself instead, and the
  panel says to check the sizes.
- 🔴 **THE BROWSER FOUND A BUG EVERY STATIC ASSERTION PASSED.** The size box is
  uncontrolled (`defaultValue`, committed on blur) so "0." on the way to "0.5"
  is not reformatted mid-keystroke — and `defaultValue` applies **once, at
  mount**. So flipping Sold by relabelled the headings and left the **old
  numbers in the boxes**: a ladder of 1 and 10 still read "1" and "10" after
  becoming 0.1 g and 1 g, which is the one reading that makes the
  reinterpretation invisible at the moment it is made. `key={`size-${per}`}`
  remounts it. **Run the browser check when a displayed VALUE's meaning
  changes, not just when the markup does** — the `CopyField` truncation lesson
  in a new place.
- ⚠️ **Suggested sizes differ by unit.** The tablet ladder starts at 1 and
  offers 3, which on a powder is 0.1 g and 0.3 g — below anything this shop
  sells and not a size any of the eight powders carries.
- ⚠️ **`unit` is sent as `null`, never `undefined`** — `JSON.stringify` drops
  undefined keys, so switching a powder back to tablets would send no `unit` and
  the row would keep the old one. The clearable-field rule, for the fifth time.
- **Import-free and clock-free**, same rule as `shippingRates.ts` / `fx.ts` /
  `packStock.ts` / `etransferPayment.ts`.
- 🔴 **FOUR MORE FIELDS ARE COUNTED IN THE BASE UNIT, and none of them said
  so** (found 2026-10-28 on "I'll need to be able to add powders with
  weights", after the Sold by control had shipped — the control alone does not
  finish the job). `price`, `cost` and `compare_at` are **per 0.1 g**, and
  `stock` is **counted in 0.1 g units**, because `unitsFor()` reserves
  `qty × pack` and `pack` is tenths.
  🔑 **`powder-7oh-93` is the proof: `price: 13` with a 0.5 g tier at $65** —
  thirteen dollars per *tenth* of a gram, $130/g either way. An owner adding a
  powder at $130/g types `130`, and that figure is **the shop tile, the JSON-LD
  offer price Google holds**, and what `packPrice()` charges for any size the
  ladder does not cover. Stock typed in grams holds a **tenth** of what was
  meant — which refuses real orders rather than overselling, the safer
  direction and still wrong.
  **Each label now names the unit** (`Price (CAD) — per 0.1 g`,
  `Stock qty — in 0.1 g units`) and price, cost and stock **restate the figure
  under the box** (`= $130.00 per g`, `= 100 g in stock`).
  ⚠️ **The three MONEY labels were moved off the base unit on 2026-11-09** —
  they now name the smallest size SOLD. `stock` is the only one still labelled
  this way, and must stay that way. See the subsection two below.
  ⚠️ **Nothing is converted.** Letting the owner type per-gram and dividing by
  ten puts fractional cents into `price`, which is a display and fallback
  value; naming the scale is correct and matches what is stored. Same call as
  refusing a between-steps weight rather than rounding it.
  ⚠️ **`baseUnitLabel()` returns null for a tablet**, so all four fields are
  byte-identical on every tablet in the catalogue — verified in a browser, not
  assumed.
  🔴 **An EMPTY stock box means UNLIMITED, and `Number(null)` is `0`.** The
  first version glossed it as **"0 g in stock"** — the opposite of the truth,
  on every untracked powder, reading as sold out. Caught by its own test on the
  first run. Same trap `csvMoney` records for an unset tax: guard
  null/undefined/`''` *before* `Number()`, on any field where zero means
  something.

#### 🔴 …and the money labels say the size SOLD, not the base unit (2026-11-09)
Owner, of the MGM powder editor: *"Check admin, its still 0.1, it should be
0.5"* · *"Just change the label in the admin, but dont change the prices or
anything"*. `priceUnitLabel()` in `productUnit.ts`.
🔑 **THE STORED DATA WAS ALREADY RIGHT AND THE LABEL DISAGREED WITH IT —
measured, not assumed.** Read off the live catalogue
(`mcp__Vercel__web_fetch_vercel_url` on `https://7ohyea.ca/api/products`, the
one route to live data from the sandbox), **all four active powders hold
`price` equal to their own 0.5 g ladder rung**: MGM-15 58/58, `powder-7oh-81`
45/45, `powder-sr17018-99` 45/45, `powder-mit-fullspectrum-43` 5.40/5.40. So
the field is filled in per smallest-size everywhere, the shop tile and the
JSON-LD offer are right *because of it*, and `— per 0.1 g` was the one thing
out of step. The bullet above reasoned from `powder-7oh-93` at `price: 13`
against a $65 rung — that product is **retired**, and no live powder matches
it.
- 🔴 **`stock` KEEPS the base unit, and that is the half that cannot move.**
  It is the only one of the four genuinely counted in tenths, because
  `unitsFor()` reserves `qty × pack` against it. Relabelling it would be wrong
  by **five in the direction that OVERSELLS** — the opposite of the safe
  direction the bullet above records. Pinned, with the relabel
  mutation-verified.
- 🔴 **NOTHING STORED MOVES.** `price` is written and read exactly as before;
  no customer is charged differently. The one place the two readings differ is
  `packPrice()`'s `qty × price` fallback for a size the ladder does not cover
  — **unreachable from an honest cart**, since every tile `packTiersFor()`
  renders is a ladder row, and it errs upward anyway.
- 🔴 **The GLOSS had to move with the label or it contradicts it on screen.**
  `perWholeUnit` takes the same `packQtys`: left alone, `58` under *"per
  0.5 g"* read back as `= $580.00 per g`, arithmetic the reader can see is
  wrong. Mutation-verified.
- ⚠️ **It follows the PRODUCT, never a fixed 0.5.** A ladder that really does
  start at `1` reads `0.1 g` again, and an empty ladder falls back to the base
  unit — which is exactly what `packPrice()` then charges against. The
  placeholder `13.00` is therefore still correct: it renders only on a new
  product, which has no ladder and so reads `0.1 g`.
- ⚠️ **`smallestPackQty` filters junk rungs** (non-integer, `< 1`, over
  `MAX_PACK_QTY`) rather than labelling by one — `pack_prices` keys are
  strings off a stored object.
- ⚠️ **Import-free and clock-free**, same rule as the rest of the module — so
  it takes `packQtys: number[]` rather than importing `smallestPackFor` from
  `products.ts`.
- ⏭️ **NOT done, and it needs Kyle:** switching a powder's stored base unit
  from tenths to half-grams so `Stock qty` could read 0.5 g too. That
  reinterprets every ladder, so each product's sizes would have to be re-entered
  and verified. A label change was what was asked for.
- Pinned by `productUnit.test.ts` (71 tests, **eight mutations verified** — the
  ladder ignored, the largest rung taken, the junk filter dropped, the gloss
  left on the base unit, **stock relabelled**, the price label reverted,
  `editPackQtys` emptied).
  ⚠️ **One existing assertion was rewritten in the same change that made it
  false**, per the standing rule: *"every one of the four names the unit"*
  required `baseUnit` on all four, i.e. it **pinned the answer rather than the
  property**. The property — no field goes unlabelled — is unchanged and is
  checked harder: each must name its own basis **and not the other's**.
  Browser check: **`scratchpad/verify-product-unit.js`** cases 7 and 7b, case 7
  likewise rewritten. ✅ Verified failing against the old label pasted back
  (4 assertions), **rebuilt first** — the stale `.next` trap.

#### 🔴 `NaN` in the Stock box, which SAVED AS UNLIMITED (`numericField.ts`, 2026-10-29)
Kyle, with a photograph of `/admin` → Products on a phone: the Stock field
reading a literal **`NaN`**. Pre-existing since 2026-09-18 — the Sold-by work
only made these fields something a person actually types into.
🔑 **`Number(v)` on a free-text input yields NaN for ONE stray character** (a
space, a `g`, a slip on a phone keyboard), and both numeric handlers were
written `set('stock', v === '' ? null : Number(v))`. So NaN went straight into
form state, rendered as the text `NaN`, and then —
🔴 **`JSON.stringify({stock: NaN})` is `{"stock":null}`.** JSON has no NaN. So
pressing Save stored **`null` = unlimited stock**, silently. Reproduced in a
browser against the bug: box reads `NaN`, request body carries `stock: null`.
On `cost` it blanks the profit figure; on `stock` it **oversells**, which is the
dangerous direction, and no screen afterwards says the number was dropped.
🔑 **THE SERVER CANNOT CATCH THIS, which is why the guard is client-side.** By
the time the body reaches `/api/admin/products` the NaN is already an ordinary
`null`, indistinguishable from a deliberate clear. `unitError`/`saleError` have
no analogue here — the evidence is destroyed by the serializer, in the browser.
- 🔑 **It is the clearable-field rule in the MIRROR.** That one exists because
  `JSON.stringify` *omits* undefined keys, so a field would not clear; this is
  the same function on the same fields clearing when nothing asked. One
  serializer, two opposite silent failures.
- ⚠️ **The empty box is TRIMMED now.** The old test was `v === ''`, so a box
  holding a space reached `Number(' ')` → **0**, marking a product *out of
  stock* rather than untracked — the opposite meaning, from a keystroke that
  looks like nothing.
- ⚠️ **`Number.isFinite`, never a bare `!isNaN`** — `isNaN('Infinity')` is
  false, and Infinity serialises to `null` exactly as NaN does.
- ⚠️ **`inputMode="decimal"`, not `type="number"`.** It gives a phone a numeric
  keypad — which is where this was typed — without the spinner, the scroll-wheel
  edits, or `type="number"`'s browser-dependent empty `.value`. A keyboard hint,
  not the guard.
- 🔴 **`clearableFields.test.ts` had to be REWRITTEN in the same change**, per
  the standing rule: it required a literal `null` token in each handler, i.e. it
  **pinned the mechanism**, and the fix moves that into `numericFieldValue`. The
  property is unchanged and now checked harder, and a new assertion bans
  `Number(v)` on these two outright. Mutation-verified that the rewritten guard
  still catches the original `undefined` bug.
- Pinned by `numericField.test.ts` (13 tests, **six mutations verified**).
  Browser check: **`scratchpad/verify-product-unit.js`** case 10 — the only
  thing that can see what the box renders, which is how this was reported.
  ⚠️ **Verified against the bug pasted back**, not just against correct code.
  ⚠️ Two of my own assertions failed first, both the standing anchor lesson:
  `indexOf('// ── Sections')` answers **-1** on comment-stripped source, so
  `slice(at, -1)` ran to the end of a 7,600-line file; and
  `<input[^>]*inputMode=` cannot match, because the `>` of `onChange={e => …}`
  ends the negated class.
- ⏭️ **`price` and `compare_at` are NOT affected** — they store the raw string
  rather than calling `Number()`, so they cannot produce NaN. Left alone;
  changing how a price is held is a bigger decision than this bug.
- ⏭️ **To add the MGM powder**: new product (ids are fixed after creation),
  category **MGM-15**, strength **Powder**, Sold by **By weight (grams)**, then
  a ladder in grams. Leaving the ladder empty falls back to `PACK_TIERS` and
  offers 0.1 / 0.3 / 0.5 g at tablet prices — *a tablet degrades to a dearer
  price; a powder degrades to nonsense.* **Price, cost and stock go in per
  0.1 g**; the screen says so and restates them.
- Pinned by `productUnit.test.ts` (58 tests, **twenty-five mutations
  verified**). Browser check: **`scratchpad/verify-product-unit.js`** (29
  assertions), which reads the **request body that leaves the browser** — the
  only thing proving that typing 0.5 g stores `5`.
  ⚠️ One assertion **was satisfied by the prop merely being present**:
  `unit={null}` matches a bare `/unit=\{/` while making every powder sell in
  packs again. It reads the real expression now, on all three call sites. ⚠️ And
  a "survivor" in the first run turned out to be a mutation that **never
  landed** — *check the mutant applied before believing it.*

#### 🔴 …and the picker then SOLD 0.1 g of it — `packOffered()` (2026-11-09)
Deek, with a photo of `/admin`: *".5g of this keeps coming up as .1g in the
cart"*, over an order reading `1× 98% Pure MGM-15 Powder   0.1 g`. The product
is `MGM-15-powder`, **`By weight (grams)` with a ladder of 0.5 g ($65) and 1 g
($130) — it has no 0.1 g size at all.** Real orders shipped at that phantom
size for days.
🔑 **THE PRODUCT PAGE HOLDS TWO CATALOGUES IN SEQUENCE AND THE PICKER WAS
SEEDED FROM THE FIRST.** `products` starts as the bundled `PRODUCTS` and is
replaced when `/api/products` lands — so for a product added through /admin the
opening render resolves `products.find(id)` to **undefined**, falls through to
`products[0]` (`berry-cherry-15`, a **tablet**), and
`useState(() => smallestPackFor(p))` froze the answer for that tablet at **1**.
A lazy initialiser never runs again: the tiles relabelled themselves to 0.5 g /
1 g and the SELECTION stayed on a rung that is not among them.
- 🔴 **The tell is that NO tile is highlighted.** `active` is
  `pack === t.qty`, so with `pack = 1` against a {5, 10} ladder the picker opens
  with nothing selected — and `packPrice(p, 1)` falls through to `qty × price`,
  quoting **$58** beside a real 0.5 g at $65. *Reproduced in a browser against
  the bug pasted back: 0 tiles selected, cart line `pack=1`.*
- 🔴 **Every bundled powder was immune, which is exactly why this hid for two
  months.** `powder-7oh-93` and the other seven are IN `PRODUCTS`, so
  `find(id)` succeeds on the first render and the seed is their own ladder.
  **Only a product that exists solely in the database can reproduce it** — so a
  browser check that forgets to use a DB-only id passes against the defect.
- 🔴 **The fix corrects an IMPOSSIBLE selection, never a deliberate one.**
  `setPack(prev => packOffered(p, prev) ? prev : smallestPackFor(p))`. The
  obvious `setPack(smallestPackFor(p))` passes every "the effect exists" check
  and throws away the size the customer just picked on each catalogue refresh.
  `packOffered()` treats **sold out as not offered**, for the same reason
  `smallestPackFor` skips those: opening on a tier whose Add to cart is
  disabled reads as the product being gone.
- ⚠️ **Both halves stay.** Dropping the initialiser for the effect alone paints
  one frame on whatever `useState` was given before the effect runs.
- ⚠️ **Not a pricing bug.** `priceOrder` re-prices every order from the
  catalogue, so the customer was charged correctly *for 0.1 g* — they were sold
  a quantity nobody offers. The owner's guess that the per-0.1 g **price field**
  caused it is wrong; see the field note above, which is honest and restates
  the rate (`= $580.00 per g`).
- Pinned by `packSeed.test.ts` (15 tests, **seven mutations verified** — the
  effect deleted, the guard dropped, deps `[]`, the initialiser dropped,
  `packOffered` always true, sold-out ignored, and `>=` for `===`).
  Browser check: **`scratchpad/verify-pack-seed.js`** (13 assertions), which
  reads the **persisted cart line** — the exact `pack` `/api/orders` is handed.
  ✅ Verified failing against the effect removed **and rebuilt** (stale `.next`
  trap). ⚠️ Its selected-tile read is the inline `border: 2px solid` — the tile
  carries **no `aria-pressed`**, so an aria locator answers "none selected" for
  every tile and passes against the bug.
  ⚠️ Case 5 must serve the bundled tablet in the stub too: an empty catalogue
  for that id renders *"This product isn't available"* and there are no tiles
  at all, which reads as the fix having broken tablets.

### ⚠️ A STALE `.next` reads exactly like a broken font download
`npm run build` failed here with ten `Can't resolve
'@vercel/turbopack-next/internal/font/google/font'` errors and a wall of
`fonts.gstatic.com` URLs — which looks like egress being blocked and sends you
to the proxy. It is not: the real line is **`next/font/google queries have
exactly one entry`**, a Turbopack assertion over its own *cached* generated CSS.
`rm -rf .next` fixes it. A clean tree failed identically, which is what proved
it was not the change under test. **Diff against a stashed tree before
diagnosing a build failure**, and read past the font URLs to the assertion.

## Percentage sales (`products.sale_percent`)
Owner's request via the client, 2026-09-06: *"a way of applying a percentage
discount to any product easily, so if I just want to put something on 15% sale
I can just punch that in and it would automatically change all the pack prices
without anyone having to apply a discount code"*. `/admin` → Products → Edit →
**Sale % off**; blank or 0 ends it. `2026_09_product_sale_percent.sql`.

🔴 **It does NOT rewrite a single price, and every property below depends on
that.** The percentage is stored on its own and taken off inside `packPrice()`,
which is the same function checkout recomputes every order from — so:
- **ending a sale restores every price to the cent**, because nothing moved.
  The obvious alternative — multiply the stored ladder and save it back — is a
  one-way door: the regular prices are gone, "end the sale" has to divide by
  0.85, and that lands a cent out on about half the tiers with no original left
  to check against. A store on and off sale four times a year drifts its own
  price list.
- **the strikethrough is the real regular price**, not a number typed in beside
  the sale. `packCompareAt()` takes the **higher** of the stored compare-at and
  the undiscounted ladder — a $70 pack marked to $65 and then put on 15% was
  genuinely $70. Mutation-checked: `Math.min` there passed every other test.
- **the discount is server-authoritative for free.** `priceOrder` already
  prices through `packPrice`, so a client cannot ask for a sale that is not on.
  A `salePercent` in the order body is worth nothing; the catalogue decides.

**Capped at `MAX_SALE_PCT` = 90, in the app AND as a DB check constraint.** 100
means free — the order goes through at $0, stock is reserved, a label is bought
and the parcel ships for nothing. It is also exactly what a slipped decimal or a
pasted "100" produces, and a $0.00 tile reads as a rendering fault rather than a
price, so nobody reports it.

- ⚠️ **`validateSalePercent` does not use `parseFloat`**, for the reason
  `validateLoyaltySettings` doesn't. The strict regex is a *second* guard, not
  the same one twice, and mutation testing is what showed which job each does:
  `Number()` already rejects trailing junk like `1.5x`, so the regex earns its
  place on the literals JavaScript honours and a person never means —
  `Number('0x10')` is 16 and `Number('1e1')` is 10, both finite, both inside the
  cap, both a real sale from a value nobody typed.
- **The admin field previews before it saves** — "0.5 g $65.00 → $55.25" for
  every tier. One number silently reprices up to nine tiers at once and there is
  no other screen in the panel where a typo is worth as much money. The input is
  held as **typed text, not a number**: bound to a number, "1" on the way to
  "12.5" is a valid 1% sale and the preview would lurch on every keystroke.
- **The product list shows the sale price with the regular one struck through,
  and a one-click `N% off · end`.** Ending a sale is the time-critical action —
  a sale left running is money going out the door — and it should not need
  opening the editor. It checks `res.ok`: `aFetch` does not throw on a 4xx, so a
  rejected write would otherwise reload the table with the sale still on and
  read as the button not working.
- 🔴 **`dbToProduct` must read `sale_percent`.** There is no rewritten ladder to
  fall back on, so a dropped column means every sale silently stops applying —
  customers charged full price while the tile still says 15% off. Same silent
  shape as the `unit` column, which was written by a migration and never read
  back: the static fallback carries these inline, so every test passed.
- 🔴 **The JSON-LD offer price must be the sale price** (`unitPrice(p)` in
  `product/[id]/layout.tsx`). Structured data that disagrees with the page is
  how a rich result gets pulled and a Merchant listing suspended, and it
  validates perfectly while being wrong.
- ⚠️ **Order history deliberately does NOT reprice.** `/account` and the order
  detail page render `product.price` raw, so a parcel bought last month is not
  restated at today's sale price. That reading is already approximate (it
  ignores the pack ladder too), but it is approximate in the honest direction.
- The card badge falls back to `N% off` when there is no manual `badge`. A
  strikethrough alone is easy to scroll past on a grid.
- Rounding happens **once, on the pack total**, never per unit — per unit a
  100-pack rounds a hundred times and drifts from the figure on the tile.
- Checked by `src/lib/sale.test.ts` (32 tests, five mutations verified) and
  `scratchpad/verify-sale.js` / `verify-sale-admin.js`, which drive a real
  browser. ⚠️ Two sandbox traps are baked into those scripts and will bite any
  similar check: `/api/products` takes ~7s here, longer than the page's own
  `fetchWithTimeout`, so a Playwright route handler that `await route.fetch()`es
  makes the page abort and keep its **seeded** catalogue — fetch the payload
  once up front and serve it instantly instead. And `route.fulfill({ response,
  body })` carries the original `Content-Length` over, truncating a body that
  grew. Both present exactly as "the feature doesn't work".
- 🔑 **The migration's `RAISE` bug is worth knowing.** `%%` is a literal percent
  in PL/pgSQL, not a placeholder, so `raise notice '... (largest %%)', worst`
  swallowed the argument and failed with *"too many parameters specified for
  RAISE"* — a compile error for the whole `DO` block, which would have aborted
  the migration on its first run, inside the transaction, with nothing applied.
  Found by replaying against a scratch Postgres; reading it twice did not.

## Hero dispatch panel: the faded BC photo behind it (phone only)
Client, 2026-09-09: *"the timer box on the landing mobile page could have a very
faded nature image in the background... would be nice to use that space to help
the vibe of the site. see what you can come up with that still shows the text
clearly"*. `public/photos/timer-bc-dark.webp` + the `.ship-countdown` rules in
`globals.css`.
- 🔴 **Every visual property moved OUT of the component's inline style** —
  background, border, radius, max-width. An inline style outranks a media query,
  so while `background` lived in the JSX the phone breakpoint could not put
  anything behind the panel at all. The file's own comment had already been
  bitten by this over padding. Same trap as `.buy-row`, `.nl-copy` and the pack
  tiles below.
- 🔴 **The red header line sits on an OPAQUE strip, and opacity is the whole
  point** (client, 2026-09-10: *"maybe just put a strip of gray background
  behind the red text at the top so it stands out a little more, or like a
  shadow behind text, whatever looks better"*). `.ship-countdown-head` in the
  ≤768px block, `background: var(--forest-darker)`, full-bleed via negative
  margins matching the panel's own padding.
  🔴 **A shadow was measured and does nothing here.** `scratchpad/timer-head-candidates.js`
  reads the real pixels under the line at 390px, red `#df413f` against them:
  bare **1.48:1** · text-shadow **1.48:1** · strip at 58% 2.99 · 72% 3.48 ·
  82% 3.84 · 90% 4.15 · pure black 4.42 · **`--forest-darker` 4.53** (chosen).
  A shadow separates glyph *edges*; it cannot move the ratio under the strokes,
  which is what the measurement is of. And the red carries a relative luminance
  of 0.198, so it needs a ground near `rgb(17,17,17)` to clear the 4.5:1 AA
  floor — over a photograph that means **fully opaque, not a wash**. A
  translucent strip looks like the same fix and silently is not one; pinned in
  `css.test.ts`, mutation-checked at 82%.
  ⚠️ **Neutral grey-black, never a red tint** — tinting the ground toward the
  text takes the contrast straight back out.
  🔑 **This line had been failing since the photo shipped, and the check in
  place could not see it.** `verify-timer.js` measures **white** on background
  (6.51:1, healthy) and this is the one piece of copy in the panel that is not
  white. Two checks now, and the red one is the new file. **Run both.**
  ✅ Desktop measured **4.42:1** at 1280 / 1024 / 820 and is left alone: its
  ground is the near-black banner, not the photo, so it is the documented brand
  trade-off in `brand.ts` (RED_ON_DARK is recorded as 4.59:1 on that ground)
  rather than this bug. The strip is mobile-only, and mobile is now the better
  of the two.
- 🔴 **The crop is the SUNSET THROUGH THE PINES; the sun was dropped in frame
  2026-09-10** (same message: *"reposition the image down slightly so the sun is
  just slightly lower"*). **`extract 940,145 680×410`** of the client's 1644×920
  upload; resize 760 wide; brightness **0.52**, saturation **0.70**; 13.9 KB,
  mean luminance **0.336**.
  🔑 **The window moves UP to move the subject DOWN** — the sun is fixed in the
  source at ~`(1515, 293)`, so lifting `top` from 190 to 145 took it from 24% to
  **37%** of the frame's height. `background-position` cannot do this job: the
  crop is 1.66:1 and so is the panel, so `cover` discards almost nothing
  vertically and shifting the position moves the picture by a pixel or two.
  **Re-cut the asset.**
  Measured across `top` = 190 / 165 / 145 / 125: mean luminance 0.317 / 0.328 /
  0.336 / 0.344 and the top band's brightest pixel 0.529 / 0.524 / 0.520 /
  0.512 — so lowering the sun made the band *behind the red text* darker, not
  lighter, which is the opposite of the intuition and is why it was swept.
  It replaced `940,190` (15.2 KB, mean 0.317), and before that the hazy
  mountain range (`180,50 1020×390` at 0.42 / 0.55, 8.5 KB), the same
  photograph's left half.
  **Two things decided it, both worth reusing on the next swap:**
  - **Match the panel's aspect.** 680×410 is ~1.66:1, which is what
    `.ship-countdown` measures on a phone, so `cover` discards almost nothing.
    The old plate was 2.2:1 and lost a third of its width to the crop — the
    picture you choose in sharp is not the picture on screen.
  - **A lighter wash was affordable because it measured better, not worse.** The
    sunset crop at 0.52/0.70 reads as a photograph; the darker variants read as
    dark foliage, which is the "brown smudge" failure the newsletter panel
    already taught. Worst line / brightest pixel across the sweep: mountain
    (previous) 8.26 / 5.89 · lake-left dim 9.83 / 9.18 · lake-left lit
    7.53 / 7.19 · sunset dim 8.19 / 7.66 · **sunset lit 6.20 / 5.73** (chosen).
  - ⚠️ **Every crop avoids the pouch** (orig `x760..940, y460..820`). A partial
    sachet behind a countdown reads as a mistake, not as branding.
  - ⚠️ **It is derived from the client's original upload, not from
    `newsletter-bc.webp`**, although the two are crops of one photograph and the
    previous version *was* cut from the shipped newsletter asset. Nothing in the
    build connects any of them, so **if that photo is replaced again, re-cut this
    too** — otherwise the rectangle above describes a region of a different
    picture. That already happened once: the first version was
    `extract 480,80 900×360`, pushed right to dodge the old photo's baked-in red
    wash, and had to be re-cut when the clean upload landed.
- **Baked dark in the file, not darkened in CSS.** Uniform darkening keeps the
  pines' *relative* contrast, so the shapes read while the absolute luminance
  stays low.
  🔴 **`css.test.ts` asserts the asset's mean luminance (< 0.42), because file
  size does not track brightness at all** — this swap shipped a *lighter* photo
  6 KB *larger* than the original, so the size range that was the only guard
  would have accepted the completely undarkened crop (0.633 against this one's
  0.317). Mutation-checked by pointing it at that crop.
- 🔴 **The scrim was SWEPT, not guessed, and the first attempt was wrong in the
  opposite direction to the usual one.** `.74/.82/.88` measured **15.7:1** — the
  text was pristine and the photograph was invisible, so the whole point was
  lost. Worst white-on-background by scrim, on the mountain crop: `.74`→15.74 ·
  `.56`→12.73 · `.44`→10.92 · `.34`→9.49 · `.24`→**8.28** · `.12`→7.06 ·
  none→5.89. Shipped at `.24/.32/.40` and **kept unchanged for the new crop**
  rather than re-swept, because it still measures **6.16:1** worst-case there —
  well over the 4.5:1 AA floor. On the old crop, even with **no** scrim it never
  dropped below 5.89:1, because the darkening is in the file. Real headroom, not
  a knife edge — but a brighter crop spends it, so re-measure on any swap.
- **Layer order is load-bearing**: the first background layer is topmost, so the
  gradient must come *before* the `url()`. Reversed, the photo covers the scrim
  and every figure above is void. Pinned in `css.test.ts`.
- ⚠️ **TWO measurement scripts, and each is blind to the other's text.**
  `scratchpad/timer-head-candidates.js` reads the **red** header line against
  the real pixels under it and compares candidate treatments in one page load;
  `scratchpad/verify-timer.js` reads every **white** line. The red line failed
  at 1.48:1 for a day while the white check reported the panel healthy.
- ⚠️ **Measure with `scratchpad/verify-timer.js`, don't eyeball** — it hides the
  text, screenshots the panel and reads the real background pixels under each
  line. Two traps baked into it: the panel's copy **changes with the clock**
  ("ships today" is one header line, "next dispatch" is two, ~40px taller), so
  figures are not comparable across runs unless you note the state; and it
  **skips `.pay-marks`**, whose "VISA"/"Interac" glyphs are SVG text coloured by
  `fill` rather than `color` — the transparent override never reaches them, so it
  sampled a white glyph on a white card and reported a confident **1.00:1** for a
  brand mark that is not white-on-background text at all.
- **Comparing candidate crops: `scratchpad/timer-candidates.js`.** It overrides
  `background-image` with `addStyleTag` per candidate, so one page load compares
  every option and no rebuild sits between them. It reports the worst line
  contrast *and* the panel's brightest pixel — a flare outside any line of text
  today is still a flare the moment the copy changes.
  🔴 **`next start` snapshots `public/` at boot, and this is how that bites.**
  A file written after the server started 404s while the page renders perfectly,
  so the CSS override silently falls back to the flat tint and **every candidate
  measures identically** — which reads as "the crop makes no difference", not as
  a missing asset. Four candidates came back at exactly `14.22:1` before anyone
  thought to `curl` one. **Restart the server after adding anything to
  `public/`**, and treat identical numbers across different inputs as a broken
  harness rather than a finding.
- Desktop deliberately unchanged: the hero photograph already bleeds through
  behind everything there.

## Pack quantities and pack pricing
- 🔴 **The tile SIZES live in `.pack-grid` / `.pack-tier*` in `globals.css`, not
  inline** (client, 2026-09-09: *"pack size buttons on pc need to be larger to be
  easier to read"*). They could not be enlarged while they were inline —
  an inline style outranks a media query, so the tiles were stuck at their phone
  sizes on a 1280px desktop. Only the state-dependent colours stay in the JSX.
  - **The phone base is untouched at the measured values** (76px track, 11.5px
    label, 14.5px total, `11px 4px 8px`): nine tiers fit 390px in three rows with
    nothing clipped, and that was measured. Raising the phone track overflows
    *silently*, because the tile text is `nowrap`.
  - Desktop (`≥769px`) is 98px track, 13.5px label, **18px total**, taller
    padding. Verified at 1024/1280/1440 on **`spearmint-80`**, whose 200-pack is
    `$2800.00` — the widest string any tile can hold: zero clipping, zero
    overflow. **Check any track change against that product, not a $3.50 one.**
  - Cost: the tile grew 94px → 112px tall, so the selector is ~54px taller on
    desktop. Accepted — it is what "easier to read" buys.
- Tiers are **1 / 3 / 5 / 10 / 20 / 30 / 50 / 100 / 200**, matching the old Wix
  dropdown so a returning customer finds the size they used to buy. Was
  1/10/30/60.
- **No bulk discount** (decided 2026-08-14): `off` is 0 on every tier, so price
  is a straight per-tablet multiplier. The field is kept rather than deleted —
  reintroducing a discount is then one number, and `packPrice()` is the
  server-authoritative price path, not somewhere to restructure for tidiness.
- 🔴 **`packPrice()` used to undercharge for any pack size not in the list.** It
  fell back to `PACK_TIERS[0]` and priced by *that tier's* qty (1), while
  `unitsFor()` still reserved and shipped `qty × pack`. `pack` is bounded only by
  the order schema (`1–1000`) and is **never checked against `PACK_TIERS`**, so
  `{ qty: 1, pack: 999 }` bought 999 tablets for the price of one — $9 of Orange
  for $8,991 of product. Server-authoritative pricing doesn't help when the
  *multiplier* is the unvalidated part. Now an unknown quantity is charged full
  price for the quantity asked for, which can never undercharge and stays correct
  if a discount returns (an unoffered size simply gets none). Covered by
  `money.test.ts` ("never charges less than the per-unit price for the units
  shipped") and `checkout.test.ts`.
- The tier grid is `minmax(76px, 1fr)`, not 62px: nine tiers, and the largest
  total is four figures ($2800.00 for 200 × Spearmint). Tile text is `nowrap`, so
  a narrower track overflows instead of wrapping. Verified at 390×844 — 9 tiles,
  3 rows, nothing clipped.

## 🔴 Supabase caps a select at 1000 rows, silently (`src/lib/pagedRows.ts`)
Owner, 2026-09-26: *"why does it say only 1000 is that our max?? We have 1200
subscribers"*. It was not a display bug.
🔑 **There is no error, no flag and no truncation notice.** A query matching
1,200 rows returns 1,000 and looks *exactly* like one matching 1,000, so every
failure this causes is silent by construction. `loyaltyAdmin`'s liability total
already had to solve it once with an explicit `.range(0, 20000)` and a
`truncated` flag; `fetchAllRows` is that lesson made reusable, because the next
table to cross 1,000 rows will do the same thing.
- 🔴 **The campaign sender was the expensive one.** `.select('email')` with no
  range, so a send reached **1,000 people, recorded 1,000 recipients and
  reported a 100% success rate**. The ~200 never emailed appear in no table at
  all — not the campaign row, not `campaign_recipients`, not `error_log` —
  so nothing distinguished it from a complete send. `MAX_RECIPIENTS` was doing
  nothing: slicing to 2000 a list the server had already cut to 1000.
- 🔴 **The Subscribers tab asked for `.limit(5000)` and still got 1000**, then
  reported `rows.length` as the total — printing how many rows it managed to
  fetch as the size of the list. `total` is the database's own count now, so
  the screen can never again mistake one for the other.
- ⚠️ **The digest's window is one week**, which is normally tiny — but a bulk
  import lands ~1,200 rows inside it at once, and ordered newest-first the cap
  drops the **oldest** 200, which are real signups rather than the imported
  rows it then filters out.
- 🔑 **It pages against the DATABASE'S OWN COUNT, never a short page.** The
  obvious loop stops when a page comes back smaller than requested, and that
  is wrong exactly where it matters: ask for 5,000, get capped at 1,000, and
  `1000 < 5000` reads as "that was the last page" — the original bug wearing a
  loop. Asking for `{ count: 'exact' }` alongside the first page costs nothing
  and needs no assumption about the server's limit, or whether it changes.
- 🔴 **A truncated or failed read REFUSES the campaign.** It is not resumable
  from outside: everyone who received it has received it, so a partial send
  cannot be retried without emailing them twice.
- ⚠️ **`MAX_RECIPIENTS` raised 2000 → 25,000**, which is only safe because
  crossing it is now a visible refusal instead of a silent truncation. It
  bounds a runaway, not the list.
- ⚠️ **`truncated` must never be presented as a whole read** — that is the
  entire fault this module exists to end. Same empty-vs-broken rule as
  `dbFallback.ts`.
- Pinned by `pagedRows.test.ts` (18 tests, **nine mutations verified**,
  including restoring the un-paged select and the `rows.length` total).
  ⚠️ A tenth is recorded as **equivalent rather than tested around**:
  `count ?? rows.length` and `count || rows.length` differ only when the count
  is 0 while rows exist, which no database returns. The comment says so; an
  earlier one claimed it was a guard.
  ⚠️ One existing test was rewritten in the same change — it required the
  literal one-line `from('subscribers').select('*')`, i.e. it **pinned the
  spelling**, and went red against correct code once the call was split for
  `.range()`. The property (never name `source`, so the optional migration
  cannot 400 the tab) is unchanged and still checked.
  🔑 **Two of my own anchors failed first**, the same lesson again: there are
  two reads of `subscribers` in the campaign route and `indexOf` finds the
  **readiness head-count** near the top, so one slice ran backwards and passed
  an empty string to every assertion. Anchor on the `fetchAllRows` call.

### 🔴 The SECOND table to cross 1,000 rows: `orders` (2026-10-15)
Kyle, with a photograph of the Orders tab reading **Total orders 1000** /
**Showing 1000 orders** / **Products $176,303.46**: *"also looks like the
backend is maxing out at 1000 orders"*. **He was right, and it was not one
read — it was SIX, none of them paged, none of them failing.**
🔑 **The tell is the round number.** 1000 is the PostgREST cap exactly; a real
count landing on it to the unit is a query that stopped, not a shop that
stopped selling. Treat any screen reporting precisely 1000 of anything as this
until proven otherwise.
- **`/api/orders` GET** — `.select('*')` with no range. The list, the four
  stat cards, the money line, the search, the date filter, **the CSV export**
  and the bulk actions are all computed from that array, so every one of them
  silently covered the newest 1,000 only. Now paged, and the response carries
  **`total`** (the database's own count) and **`truncated`**.
  🔴 **`MAX_ADMIN_ORDERS` is 20,000, deliberately NOT `pagedRows`' `MAX_ROWS`
  (100,000).** That ceiling is sized for a list of email addresses; these are
  whole order rows carrying `items`, an address and a note. Crossing it is a
  **visible** refusal — the tab says "Showing the newest N of M" — never a
  silent cut, which is the entire fault being fixed.
- **`/api/admin/customers`** — orders **and** the ledger, both un-paged. Past a
  thousand orders a customer whose purchases were all older read
  `0 orders / $0.00 lifetime`, and an old **guest** vanished from the list
  completely, the rows being the only thing that creates their entry.
  ⚠️ **`created_at DESC` decided WHO was wrong**: the cap always keeps the
  newest, so the loss fell entirely on the oldest and most loyal customers.
- **`/api/admin/reports`** — paid orders in the range. Revenue, the chart,
  by-source, by-province and the by-product table all understated, and **the
  longer the range the wronger the number**, which is the opposite of what
  anyone expects from a date picker. 🔴 **A truncated read is REFUSED (500),
  on that route's own standing rule** — a wrong number that looks right is
  worse than a screen admitting it is broken, because nobody goes back to
  check a plausible figure. Reports `admin.reports.truncated`.
- **`/api/admin/overview`** — "Pending payment" is every unpaid order ever and
  is bounded by nothing; this shop leaves an order pending until the money
  lands, so it only grows. Today's read is paged in the same pass.
- 🔴 **`loyalty.ts` `getAccountActivity` — the one where the cap DELETES A
  CUSTOMER'S BALANCE.** That map is what `/api/cron/loyalty-expire` judges
  inactivity on, so an account whose ledger rows or recent order fell past the
  cap reads as twelve months idle and is cleared. It now **refuses**: a
  truncated or failed read reports `loyalty.activity.partial` and returns an
  **empty map**, which the callers treat as "nothing to do". A skipped run
  costs a day; a wrong one costs the customer their points.
- **`getLifetimeSpend`** was paged too, although it is scoped to one account.
  A thousand paid orders for one customer is implausible rather than
  impossible, and it would drop them a VIP tier they had earned — but the real
  reason is that **exempting it teaches the guard to stop covering the shape**.
- 🔑 **The guard is the INVARIANT, not six per-route checks**:
  `pagedRows.test.ts` walks every file that reads `orders` and fails on a
  select that is neither paged nor bounded (`head: true`, `.single`,
  `.eq('id'`, `.limit`). That is what found the sixth read, which no grep of
  mine had — it spans two lines.
  ⚠️ **It found the sixth only because the window stops at the next
  `from('`.** A flat character budget reached into the neighbouring paged read
  in the customers route's `Promise.all` and found *its* `.range(`, so
  un-paging the orders read **passed**. Fourth time this file has re-anchored
  for exactly that: two calls close together, one window spanning both.
  ⚠️ **A negative lookahead CANNOT do this job.**
  `\.select\([^;]*?\)(?![^;]*\brange\()` reported the correctly-paged read as
  un-paged: the lazy quantifier simply backtracks to a longer match where the
  lookahead happens to hold. **A regex that can talk itself into a match is
  worse than no regex.**
  Pinned by `pagedRows.test.ts` (23 tests, **ten mutations verified**).
  ⚠️ **Two survived the first run**, both the standing boundary lesson:
  un-paging the customers read (above), and deleting the panel's truncation
  notice — `/truncated &&/` over the whole 7,600-line panel is satisfied by the
  **campaign recipient** panels further down, so the guard was reading someone
  else's feature. Both are sliced to what they mean now.
  ⚠️ One existing assertion was **rewritten in the same change that made it
  false**: `productSales.test.ts`'s schema-derived column guard sliced the
  select to the next `)`, which `.select('…', { count: 'exact' })` moved — the
  last column came back as `address'` and `{ count: 'exact' }` arrived as two
  more "columns", failing against correct code. It reads the select's first
  argument now; the property is unchanged.
- ⏭️ **NOT done, and it is the real ceiling:** the Orders tab still holds every
  order in the browser, because its search, sort, date filter, CSV export and
  bulk selection are all client-side and all assume that. 20,000 rows is a
  payload, not a crash, and the notice is honest when it is hit — but past
  roughly that the tab needs **server-side paging**, which is a re-architecture
  of all five of those features and a decision rather than a tidy-up.

## Who received a campaign (`src/lib/campaignDelivery.ts`)
Owner, 2026-09-26: *"Not sure how to see who received and who didn't"*.
🔴 **The data had existed since `2026_08_campaign_recipients.sql` and NOTHING
EVER READ IT.** One row per address, with `status`, `attempts`, `error` and
`sent_at` — created precisely so a partial send is recoverable — and the only
thing `/admin` showed was two counters on the campaign row. Those answer *how
many*, never *which ones*, and a list of people who missed an email is worth
nothing unless the addresses come out of the screen.
`/api/admin/campaigns?recipients=<id>`, behind the existing `campaigns` guard.
- 🔴 **`failed` and `pending` are shown SEPARATELY and must never be summed.**
  Both mean "did not receive it", which is exactly why it is tempting, and
  they need opposite actions: **pending** is finished by pressing Resume,
  **failed** is not retried by it. One merged number makes a resumable
  campaign look broken — and the obvious fix for a broken campaign is to send
  it again, which double-emails everyone who already got it. That is the
  failure the recipient table was created to end, so collapsing the two here
  would undo it at the last step.
- ⚠️ **`isResumable` reads `pending`, NOT the campaign's `status` column.** A
  run killed mid-slice leaves the row saying `sending` for ever, and a row
  saying `sent` can still have pending recipients if the final count write was
  what failed. The rows are the truth; the column is a summary of them.
- 🔴 **Counts come from the database PER STATUS** (`count: 'exact', head:
  true`), never from counting the fetched array — a campaign can have more
  rows than one select returns, and that is the 1000-row cap two sections up.
- ⚠️ **Only the rows that need ACTION are listed** (`neq('status','sent')`).
  `sent` on a 10,000-address campaign is 10,000 rows nobody reads, and sending
  them to the browser makes the screen the slow part of the feature. The
  counts already say how many were delivered. The list is **paged** and
  reports `truncated`, so a capped list cannot read as a complete one.
- 🔴 **The DELIVERED addresses are a SEPARATE request —
  `?recipients=<id>&delivered=1`, behind a "Show the N who got it" button**
  (owner, 2026-09-26: *"Can you also include the emails who got the email"*).
  Keeping them out of the report above is the whole reason that report is
  cheap: it is fetched every time a campaign row is opened, and `sent` is
  nearly every row, so folding the two together would make the screen the slow
  part of the feature for the common case. Paid for only when asked for.
  ⚠️ **`eq('status','sent')`, never "not failed".** A `pending` row means the
  send was interrupted *before* that address was attempted, so listing it
  under "who got it" tells the owner somebody was emailed when they were not —
  and they would then leave that person out of a retry. This list may
  under-claim; it may never over-claim. ⚠️ A bare `eq\(` in a test is
  satisfied by `neq\(`, so the guard is written `(?<!n)eq\(` — the obvious
  spelling passes against the exact mutation it exists to catch, and also
  fails against correct code in the mirror assertion.
  ⚠️ Paged and `truncated`-aware like everything else here, and a failed read
  is a **500**: *"nobody received it"* is the worst wrong answer this panel
  can give. ⚠️ Cleared when another campaign is opened (it is held per
  section, not per row) and after a retry (it was fetched before the send).
- 🔑 **The REASON travels with the address.** "37 failed" sends you to Resend's
  dashboard; "37 failed — domain not verified" answers it on the spot, and
  that particular reason means all 37 should simply be re-sent once it is
  fixed rather than written off as bad addresses. `failureReasons()` groups
  them commonest-first, because one shared cause is the usual case.
- 🔴 **A failed read is a 500, never an empty list.** "Nobody failed" is the
  worst possible answer about a campaign whose recipients could not be read —
  the `dbFallback.ts` rule, and the same one the Reports route had to learn.
- ⚠️ **Fetched on open, not with the campaign list**, or writing an email
  would first load every recipient row of every past campaign.
- **Send time is now stated in the confirm** (`describeSendTime`). Sends are
  paced at `CAMPAIGN_SEND_GAP_MS` to stay under the provider's per-second
  limit, so **1,500 is ~14 minutes and 10,000 is ~1.5 hours**, and the admin
  tab drives the slices. Nothing on the screen hinted that wait existed, so
  someone expecting it to finish in a moment closes the tab and the campaign
  stops half-sent. It is derived from the gap, never a typed-in figure — that
  constant is env-configurable and a literal would go stale the moment it is
  tuned for a plan with a higher rate limit.
  ⏭️ **Not built: a cron that drains a campaign on its own.** It would make a
  10,000-address send fire-and-forget instead of tab-bound, and the drain is
  already idempotent so it is safe by construction — but it changes who is
  responsible for a send completing, which is a decision rather than a tidy-up.
- 🔴 **`neverQueued()` answers the one question the recipient rows CANNOT.**
  A send truncated by the 1000-row cap queued 1,000 of 1,200 addresses, so the
  other ~200 have **no row of any status** — and every count on the screen is
  taken over the 1,000 that do, reporting *"1000 of 1000, all delivered"*. The
  campaign looks flawless precisely because the missing people are missing,
  and anything diffing only inside `campaign_recipients` is blind to it. Only
  the subscriber list can answer it, so it is diffed against that and shown in
  its own panel rather than folded into the counts.
  🔑 **Filtered to `subscribed_at <= campaigns.created_at`.** Somebody who
  joined afterwards is legitimately absent; counting them would make every old
  campaign accumulate fake victims as the list grows, until the number meant
  nothing. ⚠️ **Both sides are paged** — reading either un-paged reintroduces
  the very cap being detected, and would *under*-report the misses. ⚠️ It
  reports **nothing** rather than something wrong when either side fails:
  "only 3 were missed" is more dangerous than "could not tell".
- 🔴 **"Send to the N who didn't get it" — because RESUME COULD NOT.** Owner,
  2026-09-26: *"How can i resend it to emails who did not receive it"*. Resume
  drains `pending`, i.e. the never *attempted* — and leaves out both the ones
  the provider refused and the ones a truncated send never queued at all. So
  the panel named two groups and gave no way to reach either, and the only
  other route was a new campaign, which re-emails the 1,000 who already had it.
  🔴 **THE SERVER RECOMPUTES WHO MISSED IT. No address comes from the
  request** — the same property the test send has, and for the same reason: a
  campaign body is arbitrary HTML sent from the store's own DKIM-signed
  domain, so a client-supplied recipient list turns the `campaigns` permission
  into a spam relay whose reputational cost lands on every other customer
  email. Pasting addresses back would also invite a typo into the one
  operation that cannot be recalled.
  🔴 **Nobody can be emailed twice by it.** A `sent` row is never touched and
  never re-queued, so the worst it can do is retry a refusal or reach somebody
  who got nothing — which is what makes it safe to press more than once, and
  the screen says so beside the button because that is the fear that stops
  somebody pressing it.
  🔴 **IT QUEUES WITH A PLAIN INSERT, AND THE FIRST VERSION COULD NEVER QUEUE
  ANYBODY** (found live 2026-09-26, from a screenshot of the button refusing on
  the 228 it had just named). The uniqueness guarantee is
  `(campaign_id, **lower(email)**)` — an **expression** index — and PostgREST's
  `on_conflict` takes **column names only**, so
  `upsert(…, { onConflict: 'campaign_id,email' })` named a constraint that does
  not exist and Postgres answered **42P10** on every chunk. The screen said
  *"some may already be queued — press Resume"*, which is exactly wrong: none
  were, on any press.
  ⚠️ **Do not "fix" it by adding a bare `(campaign_id, email)` unique index.**
  That one is *weaker* than the `lower()` index it would sit beside, and it
  needs a hand-applied migration — so the button would stay inert until
  somebody remembered it, which is the `subscribers.source` trap on the one
  control whose whole job is to reach customers who were missed.
  🔑 **A duplicate is handled by RETRYING THE CHUNK ROW BY ROW** instead of
  asking the database to ignore it. `neverQueuedFor` has just read the queued
  set, so ordinarily there are none and it costs one statement per 500; a
  duplicate can only come from another tab draining the same campaign, and an
  INSERT being all-or-nothing means one loser of that race would otherwise
  strand the other 499. ⚠️ **Only `23505` is swallowed** — any other error is
  returned, because *"queued nobody"* must never read as *"queued everybody"*.
  ⚠️ **`attempts` resets to 0.** A failed row sits at
  `CAMPAIGN_MAX_ATTEMPTS`; left there the drain picks it up and gives up
  immediately, so the button would appear to work and send nothing.
  🔴 **`progress()`'s TOTAL is counted from the rows, and it was the one figure
  that wasn't.** It read `campaign.recipient_count` — the list size stored when
  the campaign was created — so the first successful retry rendered
  **"Sending… 1061 of 1000 sent"** while the history row stayed `1000/1000`.
  Every other counter there is deliberately read back from the rows so a killed
  request cannot leave the summary disagreeing with what happened; the
  denominator now obeys the same rule, `sent + failed + remaining` being by
  definition every row, and is mirrored onto `recipient_count`.
  ⚠️ **Guarded on the sum being non-zero.** `count()` swallows a failed read as
  0, so without it a database blip reports *"0 of 0"* **and overwrites a real
  recipient count with nothing** — the wrong number made permanent.
  ⚠️ **It REFUSES rather than sending to the part of the list it could read** —
  a partial list leaves customers un-emailed while the screen reports success,
  which is the fault being repaired one level up.
  ⚠️ **The panel reloads its report afterwards.** It was fetched before the
  send, so leaving it shows the same "N didn't get it" the owner has just
  acted on — which reads as the button having done nothing.
  🔑 **`neverQueuedFor()` is ONE implementation, used by the report and the
  retry.** Two copies would eventually disagree about who was missed, and the
  one that mattered would be the one deciding who gets emailed — the
  `trackingUrl()` failure for the fourth time.
- Pinned by `campaignDelivery.test.ts` (56 tests, **thirty-five mutations
  verified**, including the stale denominator pasted back, mirroring a failed
  read over a real recipient count, the `onConflict` upsert pasted back,
  swallowing every
  error rather than only a duplicate, a wrong Postgres error code, deleting the
  row-by-row fallback, merging failed into resumable, counting pending rows
  as failures, listing the delivered addresses in the cheap report, a failed
  read reporting zeros, a case-sensitive diff, dropping the subscribed-before
  filter, **resetting `sent` rows so everyone is emailed again**, keeping
  `attempts` at the cap, accepting a recipient list from the body,
  duplicating the who-missed-it query, and the delivered list taking
  **"not failed"** instead of `sent`).
  🔑 **The route assertions had to be RE-ANCHORED in the same change, and it
  is the boundary lesson again.** They sliced `deliveryReport` all the way to
  `export async function GET`, which was correct only while it was the last
  function before the handler — adding `deliveredReport` between the two
  silently widened *every* window to cover both, so a check written about one
  function would have passed against the other, and the two differ on exactly
  the property being checked (`neq('status','sent')` against
  `eq('status','sent')`). There is a `fnBody()` helper now that stops at the
  next top-level function, and **it self-checks that it really stopped** — a
  helper that quietly matched the whole file would make every assertion below
  it pass against anything.
  ⚠️ **Five existing assertions were rewritten in the same change**, all for
  one reason: they sliced `deliveryReport` for logic that moved into
  `neverQueuedFor`, i.e. they **pinned where the code lived**. The properties
  are unchanged and still checked. A sixth asserted the Resume sentence the
  retry button replaced; it now pins the property that sentence existed for.
  🔑 **`pagedRows.test.ts`'s anchor had to be re-cut a THIRD time.** It looked
  320 characters ahead of each `fetchAllRows` for the table name, and
  `neverQueuedFor` puts two paged reads close enough together that the first
  one's window contains the second one's table — so it locked onto the wrong
  call and failed against correct code. The window now ends at that call's own
  `.range(`. **Name what you mean, and stop where it ends.**
  ⚠️ One of my own assertions used a **1200-character window** and reached
  back into the paged read above it, counting three `range()` calls where it
  meant two. Slice to the boundary you mean — the fourth time in one session.
  🔑 **A `pagedRows.test.ts` anchor broke here and it is the third time this
  session.** It found the campaign route's paged read with
  `indexOf('fetchAllRows<')`, so the moment this file added a SECOND paged
  read the assertion started checking the wrong call and failed against
  correct code. `indexOf("from('subscribers')")` has the mirror problem — the
  readiness head-count sits above it. The helper now finds the call **by which
  table it reads**. Name what you mean.

## Newsletter opt-in at checkout (`subscribe` on the order)
Owner, 2026-09-26: *"I wonder if it's possible to have anyone that puts their
email in the subscribe list to automatically get added to the email list.
Without us doing it"*. The subscribe **box** already did that and always had —
form → `subscribers` → every campaign, nobody in the loop. **What did not exist
is the buyer's route onto the list.** Someone who ordered reached it only by
separately finding the panel on the home page, so the proven customers were the
ones *not* on it.
- 🔴 **UNTICKED, and that is CASL rather than taste.** Canada's anti-spam law
  requires **express** consent and a pre-ticked box is not consent under it.
  `form.subscribe` starts `false` and the input is **controlled**
  (`checked={form.subscribe}`), never `defaultChecked` — which makes "unticked"
  true by construction rather than by anyone remembering. `source: 'checkout'`
  and `subscribed_at` are the record of when and how consent was given.
- 🔴 **A real boolean end to end.** The schema is `z.boolean()`, **not**
  `z.coerce.boolean()` — coercion turns the string `"false"` into `true`, since
  every string but the empty one is truthy — and the route honours only
  `body.subscribe === true`. A bare `if (body.subscribe)` would be satisfied by
  anything a future schema relaxation let through.
- ⚠️ **`ignoreDuplicates`, so a returning customer's original signup date
  survives.** A plain upsert rewrites `subscribed_at` on every order and
  quietly restates a two-year subscriber as new this week — into the growth
  counters and the digest. Same reasoning as the bulk import.
- ⚠️ **Lowercased here**, because this path does not go through
  `subscribeSchema`, which is what normalises the public form.
  `subscribers.email` is unique and compared case-sensitively, so `Bob@…`
  beside `bob@…` is a second row for one person: every campaign twice, and
  unsubscribing removes only the copy they clicked.
- ⚠️ **No welcome email.** They are already getting an order confirmation, and
  checkout already fires two sends back to back against Resend's 2-per-second
  limit — the throttling that made receipts go missing. A third send per
  checkout would worsen a problem this store has actually had.
- ⚠️ **Needs no migration.** `subscribers.source` is free text with a default
  and no check constraint, and the write retries without the column anyway.
  Deliberate: every migration here is applied by hand, and a feature inert
  until somebody remembers gets reported as broken. The counters read
  `!== 'import'`, so a checkout opt-in correctly counts as a real signup.
- ⚠️ **Best-effort, and can never fail the order** — the money and the stock
  are committed by then, and a 500 after a successful insert tells the customer
  their order did not go through. Reports `orders.subscribe_unsaved`.
- ⚠️ **`setF` is now generic per key** (`<K extends keyof OrderForm>`), not
  `v: string | boolean`. Widening the union would let a boolean land in a text
  field and a string in `subscribe`; the generic is strictly **tighter** than
  the old `v: string`, which also accepted any string for `paymentMethod`.
- Pinned by `checkoutOptIn.test.ts` (14 tests, **eight mutations verified**,
  including pre-ticking the box, coercing the schema, and promising a discount
  at checkout — the same ban the welcome email carries, and it bites harder
  here because the sentence is read at the moment of purchase).
  Browser check: **`scratchpad/verify-optin.js`** (21 assertions at 1280 and
  390px), which reads the **request body that leaves the browser** — the only
  thing that proves an untouched box sends `false`.
  🔴 **Its field names are the AUTOCOMPLETE TOKENS** — `tel`, `street-address`,
  `postal-code`, not the form-state keys. The first version guarded each fill
  with `if (count())`, so the wrong names were silently skipped and the form
  then failed validation, which reads exactly like **checkout** being broken.
  Fills throw on a selector matching nothing.
  ⚠️ The cart's zustand key is **`7oh-cart` with a hyphen**; seed it wrong and
  the page renders an empty cart with no checkout button, which reads the same
  way. And the Place order click must wait out `quotePending` plus the 900ms
  debounce, or it is refused.

## Newsletter confirmation email (`src/lib/subscribeEmail.ts`)
Built 2026-09-12, once the cutover made email work. `/api/subscribe` had two
silent bugs in nine lines.
- 🔴 **It sent nothing.** Validate, rate-limit, upsert, `{ok:true}` — the
  subscriber got a tick on the form and no mail ever. Never built, not broken.
- 🔴 **And it answered `ok` when the row had not stored.** The upsert sat in
  `try { … } catch {}` and the `error` supabase-js *returns* was never looked at
  — it does not throw — so both failure modes showed success and left no row and
  no trace. The row IS the subscription, so a failed write is now a 500 plus
  `subscribe.insert` in `error_log`. Same shape and same fix as `/api/contact`.
- ⚠️ **The email promises NOTHING the form did not.** The panel says "Discount
  codes, restock alerts and new drops" — codes in *future* sends, not a welcome
  discount. Inventing one would be a promise the owner never made and a cost she
  never agreed to, in the one message a new subscriber is guaranteed to open.
  A welcome code is a decision plus a real `discount_codes` row, not a line of
  copy. Pinned by a test that fails on `N% off`, "use code" or "first order".
- **A failed send does not fail the signup** — they are subscribed, and failing
  would tell them to retry and produce a second identical upsert. It is
  **awaited** rather than left floating (a promise still running when the
  response returns can be killed in a serverless function — the trap the shipped
  email was fixed for), and `sendEmail`'s **return** is checked, because it
  returns `false` rather than throwing.
  `subscribe.welcome` is `alert: false`: `sendEmail` already records its own
  `email.rejected`, and what this row adds is *which flow* is affected, since
  that fingerprint is shared by every email the store sends.
- **Wrapped in `emailWrapper()`, and that is where the CASL mailing address
  comes from** (`BUSINESS_ADDRESS`, with the region as a fallback). Sent
  unwrapped it would carry an opt-out and no address. The unsubscribe link is
  the same **signed** one-click URL a campaign carries, so knowing somebody's
  address is not enough to remove them from the list.
- ⚠️ **No admin notification, deliberately.** At this list's size that is a mail
  per signup for something the Subscribers tab already shows, and a notification
  nobody reads is worse than none. The signal worth having is a failure, and
  `error_log` now carries it.
- Pinned by `src/lib/subscribeEmail.test.ts` (13 tests, **eight mutations
  verified**).

## Growing the list: six surfaces, one path (2026-10-22)
Owner's to-do: better checkbox copy · signup on product/cart/blog/footer · a
first-order popup (one code per email) · "Notify me" on sold-out products · an
invite after the order · signups as a GA4 key event. All six shipped together.
- 🔴 **Every newsletter signup goes through `subscribeToNewsletter`**
  (`src/lib/newsletterClient.ts`). The home/shop panel had its own fetch and
  printed "You're subscribed" **whatever came back** — it never read the
  response, so a 500 from `/api/subscribe` (which answers 500 exactly when the
  row did NOT store) still showed the tick. Fixed in the same change; pinned.
- **The words live in `signupCopy.ts`**: *"Get subscriber-only deals + restock
  alerts"*. The owner's example *"Get sales 24h early"* was put to them and
  **declined** as a timing promise every future sale would have to keep — a
  test fails on a figure, an hour count or "early access". Six surfaces quote
  it; written out six times it would drift, and the copy that drifts is the one
  that over-promises.
- **Placements**: `NewsletterInline` (compact, `.nl-inline*` in globals.css) on
  the product page (after the details, NOT in the buy card — and not at all on a
  sold-out page, which already asks for an address), the cart step and the empty
  cart (after Continue, never before it; not on the checkout step, which has the
  tickbox), the end of every blog article (outside `.article-body`, a client
  island in a server page), and the footer on every page.
- **GA4: `newsletter_signup` with a `placement` param, `restock_alert_signup`**
  (`signups` in `track.ts`). Fired only after the server said yes.
  ⏭️ **Marking them as KEY EVENTS is a Google dashboard setting**: GA4 → Admin →
  Events → star them. GA lists an event only after it has fired once.
  ⚠️ **Custom names, never GA4's `sign_up`** — that one means "created an
  account" in GA4's own reports. ⚠️ **The funnel (`add_to_cart`, `purchase`) is
  deliberately NOT forwarded to GA4**: those are GA4's reserved ecommerce names
  and need `currency`/`value`/`items[]`; sent flat they fill the Monetization
  reports with zero-value purchases. They go through `gaEcommerce.ts` instead (see "GA4 ecommerce").
- **Post-order invite** (`PostOrderInvite.tsx`): one button, *"Yes, add me"*,
  naming the address — the click is the express consent CASL wants. Shown only
  when the stored order says `subscribed: false`; an older order with no value
  shows nothing. Below the payment instructions, never above.

### "Notify me" on sold-out products (`restockAlert.ts`)
✅ **`2026_10_restock_alerts.sql` APPLIED 2026-10-23** (owner ran it; recorded on her word). If it ever goes missing the form answers
"couldn't save that" and `restock.insert` names the migration.
- The buy card's "Buy it now" becomes **Notify me** when `productAvailable` is
  false. One row per (product, address) pending; asking twice is "already
  asked" (23505), not an error.
- 🔴 **Sent by an HOURLY CRON, not a hook on the product save**
  (`/api/cron/restock-alerts`, `:20` past). Stock comes back four ways (the
  Stock field, a sold-out pack unticked, a cancelled order releasing stock, SQL)
  and only one passes the admin PATCH.
- 🔴 **The cron reads `products` DIRECTLY and refuses on a failed read** —
  `getProducts()` falls back to the bundled catalogue, where nothing is sold
  out, so an outage would email every waiting customer a false "it's back".
- 🔴 Each row is stamped `notified_at` **right after its own send**; a killed
  run must not re-email the ones already done. Refused sends count `attempts`
  and stop at 3.
- ⚠️ **It never touches `subscribers`.** One email about one product was asked
  for; the form and the email both say "not a newsletter signup".

### The first-order popup (`welcomeOffer.ts`, `WelcomePopup.tsx`)
🔴 **REMOVED FROM THE SITE 2026-10-24** (Andrew, urgently: *"We need to remove
this asap"*). Only the render in `ClientWrapper.tsx` was deleted; the component,
rules, route and table are untouched, so codes already emailed still work at
checkout. `signupGrowth.test.ts` now asserts it is NOT mounted — putting it back
is the one JSX line plus that test. **Do not re-add it without the owner asking.**
✅ **`2026_10_welcome_offers.sql` APPLIED 2026-10-23** (owner's word). **10% off, single use, 30
days, first order only** — the owner had no preference on size, so it is the
recommended figure, held in **`WELCOME_OFFER_PERCENT`** (`welcomeOfferCopy.ts`):
change it there and the popup, the email and new codes all follow.
- 🔴 **THE CODE IS EMAILED, NEVER SHOWN.** That is what makes "one per email"
  mean one per inbox. The route's responses never contain it — pinned.
- 🔴 **One code per NORMALISED address** (`welcome_offers.norm_email` primary
  key; gmail dots and `+tags` are one inbox). A repeat request re-sends the same
  code. A stored pairing, deliberately NOT a code derived from the email by a
  keyed hash: rotating that key would silently break every unused code.
- 🔴 **Enforced at checkout in `priceOrder`** via `welcomeCodeRefusal`: the order
  email must be the one it was sent to, and that address must have no earlier
  (non-cancelled) order. It **refuses the order with a message** rather than
  dropping the discount, because the cart already showed the saving. It
  **fails open** on a lookup error and on a `WELCOME-` code with no pairing row
  (one typed into Promotions by hand is the owner's own decision).
- ⚠️ A returning customer who asks gets the list and **no code** (`existing`).
- **When it appears** (`welcomePopupRules.ts`, all pure and tested): never
  before the age gate is passed, never on `/cart` `/checkout` `/pay` `/account`
  `/admin`, never for this browser's subscribers, once per session, 14 days
  quiet after a close. **25s from the session's first page** for everyone
  (not per page — clicking through products must not reset it); **exit intent**
  (cursor out through the top) additionally on a desktop pointer.
- **The minted codes are folded away in /admin → Promotions** behind one chip
  ("First-order codes (N · M used)") — one row per signup would bury the codes
  the owner actually manages.
- ⚠️ **The e2e suite snoozes it** (`7oh_welcome_snooze`). The shop-grid journey
  takes ~24s, one second under the timer; without the snooze the suite goes
  flaky the day it slows down, a modal swallowing a click.
- Pinned by **`signupGrowth.test.ts`** (38 tests, **thirteen mutations
  verified** — one first run "survived" only because the mutant landed in a
  comment; re-run on the code line it was caught). Browser check:
  **`scratchpad/verify-signups.js`** (all six at 320/390/1280).
  ⚠️ Its popup reset is guarded to run ONCE: Playwright init scripts run on
  every navigation, so an unguarded reset wiped the snooze and made "does not
  come back after closing" impossible to pass.

## The site-wide notice bar (`src/lib/siteNotice.ts`)
Owner, 2026-09-13: *"we might need a pop up or banner on the site to let people
know that all prices have been lowered to accommodate taxes at checkout"*. The
audience is the **returning Wix customer**, who otherwise sees a lower sticker
price, then tax added on top, and reads the second half as a bait-and-switch.
- 🔴 **A BAR, NOT A POPUP**, and that was a decision. The storefront already
  overlays the age gate on a first visit, so a modal would be two things to
  dismiss before anyone sees a product — and the second one carries less weight,
  so it is the one clicked away unread.
- 🔴 **Server-rendered and hidden BEFORE PAINT**, the same mechanism as the age
  gate: an inline script in `layout.tsx` stamps `data-notice-done="1"` on
  `<html>` and CSS hides it. Both alternatives are visibly wrong — rendering
  nothing until an effect reads `localStorage` pops the bar in after hydration
  and shoves every page down; reading it in the state initialiser is a hydration
  mismatch (the `blogView.ts` trap). `display: none`, never
  visibility/opacity — a hidden-but-laid-out bar reserves its height at the top
  of every page, which is the AnimateIn failure.
- 🔴 **THE × IS BACK AND THE DISMISS IS PERMANENT AGAIN** (client, 2026-09-13:
  *"it could still be overlooked, it still blends in. Needs something that
  flashes maybe and then a big X so that they can click it away like before"*,
  then *"the banner needs to be a bit more annoying lol and once it's clicked
  away it shouldn't come back for future visits"*).
  ⚠️ **This question has now been answered FOUR times and has come back to where
  it started. Read the whole list before changing it a fifth:**
  1. shipped with × writing `localStorage` — one click retired it permanently in
     that browser;
  2. Andrew: *"the banner disappears after seeing it once"* → `sessionStorage`,
     so it returned on the next visit;
  3. owner: *"remove close button in banner"* → no × at all, key deleted;
  4. **× back, `localStorage` back** — i.e. exactly (1).
  🔑 **What changed between (1) and (4) is not the mechanism but the BAR.** (1)
  was a quiet tinted strip a customer could miss without ever choosing to, so a
  permanent dismiss risked retiring a message nobody had read — which is what
  Andrew's report in (2) actually described. (4) is a solid red band that
  bounces *and* pulses: it cannot be missed, so a click is a real decision and
  honouring it for ever is the courteous answer rather than the lossy one.
  **The trade is: harder to ignore, therefore easier to end.** Do not
  re-derive (2)'s reasoning on its own merits — it was written about a bar that
  no longer exists.
  🔴 **All FOUR pieces move together** — `NOTICE_KEY`, the pre-paint script in
  `layout.tsx`, the `html[data-notice-done]` rule in `globals.css`, and the
  button. Any three of them look like a working dismiss while you build them: a
  button without the pre-paint hide pops the bar in after hydration and shoves
  every page down on load, and reading storage in a state initialiser is the
  `blogView.ts` hydration mismatch instead. A mismatched **storage area** is the
  same trap as a mismatched key and fails identically — dismissing appears to
  work and the bar is back on the next page load, for ever, with nothing
  reporting it. Pinned on both halves.
  🔴 **The key is `…_v2`, and the bump is load-bearing.** `_v1` was written by
  (1) during the day it was live, on the earlier wording and the tinted design;
  reusing it would mean the people who dismissed *that* bar never see this one.
  **Bump whenever the MESSAGE changes, not whenever the wording is tidied** —
  a static test cannot tell one from the other, so `siteNotice.test.ts` only
  asserts the key carries a version at all. The judgement stays with the person.
  ⚠️ The component is a client component again (state + a click handler), but
  the bar must still reach the **server-rendered HTML** — that is what the
  pre-paint script buys, and a test asserts `gone` starts `false` with nothing
  reading storage to decide it.
  ⚠️ Padding went back to **`11px 14px 11px 20px`** and the amplitude down from
  8px to **6px**: the × takes that budget, and the text must clear the button as
  well as the bar's edges. Measured worst clearance **8px** (1280) and **9px**
  (320).
  ⚠️ `measure-notice.js` has its dismiss and next-visit columns back, plus the
  ×'s rendered size. **The permanence column opens a second page in the SAME
  context, not a new one** — a `newContext()` wipes `localStorage` and would
  report the bar back on every build, i.e. it would pass against a broken
  `sessionStorage` one. A reload cannot tell them apart either; both survive it.
- 🔴 **IT PULSES, AND THE PULSE ONLY EVER DARKENS.** That is the property that
  makes "something that flashes" safe to ship on this bar. The ground is
  `--forest-text` because white on it measures **6.06:1** while white on the
  logo red is 4.23:1 — under the AA floor for body text, which is what this bar
  is. A pulse *toward* the logo red would therefore spend part of every cycle
  below AA, invisibly, on every page. It is a near-black `::before` at low
  opacity instead, so the measured figure is the **floor** of the effect rather
  than its average: **6.06–6.18:1 at rest, 7.96–8.11:1 at the peak**, read off
  the rendered pixels at 320/390/768/1280. **Do not invert it to "make it
  brighter".**
  🔴 **Slow on purpose: WCAG 2.3.1 forbids more than three flashes per second**
  — a seizure risk, not a taste rule. 1.1s each way is 0.45 cycles a second, and
  `ease-in-out` makes it a throb rather than a strobe. **Do not speed it up to
  make it more noticeable**; the size, the red ground, the bounce and the × are
  where "more annoying" was bought. Pinned by a duration floor.
  ⚠️ **`z-index: -1` needs `isolation: isolate` on the bar.** Without it the
  negative index escapes to the nearest stacking context and the layer paints
  *behind* the bar — the pulse simply does not happen, with nothing on screen
  saying why. `pointer-events: none` for the obvious reason: it covers the ×.
  🔑 **A single screenshot of this bar is now meaningless**, and
  `verify-notice-contrast.js` was rewritten for it: an unseeked shot catches the
  pulse at whatever opacity the clock reached, so both extremes are driven
  deterministically by the same negative-`animation-delay` seek the bounce check
  uses. It also reports whether peak ≥ rest — if that ever inverts, the layer
  lightens and the measured 6:1 has stopped being a floor.
  🔑 **That script's sweep had to be confined to each line's own x-range.** It
  swept the full width of the bar at each line's height, which was harmless
  while the bar held nothing but text and became wrong the moment a **white ×**
  was added at the end: it sampled the glyph's own pixels and reported a
  confident **1.00:1**. Exactly the `.pay-marks` trap `verify-timer.js` records.
- 🔴 **The × is 34px with a filled disc, not a bare glyph** (client: *"a big
  X"*). The version it replaces was 28px, `background: none` until hover, at 75%
  white — and ~99% of traffic is a phone, where there is no hover at all, so it
  was a faint mark with no button around it. **That is the report being
  answered**, so the size and the resting fill are requirements rather than
  styling; both are pinned. Negative margins pull it into the bar's padding so a
  34px control does not make the band taller: phone heights are unchanged at
  **58 / 63 / 63 / 63**, desktop 42 → **44** at 768 and 46 unchanged at 1280.
- 🔴 **What it may say is governed by `taxCopy.test.ts`**: never that tax is
  *included* (prices are pre-tax), never a **named rate** — the rate is the
  province's and spans **5%** (AB/NT/NU/YT) to **15%** (NB/NL/PE), so any figure
  is wrong for most of the country.
  ⚠️ **The outcome claim is the one a customer can check against their own
  receipt.** "About the same" is honest across that ten-point spread — a 12% cut
  lands Alberta ~8% cheaper and New Brunswick ~1% dearer — but **if the
  reduction was under about 10%, it is false for the Atlantic provinces**: drop
  the outcome and state the mechanism alone. Pinned by a test that fails on
  "always", "guarantee" or "lower in every".
- 🔴 **The length was MEASURED and it decided the wording.**
  `scratchpad/notice-candidates.js` swaps each candidate into the real element
  in one page load. The first draft ran to **three lines / 73px at 320–360px**;
  the shipped wording is **two lines / 55px at every phone width**. This bar is
  at the top of every page, so its height comes straight off the opening screen
  — `/shop` spent real work getting the first card to 421px, and this costs
  **37px** of it (measured 458px in production terms; the sandbox reads 537
  because the failed `/api/products` adds its own 79px notice). **Re-measure
  before lengthening it**, the lesson the dispatch countdown already recorded.
  🔑 **"as before" REPLACED "now", and the swap was forced by that measurement.**
  The owner asked for *"…total lands about the same **as before**"* (2026-09-13).
  Added on top of "Tax is **now** added", it measures **three lines / 73px at
  320px** — so one of the two had to go, and this file used to record "now" as
  load-bearing: the word that says something CHANGED, which lets "Prices are
  lower" be read as lower *than they were*. **That reasoning is exactly why
  "now" is the half to drop** — "as before" does the same job more directly, and
  does it on the clause that matters (the total the customer pays, not the
  mechanism). Dropping it costs nothing measurable: 55 / 57 / 44 / 46px at
  320 / 360–412 / 768 / 1280, identical to the wording it replaced.
  ⚠️ **Do not "restore" `now` on the strength of the old note.** Both together
  is the 73px row.
  🔴 **A character cap now guards it** — `siteNotice.test.ts` fails above **87**
  (the measured wording; the owner's literal ask is 91 and is the three-line
  one). It is a **tripwire, not a width**: a count cannot prove a longer string
  wraps, and it is not meant to — it is what forces the sweep to be re-run
  instead of the height being guessed. Re-measure, *then* raise it to what you
  measured. Same rule as `shippingHolidays.test.ts`'s coverage floor.
  ⚠️ **The key was not bumped for that reword, and was bumped to `_v2` for the
  redesign.** Both calls are the same rule: a key exists so a *new message*
  reaches someone who cleared the last one, and the test is whether they have
  **missed** something, not whether the string changed. Nothing can pin it — a
  static test cannot tell a reworded sentence from a new announcement, and a
  comment in `siteNotice.ts` once claimed the test did (same shape as the note
  that claimed a direct table write "triggers the shipped email").
- 🔴 **It STAYS ON SCREEN while scrolling** (owner, 2026-09-13, reversing the
  original call), and **the sticky lives on `.site-top` — the wrapper around the
  notice AND the header — never on `.site-notice` itself.** Sticking the bar
  alone is the obvious way and is broken in the way that hides itself: the
  header is also `top: 0` at z-index 100, so both pin to the same line and the
  header paints straight over the bar. It looks right until you scroll, and then
  the notice is gone — the exact complaint being answered. Offsetting the header
  by the bar's height instead needs a number that changes with wrapping (55px on
  a phone, 44 at 768, 46 at 1280) and so is wrong at some width by construction;
  a wrapper needs no arithmetic.
  ⚠️ **`position: sticky` creates a stacking context whatever its z-index**, so
  everything inside `.site-top` — the header at 100 and the **mobile sheet at
  99, which `Header` renders** — is now capped at the wrapper's 100. The
  `.bottom-nav` at 101 therefore still paints above the sheet, which is the
  documented requirement that keeps Close tappable. **Verified in a browser**
  (`scratchpad/verify-notice-sticky.js`): a hit test at the bar's own
  coordinates after scrolling 1400px returns the notice rather than the header,
  the header sits flush below it (gap 0 at 390 and 1280), and the bottom nav is
  still on top with the sheet open. `position: fixed` descendants are unaffected
  — sticky does not create a containing block for them.
  ⚠️ **Accepted cost: the bar is permanent chrome until it is dismissed.** On a
  phone that is 63px of notice + 56px of header pinned, plus the 58px bottom
  nav — so the × is doing more work than it looks like it is, which is half the
  reason it had to come back at a size a thumb can find. **Switch
  `SITE_NOTICE.enabled` off once the message has done its job** rather than
  relying on every customer having clicked it away.
- 🔴 **A SOLID RED BAND, not a tint** (client via Andrew, 2026-09-13: *"is it
  possible to make the banner bigger and more eye grabbing too"*). A tinted
  panel is this storefront's *quiet* voice — `.ship-compact` and every soft
  callout use it — so at the top of a white page it read as chrome and the eye
  went straight past. Figure and ground are reversed: the red is the band, the
  words are white.
  🔴 **The ground is `--forest-text` (RED_DEEP `#bf2220`), NOT the logo red,
  and that is measured rather than aesthetic.** White on `--forest` is
  **4.23:1** — the trade-off `brand.ts` records as fine for buttons, badges and
  large type and explicitly **not** for body text, which is what this whole bar
  is. White on the deeper red measures **5.95–6.02:1**, read off the rendered
  pixels at 320/390/768/1280 by `scratchpad/verify-notice-contrast.js`. So it
  is the *same* rule the old lead colour followed with figure and ground
  swapped: reach for the deeper shade whenever the red and the words are the
  same pixels. ⚠️ **Do not "correct" this to `var(--forest)` to match the
  logo** — the logo red is right for the button under it and wrong for a
  paragraph on top of it. Pinned both ways (ground is the deep red, ground is
  never `var(--forest)`), plus that the words stay `#fff`: `--ink` on that
  ground is under 2:1 and is what a half-applied revert leaves.
  ⚠️ **Cost, measured:** 320 → **58px** (was 55) · 360–412 → **63px** (was 57)
  · 768 → **48** (was 44) · 1280 → **50** (was 46). The bar is sticky, so that
  comes off the opening screen of every page — `/shop`'s first card goes to
  544px in sandbox terms, ~465 in production.
  🔴 **320px is EXEMPTED from the size rise, and has now paid twice.** 13px
  wraps the message to **three lines / 79px** there against two at 12.5px — 21px
  off the narrowest phone there is, to make type half a pixel bigger. The red
  ground carries "eye grabbing" at that width and costs no height at all. The
  exemption is **≤344px, not ≤359**: 360 fits 13px on two lines and keeps it.
  Both numbers come from `measure-notice.js`; re-measure before moving either.
- **One switch** (`SITE_NOTICE.enabled`) turns it off everywhere. Deliberately a
  code constant rather than an admin screen: `site_content` must not get a
  generic editor again, and the admin nav's vertical budget is spent.
- Pinned by `src/lib/siteNotice.test.ts` (27 tests, **forty-six mutations
  verified** cumulatively). Four browser checks, and each sees something the
  others cannot: `scratchpad/measure-notice.js` (heights, the ×'s rendered size,
  that clicking it works, and that the bar stays gone on a *later* visit),
  `verify-notice-sticky.js` (it stays put, plus a **hit test** at the bar's own
  coordinates, since a rect says where a box *is* and only a hit test says
  whether something is painted over it), `verify-notice-bounce.js` (the
  animation is really running — a typo in a keyframe name is silent — that the
  text at both extremes clears both the bar's edges **and the ×**, and that
  `prefers-reduced-motion: reduce` leaves the bounce *and the pulse* completely
  still), and `verify-notice-contrast.js` (hides the glyphs, screenshots the bar
  and reads the **real pixels** under every line, at both ends of the pulse —
  the figure the choice of red rests on, so it is measured rather than computed
  from the token's hex).
  ⚠️ **Tests here have now been rewritten THREE times**, each time in the same
  change that made them false, per the standing rule — a test asserting removed
  behaviour goes red and then goes unread. Four went when the bar turned red
  (they asserted the tint); six went with the dismiss, becoming absence guards;
  those six came back as presence guards when the × returned. **The property
  being pinned never moved**: the four pieces of the dismiss have to agree,
  whichever way the answer goes. One guard survives every round untouched and is
  the one that matters most — **the age gate still has ITS pre-paint script**,
  which sits directly below the notice's in `layout.tsx` and is a two-line slip
  away from going with it. That failure is silent: everyone who already passed
  the gate simply meets it again on every load.
  🔑 **Five assertions here have now failed on this repo's own prose**, latest
  being `isolation: isolate` — deleting the declaration left the comment that
  explains it, and the guard passed against the mutant. `noComments()` is
  applied before every absence *and* presence check on a CSS or component slice.
  That is the `cron.test.ts` / `dbFallback.test.ts` rule arriving here for the
  fifth time; assume it applies to any new check in this file.

## Per-pack-size out of stock (`products.sold_out_packs`)
Owner, 2026-09-12: *"mark product/pack sizes out of stock"*. Whole-product out
of stock already worked two ways — `products.stock` at 0 and `active = false` —
and neither can say "the 10-pack is gone but the 5-pack is fine", which is the
ordinary case when one size runs out first. `/admin` → Products → Edit → a
**Sold out** tick per row of the pack-price grid.
`2026_09_product_sold_out_packs.sql`.

🔴 **It is a LIST, not a COUNT, and that is the whole design.** `stock` is
inventory arithmetic: the `reserve_stock` RPC decrements it under a row lock and
it is denominated in **units**, so a per-pack count would need its own
reservation path and its own race. This is the much smaller thing the owner
actually asked for — "don't sell this size for now" — so it is a flag set and
cleared by hand that touches no reservation at all. The two compose: a product
can be marked off at 200 while `stock` still governs how many units exist.
- 🔴 **The tile is FADED, not hidden**, and the price stays on it. A size that
  disappears reads as one the store never sold, so a returning customer looking
  for the 30-pack they always buy concludes it was discontinued. Faded it reads
  as temporary, which is what it is — and putting it back on sale is one tick
  rather than retyping a ladder, because **nothing about `pack_prices` changes**.
  `packTiersFor()` therefore *marks* (`PackTier.soldOut`) rather than filtering.
- 🔴 **`priceOrder` refuses it server-side, before `reserveStock`.** Greying a
  tile is a hint to a browser. `pack` is bounded only by the order schema
  (1–1000) and is **never matched against the tier list** — the same hole that
  let `{ qty: 1, pack: 999 }` buy 999 tablets for the price of one — so a
  crafted request can name any size. The refusal also catches the honest case: a
  cart filled before the size came off sale, on a tab left open. Pinned by a
  test asserting the refusal sits *above* the subtotal line.
- 🔴 **`smallestPackFor()` skips sold-out tiers.** Preselecting one loads the
  product page with Add to cart already disabled, on a product that is perfectly
  buyable one tile along — which reads as the product being gone. If *every*
  size is marked it falls back to the first tier so the picker still renders;
  `productAvailable()` is what disables the button.
- 🔴 **`productAvailable()` is now the ONE `inStock` rule**, imported by the
  product page and `ProductCard`. It was the same expression written out twice
  (`p.stock === undefined || p.stock === null || p.stock > 0`) — the shape that
  produced the `trackingUrl()` bug, and adding the sold-out half to one copy and
  not the other would have reproduced it exactly. Pinned.
- **The cart prunes a line whose size went off sale**, through the same
  `partitionAvailable()` that handles a retired product — including the express
  `buyNow` line, which had its own duplicate id comparison and now goes through
  the same call. Without it the customer meets a 400 at the till with the cart
  still showing the item.
- ⚠️ **`dbToProduct` must read `sold_out_packs`** — the third column in that
  mapping whose absence would be silent, after `unit` and `sale_percent`.
  Dropped, every marked size goes straight back on sale: the tile renders
  normally, the order prices normally, and the static fallback carries the field
  inline so no test would notice.
- ⚠️ **`cleanSoldOutPacks` FAILS OPEN** — a malformed entry leaves the size on
  sale. The permissive direction on purpose: a bad value that took a size *off*
  the shelf is lost revenue nobody could trace back to it, while one wrongly
  left on sale shows up the first time somebody orders it.
- ⚠️ **`packStock.ts` must stay import-free**, and `products.ts` imports it —
  so that one import is the only one `products.ts` has. Both are read by the
  product page, the pack picker, `ProductCard` and the cart store, all client
  components. Same rule as `shippingRates.ts` / `shipServices.ts` / `fx.ts`.
- The admin tick lives **in the pack-price grid**, not a section of its own: a
  separate list of quantities would be a second place to keep the same sizes in
  step. Renaming a row carries its mark; removing the row clears it. The handler
  always sends an **array**, never `undefined` — `JSON.stringify` drops
  undefined keys, so unticking the last box would otherwise appear to save and
  change nothing (the `clearableFields.test.ts` rule).
- **Sold out is not Remove.** Remove deletes the price and the customer loses
  the size entirely; this keeps both.
- Pinned by `src/lib/packStock.test.ts` (35 tests, **eleven mutations
  verified**), including the column read, the server refusal and its position,
  the preselect, the fail-open cleaner, the cart prune, the real `disabled`
  attribute, and that the migration seeds no mark.

## Mobile menu sheet (what it may and may not list)
- The sheet Header renders for the tab bar's **Menu** button lists `SHEET_LINKS`
  from `src/lib/nav.ts` — `NAV_LINKS + MORE_LINKS` **minus everything the tab bar
  already carries** (`BOTTOM_NAV_HREFS`: `/shop`, `/cart`, `/account`).
- It used to list all of them plus "My account" and "Cart" buttons, so four rows
  led somewhere already one tap away in the bar the sheet opens from — pushing
  the pages reachable *only* from this menu (Wholesale, Shipping, Terms…) down
  the list. The desktop header still renders both lists whole; it has no tab bar,
  so nothing there is a duplicate. **Shop must stay in `NAV_LINKS`** — the filter
  is applied at the sheet, not at the source.
- **Enforced by `src/lib/nav.test.ts`**, which parses `BottomNav.tsx` and fails if
  its `.bn-tab` hrefs don't match `BOTTOM_NAV_HREFS` exactly. Without that, moving
  or adding a tab leaves the sheet either repeating it or hiding a page nothing
  else on a phone links to — and both look fine on screen. The test strips
  comments first (BottomNav's own prose mentions `/shop`) and asserts it found at
  least three tabs, so a markup refactor can't make it pass by matching nothing.
- Sign in / Create account stay for **signed-out** visitors only: the Account tab
  lands them on sign-in, which isn't the same as offering to register. Gated on
  an `authReady` flag, not on `userEmail` alone — `userEmail` starts `null`, which
  is also what signed-out looks like, so the old code offered "Create account" to
  someone already signed in for as long as the session lookup took.

## Wix review import — ✅ COMPLETE (2026-09-06)

✅ **All 135 published Wix reviews are live, across all 20 products.** Applied by
the owner 2026-09-06; the migration's own notice read **`reviews now: 136 across
20 products`**, which is the 135 plus one pre-existing row (below).
`2026_09_reviews_wix_all.sql`, guarded by `src/lib/reviewImport.test.ts`.

**Consequence worth knowing: ten products publish an `aggregateRating` for the
first time** — including `grape-15` (2402 impressions in the Search Console
export) and seven of the twelve products added on 2026-09-05. Truthfully, from
approved rows, which is the whole point of the standing rule against ever
falling back to `products.rating`.

The batch is **124 five-star, nine four, one two, one one**. The critical ones
are in deliberately, and `reviewImport.test.ts` fails if they vanish: 135 reviews
at a flat 5.00 reads as fabricated, and publishing only the flattering ones is
not what the reviewers wrote.

### How it was captured (better than the per-product batches below)
- **`scripts/wix-reviews-dashboard.js`** captures the JSON the Wix *dashboard*
  fetches under its reviews table — full body, real ISO `createdDate`, Wix's own
  `verified` flag and `foundHelpful` count. **The year-guessing trap below cannot
  apply**: there is nothing to infer.
- **`scripts/wix-review-products.js`** reads the Product column off the rendered
  table, because Wix keys a review to an internal product UUID with no name on
  it. Joined on name + title + body: 135 of 135, 20 of 20 products.
  ⚠️ **Name + title alone is NOT unique** — Adam Schumacher wrote two reviews
  both titled "Great value", on different products. Matching on those two
  attached one to the wrong product; the body is what disambiguates.
- 🔑 **Capturing the catalogue from Catalog → Products returned NOTHING** — that
  page fetches over a transport the fetch/XHR patch never observes, so the result
  was an empty set rather than a partial answer. Don't spend time on it; the
  Product column on the reviews table is the workable route.
- ⚠️ **The dashboard table's text is NOT truncated.** The ellipsis on screen is
  CSS overflow, which does not alter the DOM text — every body matched the
  captured JSON byte for byte. Checked, having first assumed otherwise.

### 🔴 The guard is a ONE-DAY WINDOW here, not an exact `created_at`
The rule stated further down — guard on `(product_id, name, created_at)` — is
right for the per-product batches and **wrong for this one**, for a reason that
will recur on any future import:

**The earlier batches read their dates off the STOREFRONT widget; this capture
came from the DASHBOARD, and the two render in different timezones.** Five
reviews therefore differ by exactly one day (Say on blue-razz-30 and
wild-berry-50, Euphoric Momma on cherry-30, Patrick Bateman on wild-berry-50,
Alli on mojito-15). An exact-date guard inserts those five a second time.

It cannot merge two genuine reviews: no two reviews in the batch share a product
and a reviewer within two days, and the only real repeat — PJ on lime-30 — is
55 days apart. Measured, not assumed.

**Twelve owner replies were dated a day before the review they answer**, the same
skew read the other way. Clamped, since on screen that is the shop replying to a
review that did not exist yet.

**Dates stored are the DISPLAYED date, not the true timestamp.** The capture
carries a full ISO `createdDate` for all 135, but storing it would put every row
an hour or so from the 75 already in the table, and the guard depends on the two
agreeing.

### 🔑 What replaying against a scratch Postgres caught that reading did not
Both of these passed inspection and failed on contact with a database. Do this
for any future import — `initdb` in `/var/tmp` as a non-root user:
- **Parsing the existing migrations by hand found 71 rows; the database produced
  75.** Four rows had a shape the parser missed, so the dedup analysis had been
  reasoning from an incomplete picture the whole time.
- **The closing assertion demanded 136 rows** — the live count — and so **rolled
  the entire import back on an empty database**, breaking the fresh-project
  replay that is the documented recovery path. It asserts 135 now. Exactly the
  class of bug `2026_07_loyalty_points_v2.sql`'s stale seeds were.

⚠️ **One existing row has no counterpart in Wix: Samuel Boileau on cherry-30**
(`2026_08_reviews_cherry.sql`). It is not in the published list any more. Nothing
matches it, so it is left alone — this is why the live count is 136, not 135.

✅ **The photos are in too — 19 files across 16 reviews, 2026-09-08.** Uploaded
to `review-images` by the owner and attached by
**`2026_09_review_photos.sql`**, which she ran and reported done. Recorded on
her word: the sandbox cannot read this database (see Integrations) and cannot
load the live site, so the check that closes it is **opening one product page
with photos and seeing them** — `berry-cherry-15` carries four, `blue-razz-30`
four. If they are missing, the files are not in the bucket: `ReviewImages`
*hides* a tile whose URL fails, so a missing object shows as fewer photos and
never as an error.
- ⚠️ **Six of the nineteen are on products that are `active = false`**
  (`powder-7oh-93` ×4, `fullspectrum-lemonade-15`, `lime-30`). Their reviews
  still render on `/reviews`; there is no product page to see them on. Not a
  fault — don't go looking.
- **The migration only fills reviews with no photo yet.** Some of these were
  attached by hand in August — `2026_08_review_image_url_repair.sql` exists
  because four were live and 404ing — but every image statement in the August
  files is *commented out*, so the folder cannot say which. Filling only empty
  rows makes it correct either way, and a second run does nothing.
- 🔑 **Three photos were matched by judgement, not by name**, and the migration
  says so at the top: Vena reviewed a tablet *and* a powder and the picture is
  jars of powder; Funky Frugal Mom reviewed three products under three
  spellings, so the **capitalisation is the mapping** (don't tidy those names);
  Noah reviewed three and August had already settled his on `lemon-mit-100`.
- **One source photo carried a GPS tag** (Thad's). Every file was re-encoded
  through the same sharp pipeline `/api/reviews/upload` uses, which drops
  metadata — that re-encode is why a customer's coordinates are not now a
  public URL. Never put a review photo in that bucket by any other route.
- 🔴 **Filenames have NO hyphens** and the next batch must not either. See the
  Storage note below: a name with none cannot lose any. `reviewPhotos.test.ts`
  fails the build on a hyphen, on a URL `isOwnReviewImage()` would reject, on a
  photo naming a review the import does not create, and on a `count(*)` in the
  migration's closing assertion (it must be `count(distinct v.id)` — over a join
  carrying one row per *file* it reads 19 against an expected 16 and refuses to
  commit on a correct database; found by replaying against a scratch Postgres).
⚠️ **Pasting images into the chat does not deliver them** — they arrive as
`image.jpg` with the original name stripped, and often do not reach the
filesystem at all. Attach files, or send a **`.zip`** (proven twice now, and
filenames survive inside it). The filename is the entire mapping back to the
review.

### History: the per-product batches (2026-08-16), 75 rows
lime-30 (22 · 4.91), blue-razz-30 (13 · 4.92), berry-cherry-15 (11 · 4.82),
fullspectrum-mint-15 (5 · 4.60 — four imported plus a real review from Kyle. K),
mojito-15 (2 · 5.00), plus `2026_08_reviews_cherry.sql` and
`2026_08_reviews_final_batch.sql`.
Migrations: `2026_07_reviews_fullspectrum_mint.sql`, `2026_08_reviews_berry_cherry.sql`,
`_v2.sql`, `2026_08_reviews_mojito.sql`, `2026_08_reviews_blue_razz.sql`,
`2026_08_reviews_lime.sql`, `2026_08_reviews_cherry.sql`,
`2026_08_reviews_final_batch.sql`.
⚠️ This section previously said "53 reviews across five products" and named six
migrations. It was out of date on both counts — a reminder that a note stating a
row count goes stale the moment anything else writes to the table.

Five things bit during that round, all worth knowing before importing anything else:

- 🔴 **Wix omits the year for the CURRENT year** and prints it ("Dec 17, 2025")
  for anything older, so a bare "Mar 04" is *this* year. The first two batches
  guessed 2025 and were all a year out. The lime-30 page proves it outright — it
  spans both years and shows the year on the 2025 rows only. Before that it was
  inferred from a review rendering as "3 days ago" on 2026-08-15 and "4 days ago"
  on 2026-08-16, both 2026-08-12; a relative date anywhere on a page dates the
  whole scrape, so find one first. `2026_08_reviews_mojito.sql` carries the
  guarded repair for rows already inserted at the wrong year (fixing a migration
  file does nothing to live rows).
- 🔴 **The review list PAGINATES.** Berry Cherry looked like 6 reviews and was 11;
  Blue Raspberry was 13. Click through every page before writing the SQL.
- 🔴 **Filenames uploaded to `review-images` had their hyphens stripped**
  somewhere between the chat client and Storage: `berry-cherry-15-riv-1.webp`
  arrived as `berrycherry15riv1.webp`, so every URL 404'd while the bucket looked
  correct and public. **Name review photos with no hyphens at all** — nothing to
  strip. They still pass `isOwnReviewImage()` (`^[a-z0-9][a-z0-9-]*\.webp$`).
  `2026_08_review_image_url_repair.sql` reconciles URLs against
  `storage.objects` by hyphen-insensitive match, in either direction, leaving
  unmatched URLs alone.
- **Every insert needs a `where not exists` guard, on
  `(product_id, name, created_at)`.** The mint batch shipped with no guard at all
  and silently duplicated its four rows on a second run — the SQL editor reports
  `INSERT 0 4` either way. Use all three columns, not just product and name: PJ
  reviewed lime-30 twice, and on a database where one of those rows already
  exists the two-column guard skips BOTH and loses the other (measured:
  `INSERT 0 20` vs `INSERT 0 21`). On a *clean* run the two behave identically,
  because NOT EXISTS sees the table as it was at statement start — which is why
  this has to be tested with a row pre-seeded rather than reasoned about.
  Names also repeat legitimately across products (Tom, Adam Schumacher, Joel R,
  Funky Frugal Mom / Funkyfrugalmom).
- **Dollar-quote the text (`$rv$…$rv$`) and change nothing inside it.** These
  mix straight and curly apostrophes, emoji, French accents and nested double
  quotes. Typos are the reviewers' own: the first batch was transcribed from
  screenshots and produced ~a dozen errors that had to be caught by hand.
  **Ask for pasted text, never a screenshot.**
- **`verified` is per-review, not a blanket true.** Michelle on lime-30 has no
  Verified badge on Wix — she wrote it between ordering and delivery. The badge
  is a claim about a real purchase; check each row for it.

Verification pattern that worked: replay the migrations against a scratch
Postgres (`initdb` in /var/tmp as a non-root user — `initdb` refuses to run as
root) and check row counts, averages, idempotency on a second run, and that the
stored text compares byte-identical to the source.

## A submitted review is HELD, and the customer is told so (2026-09-27)
Client: *"make sure when customers submit a review they know that it's pending
approval and won't get posted right away"*.
🔑 **The mechanism was never in doubt** — `/api/reviews` has always inserted
`approved: false`. What was missing is that the page did not say so where it
counts.
- 🔴 **The SUCCESS PANEL is the half that mattered and it had nothing.** It read
  *"Thanks for your feedback!"* and stopped. A customer who is only thanked goes
  back to the product page looking for their words, does not find them, and
  reads that as the submission having been lost — or as the shop quietly binning
  a review it did not like. Both are worse than the wait they were never told
  about. It now confirms receipt and says the review is waiting to be approved,
  naming the photos too when there were any.
- 🔴 **The form's line already existed and was in the wrong place, in the wrong
  voice.** *"Reviews are moderated before appearing publicly"*, 12px `--ink-4`
  (the faintest type on the page), **below** the Submit button — so it was read
  after the decision or not at all, and it described what the shop does rather
  than what the customer is about to experience. Above the button now, at
  `--ink-3`, stating the consequence.
- ⚠️ **No date, no turnaround, no promise of publication.** Nothing decides when
  the owner opens `/admin`, and a review can be rejected. Both are promises the
  shop cannot keep, in the one message a reviewer is guaranteed to read.
- Pinned by **`reviewPending.test.ts`** (7 tests, **six mutations verified**),
  asserting the *promise* rather than the wording so a reword is free — plus
  that the public route still inserts `approved: false`, because if that ever
  flipped every sentence above would become a lie while the copy tests went on
  passing.
- ⚠️ `/reviews` has no submit form; the product page is the only surface.

### 🔴 …and the SHOP is told, because nothing else said so (2026-10-30)
Owner: *"Add an email notification to 7ohyea@gmail.com when someone leaves a
review that needs to be approved"*. `notifyAdminOfReview()` at the bottom of
`src/app/api/reviews/route.ts`.
🔑 **Nothing announced one.** The POST inserts `approved: false` — always, and
the test above pins that — so a review sat invisible until somebody happened to
open `/admin` → Reviews. The customer had meanwhile been told it is *"waiting
to be approved"*, so the delay was a promise the shop made and **had no way of
hearing about**. It is not a free wait either: approving is what pays the
review's loyalty point.
- 🔴 **`adminEmails()`, never the literal address.** It resolves `ADMIN_EMAIL`
  — which is where the owner's `7ohyea@gmail.com` lives — shared with the
  new-order alert and the form inquiries, so there is one address to change. A
  hardcoded one fails `contactEmail.test.ts` anyway, and would follow the
  codebase to a future owner.
- 🔴 **It can NEVER fail the submission.** The row is stored by the time it
  runs and the customer's screen is about to say so; throwing would tell
  somebody their review did not send when it did, and they would write it
  again. Its own try, its own report, same response either way.
- ⚠️ **Sent AFTER the insert error check**, or it announces a review that was
  never saved — the owner opens /admin, finds nothing, and reads that as the
  panel being broken.
- ⚠️ **Every customer value is escaped**, the product name included (it is
  admin-editable). That this mail is read only by the shop is not a mitigation;
  it is why it matters, because the reader trusts it.
- ⚠️ **`absoluteUrl()` for the "Open Reviews" button.** A relative path in an
  email resolves against nothing — `emailLinks.test.ts` exists because the
  order email's own Pay button once fell back to the preview origin and sent a
  paying customer to a Vercel login page.
- ⚠️ **The rating is in the SUBJECT**, because it decides how urgently the mail
  gets opened: a one-star needs reading today, a five-star does not.
- 🔴 **The route needed `maxDuration = 30`, and it had NONE.** It ran on the
  platform's 10s default, which stopped being safe the moment this send was
  added to the response path: `sendEmail` retries a 429 three times with up to
  2s of backoff — a real state for this store, which is why that retry exists —
  on top of a catalogue read. Overrun, the function is killed **after** the
  review row is stored, so the customer sees a failure for a review that saved,
  writes it again, and the shop gets a duplicate. Same value and same reasoning
  as `/api/orders`, which learned it the same way; `/api/reviews/upload` beside
  it already had one. ⚠️ `maxDuration` is build output — it needs a deploy.
- ⚠️ **`sendEmail` returns `false` rather than throwing**, so the result is
  read; a refusal reports `review.notify_unsent`, a throw `review.notify`,
  **both `alert: false`** and under separate scopes — `record_error`
  fingerprints on scope + message, so sharing one would merge "the provider
  said no" into "something threw" under a single count.
- ⚠️ `admin_review` is registered in **both** halves of `emailLog.ts` (the
  union and `EMAIL_KIND_LABELS`) and deliberately **not** in
  `ORDER_EMAIL_KINDS` — a review has no order to rebuild it from.
- Pinned by **`reviewNotify.test.ts`** (16 tests, **twelve mutations
  verified**, including the call deleted, moved above the insert check, a
  hardcoded address, the empty-list guard dropped, the comment or product name
  unescaped, a relative link, the send result ignored, the kind dropped, the
  label unregistered, and the catch rethrowing).

## Reviews on the site
- Both views page **five at a time** with `‹ Previous / Next ›` (`ReviewPager`,
  `src/lib/reviewPaging.ts`). Two traps, both handled: the list scrolls back to
  its top on a page change (else Next leaves you mid-page on a phone), and the
  page number is reset by the filter/sort handlers **and** clamped at render —
  page 3 of a list that just shrank to two items is an empty panel with working
  arrows and no explanation.
- `ReviewImages` **hides a photo tile whose URL fails to load**, and drops the
  row if all of them fail. The column holds URLs and a URL can stop resolving for
  reasons the app doesn't control; a broken-image icon on the page whose job is
  to look trustworthy is worse than no photo.
- Review bodies render with `white-space: pre-wrap`, so a reviewer who writes
  paragraphs gets them.

## Saved products (favourites)
- `src/lib/favorites.ts`, a persisted zustand store of **product ids only**.
  Device-local for guests by choice (2026-08-14): favouriting must work for a
  browsing guest, and gating it behind a login turns a one-tap action into a
  signup flow at the moment someone is still deciding.
- **Account-backed since 2026-08-15** (`saved_products` table, `/api/favorites`,
  `src/components/FavoritesSync.tsx`). The device store stays the source of truth
  for what's on screen — the heart fills instantly, offline and for guests alike
  — and the sync mirrors it to the account in the background. Nothing in the sync
  can make saving fail.
  - 🔴 **The merge runs EXACTLY ONCE per account per device, and that's the whole
    design.** First sign-in sends the device list to be unioned with the
    account's, so whatever someone saved as a guest survives the moment they
    register. Every sync after that *replaces* the device list with the
    account's, because a union can't express a removal: unsave on the laptop and
    the phone — which still holds it locally — would push it straight back on its
    next load. The list would only ever grow, with no error anywhere, just items
    returning from the dead. The once-only guard is **`syncedFor` in the store,
    and it must stay persisted** — in memory it resets every reload and the merge
    runs forever.
  - Sign-out **clears the device list** (`signedOut()`). It belongs to the
    account and is safe there; leaving it would show one person's saved products
    to whoever signs in next on a shared device, and the next account's first
    sync would then adopt them as its own.
  - The push sends the **whole list** on every change, so a lost request needs no
    retry queue — the next change re-sends everything. Last write wins between
    two devices, which is the right resolution for a favourites list.
  - `sanitizeIds` drops anything that isn't a catalogue slug. The client sends
    these back to us, so they're attacker-controlled even though the caller is
    signed in, and they end up in `/product/<id>` links. Capped at `MAX_SAVED`
    (200) — the cap is what makes a hostile POST a no-op instead of an unbounded
    write.
  - The route takes **no user id from the body**, only an access token resolved
    server-side; one that could be sent would let anyone read or overwrite
    another customer's list. `saved_products` has RLS on with no policy, like the
    other server-only tables.
  - Merge/sanitize rules are pure functions in `src/lib/favoritesSync.ts` with
    tests, because every way they can be wrong is silent.
  - ⚠️ **The signed-in path could not be verified in the sandbox** — there are no
    Supabase credentials here. What was checked in a browser is that a guest is
    unaffected and that no `/api/favorites` request is made on their behalf.
- **Ids, never product objects.** A snapshot of price/name/image taken when
  someone tapped a heart goes stale silently; the catalogue is the source of
  truth and this is a set of pointers into it. The list drops ids that no longer
  resolve rather than rendering a gap, since a product can be retired after it
  was saved.
- `useIsFavorite`/`useHydrated` carry the mount flag. Persisted state doesn't
  exist during SSR or on first client render, so reading `ids` directly paints an
  empty heart then a filled one and React logs a hydration mismatch. The Saved
  tab renders nothing until hydrated, or the empty state flashes for everyone.
- **The heart sits outside the card's `<Link>`**, not inside it: a `<button>`
  nested in an `<a>` is invalid HTML and browsers recover inconsistently — a tap
  can fire both the save and the navigation. It also calls `preventDefault()` and
  `stopPropagation()`.
- 36px hit area (icon is 18px) because it floats over a tappable card; smaller
  and missed taps land on the product link instead.
- 🔴 **The list lives in ONE place: `/account` → Saved.** There was also a
  standalone `/favorites` page linked from the header's "More" menu, and two
  entry points to one list was the problem — the nav advertised it as a public
  page while the data is per-account and follows the customer between devices,
  so a signed-out visitor followed a site-wide link to a list that existed only
  in that one browser. Removed 2026-08-16: the page is gone, the nav entry is
  gone, and `/favorites` **308s to `/account?tab=saved`** (`RETIRED_ROUTES` in
  `src/lib/redirects.ts`) so a bookmark or an indexed link still lands on the
  list rather than a 404.
  - The Saved tab renders the same store as the hearts, so the tab and the
    filled hearts on the shop grid can't disagree.
  - `/account` reads `?tab=` to pick the opening tab — without it the redirect
    would land on Orders and look like the saves were lost. It's read off
    `window.location.search` in the `useState` initialiser, not `useSearchParams`,
    which would force the whole route under a Suspense boundary; the initialiser
    also runs on the server, hence the `typeof window` guard. No hydration
    mismatch, because nothing renders the tab until `user` is set.
  - `redirects.test.ts` asserts a retired route no longer has a `page.tsx` —
    otherwise the redirect silently shadows a live page and the next person to
    re-add one can't work out why it never renders.
  - **Guests can still save** (the heart, the device store, the merge-on-signup)
    — that path is what makes registering worth something. They just have no
    page listing it until they sign in. Deliberate: making the list an account
    feature is the point of the change.

## Contact address (one source: src/config/site.ts)
- `SITE.contactEmail` is the public address (contact page, wholesale, COA request
  links, chat and admin auto-replies). `SITE.etransferEmail` is the payment
  address shown on the cart and order pages. They are separate fields because
  they answer different questions.
  🔴 **They DIVERGED on 2026-10-09** and this note used to end "both are
  `7ohyea@gmail.com` today". Contact is still that; payment is now
  `support@emberpeaks.ca` (since 2026-10-25), the e-Transfer deposit address —
  see the e-Transfer bullet under Payments for the full story, including the two
  crypto surfaces that were reading the wrong one. **The rule: money goes to
  `etransferEmail`, messages go to `contactEmail`.** It is not inferable from
  either name, and they were interchangeable for long enough that the next
  reader will assume they still are.
- 🔴 **Neither is the address mail is sent FROM.** That is `RESEND_FROM_EMAIL`
  (Vercel env), and it must sit on a domain we can DKIM-sign — **you cannot send
  as `@gmail.com`**, Google's DMARC policy makes receivers reject it. Pointing it
  at Gmail doesn't redirect mail, it stops mail arriving. `replyTo` already
  carries `contactEmail` on outgoing mail, so a customer hitting reply reaches the
  inbox regardless of the From line.
- **Enforced by `src/lib/contactEmail.test.ts`**: it scans every `.ts`/`.tsx`
  under `src/` for email literals and fails on any outside the config, with a
  short allow-list (form placeholders, Resend's `onboarding@resend.dev` fallback,
  `@example.com`). The address had been hardcoded in seven files, so changing it
  once meant changing ten lines — and a missed one leaves a dead address on a page
  nobody notices until a customer writes to it and gets nothing back.

## Brand red (one source: src/config/brand.ts)
- **`#df413f` — the logo red, chosen by the owner 2026-08-14.**
  ✅ **Confirmed against the vector source 2026-09-12, and the old discrepancy
  is explained.** This note used to read: *"sampling `public/logo-mark.png`
  gives `#de403f` as the modal value (95% of red pixels); `#df413f` is one step
  off that on two channels, below the threshold of vision, and is the value the
  owner picked, so it's the recorded one."* That treated a real mismatch as a
  matter of the owner's preference. `brand/Light.svg` declares
  `.cls-2 { fill: #df413f }`, so **`#de403f` was never a second red** — it was a
  rasterisation artifact of the PDF-render-and-hand-cut pipeline that made the
  old PNGs, and the owner's figure was the true one all along. Re-rendered from
  the vector, the disc measures `#df413f` at 71.6% (the old file: `#de403f` at
  71.0%, same method).
  🔑 The reusable part: **a colour sampled from a raster is evidence about that
  file, not about the brand.** Go to the vector before recording a discrepancy
  as a decision.
- **`RED` and `RED_ON_DARK` hold the same value today.** This shade works on
  white (4.23:1) *and* on near-black (4.59:1), which `#8f1320` never did — it was
  2.11:1 on near-black, effectively invisible, which is why two values existed.
  Both names stay so a future contrast fix to one ground doesn't have to be
  untangled from the other's call sites.
- ⚠️ **Accepted trade-off: 4.23:1 is under the 4.5:1 AA floor for normal-size
  text.** It clears the 3:1 threshold covering large text, buttons, badges, icons
  and borders — nearly all the red here. What it doesn't clear is *small* red text
  on white: the `19+` label, eyebrow labels, inline links. This was raised and the
  shade chosen anyway, in favour of matching the logo exactly. **Don't "fix" it by
  changing `RED`** — that's the brand.
- ✅ **The remedy that note anticipated now exists: `--forest-text` (`#bf2220`,
  i.e. `RED_DEEP`), red for SMALL TEXT and only for that** (added 2026-09-09).
  Measured off the rendered pixels: `--forest` is **3.61:1** on `--forest-tint`
  — worse than on plain white, because the tint darkens the ground — and
  `--forest-text` is **5.18:1** there. First call site is `.ship-compact-time`,
  the dispatch digits on /shop and the product page, which are 13.5px and are
  the one thing on that strip a customer has to read.
  ⚠️ **It is NOT a second brand red.** Use `--forest` for buttons, badges,
  borders, icons and large type — those clear 3:1 on the logo shade and must
  keep matching the logo. Reach for `--forest-text` only when the red *is* the
  words. It is deliberately not overridden under `[data-theme="restraint"]`:
  that theme's accent is blue, a "deeper red" means nothing there, and nothing
  sets it.
  🔑 **Measure, don't assume, when red sits on a tint.** The figure everyone
  quotes (4.23:1) is red on **white**; every `--forest-tint` panel is a
  different, slightly worse ground, and the two get conflated.
- 🔴 **It had drifted into four different reds across 48 places in 16 files.**
  The site ran `#8f1320` while every transactional email used `#a4122b`, a
  visibly different red — email clients strip CSS custom properties, so the
  emails couldn't read `--forest` and someone hand-wrote a near-match. Nobody saw
  it; a page and an email are never on screen together. Also hid as
  `rgba(143,19,32,…)`, which a hex-only search reports as clean.
- **`brand.test.ts` fails the build if a fifth red appears.** It scans every
  `.ts/.tsx/.css` for red-ish hexes *and* rgb triplets, asserts `--forest` still
  equals `RED`, and asserts `RED_RGB` matches `RED` channel for channel (two
  spellings of one colour, hand-edited, and a wrong triplet only shows as a
  subtly off-hue glow). `abs(g-b) < 30` separates a red from the warning amber
  `#a05208`, which must keep reading as a warning.
  ⚠️ **It skips `src/config/brand.ts` itself** (and its own test file) — that is
  where the reds are *defined*, so a mutation planted there proves nothing.
  Mutation-test it in an ordinary file under `src/`. Verified 2026-09-12:
  `#e04140` (one step off the brand), `#a4122b` and `#8f1320` (both historical
  drifts) all fail the build.
  ⚠️ **Known boundary: a crimson outside the hue window is not caught** —
  `#e11d48` has `|g-b| = 43` and passes. **Widening the window to 50 was tried
  and is worse**: it immediately flags `#cf9061`, a legitimate tan in
  `globals.css`, because oranges start entering the window — which is precisely
  what the 30 exists to keep out. The guard is calibrated for what it is for,
  *the brand red drifting into near-misses*, and both reds that actually
  happened are inside it. Leave the threshold alone.
- Deliberately outside the brand family, allow-listed with reasons: `#c0392b`
  for destructive admin actions (deleting an order must not look like a brand
  button), and the `PRODUCT_COLORS` sampled from actual tablet photographs.

## Product page: the dispatch timer sits in a DIFFERENT place per breakpoint
Client, 2026-09-11: *"on PC, the timer could go on top of the pack sizes box on
the product page so it's more visible, or closer to the add to cart button, just
somewhere near where people have to look while placing an order"*. On a desktop
the info column is tall enough that the top of it is a full screen above the
pack tiles, so the timer was read — if at all — long before it could affect the
decision it exists to hurry. It is now the first thing inside the purchase card,
directly above **Choose your pack** (measured at 1280: timer at y=418, pack grid
at y=494).
- 🔴 **The phone keeps its own position, and that is not an oversight.** The
  same client asked for the timer "up top" on 2026-09-09, and there the info
  column *follows the photo*, so the top of the column is already right beside
  the product. Moving it on both breakpoints would have undone that ask.
- **Two render sites, one visible at a time** — `.product-ship-top` and
  `.product-ship-buy`, swapped at `min-width: 769px`. Two mounted instances of
  **one component**, so there is still a single clock implementation and the two
  cannot drift into different promises about the same parcel; a second copy of
  `computeCutoff` is the thing `shipCutoff.test.ts` has always forbidden, and
  that is unchanged.
- ⚠️ `display: none`, never `visibility`/`opacity` — a hidden-but-laid-out copy
  reserves 34px of empty box at every width, which is the shape of the AnimateIn
  bug (content occupying height it is not drawing in).
- `shipCutoff.test.ts` asserts **both halves** of the swap. A rule that hides
  the desktop copy without showing the other takes the timer off the product
  page entirely at one width, and nothing in the markup would look wrong.
- 🔴 **"ships in 1 business day" was REMOVED from the line under Buy it now**
  (same message): *"that might imply that it's not going to ship that day or
  it's only going to take a day to arrive"*. Both readings are wrong and they
  pull in opposite directions — one undersells the same-day cutoff the timer on
  the same screen promises, the other promises a transit time no carrier here
  guarantees. It now reads "Discreet packaging · age verified at delivery".
  ⚠️ The other "1 business day" strings in `src/` are about **reply** times
  (`/contact`, `/wholesale`) and order processing on `/checkout/success`, not
  dispatch speed. They were left alone; don't sweep them out on a grep.

## Product page layout (three grid children, not two)
- `.grid-2col-product` holds **three** children: `.product-gallery` (col 1 row 1),
  `.product-info` (col 2, spanning both rows), `.product-details` (col 1 row 2).
  The details tabs moved out of the info column on 2026-08-14 because the space
  under the image was dead on desktop while the tabs sat far down the right.
- 🔴 **`grid-template-rows: max-content 1fr` — the `1fr` is load-bearing.**
  `.product-info` spans both rows and is taller than gallery + details, so its
  surplus height is distributed across the tracks it spans. With both tracks
  `auto` that surplus landed in row 1, opening a **231px dead gap** between the
  image and the tabs at ~920px wide. `max-content auto` did **not** fix it —
  both are *intrinsic* sizing functions and both still take a share. A flexible
  track does fix it: per CSS Grid §12.5 an item spanning a flexible track is
  excluded from intrinsic track sizing, so row 1 stays the image's height and the
  surplus falls into row 2 below the tabs. Measured 231px → 30px (the row-gap).
  The mobile block resets `grid-template-rows: auto`, since nothing spans there.
- **Placement is explicit `grid-column`/`grid-row`, deliberately not `order`.**
  Source order is gallery → info → details, which is already correct for the
  single-column mobile layout (image → buy → details); `order` would have
  reshuffled mobile too and pushed "Add to cart" below the tab content, on the
  breakpoint carrying ~99% of traffic. The mobile block **must** reset
  `grid-column/grid-row` to `auto` or all three pile into column 1 row 1.
- **The gallery is no longer `position: sticky`.** It can't be: sticky needs
  travel inside its containing block, and the gallery's grid area is now only as
  tall as itself. `.product-sticky` was removed rather than left inert.
- Verified at 1280 and 390: desktop puts details at x=52 below a gallery ending
  at y=779; mobile orders gallery(151) → rating(523) → info(589) → details(1895).

### The buy row (`.buy-row`: quantity · Add to cart · Save)
- **Save is a square icon button on the end of the row** (2026-08-15). It was a
  labelled pill centred under "Buy it now", where it read as a third call to
  action competing with the two real ones. Icon-only, so the saved state is
  carried by the fill — outlined heart unsaved, solid amber saved — plus
  `aria-pressed`. `FavoriteButton`'s `inline` variant became `row`; `card` (the
  one floating on shop tiles) is unchanged.
- 🔴 **Three controls in that row is tight on a phone, and the failure is
  silent.** `.btn` is `white-space: nowrap` and `.btn-primary` is
  `overflow: hidden`, so a label too wide for the button is **clipped** — the
  page looks fine and the total just loses its last digits. Measured at 390px:
  "Add to cart · $3.50" wanted ~140px and had 126px.
- Fixed in three layers, and the third is the only one that actually holds:
  `≤560px` trims the gaps and the side padding, `≤400px` also drops the button to
  14px, and `≤560px` sets `white-space: normal` so the label **wraps instead of
  clipping**. Trimming padding buys a fixed number of pixels while the label's
  width depends on the *price* — "Add to cart · $2800.00" (200 × Spearmint) still
  overran the trimmed button. Wrapping is the only rule that can't be outgrown.
- Accepted: at 360px the ordinary label takes two lines (62px tall). Fitting it
  needs ~16px more, which only comes out of padding that's already minimal.
  Wrapping is legible; clipping a price is not.
- The stepper and the row moved from inline styles to `.qty-step` / `.buy-row`
  **because inline styles outrank a media query** — the breakpoints above cannot
  reach padding written in a `style={{}}`.
- No touch target shrank: Save is 48px wide and matches the row's height (which
  grows with the max-quantity note, and with a wrapped label).
- The mobile `StickyBuyBar` deliberately has **no** Save — it carries the buy
  action only, and a fourth control there would squeeze out the price.

## Product rating display
- The stars under the product image come **only from `reviewsData`** — the
  approved rows in `reviews`, via `/api/reviews?product_id=`. With no reviews it
  renders five empty stars and "Be the first to review", which is a true
  statement rather than a rating.
- ⚠️ **Never fall back to `products.rating` / `products.reviews`.** Those are
  seeded marketing values (e.g. 4.8 from 47 reviews) and publishing them as
  review markup is snippet spam — it costs the whole site's rich results. Same
  rule as `aggregateRating` in the JSON-LD.
- There is **one** rating display, not two. It used to sit beside the title; it
  moved under the image rather than being duplicated there.
- 🔴 **The reviews and the catalogue are SEEDED FROM THE SERVER (2026-12-21).**
  The page loaded reviews only in an effect, so the server HTML of every product
  page said *"No reviews yet. Be the first."* beside JSON-LD giving the real
  rating (4.9 from 13 on cherry-30), and `/reviews` served *"Loading…"*. Google
  runs the JavaScript; most AI crawlers do not. The related rail also started
  from the bundled `PRODUCTS`, so every product page's HTML linked retired
  products (`mojito-15`, `fullspectrum-mint-15`…) that only redirect.
  `product/[id]/layout.tsx` now reads the live catalogue and
  `readProductReviews()` and passes both through `ProductSeedProvider`;
  `reviews/layout.tsx` (now `force-dynamic`) does the same through
  `ReviewsSeedProvider`. The client effects still refresh afterwards.
  ⚠️ **A failed server read seeds `null`, never `[]`** — an empty seed would
  print "No reviews yet" on a product that has thirteen. `/api/reviews` reads
  through the same functions in `reviewsServer.ts`, so the first paint and the
  refresh cannot disagree. Pinned by `reviewSeed.test.ts` (nine mutations
  verified).
  ⚠️ **Building here:** Google Fonts is blocked from this sandbox, so `npm run
  build` fails on `next/font/google` with a clean tree. The change was verified
  by temporarily swapping the three fonts to `next/font/local` (reverted before
  commit): full Turbopack build with type-check, then the e2e suite, 20/20.
- 🔴 **The review reward was unearnable until 2026-08-15.** Approving a review
  awards points only if `reviews.email` resolves to an account
  (`userIdForEmail`), and **the review form never collected an email** — it asks
  for rating, name, role and comment. So `email` was always null, the lookup
  always returned null, and `awardReviewPoints` was silently skipped for every
  review ever submitted. Nothing failed; the points just never appeared.
  Fixed by attaching the signed-in account's own email on submit. The customer
  is asked for nothing extra — we already know it if they're signed in — and a
  guest still sends none, since there is no account for points to land in.
  ⚠️ **Points arrive on APPROVAL, not submission.** A review that is submitted
  and never approved earns nothing, which is correct but looks identical to this
  bug from the customer's side. Unapproving or deleting an already-approved
  review takes the point back — see the review clawback under Loyalty points.
- **The review-reward note has two versions, by sign-in state** (2026-08-15).
  A signed-in customer sees "You'll earn N points … once your review is
  approved"; a guest sees "Earn N points for a review — but you'll need an
  account to collect it" with a link to create one. Telling a guest they'll earn
  points would simply be false: loyalty is account-holders only and the award is
  matched to the account owning the review's email.
  ⚠️ **This needed the access token.** The product page posted an empty body to
  `/api/loyalty`, which returns `signedIn: false` for *everyone* — so before
  this, a logged-in customer would have been told to create the account they
  already had.
- **The review form states the reward** (added 2026-08-14): "Earn N loyalty
  point(s) ($X off) once your review is approved." Three conditions are spelled
  out because all three are real and stating fewer would be a half-truth —
  points land on **approval** (`awardReviewPoints` runs from the admin approve
  action, not on submit), they go to the **account matching the review's email**
  (loyalty is account-holders only, so a guest review earns nothing), and the
  line hides entirely when loyalty is off or the reward is 0.
  The number comes from `reviewPoints` on `/api/loyalty`, **not hardcoded**, so
  changing it in /admin changes the promise on the page. Verified across four
  config states by stubbing the endpoint (the sandbox has no DB credentials, so
  the note is correctly hidden there).
- **`/reviews` carries the same reward line**, in both the populated and the
  empty state, from the same `/api/loyalty` field.
- 🔴 **The guest version of that line never rendered until 2026-08-15.**
  `loyaltySchema` required `token`, and a guest has none — so the product page's
  call came back **400**, loyalty read as disabled, and the line meant for people
  *without* an account was hidden from exactly them. The route already treats an
  unresolvable token as signed-out, which is the right answer for a guest; the
  schema was simply stricter than its own handler. `token` is optional now, with
  a test. Worth remembering twice over: **a zod schema can fail in the direction
  of rejecting valid traffic**, and **stubbing the endpoint to verify UI hides
  precisely this** — the earlier check stubbed a valid payload, so the note
  rendered in the test and never in production.
- **The shop grid shows the same rating** (added 2026-08-15). `ProductCard`
  reads `useReviewSummary()` — one `/api/reviews?summary=true` call shared by
  every card via a module-level cached promise, because the component renders a
  dozen times per page across `/shop`, `/`, `/cities/[city]` and the rails, and a
  fetch inside it would be a dozen identical requests.
  - Same rule as everywhere else: **approved review rows only, never
    `products.rating` / `products.reviews`.** A card with no reviews shows
    nothing — not "no reviews yet", which on a grid of thirteen is noise.
  - The arithmetic is shared with the product page's `aggregateRating` via
    `src/lib/reviewAggregate.ts`. Two implementations would eventually round
    differently and publish 4.6 to Google while showing 4.7 on the page.
  - ⚠️ **The rating row is a FIXED 18px, not a minimum.** Ratings arrive after
    mount on a statically prerendered grid, so unreserved space means rated cards
    jump when they land. At `minHeight: 16` the 11.5px label's own line box came
    to 17px and grew the card by a pixel — which in a CSS grid re-sizes the whole
    row. Measured as four cards moving; `height: 18` + `lineHeight: 1` is zero.
- **`src/components/Stars.tsx` is the only star component** (extracted
  2026-08-14). There were two, and they disagreed: the product page drew empty
  stars as outlines, `/reviews` filled them solid grey.
- **Display mode renders the true fraction**, via a filled row clipped to
  `starFillPercent(value)` over an outline row. Both old copies used
  `Math.round`, so a 4.5 average showed **five full stars** beside the text
  "4.5". Flooring would understate instead; clipping needs neither. ⚠️ **Don't
  pre-round at the call site** — `/reviews` passed `Math.round(avg)` and
  cancelled the fix out until that was removed too.
- **Interactive mode is keyboard-operable.** It used to put `onClick` on bare
  `<svg>` elements, which take no focus and answer no key — so the review form's
  *required* rating could not be set without a mouse, making the form
  unsubmittable by keyboard. Real `<button>`s now, labelled "N stars", with
  `aria-pressed` on the chosen one. Verified: focus "4 stars", press Enter, the
  fourth reports `aria-pressed="true"`.
- **`/reviews` resolves product names from the live catalogue**, not just the
  built-in `PRODUCTS`. A review on a product added through /admin previously
  matched nothing and lost its name and link with no error.
- 🔴 **Checkout failures used to render under the Full name field.** Every
  server and network error was written to `errors.name`, so the stock 409
  ("Only 3 left of …") appeared beneath the name input — marking a valid name
  invalid, and to a screen reader it *was* a name error. There's now a separate
  `formError`, rendered in a `role="alert"` beside the Place order button, which
  is where the customer is looking; field errors sit above and are often off
  screen on a phone. Failing validation also sets it ("Please check the
  highlighted fields above"), because otherwise pressing the button appeared to
  do nothing. Verified with a stubbed 409: the alert carries the stock message
  and the name field is clean.
- **The cart explains the redemption cap instead of clamping silently** (fixed
  2026-08-14). `applyPoints()` accepts whatever is typed and `effectivePoints`
  clamps it to `min(balance, floor(redeemableSubtotal / redeemRate))`, so
  entering 100 points on a $40 order quietly applied 40 and gave a smaller
  discount than asked for — noticed, if ever, at the moment of paying. The cap is
  now stated under the input (with the usable count for this order) and, when a
  request is clamped, the applied row says how many of the entered points were
  used and why.
- **The cart's loyalty maths matches the server exactly** — checked, not assumed:
  `pointsToEarn` uses `subtotal − discount − pointsDiscount` (excludes shipping
  and tax, like `awardOrderPoints`), and the redemption cap is computed against
  `subtotal − discount`, which is precisely what `priceOrder` passes to
  `quoteRedemption`. The one divergence is the VIP tier multiplier, which the
  cart doesn't apply — harmless while tiers are off, and it would *understate*
  the earn, never overstate it.
- **The account page's loyalty card states how to earn** (added 2026-08-14). It
  showed a balance and a referral code, so the two other ways to earn — spending
  and reviewing — were invisible to the person most likely to act on them. Each
  line reads its figure from the live config and hides when that figure is 0, so
  it can't promise something /admin has switched off. The dollars-per-point
  figure is `Math.round(1 / earnRate)`.
- **The 50% redemption cap is stated there too.** It was only enforced at
  checkout, where a customer with a large balance discovers it as a surprise.
- ⚠️ **The loyalty card can't be rendered in the sandbox** — it's gated on
  `supabase.auth.getSession()`, and there are no Supabase credentials here, so
  stubbing `/api/loyalty` isn't enough. Its logic was verified by evaluating the
  conditionals directly; the rendering itself needs a signed-in account on the
  live site.
- **It is a readout, not a control** (changed 2026-08-14). It was a `<button>` in
  a bordered pill that switched to the Reviews tab, and it read as "leave a
  review" — a different action, which belongs in that tab. Now a plain `<div>`
  with `role="img"` and an `aria-label` carrying the rating, no border and no
  hover, so nothing suggests it is pressable. The empty state says "No reviews
  yet" rather than "Be the first to review", for the same reason.

## Product images
- In `public/products/*.webp`, stored **cropped to the photo's own edges** — no
  white border in the file. Sizes vary by photo (828×465 … 828×828); that's
  intentional, `object-fit: cover` uses each one's aspect to fill the tile.
  Tiles are square (`ProductCard` 1:1, `object-fit: cover`, no padding).
- They were previously letterboxed onto a uniform 900×900 canvas at 92% width.
  That's why cards looked padded, and why **switching `contain`→`cover` appeared
  to do nothing**: a square image in a square tile fits exactly, so the two
  render identically and the file's own white border stays visible either way.
  Fix padding by trimming the FILE, not with CSS padding or a `transform: scale`.
- If you re-process images, note there are two different bboxes. The **photo
  rectangle** (crisp edge against pure #fff, threshold ~6) is what to crop to.
  The **pill** is a different, much harder detection — a plain white-difference
  bbox pulls in the grey drop-shadow, and a strict threshold clips light/yellow
  pills. Cropping to the photo rect avoids that problem entirely.
- **Six of them shipped with their cut-out background flattened onto black**
  (`grape-15`, `mit-95`, `mit-fullspectrum-43`, `powder-7oh-77/83/93`). They were
  masked to transparency and then written as 3-channel WebP, so the transparent
  region became pure black — black wedges around the tablet or the pile on the
  shop grid, the product page, and the storage blog card. They also carried
  neon-yellow, green, cyan and flat-black rectangles along their right and bottom
  edges: encoder debris from whatever did the original cutout.
  Repaired by **`scripts/fix-cutout-backgrounds.mjs`** (three passes: border
  flood over near-black, largest-blob plus colour tests for the debris, then a
  bounded halo/fringe erosion). It is idempotent and skips a clean file, so it's
  safe to re-run over the whole folder. Read the comments before changing a
  threshold — several are set where they are because a looser value visibly
  chewed holes in the pale powders.
- ⚠️ **Overwriting a product image in place does not visibly update until the
  Next image optimiser cache is cleared.** `/_next/image` keys on the source
  path, which didn't change, so the old derivative keeps being served. Locally:
  `rm -rf .next/cache/images`. A fresh deploy is expected to rebuild it, but that
  is unverified from this sandbox — if a repaired photo still looks wrong in
  production, this is the first thing to check, not the file.

## Blog: the admin-authored path
- Posts come from `blog_posts` via `/api/blog` (list) and `/api/blog/[slug]`
  (article), each falling back to a `STATIC_POSTS` copy of the six posts that
  ship in the codebase when the table is empty or unreachable. That fallback is
  also what makes the sandbox and the Playwright run deterministic.
- **Two things used to be hardcoded and quietly excluded admin-written posts.**
  Both are fixed; the shape of the mistake is worth remembering, because the
  page renders fine either way and nothing goes red:
  - The category chips were a fixed array that didn't include `General` — which
    is exactly what the new-article form defaults `cat` to. A post created with
    the defaults appeared under All, vanished the moment any chip was clicked,
    and had no chip of its own to get it back. Now derived by
    `blogCategories()` (`src/lib/blogCats.ts`): shipped categories keep their
    familiar order, invented ones append after, unused ones drop off. The
    selected chip falls back to All if it stops existing when the real posts
    land.
  - "Keep reading" on an article was `STATIC_POSTS.slice(0, 3)`, so an
    admin-written post never appeared there and every article linked only back
    to the six built-ins. It now reads `/api/blog`, without gating the article's
    own loading state on it.
- Verified in a browser with the `/api/blog` response intercepted to inject an
  admin-shaped post — chip appears and filters, uploaded image renders, and the
  post shows up in Keep reading. Worth repeating that trick for anything on this
  path: with no database in the sandbox the static fallback hides exactly the
  bugs that only affect DB-backed posts.

## Blog article images
- `/admin` → Blog → Edit → **Article image**, same uploader as products.
  Before this, the picture at the top of an article came only from `BLOG_IMAGES`
  in `src/lib/blogImages.ts` — a hardcoded map keyed by post id — so a post
  written in `/admin` had no entry, silently used the default photo, and could
  not be changed without a developer and a deploy.
- Stored in `blog_posts.img` (`2026_08_blog_post_image.sql`). **Nullable on
  purpose**: NULL means "not chosen" and falls back to the id-keyed map, so the
  six posts that ship in the codebase keep their pictures on a fresh database
  without a backfill.
- Resolution order is `blogImage(id, img)` → chosen · map · default. A **blank
  string counts as unset** — the field's Remove button writes `''`, and `??`
  alone would return it and render a broken image. Covered by
  `blogImages.test.ts`, which also asserts every entry in the map points at a
  file the repo actually ships.
- `blogImages.ts` is now imported by the **admin page (a client component)** for
  the list thumbnail, so like `upload.ts` it must stay free of `node:` imports.
  Enforced by the shared grep test in `upload.test.ts`.
- **`/api/admin/upload` takes a `scope`** (`products` | `blog`) and requires that
  section's permission, so a blog-only admin can upload and a products-only one
  can't. It checks that the caller holds *at least one* upload scope before
  parsing the multipart body — the exact permission is in the body, and nobody
  should get 5 MB of parsing for free. One bucket for both: same kind of object,
  and a second one would need creating, making public, and adding to
  `remotePatterns`.

## Blog cover images for the imported posts (`2026_08_blog_cover_images.sql`)
- **All 39 imported posts landed with `img` NULL**, deliberately — their Wix
  covers were on `static.wixstatic.com`, which dies with that account. But NULL
  falls through `blogImage()` to the six-entry `BLOG_IMAGES` map, none of the 39
  ids are in it, so **every one of them rendered `DEFAULT_BLOG_IMAGE`**: the
  index was 39 copies of the same photograph. Backfilled by
  `2026_08_blog_cover_images.sql`.
- The generic pass takes each post's **first in-body image**, which after the
  rehost is an object in our own `product-images` bucket. It is matched
  `.supabase.co/storage/v1/object/public/…` rather than any `https://` src, and
  that narrowing is the point: **four posts carry a single 147×147 blurred
  `static.wixstatic.com` thumbnail** (Wix's author avatar, not an illustration),
  and stretching one across a 3:2 card looks worse than the shared default it
  replaced. Those four are named one at a time above the generic pass, with
  brand photography from `public/`.
- The first body image sits 8–59% into the article, never at the top — so the
  article page's hero is not adjacent to the same picture in the body, and
  nothing needed removing from the body. (`dropLeadHero` already stripped the
  real Wix hero at import time; it was never stored.)
- Every statement guards on `coalesce(img, '') = ''`, which does two jobs: it is
  what makes the file safe to re-run, and it stops the generic pass from
  overwriting the four hand-written rows (and any cover the owner later picks in
  `/admin`). `''` and not `is null` — the field's Remove button writes `''`, and
  a row blanked on purpose should stay blank.
- The file carries **no SQL comments**. It gets pasted into the Supabase editor,
  and a `--` line explaining how to run it was once pasted along with it. All the
  commentary lives here instead.
- Checked by `src/lib/blogCovers.test.ts` — static, no DB. It replays the
  migration's own pattern over the four import migrations and asserts 39 posts,
  39 **distinct** images, every one on a host `remotePatterns` accepts (or a
  local path), and that the four hand-written ids are exactly the ones with no
  usable body image. If somebody later adds a real illustration to one of those
  four, that last check fails and the hand-written row should go.

## 🔴 A picture on someone else's host renders NOTHING, silently (2026-09-28)
Andrew: *"none of the article cover photos are showing up for some reason"*.
🔑 **`next/image` refuses a host missing from `remotePatterns` BEFORE it
fetches** — `/_next/image?url=…` answers **400 `"url" parameter is not
allowed`** — so the `<img>` renders perfectly while pointing at a 400, and the
reader gets a broken icon. Measured against an allowed and a foreign host, not
inferred.
- 🔴 **The ARTICLE IMAGE arrives from a webhook, so nobody chose it and nobody
  knew to look.** `/api/blog/ingest` stored BabyLoveGrowth's own CDN url
  verbatim. `rehostHeroImage()` in `src/lib/blogHero.ts` now copies the bytes
  onto our `product-images` bucket before the row is written.
  ⚠️ **Not by widening `remotePatterns`**, which is the smaller diff and the
  wrong answer: it hotlinks a third party for ever — the bill this project
  already paid when all 80 Wix blog images had to be rehosted off
  `static.wixstatic.com` in a hurry — it points our optimizer at somebody
  else's origin, and it makes every future publisher a config change.
  ⚠️ Best-effort by construction: every path returns **null**, never throws,
  because losing a cover must not reject an article that is otherwise fine.
  `ref` is the **storage-key hint the caller builds** (`blog-<slug>`), not an id
  the function reads — one bucket holds covers and product photos, and the
  prefix is what keeps them apart.
  🔴 **A FAILED copy KEEPS THE ORIGINAL ADDRESS on the row** (fixed 2026-09-28,
  the same day it shipped). The route wrote `parsed.post.img = await
  rehostHeroImage(...)`, so a failure stored **null** — destroying the only
  thing that makes the real picture recoverable, and turning a fixable article
  into a permanent brand photo with nothing on any screen able to say what it
  should have been. Kept, the page renders **identically** (`canRenderImage()`
  still refuses the foreign host, so it shows the brand photo either way) and
  /admin → Blog → Edit can finish the copy. **That is what made the bulk repair
  button removable**; pinned in `blogHero.test.ts`, mutation-verified.
- 🔴 **`canRenderImage()` in `upload.ts` is the ONE predicate**, read by
  `blogImage()` and `ProductCard`. That is what fixed the posts **already in the
  database** on deploy, with no re-ingest: a value that cannot render falls
  through to the brand photo instead of a broken icon.
  ⚠️ Distinct from the looser `isUsableImageRef()` beside it. This one answers
  *"will `next/image` serve this?"* — https, `*.supabase.co`, and the public
  storage path — and nothing else.
  ⚠️ `ProductCard` had the same latent fault and nobody had reported it: the
  admin image field accepts a **pasted** value, so a foreign product photo was a
  broken tile rather than the placeholder.
- 🔴 **THE WARNING IS THE FIX; the button is the convenience.** `/admin`'s 56px
  preview is a plain `<img>` with no `remotePatterns` rule, so it loads a
  foreign picture *perfectly* — the editor looked right while the site did not,
  which is how three published articles went coverless. `ImageField` now says so
  on `!canRenderImage(value)`, and offers **"Copy it onto our storage"**.
- **The import is a JSON body on `/api/admin/upload`**, not a second route: one
  resource ("give me an image at a url we serve"), so the permission check, the
  `SCOPES` allowlist and `ensureBucket` stay in **one** copy. Multipart means
  "here are the bytes", JSON means "copy this address".
  🔴 **A null from the rehost is a REFUSAL here (502), never an ok.** It is
  deliberately best-effort for the *webhook*; on a button somebody pressed,
  answering ok with the old value back is indistinguishable from the button
  doing nothing — on the one control whose whole job is to fix a silent failure.
  ⚠️ It makes an outbound request to a caller-supplied url. What bounds it:
  an admin permission for the scope **before** the fetch, https only, one 8s
  timeout, a 25 MB ceiling, and sharp must decode the bytes as an image.
  ⚠️ **The admin panel must never import `blogHero.ts`** — it reads the service
  key and imports `sharp`, and `/admin` is a client component. Pinned.
- 🔑 **The already-stored urls are still intact**, because the render fix only
  changed what is *drawn*. So an ingested article's real cover is recoverable by
  opening it in /admin → Blog → Edit and pressing the button; uploading a file
  wins over both, as it always did.

### ⏹ The backlog button is GONE — removed 2026-09-28, the day after it shipped
`/admin` → Blog carried **"Copy cover photos onto our storage"**, with
`src/lib/blogCoverFix.ts` and `/api/admin/blog/covers` behind it: one press
walked every article whose cover sat on the writing tool's own CDN and copied
it onto ours. The owner ran it and reported the backlog cleared — *"I already
copied the images can we now remove the button?"* — and it is deleted rather
than left in place.
🔑 **A control that does nothing on every press is a control whose next failure
nobody believes.** It could only ever have work to do for articles stored
before the ingest started copying hero images, and there are none left. What
replaced it is two paths that never need remembering: the **ingest copies every
new cover itself**, and `ImageField` **warns on a picture we cannot serve and
offers to copy that one**.
🔴 **Widening `remotePatterns` remains DECLINED and is not the reason it went.**
It is four lines and it makes the blog's pictures permanently dependent on an
account nobody here controls — the bill this project already paid once on
`static.wixstatic.com`. **Do not re-propose it.**
⚠️ **Recover it from `8b94557` if a bulk run is ever needed again** (a second
publisher, or a batch stored while the rehost was failing). Four things in it
were right and should come back with it: an **empty `img` is not broken** and
must never be touched (`''` is what the field's own Remove button writes, and
`blogImage()` answers with the id-keyed map); a **failed copy leaves the row
alone** — now a property of the ingest itself, see above; a **failed read is a
500**, never "every cover is already fine"; and it lived on its **own route**,
because POST to `/api/admin/blog` inserts the body straight into `blog_posts`
and a flag separating "make a post" from "repair the covers" is one mis-shaped
request from being the wrong operation.

- Pinned by `blogHero.test.ts` (20 tests) and `imageImport.test.ts` (15 tests,
  **ten mutations verified**). Browser check:
  **`scratchpad/verify-image-import.js`**, which reads the **request body that
  leaves the browser**.
  ⚠️ Two traps in it, each of which reads as the Blog tab being broken: the
  admin fetches **`/api/admin/blog`**, not the public `/api/blog`, so stubbing
  the wrong one lets the catch-all answer `{}` and the list renders empty; and
  Playwright tries the **last-registered** route first, so the
  `**/api/admin/**` catch-all must go in before the specific stubs.
  ⚠️ One assertion in `blogHero.test.ts` was **rewritten in the change that
  made it false**, per the standing rule: it required the literal
  `parsed.post.img = await rehostHeroImage(…)`, i.e. it **pinned the
  mechanism** — and that exact spelling is the null-on-failure bug above. The
  property (whatever the copy returns is what lands on the row) is unchanged
  and still checked.

## 🔴 STORED XSS: the sanitiser emitted what it could not PARSE (2026-12-07)
Found by a security audit, **confirmed executing in real Chromium**, now fixed.
`sanitizeBody` in `wixImport.ts` walks `TAG`, a regex, and for everything
between matches it did `out += src.slice(…)` — **raw**. The article body renders
through `dangerouslySetInnerHTML` at `blog/[slug]/page.tsx:90`.
🔑 **`TAG` cannot match a tag containing an ODD NUMBER OF QUOTES.** Its
attribute part is `(?:"[^"]*"|'[^']*'|[^>"'])*?` — the quoted alternatives each
need a *closing* quote, and `[^>"']` cannot consume one. So
`<img src="x" onerror=alert(1) title=">` matches nothing, falls to the raw
`slice`, and reaches the page verbatim. **The tag allow-list, the attribute
allow-list, `DROP` and `safeHref` are all irrelevant on that path — none of them
ran.** Verified before the fix: `handlers executed: [ 'EXECUTED on …' ]`.
🔴 **It was REACHABLE with no login.** `/api/blog/ingest` sanitises and
**auto-publishes** (see the section below — that is a deliberate decision), so
the sanitiser was the only thing standing between a webhook payload and script
on the storefront's own origin, under its own cookies.
- **The fix is `escapeText`, and the property is stated rather than patched**:
  *no `<` reaches the output that this function did not write itself*. Both
  `src.slice` sites — the between-matches one **and the tail** — go through a
  `text()` closure. Patching `TAG` would be an arms race with a regex; escaping
  what it could not parse ends the class.
- ⚠️ **ONLY `<` is escaped. Not `&`, not `>`, and both omissions are
  deliberate.** The 39 imported articles are full of `&nbsp;` / `&#8217;` /
  `&amp;`, so escaping `&` renders `&amp;nbsp;` as visible text in every one of
  them. And `>` cannot open anything, while leaving it keeps `wrapTables`,
  `wrapOrphanText` and `tidy` matching the output they are written against.
- ⚠️ A tag-shaped `<` surviving to `text()` warns **`malformed-tag`**. It is
  inert now, but it renders as visible markup mid-article, so somebody should
  see it. Prose like `a < b` does **not** warn.
- 🔴 **A CSP CANNOT CLOSE THIS, and the headers added the same day do not.**
  `script-src` carries `'unsafe-inline'`, which permits inline **event
  handlers** as well as inline `<script>` — so an injected `onerror=` runs
  regardless. Dropping `'unsafe-inline'` needs a per-request nonce, which takes
  ~130 prerendered pages dynamic. **`escapeText` is the fix; do not read the CSP
  as a second layer under it.**
- ⚠️ **It protects FUTURE ingests and `/admin` saves only.** Stored articles are
  not reprocessed. The sandbox cannot read this database, so whether any stored
  row carries a malformed tag is unchecked.
- Pinned by `wixImport.test.ts` (9 new tests, 81→91, **five mutations
  verified**), including the odd-quote payload inert, the **tail** slice on its
  own, entities surviving (`&amp;` must not become `&amp;amp;`), and a
  whole-output property check that every `<` names an allow-listed tag.
  ⚠️ One mutation "survived" until the substitution was re-applied with an
  anchor assertion — the shell escaping was wrong and **the mutant never
  landed**. *Check the mutant applied before believing a survivor.*

## 🔴 Security headers: there were NONE (2026-12-07)
Measured off the live edge, not inferred: `/robots.txt` and `/admin` carried
only Vercel's own `strict-transport-security`. **No CSP, no `X-Frame-Options`,
no `nosniff`, no `Referrer-Policy`, no `Permissions-Policy`** — so `/admin`'s
login was framable by any site. All five are now set on `/:path*` in
`next.config.ts`.
- 🔴 **`frame-src 'self' blob:` is LOAD-BEARING and its loss is silent.**
  `labelPrint.ts` fetches the carrier PDF through our own proxy, makes a Blob
  and points a hidden iframe at the `blob:` URL — which is the whole reason the
  admin session token never goes in a query string. Drop `blob:` and the label
  is still **bought**; only printing stops, with nothing on screen saying why.
  Verified in a browser that `frame-ancestors 'none'` does not block it.
- ⚠️ **`connect-src` / `img-src` must keep `*.supabase.co`** — the browser talks
  to Supabase directly for auth, so losing it breaks sign-in for every customer.
- 🔑 **The guard's regexes are bounded to each directive's own STRING LITERAL
  (`[^"]`), never `[^;]`.** The directives are separate array entries and the
  `;` exists only in `.join("; ")` — so `frame-src [^;]*blob:` runs on into
  `worker-src 'self' blob:` and **passes with `blob:` gone from frame-src**.
  Mutation-verified: that spelling survived; `"frame-src[^"]*blob:"` catches it.
  *Slice to the boundary you mean*, in a CSP as everywhere else.
- ⚠️ **The `/_next/static` `X-Robots-Tag: noindex` rule must survive.** A
  catch-all header block is exactly the edit that displaces it, and it is the
  only thing keeping the client chunk — which inlines `SITE.etransferEmail` —
  out of a search index. Pinned, along with the standing ban on closing it with
  a robots.txt `Disallow: /_next/`.
- 🔴 **`nosniff` made an existing 404 AUDIBLE and broke the e2e suite.**
  `next start` has no `/_vercel/insights/script.js` and serves its 404 as
  `text/plain`; with nosniff the browser refuses it and `failOnPageErrors` sees
  a console error. **Production is fine** — measured off the live edge, which
  serves it as `application/javascript; charset=utf-8`. Filtered in
  `checkout.spec.ts`, scoped to that one path **and** the MIME-type reason:
  a nosniff refusal of a script of OUR OWN is a real fault. **Do not widen it
  to `/Refused to execute/`.**
- Pinned by `securityHeaders.test.ts` (9 tests, **eleven mutations verified**).

## 🔴 The second security round — six findings (2026-12-21)
The audit of 2026-12-07 reported these and they were left unfixed pending a
decision. All six are closed. Each was **re-verified against the live site or
the current code first** — two were wider than the audit recorded.

### 1. Customer text became MARKUP in every email — `fill()` escaped NOTHING
`emailTemplates.ts`. The `{{placeholder}}` substitution behind every customer
email did no escaping at all, and three hand-built blocks interpolated raw
beside it. The values are the customer's own **name and shipping address**,
typed at checkout, plus a **carrier and tracking number typed by hand in
`/admin`** whenever an order is fulfilled without buying a label.
🔑 **Wider than the audit said.** It named `addressLine` in `orderEmails.ts`;
the actual hole was one level up, so it covered all eight templates.
- 🔴 **The TYPE is the guard — `rawHtml()`, not a list of field names.**
  `fill()` escapes every plain string and the only way to emit markup is to
  wrap it. A name allow-list is the hand-written list standing next to the
  code it checks, and adding a name to it silently widens trust. **Forgetting
  to wrap renders visible tags — ugly, obvious and SAFE. The opposite mistake
  is now impossible.** Exactly four call sites wrap, and a test fails on a
  fifth.
- ⚠️ **`addressLine` is held as PLAIN TEXT and escaped where it enters HTML**,
  never at construction: it leaves by two doors and escaping it early
  double-escapes the template path — `Côte-d&amp;#39;Azur` in the one email a
  customer checks their own address on.
- ⚠️ **Escaping `&` is correct inside an `href`.** A browser decodes `&amp;`
  back when following the link, and `emailText.ts` decodes entities for the
  plain-text part, hrefs included — checked, not assumed.
- 🔴 **The admin preview had its OWN one-line `fill`** that skipped the
  escaping, so a test send could render raw what the real send escaped. Both
  go through the shared one now; a test bans a second copy.
### 2. `/api/content` served the e-Transfer BANK PASSWORD to anyone
🔴 **Measured live before deleting**: an unauthenticated 200 carrying
`etransfer_security_answer`, `etransfer_security_question`, every loyalty rate
and all page copy. **Nothing in the codebase called it.** `/api/payment-info`
is the sanctioned route for those three keys, is scoped to them and documents
why it is public, and `/about` reads `site_content` server-side directly — so
deleting lost nothing.
⚠️ The guard is the **rule**, not the one file: no public route may select
`site_content` unscoped. That table holds the loyalty rates, the chat settings
and the payment password together, so any unscoped public read leaks all three.
### 3. `/api/admin/blog` wrote the request body straight into the table
`.insert(body)` and `.update(fields)` — and `blog_posts.body` renders through
`dangerouslySetInnerHTML`. `/api/blog/ingest` has sanitised since it was built
and **this door never did**, so the storefront's protection against stored XSS
depended on which route an article arrived by. The `blog` permission is
grantable to staff and is part of the Marketing role.
- 🔑 **The invariant is "no HTML reaches `blog_posts.body` unsanitised"**, and
  a test walks every writer to that table rather than checking one route.
- **Columns are allow-listed** against the panel's own `DbPost`, pinned both
  ways — a field in one and not the other fails silently in both directions.
  **`id` is settable on create only**: it is the post's public URL.
- ⚠️ Sanitising is **idempotent** on stored bodies (pinned), or opening a post
  in the editor would quietly reformat it — a far quieter bug than the one
  being fixed.
### 4. Three public routes returned PostgREST's own message
`/api/reviews`, `/api/reviews/helpful`, `/api/orders` POST. The database names
the table, the column and the constraint that refused — a free schema readout
for anyone probing. They `reportError` now and answer generically; the detail
is on `/admin/dev` → Errors. **Admin routes keep their messages**: a debugging
aid for the owner, and worth nothing to someone who already holds a session.
⚠️ **A refused checkout must still say "Nothing has been charged"** — told only
that something went wrong, a customer assumes the money left and does not retry.
### 5. `/api/reviews/helpful` had no rate limit
Its only friction was a cookie **it sets itself**, so anything not keeping
cookies was never slowed. Its own bucket, not `review`'s — sharing would let
tapping *helpful* spend the budget needed to post a review. The cookie stays:
it stops an honest double-tap, the limit stops a loop.
### 6. The three comparisons gating /admin used `===`
The session token's **HMAC signature**, and the owner and developer passwords.
`===` stops at the first differing byte, so the answer's timing measures how
much of the secret is right. `verifyPassword` has used `timingSafeEqual` since
it was written; the sites that actually gate the panel never got it.
🔑 **`safeEqual` HASHES both sides**, which is not a flourish:
`timingSafeEqual` throws on a length mismatch, so the obvious
`a.length === b.length && …` has to short-circuit — and that leaks the length
of `ADMIN_PASSWORD`. A SHA-256 digest is always 32 bytes.
⚠️ Remote exploitation is hard and that is **not** the reason to fix it: it is
three lines, and "hard over today's network" is not a property of the code.

Pinned by `emailEscaping.test.ts` (16), `publicSurface.test.ts` (16) and
`adminAuthTiming.test.ts` (10) — **thirty mutations verified**.
🔑 **The strongest check is the rendered email, not a source grep.**
`emailEscaping.test.ts` renders a real order with a hostile name, address and
note and reads the output. It catches `fill` reverting, the address reverting,
*and* the two escapes that were already correct.
⚠️ **Two of my own guards SURVIVED the first run**, both the standing lessons:
`/error:\s*\w*[Ee]rror\.message/` **cannot match a dotted path** like
`cur.error.message`, so pasting that exact line back passed; and *"nothing has
been charged"* was asserted over the whole file while POST has **two** 500
exits, so deleting it from one left the other satisfying the match. Both now
slice to the boundary they mean.
⚠️ **Two existing tests were rewritten in the change that made them false**,
per the standing rule — `reviewNotify.test.ts` pinned
`if (error) return NextResponse.json` and `shippedEmail.test.ts` pinned
`${carrier || 'the carrier'}`. Both **pinned a spelling**; both properties are
unchanged and still checked.

## 🔴 EVERY ingested article PUBLISHES ITSELF — nothing holds one (2026-09-28)
Owner, of the writing tool: *"it used to auto publish them but now I have to
click publish on the admin panel"* → **"1. Published itself"**; then, of the
claim check built with it, **"No need for filter"**. Two decisions hours apart,
both hers. `/api/blog/ingest` wrote a draft unconditionally before either.
🔑 **The safer rule was withdrawn for a reason worth recording, because it will
look like a regression to the next reader.** Holding every article cost a human
read per article; nobody knew a click was outstanding, so they piled up
**invisible to Google** — and an article nobody reads is not protected by a
rule, it is just unpublished. **This has now moved twice; do not re-derive the
block from first principles and reinstate it.**
- 🔴 **`bannedClaims()` still RUNS — it just no longer blocks.** It is a smoke
  alarm, not a lock. An SEO tool writing about 7OH tablets reaches for
  "lab-tested" as a matter of course and that claim is **FALSE here** (only the
  powders are — see WHERE THE TESTING ACTUALLY HAPPENS).
  ⚠️ **Do not delete it as now-pointless.** `testingCopy.test.ts` guards the
  repo and can say nothing at all about a row arriving over HTTP, so this is
  the only thing that can see such a claim at all; without it the failure is a
  live page nobody ever hears about. Mutation-verified against exactly that
  deletion.
- 🔴 **THE ALERT IS NOW THE ENTIRE SAFEGUARD — `blog.ingest.claim`, on
  `SHOP_ALERT_SCOPES`.** The page is live by the time anyone reads the mail,
  nothing on any screen distinguishes that article from a good one, and the
  tool will not say it again. Same shape as `shipping.delivery.problem`, and it
  is a job for whoever works /admin rather than a developer — the fix is a
  sentence. The sanitiser-only row beside it stays `alert: false`, or the one
  row that means something is buried under ones that do not.
  ⚠️ The **title is in the message** deliberately: `record_error` fingerprints
  on the message, so each article gets its own row and its own mail, while a
  re-sent copy of the same one still dedups to one.
  ⚠️ **Being ON that list is asserted BACKWARDS as well as forwards.**
  `adminRecipients.test.ts` checks every scope on the list is a real alerting
  call; nothing checked that this scope is on the list, so deleting the entry
  **survived the first mutation run**. Off the list it is an ordinary developer
  row and `ERROR_ALERT_EMAIL` can send it to `off`, silently.
- 🔴 **`claims` is kept SEPARATE from `warnings`.** `warnings` also carries
  sanitiser notes ("an unknown tag was unwrapped"); alerting on the combined
  list would email about every stray `<pre>`.
- ⚠️ **The payload's own `status` is the ONE thing that withholds publication**
  (`draft`/`pending`/`scheduled`/…) — and it can never grant it. A tool marking
  an article unfinished is not asking to be second-guessed.
- ⚠️ **The response reads `published` back from the WRITE**, not from what the
  route meant to write. Reporting our own intent is the same failure as the old
  unconditional `'draft'`, in the other direction.
- Pinned by `blogIngest.test.ts` (40 tests, **nine mutations verified**).
  ⚠️ One `describe` block has been **rewritten twice in one day**, each time in
  the change that made it false — *"never published automatically"* → *"clean
  publishes, flagged is held"* → *"every article publishes itself"*. What
  survived both is the property that matters: a banned claim is still detected
  and still alerts. Only its power to withhold the article is gone.

## Google Analytics 4 + Search Console (`src/lib/analytics.ts`)
Owner, 2026-09-28: *"Can we add search console and GA4?"* — the immediate
reason being the writing tool, which reads traffic from **both** and so
reported nothing at all for this store. Two env vars, **inert until set**:
`NEXT_PUBLIC_GA_ID` and `GOOGLE_SITE_VERIFICATION`.
- 🔴 **The id's SHAPE is checked, and that is the whole safety property.**
  Three values reach that field in practice and only one works: `G-…` (GA4),
  `UA-…` (Universal Analytics — stopped processing data in 2023, so it loads a
  script, sets cookies and collects **nothing**, with no error anywhere) and
  `GTM-…` (Tag Manager, a different snippet, silently inert). A wrong value is
  **worse than none**, because nobody would look again for weeks. Refused, the
  site stays in the state the owner can see.
- 🔴 **`GoogleAnalytics` renders `null` unless the id validates**, so an unset
  or mis-pasted variable leaves the page byte-for-byte as it was. Measured in a
  browser against **two real builds** — `NEXT_PUBLIC_*` is inlined at BUILD
  time, so setting it in the shell that starts `next start` does nothing and a
  check that skipped the rebuild would report the component broken.
- ⚠️ **`afterInteractive`, never `beforeInteractive`.** ~99% of traffic is a
  phone and this store already overlays an age gate on a first visit; a
  third-party script in front of hydration is a real cost paid by every visitor
  for a number nobody reads in real time.
- ⚠️ **Not `SITE.tracking`**, which exists and could hold the snippet. That is
  a *code* change, so switching analytics on would need a developer for a value
  the owner reads off a Google screen. Both need a redeploy either way; who can
  do it is the difference. The generic hook stays for anything else.
- ⚠️ **Search Console's `<meta>` is the SECOND-BEST route.** A **Domain
  property** verified by DNS covers apex *and* `www` — which matters here:
  every ranking URL in the exports is on `www.7ohyea.ca` while the sitemap and
  every canonical commit to the apex, so a URL-prefix property treats the
  other host's traffic as outside itself. The tag exists because it needs no
  registrar access. It comes from `metadata.verification`, **never** a
  hand-written `<meta>` — that is a second, duplicate tag, the trap `layout.tsx`
  already paid for with the viewport.
- 🔴 **The PRIVACY POLICY moved in the same change**, and must move again if GA
  is ever switched off. It said analytics came "through our hosting provider"
  and that there were no persistent tracking cookies; GA4 makes both false.
  Sections 1, 4 and 6 now name it, and the "Last updated" date moved — section
  8 promises material changes are dated, so a stale date is the one factually
  false sentence a privacy policy can carry about itself.
### 🔴 WHICH GA4 PROPERTY — there are TWO, and reading the wrong one looks like no traffic
Switched on 2026-09-29 and then "traffic is not showing up" for three days
(Andrew, Kristine). Nothing was broken. **BabyLoveGrowth was connected to the
other property.**
- ✅ **`NEXT_PUBLIC_GA_ID` = `G-N9K8L94B93`**, live since **2026-09-29 05:23
  UTC**, verified in the served HTML on `7ohyea.ca` rather than inferred. It
  belongs to GA4 property **`7ohyea.ca` · Overcooked Media ·
  `properties/556399416`** — **this is the live store.**
- 🔴 **`7ohyea.com` · Google Ads Account · `properties/508311848` is the OLD
  WIX-ERA property.** ~14.9K users from 22 April, and it **stops dead at the
  cutover** (~7–12 September). It is the storefront's real history — the
  volumes match today's — but it describes a site that no longer exists. **Not
  deleted, just elsewhere**; that is what made switching the dashboard the
  cheap fix rather than repointing the site at it.
  🔑 **The tell, if this ever recurs: zero organic.** Reading the dead property
  showed **18 users in 7 days, Direct 78% / Organic Search 0**, against
  **1,524** on Vercel for the same dates. A store ranking #1 for its head terms
  does not get zero organic in a week — that reads as "wrong property", never
  as "no traffic".
- ✅ **Search Console is `sc-domain:7ohyea.ca`, the DOMAIN property**, which is
  correct and covers apex + `www`. ⚠️ A `https://7ohyea.ca/` **URL-prefix**
  property also exists and must not be used: every ranking URL in the exports
  is on `www`, which a prefix property on the apex treats as another site.
- ⚠️ **GA4 captures ~58% of Vercel's count and that is NORMAL — do not "fix"
  it.** 371 against 635 over the same three days. Vercel counts at the server;
  GA4 is a JS tag and loses ad-blocked, Safari/Brave and bounce-before-load
  visitors, which bites hardest on the ~99% mobile traffic here. **Vercel
  answers "how many", GA4 answers "from where".**
- ✅ **Ecommerce events BUILT 2026-10-23** — see "GA4 ecommerce" below. Key
  events are still a GA dashboard setting (star `purchase`).

### GA4 ecommerce (`gaEcommerce.ts` browser, `gaPurchase.ts` server — 2026-10-23)
Andrew's brief: no sale had reached GA4 since the cutover; only automatic
events arrived.
- **Browser**: `view_item_list` (/shop, after the live catalogue lands),
  `view_item`, `add_to_cart` (both product buttons, and the cart's +),
  `remove_from_cart` (✕ and −), `view_cart`, `begin_checkout` (arriving at the
  checkout step), `add_shipping_info` (when the quote settles), and
  `add_payment_info` (at Place order, with `payment_type`).
  🔑 **One item per cart LINE: `price` = PACK price, `quantity` = packs**, size
  in `item_variant` ("100-pack", "1 g"), so items reconcile to `value`.
  🔴 **Queued until `gtag` exists** — the bootstrap is `afterInteractive` and
  mount effects run before it; sent bare, `view_item`/`view_cart` were lost.
- 🔴 **`purchase` is NEVER fired from the browser, for ANY method — the brief
  assumed card is paid at checkout and it is NOT here.** Every order, card
  included, is placed `pending` and paid afterwards on Square's page or by
  hand. So `purchase` goes **server-side via the Measurement Protocol in the
  orders PATCH, on the TRANSITION into `paid`** (`gaEventFor`), and leaving
  paid (refund, cancel, "Not paid") sends a `refund`. Bulk mark paid goes
  through the same PATCH. Never in the browser at placement: that would count
  every abandoned Square tab as revenue.
- ⏭️ **INERT until `GA4_API_SECRET` is set in Vercel** (GA → Admin → Data
  streams → 7ohyea → Measurement Protocol API secrets). Unset: nothing sent,
  nothing reported. Failures report `ga4.purchase` / `ga4.refund`, `alert:
  false`; bounded at 3s; never fails the PATCH.
- **Attribution**: `/api/orders` reads `_ga` and `_ga_<id>` cookies (never the
  body) into `orders.ga_client_id` / `ga_session_id` — ✅
  **`2026_10_order_ga_ids.sql` APPLIED 2026-10-23** (owner ran it; "Success. No
  rows returned"; recorded on her word). Only orders placed AFTER that carry
  the ids. If it is ever missing, the write fails silently and the purchase
  goes with a stand-in client id derived from the order number (stable, so its
  refund joins it): revenue counts, the channel reads as Direct. Never in the
  INSERT.
  Both `_ga_` cookie formats are parsed (`GS1.` and `GS2.…s<id>`).
- **No personal data**: province + city only, as the brief asked. The privacy
  policy section 1 now says so.
- 🔴 **GA configures ONLY on `7ohyea.ca`/`www` and never on `/admin`/`/api`**
  (`gaSnippet`): `vercel.app`, previews and localhost are disabled. The one way
  past it is **`?debug_mode=true`**, which configures in DebugView mode — so
  testing works on production itself. `GaRouteGuard` disables it on a client
  navigation into /admin. A **preview BUILD renders no tag** (`VERCEL_ENV=preview`;
  `GA_ALLOW_PREVIEW=1` overrides). ⚠️ **An UNSET `VERCEL_ENV` is allowed** — one
  Vercel checkbox must not silently remove GA from the live site.
  ⚠️ Local testing: `/product/[id]` renders on demand, so `NEXT_PUBLIC_GA_ID`
  must be in the `next start` env too, not just the build's — otherwise the
  product page carries no tag and it reads as the events being broken.
- Pinned by `gaEcommerce.test.ts`. Browser check:
  `scratchpad/verify-ga.js` (reads `window.dataLayer`; stub googletagmanager).
- Pinned by `analytics.test.ts` (20 tests, **fourteen mutations verified**).
  Browser check: **`scratchpad/verify-analytics.js`**, run against both builds
  (`EXPECT=on` / `EXPECT=off`).
  ⚠️ One assertion here **survived its first mutation**: `/Google Analytics/`
  over the whole privacy file is satisfied by the mentions in sections 4 and 6,
  so deleting it from section 1 — the sentence that actually describes what is
  collected — passed. It slices to that section now. **Slice to the boundary
  you mean.**

## Blog index: Tiles / List (`src/lib/blogView.ts`)
- The toggle beside the sort control. Thirty-nine articles is past the point
  where a three-across photo grid is the only sensible shape.
- **Both branches map the same `rest` array to the same hrefs.** The choice is
  presentation only — it can't change which posts are on the page, and the
  server-rendered HTML carries every link either way. That matters here: the
  index is the main internal path to all 39 imported posts.
- State starts at `'tiles'` (the server-rendered layout) and adopts the stored
  choice **in an effect**. Reading `localStorage` in the initialiser would render
  one layout on the server and another on the client, which React 19 reports as
  a hydration error rather than a preference. `parseBlogView` returns **null**
  for an absent key, so a reader who never touched the toggle causes no setState
  and no extra render.
- `readBlogView`/`writeBlogView` swallow everything. A browser set to block site
  data throws on `getItem` itself, not just on write, and an exception there
  takes the whole index down — much worse than showing tiles.
- `.blog-list-row` uses `minmax(0, 1fr)` for the text column. A bare `1fr`
  resolves to min-content, so a long title makes the column wider than the card,
  whose `overflow: hidden` then clips it with nothing to scroll — the same trap
  the mobile blog grid and the admin tables both hit.
- Below 700px the row stays a row (that's why you'd pick it); the **thumbnail**
  shrinks to 110px and the date/read-time is dropped, not the title.

## Blog categories hide themselves (`categoriesAreUseful` in `src/lib/blogCats.ts`)
- **The chips and the badges are hidden while every post shares one category.**
  All 39 imported Wix articles came in as `General` — the admin form's default,
  since Wix's own categories weren't in the export — so the filter row was two
  chips selecting the same 38 posts and a `General` badge sat on every card
  telling the reader nothing. **A label every item carries is not a label.**
- **Derived, not a setting.** The moment one post is given a different category
  in `/admin`, the chips and every badge come back on their own. There is
  nothing to remember to switch on later, and nothing to switch off again if the
  categories are cleared. If you're tempted to add a `blog_categories_enabled`
  row to `site_content`, this is why there isn't one.
- A blank category does **not** count as a second one. Otherwise clearing a
  single post's category would light up a row whose only options are All and
  General. Whitespace is trimmed for the same reason the chips trim it.
- **Five render sites, all gated**: the index's featured card, tiles and list
  rows; the article page's header and its "Keep reading" cards. Missing one
  leaves a lone `General` on a page that hides it everywhere else — checked by
  `blogCats.test.ts`, which counts `tag-lab` spans against gated ones in both
  files rather than naming line numbers.
- The article page judges it against **the whole blog** (`categoriesAreUseful(all)`),
  not the three neighbours it shows. Against `more`, three same-category
  neighbours would hide a badge the index is showing.
- Two layout details that only appear when the badge is gone: the chip row's
  **wrapper div stays** (the row is `space-between`, and dropping the first child
  pulls the count, layout toggle and sort control leftwards), and the mobile rule
  hiding the date/read-time is scoped `.blog-list-meta:has(.tag) .mono`, so it
  doesn't empty the meta row while leaving its margin behind.

## Blog index: paging, 10 a page (`src/lib/blogPaging.ts`)
- Thirty-nine posts made the index a very long scroll — thirteen rows of
  photographs in tiles before the newsletter card at the bottom.
- **The pager's controls are real `<Link>`s to `/blog?page=N`, and the server
  renders that page for itself.** That is the whole SEO story: this index is the
  main internal route to all 39 articles, and a pager built from
  `<button onClick>` is invisible to a crawler — the 28 articles listed only on
  pages 2–4 would lose their only internal link from here.
- `goToPage` intercepts a **plain** click and pages in React instead, because
  the reader's category and sort live only in client state and a real navigation
  would throw them away. Modified clicks (⌘/ctrl/shift/alt, middle button) are
  left alone — intercepting those is how a link stops behaving like a link.
- The URL is rewritten (`history.replaceState`) **only when nothing is filtered
  or re-sorted**, since only then does `/blog?page=N` describe what's on screen.
  `replaceState` and not `pushState`: without a `popstate` handler, pushState
  gives a Back button that changes the URL and nothing else.
- **Every page self-canonicalises** — page 2 → `/blog?page=2`. Pointing them all
  back at `/blog` is the well-worn way to tell Google the other pages are
  duplicates, which is how the articles listed only there stop being crawled.
  `pageHref(1)` is the bare `/blog`, so there's no `/blog?page=1` competing with
  it, and an out-of-range `?page=99` clamps to the last page *and* canonicalises
  there rather than minting a new indexable URL. Verified by calling
  `generateMetadata` against a 39-post stub: 1→/blog · 2→?page=2 · 4→?page=4 ·
  5, 99→?page=4 · junk→/blog.
- **The featured post is discounted from the count on both sides**
  (`posts.length - 1` on the server, `rest.length` in the component). It's the
  hero above the grid on every page, not one of the ten cards; counting it puts
  an eleventh slot on page 1 and leaves the last page one short.
- `clampPage` runs **again in the component**, not just on the server. A
  category chip can shrink four pages to one while the reader is on page 3, and
  a shared `?page=4` can outlive an unpublished post.
- `pageNumbers` never elides a *single* page — a gap costs the same width and
  can't be clicked. The first version rendered `1 2 … 4` for four pages; a test
  caught it.
- All of it is pure functions in `blogPaging.ts` with no React, because the page
  number is decided in two places that must agree, and off-by-one paging only
  shows up on the last page with a count nobody tested.

## Wix blog import — ✅ DONE (2026-08-29)
**All 39 posts and all 80 images are in this project. The blog no longer depends
on Wix or on anyone else's infrastructure.** What happened, in order:

1. `scripts/wix-blog-fetch.js` in the owner's browser saved all 39 post pages
   (the RSS feed is summary-only — one meta-description sentence per post and no
   `content:encoded` — and caps at 20 items anyway).
2. `scripts/import-wix-blog.mjs --keep-slugs` converted them; the four
   `supabase/migrations/2026_08_blog_import_wix_*.sql` files were run by the
   owner.
3. `scripts/rehost-blog-images.js` moved all 80 distinct images into this
   project's `product-images` bucket and rewrote every article link.

**Posts keep their Wix slugs**, so `/post/:slug` → `/blog/:slug` in
`PATTERN_REDIRECTS` covers all 39 with no per-post list to drift. Don't rename a
post id without adding an exact redirect for the old one.

⚠️ **Two Supabase projects look alike in these URLs.** Images were on
`csuxjmfbwmkxiegfpljm.supabase.co` — the content agency's, not this store's
(`gqyvpfdxczvzevughqkx`). They are now on ours. If a blog image URL ever shows
the other ref again, something re-imported stale HTML. The re-host script tells
them apart by BUCKET (`product-images` = ours, `blog-images` = theirs), not by
hostname, and is safe to re-run.

Also worth knowing: 105 `<img>` tags but 80 distinct files — one image appears in
26 articles. The upload route keys objects by a hash of the bytes, so shared
images store once.

**Categories are all "General".** Wix exposes none on the post page (no
`article:section`, no `/categories/` link), and guessing from the title would
label a post wrongly. Set them per post in /admin → Blog, or one UPDATE from a
mapping.

### How it worked (`scripts/import-wix-blog.mjs`)
Moves the old Wix blog's articles into `blog_posts`, the same way
`import-reviews.mjs` moved the reviews: parse a file the owner saves, emit SQL
to paste into the Supabase editor. Logic is in `src/lib/wixImport.ts` so it's
testable (`wixImport.test.ts`, 69 tests, mutation-verified).

    node scripts/import-wix-blog.mjs blog-feed.xml > blog.sql

- **Input is `https://www.7ohyea.ca/blog-feed.xml`**, saved from a browser — the
  sandbox has no egress to the live site. Wix Blog generates it automatically and
  each `<item>` carries the article's **full HTML body** in `<content:encoded>`,
  plus its **old URL**. That URL is the reason to use the feed rather than
  copy-pasting the visible text: it's what the redirects match on, and without it
  each article's ranking is lost.
- **Wix's HTML is rewritten, not copied.** `body` renders through
  `dangerouslySetInnerHTML`, and Wix's markup is span-soup carrying inline styles
  that reference its own CSS variables, plus `<script>`. `sanitizeBody` rewrites
  it to the tag set the article stylesheet actually styles (the one the six
  shipped articles use). Unknown tags are **unwrapped, never deleted** — Wix nests
  every paragraph two or three spans deep, so dropping an element with its
  children would drop the article. Text left loose by an unwrap gets wrapped in
  `<p>`; bare text nodes are unstyled and read as a broken import.
- **Slugs are clean, and every post gets an exact redirect.** Reusing Wix's own
  keyword-stuffed slug would make the redirect unnecessary and leave
  `/blog/buy-7oh-canada-what-is-7-hydroxymitragynine-guide` in the address bar
  forever. The script prints `/post/<wix-slug>` → `/blog/<new-slug>` lines ready
  to paste into `EXACT_REDIRECTS`. Without them `/post/:slug` falls through to
  the blog index and every article's ranking lands on a listing.
- **`img` is left NULL and the cover URL is only reported.** The picture lives on
  `static.wixstatic.com`, which stops being ours when the old site goes, and
  `next/image` refuses a host missing from `remotePatterns`. NULL falls back to
  `BLOG_IMAGES` / the default photo, so the card looks right while the real image
  is re-uploaded through /admin → Blog → Edit.
- **Imported posts are published by default** (`--draft` to hold them). Each one
  has a redirect pointing at it from a URL Google already indexed, and a redirect
  landing on a 404 is worse than the 404 it replaced.
- Upsert is `on conflict (id) do update`, so a half-finished paste is safe to
  re-run — but `img` is **excluded from the update list**, or a second run would
  blank a picture uploaded since the first.
- `--taken` guards against a slug collision silently overwriting an existing post
  through that same upsert. The six shipped ids are included automatically; pass
  anything written in /admin since.
- The script imports the `.ts` module directly via Node's type stripping, which
  prints a `MODULE_TYPELESS_PACKAGE_JSON` warning on stderr. Expected; adding
  `"type": "module"` to a Next project to silence it is not worth it.

## "Empty" vs "broken" (IMPORTANT — src/lib/dbFallback.ts)
Six blog posts and seventeen products ship in the codebase so a fresh project
renders a real site. Every reader of those tables fell back to the built-in
copies on **`!data?.length`** — which is also exactly what the table looks like
after the owner deletes everything in `/admin`. So deletion did nothing: the
blog kept listing, serving and sitemapping six articles that existed nowhere
she could edit them. Reported as "I deleted all the blogs but it still shows on
the website. It should always sync."

The rule is **whether the database answered**, not whether it answered with
rows. `rowsOrFallback(data, error, fallback)` — answered (even with zero rows)
means use it; failed means fall back. Fixed in `getProducts`, `/api/blog`,
`/api/blog/[slug]`, `sitemap.ts` and the client pages. The same expression was
written out independently in each, which is why one bug was six.

- `/api/blog/[slug]` uses **`.maybeSingle()`, not `.single()`** — `single()`
  reports "no rows" as an error, so it cannot tell a deleted post from an
  unreachable database, and that is the only distinction this route makes.
- **The outage fallback is load-bearing and must stay.** A Supabase incident
  emptying the shop mid-order is the failure it prevents. `catch` still returns
  `STATIC_PRODUCTS`, and `/shop`'s client `catch` keeps the seeded catalogue and
  raises the "Showing our standard catalogue" notice above the grid.
- **The storefront pages keep `useState(PRODUCTS)`; the blog does not.** They
  are client components, so the seed IS the server-rendered HTML — seeding
  `/shop` empty strips the catalogue from the markup a crawler sees, which is
  the regression the age-gate work existed to fix. The built-in seventeen are
  approximately the live catalogue, so rendering them and correcting on
  hydration is honest. The blog's six are not approximately anything: they were
  deleted, so seeding them would server-render articles that no longer exist.
  Verified after the change: `/` 82656 B, `/shop` 53894 B, `/product/orange-50`
  74483 B — unchanged.
- `/product/[id]` computes `found` and then `const p = found ?? PRODUCTS[0]`.
  The stand-in exists **only to keep hook order stable** — every hook below
  reads `p`, so an early return above them would change the hook count between
  renders. `found` gates the render, past the last hook.
- **Lookup sites are deliberately untouched**: `/cart`, `/account`,
  `/account/orders/[id]` and `/reviews` use the catalogue to name rows that
  already exist, and a retired product still has to render its own name in last
  month's order. Don't "finish the job" by emptying those too.
- Enforced by `dbFallback.test.ts`, which greps all six files **with comments
  stripped** — each carries a comment naming the old expression, and matching
  raw text reports the fix as the fault. Same guard as `cron.test.ts`.

### A cart line whose product has been retired (`src/lib/cartPrune.ts`)
Reported live 2026-09-12: header badge **2**, no rows rendered, subtotal
**$0.00**, and **"Continue to checkout" enabled**. The cart *noticed* — it
printed "1 item in your cart is no longer available" — and then kept the line,
so the only thing between the customer and the address form for an empty order
was the warning they had just been shown. Eight products are `active = false`
on purpose, so this is reachable by anyone whose cart predates a retirement.
- **The store prunes, not the page.** `setCatalog` drops any line the live
  catalogue cannot price, so the header badge, `cartTotal()` and the cart rows
  all follow from one place. Fixing it only in the cart's render would leave the
  badge claiming an item that prices at zero.
- 🔴 **`setCatalog` refuses an empty list, and that refusal is the safety
  property.** An empty payload means the database could not be read — the
  `dbFallback.ts` rule — and pruning against it would empty **every** customer's
  cart during a Supabase blip, with nothing anywhere reporting it. Both callers
  already guarded (`if (d.products?.length)`); moving the guard into the store
  makes it structural rather than something two call sites must remember.
- **The express `buyNow` line is pruned too.** It bypasses `items` entirely, so
  a retired product left there is the same fault on the path that skips the cart.
- **The removal is stated, not silent** — `removedUnavailable` drives "We removed
  1 item from your cart — it is no longer available." An item vanishing with no
  explanation reads as the site having lost the basket. It renders in the normal
  cart **and in the empty state**, which is the case that most needs explaining:
  a cart of only retired products becomes empty, and "Your cart is empty" alone
  is the wrong answer. ⚠️ It is deliberately **not persisted** — it describes one
  moment, and a notice surviving a reload would keep announcing an old removal.
- Pinned by `cartPrune.test.ts` (eight mutations verified, including pruning on
  an empty catalogue, persisting the notice, and dropping it from the empty
  state). Browser check: `scratchpad/verify-cart-prune.js`.
  ⚠️ **Two sandbox traps in that script, both of which present as "the fix
  doesn't work".** `/api/products` waits out its timeout here (~7s), which is
  *longer than the page's own `fetchWithTimeout`* — so the fetch aborts, the
  `.catch(() => {})` swallows it, `setCatalog` is never called and the prune
  correctly does nothing. Stub the route and serve it instantly. And the bundled
  fallback catalogue still carries all 25 products **including the retired
  eight**, so a real retired id is not a reproduction; the stub decides what is
  live.

## 🔴 THE CART HAD TWO CATALOGUES, so the row and the subtotal disagreed (2026-09-28)
Kyle, with a screenshot: *"totals are wrong in the cart… come up several times
now"*. A 100-pack line reading **$178.50** above a subtotal of **$300.00**, with
the tax (**$39.00**) and the total (**$364.00**) both computed off the $300.
🔑 **Neither figure was a rounding slip — they are the SAME product priced from
two different lists.** `/cart` kept its own `useState<Product[]>(PRODUCTS)` and
filled it from `/api/products`; `totalFor()` prices from the **zustand store's**
catalogue, which `<CatalogSync/>` fills from a **separate** request to the same
endpoint. Two lists, two fetches, and nothing anywhere compared them.
🔴 **The bundled fallback is why the gap is $121.50 rather than a cent.**
Tablets carry no pack ladder in `products.ts` (deliberate — it is an outage
stand-in), so `packListPrice` falls through to `price × qty`: a 100-pack of a
$3.00 tablet prices at **exactly $300.00**. That arithmetic is what identifies
this fault from a screenshot alone.
- 🔑 **It is not a tight race — it is "nothing ever retries".**
  `<CatalogSync/>`'s `useEffect` runs **once** for the life of the session, and
  `fetchWithTimeout` gives up after **4s**. So one slow cold start on whatever
  page the customer landed on left the store holding the bundled list *for the
  rest of the visit*, while the cart page's own later fetch succeeded. That is
  the whole explanation for "several times now": intermittent, invisible, and
  permanent once it happens.
- 🔴 **The fix is ONE catalogue, not a comparison.** `/cart` reads
  `catalog` off `useCart()` and its fetch writes into the **store**. The rows
  and the subtotal now price from the same object by construction, so they
  cannot drift — the `trackingUrl()` rule for the fifth time. The page's fetch
  becomes the **retry** `CatalogSync` never had, on the one page where a stale
  price costs money.
  ⚠️ `setCatalog` already refuses an empty list, so a second caller cannot wipe
  the catalogue or prune a cart during an outage.
- ⚠️ **`PRODUCTS` is no longer imported by `cart/page.tsx` at all**, and the
  guard fails if it comes back. The store already starts from it and already
  falls back to it; an import here is the first step back to a second list.
- ⚠️ **Which way the money went:** the server re-prices every order from
  `getProducts()`, so the customer was **charged correctly** — the cart simply
  **overstated** the total by 68% at the moment of decision. A conversion bug,
  not an overcharge, but it reads to the customer as the store being broken.
- Pinned by `cartCatalog.test.ts` (9 tests, **four mutations verified**,
  including pasting the two-catalogue declaration back and pricing the subtotal
  off `p.price` instead of the ladder).
  ⚠️ A fifth is recorded as **equivalent rather than tested around**: changing
  the effect's deps to `[]` runs it exactly once either way, since `setCatalog`
  is referentially stable in zustand.
  ⚠️ One of my own assertions **was vacuous and a mutation survived on it**: it
  sliced the effect by `indexOf('}, [setCatalog]);')`, which answers **-1** when
  the deps change, so `slice(idx, -1)` ran to the end of a 2,000-line file and
  every pattern matched something further down. It slices to the next `}, [`
  now and asserts the window is under 500 characters. **Slice to the boundary
  you mean, and check you found it.**
- 🔴 Browser check: **`scratchpad/verify-cart-catalog.js`**, and it reproduces
  the screenshot exactly. **The stub REFUSES request #1 and serves request #2** —
  both hit the same URL, so they cannot be told apart by path, and the failure
  needs precisely that asymmetry. Run against the previous commit it prints
  `row 178.5 · subtotal 300`; against the fix, both read 178.50.
  ⚠️ At the CART step the footer reads **"Total before shipping & tax"**, not
  "Total" — Kyle's screenshot is the *checkout* step one screen further on. A
  `/^Total$/` locator finds nothing and reports `null` against correct code.
- ⏭️ **Six other components still keep their own catalogue** (`BuyItAgain`,
  `ChatWidget`, `/reviews`, `/account`, the order detail page, the home page).
  They are **display-only** — none computes a figure that is shown beside one
  from the store — so they are left alone. **If any of them ever renders a
  total, move it onto the store's catalogue first.**

### 🔴 THE INVARIANT: the cart's figures are compared with the server's (2026-10-01)
Kristine, after the two-catalogue fix: *"Make sure this issue wont happen
again"*.
🔑 **Nothing can promise that, and this does not claim to** — the next cause
will be a different file. What made this one expensive is **shared and IS
preventable**: the customer read one number off the screen, the server charged
another, and **nothing anywhere compared the two**. So it took a customer, then
Kyle, then Kristine, then days. Instrumenting causes one at a time only ever
covers the ones somebody has already thought of; comparing the two figures
covers the ones nobody has. Same shape as `/api/cron/shipping-watch`, which
reads the **orders** table rather than `error_log` for exactly this reason.
- 🔴 **`src/lib/quoteDrift.ts` + `order.total_mismatch`.** `/api/orders` already
  receives `subtotal`, `shipping`, `tax` and `total` through the schema's
  `.passthrough()` — they were arriving and being ignored. `compareTotals()`
  checks them against what `priceOrder` charged.
- 🔴 **It REPORTS, it never refuses.** `priceOrder` is authoritative, so the
  customer was charged **correctly** throughout Kyle's bug — what was wrong is
  the number they *agreed to*. Blocking a sale to prevent a display fault turns
  a conversion bug into a lost order. Same standing rule as the flat-rate work.
- 🔴 **The tolerance is a rounding epsilon (half a cent), NOT a band**, and that
  is the whole difference from `SHIPPING_DRIFT_TOLERANCE`'s $3. Shipping has a
  real reason to move; these figures do not — both ends are the same arithmetic
  over the same catalogue. Kyle's gap was $121.50 and obvious; the next may be
  four cents on one line, which is the one nobody reports.
- 🔴 **`subtotal` is compared ALWAYS; `tax` and `total` only when shipping
  agrees.** Tax is charged on shipping too, so a carrier re-price legitimately
  moves both downstream figures — and `shipping.drift` already owns that, with
  its own band and its own decision to absorb it. Netting it out here would mean
  a **second copy of `calcTax`**, the `trackingUrl()` failure.
  ⚠️ Cost, stated rather than hidden: a shipping drift masks a tax bug on the
  same order. Accepted — the subtotal check still runs, and it is the one that
  catches this class.
- ⚠️ **Shipping is never itself a drift row.** A second row for it under an
  *alerting* scope would put a known, accepted, already-instrumented condition
  at the top of a screen headed "failures the store recovered from silently" —
  the trap `shipping.clickship.labelshape` cost 125 occurrences to learn.
- 🔴 **It ALERTS**, alone among this route's figures: a cart showing the wrong
  price is invisible from every screen the shop owns, and the only symptom is
  somebody deciding not to buy. **If it ever fires routinely, read the detail
  before widening anything.**
- ⚠️ **AFTER the insert, never before.** The detail names an order number;
  reporting one for an order that was never created puts an id in `error_log`
  that is in no table and reads exactly like a real one. The `order: orderNumber
  || null` rule from `validateShipping`.
- ⚠️ **The order number goes in the DETAIL, the FIELD in the message.**
  `record_error` fingerprints on the message with digits collapsed to `#` and an
  order number is base36 — the **letters survive**, so every order would mint
  its own row and its own email. The field being in the message is deliberate:
  subtotal, tax and total mean different things and get their own counts.
- ⚠️ **`money()` does NOT use bare `Number()`** — `Number('0x10')` is 16. Here
  that costs no money; it manufactures a **false mismatch**, and a detector that
  cries wolf is one whose next row nobody reads. Same strict regex as
  `validateSalePercent`, for the mirror-image reason.
- ⚠️ **The figures are deliberately NOT added to `createOrderSchema`.** They are
  cosmetic claims with no effect on price, and a malformed one would then 400 a
  real sale — the `attribution` rule ("non-critical metadata TRUNCATES rather
  than rejects"). They are read defensively instead.
- 🔴 **`CatalogSync` RETRIES — the second half of the fix.** Its effect runs
  **once per session** and `fetchWithTimeout` gives up at 4s, so one slow cold
  start left the store on the bundled catalogue **for the rest of the visit**,
  with nothing that would ever correct it. That is why the report was *"several
  times now"* rather than constant: not a tight race, but *nothing ever tries
  again*. Now `[1500, 4000]`, bounded.
  ⚠️ **An OK response with an EMPTY list is retried**, because that means the
  database could not be read, not that the shop sold out (`dbFallback.ts`).
  Scored a success, the retry stops and the bundled prices stay.
  ⚠️ The attempt count is **derived from the schedule**, the `CLICKSHIP_POLLS`
  trap — a literal leaves the tail unused or sleeping `undefined`, i.e. zero.
- 🔴 **The cart posting those four figures is PINNED.** If it stops, the
  detector compares nothing, finds nothing and reports nothing — the fix
  switching itself off with no failure anywhere, the exact silence this exists
  to end. A static guard fails the **build** instead of a screen going quiet.
- Pinned by `quoteDrift.test.ts` (25 tests, **twenty mutations verified**).
  🔑 **One "survivor" was my own mutation, not a weak guard**, and it is the
  standing lesson again: `cart/page.tsx` has **two** `^\s*subtotal,$` lines and
  a non-global `replace` hit the one at line 764, outside the order POST
  entirely. The guard was fine. **Check the mutant landed where you meant before
  believing a survivor.**

## Review photo uploads (PUBLIC endpoint — read this before changing it)
- Customers can attach up to **3 photos** to a review. `/api/reviews/upload`,
  bucket `review-images`, added 2026-08-15. Migration
  `2026_08_review_images.sql` adds `reviews.images text[] not null default '{}'`.
- **This is the only public upload endpoint on the site**, so it assumes the
  caller is hostile: IP rate limited at 12/hour on its own bucket key (separate
  from `LIMITS.review`, so a fumbled upload can't consume the allowance needed to
  actually post the review), re-encoded through sharp — the only check that can't
  be forged, since `file.type` comes from the browser — and written as WebP only,
  with the bucket refusing every other MIME type so no `.html` or `.svg` can land
  somewhere linkable from our own domain.
- 🔴 **`sanitizeReviewImages()` is load-bearing.** The client sends image URLs
  back to us on the review POST, so they are attacker-controlled: without it a
  crafted request could attach *any* URL and we would render it on the product
  page under our brand — and its owner could swap the picture after moderation
  approved something harmless. It anchors on the exact public prefix of our own
  bucket and requires a flat `<name>.webp` key.
  ⚠️ **The prefix check must be `startsWith`, not `includes`.** A mutation to
  `includes` passed every test in `reviewUpload.test.ts` until a case was added
  using a malicious host of *identical length* — the filename check alone waves
  that through, because slicing the prefix length off it yields a valid key.
- ✅ **Verified against live Supabase 2026-08-15**: the owner submitted a review
  with a photo and it appeared in `/admin` → Reviews. That exercised the whole
  path in one go — lazy bucket creation on first use, the sharp re-encode, the
  storage write, the returned URL surviving `sanitizeReviewImages()` on insert,
  and the admin thumbnail. Nothing here is inferred any more.
- **The re-encode strips EXIF**, which for a customer photo means the GPS
  coordinates of their home don't become a public URL. Same reasoning as product
  uploads, higher stakes — these are strangers' phones.
- **Photos show in `/admin` → Reviews before the approve decision.** A photo is
  public the moment the review is approved, so approving sight-unseen is how
  something you'd never have published reaches a product page.
- Rendered with plain `<img>`, not `next/image`: the bucket is created at runtime
  and `next/image` throws for a host absent from `remotePatterns`, which on the
  product page would blank the entire page rather than one image.
- The importer takes an `images` column (pipe-separated) but **does not re-host**
  — old-site URLs die with the old site.

## Product image uploads
- `/admin` → Products → Edit → **Product image**. Uploads go to **Supabase Storage**
  (bucket `product-images`, public) via `POST /api/admin/upload`, guarded by the
  same `products` permission as editing a product. Before this, `products.img` had
  to be a path to a file already committed to `public/products/`, so the owner
  could not add a product photo without a developer and a deploy.
- **The text input stays on purpose.** The existing 17 products reference
  `/products/*.webp` and those files still ship in `public/`; `img` is just a
  string, so local paths and uploaded URLs coexist. Don't "clean this up" by
  forcing everything through storage.
- Uploads are **re-encoded with sharp**: `.rotate()` (applies EXIF orientation)
  → resize longest edge to 1200 → WebP q82. sharp drops metadata by default, which
  **strips GPS coordinates** — phone photos carry the location they were taken at
  and these become public files. Verified: 334 B of EXIF in, none out.
- **Three layers of "images only", and all three are needed:**
  1. `accept="image/jpeg,image/png,image/webp,image/avif"` on the input — a *hint*
     only. The OS dialog still offers "All Files" and drag-and-drop ignores it.
  2. `validateUpload()` in the browser before sending, so a 5 MB PDF never leaves
     the machine. Same function the route calls, so they can't drift.
  3. sharp decoding the bytes server-side — the only check that can't be forged.
     `file.type` comes from the browser; a text file labelled `image/png` gets a 400.
  SVG is excluded deliberately: it's XML, can carry script, and isn't something to
  rasterise from an upload.
- `src/lib/upload.ts` is imported by the admin page (a **client** component), so it
  must stay free of `node:` imports — `storageKey` lives in `uploadKey.ts` for that
  reason. Enforced by a test in `upload.test.ts` that greps the source, because a
  stray `node:crypto` there either fails the build or ships a polyfill to every
  visitor.
- Storage key is `<slug>-<sha256[0:10]>.webp` over the **final** bytes, so
  identical re-uploads collapse to one object and a changed image gets a new URL
  (no stale CDN copy). `slugify` can't emit `/` or `..`.
- The bucket is created **lazily by the route**, not by a migration — Storage
  buckets aren't part of the SQL schema, and a hand-applied migration is one more
  thing that can silently not happen.
- `next.config.ts` needs the host in `images.remotePatterns` or `next/image`
  refuses it. Scoped to `*.supabase.co` + `/storage/v1/object/public/**` so it
  can't act as a general image proxy.
- The admin thumbnail is a plain `<img>`, not `next/image`, with an eslint-disable:
  the field accepts pasted values and `next/image` **throws** for a host missing
  from `remotePatterns`, which would take the whole editor down over a typo.
- `ImageField` must not be wrapped in a `<label>` (the other fields are). It holds
  three controls, and a label names exactly one — wrapping them made the buttons'
  accessible names come out as `"Product image Remove https://…"`. The text input
  is associated by `htmlFor`/`id` via `useId()` instead.
- ✅ **The storage write is now verified against live Supabase** (2026-08-12).
  The owner re-shot the tablet range and uploaded through `/admin`; at least ten
  products now carry `https://gqyvpfdxczvzevughqkx.supabase.co/storage/...` URLs
  in `products.img`. So lazy bucket creation, the signed write and the `img`
  rewrite all work end to end — that was the last unproven part of this feature.
  🔴 **Consequence for the migration:** uploaded images live in the *bucket*, not
  the repo, so they do NOT travel with a `git push`. `MIGRATE.md` step 5 used to
  be a no-op and no longer is — the objects must be copied into Kyle's project
  and every `img` URL rewritten, or the shop renders broken images after cutover.

## Inventory
- `products.stock`: `NULL` = untracked/unlimited, a number = tracked. Set per
  product in `/admin` → Products ("Stock qty").
- Reserved **atomically at order creation** via the `reserve_stock` RPC — the
  check and the decrement happen in one transaction under a row lock, because
  read-then-update in app code lets two simultaneous orders for the last unit
  both succeed. Over-order returns HTTP 409 naming the product.
- `qty` is packs and `pack` is units per pack, so units = `qty × pack`
  (`unitsFor()` in `src/lib/stock.ts`). Lines are aggregated per product first —
  the same product can appear twice at different pack sizes.
- Released on `refunded`/`cancelled`, and on a failed order insert (otherwise the
  reservation is stranded with nothing to ever free it). **A pending order holds
  stock until it's paid or cancelled** — cancelling stale pending orders is how
  you reclaim it.
- **Which side effects a status change implies lives in `src/lib/orderStatus.ts`
  (`statusEffects`)**, not inline in the PATCH route, with 14 tests — every one of
  these fails silently. Three rules, each of which was once wrong:
  - **Cancel is a `fulfillment_status` change.** The release and the loyalty
    reversal were originally keyed on `payment_status === 'cancelled'`, but the
    admin panel cancels by setting *fulfillment_status* — so **cancelling released
    nothing and reversed nothing**, and a cancelled order held its stock forever
    with nothing that would ever free it. (Refunding worked; only cancel was dead.)
    Both columns are honoured now, since the DB permits either.
  - **Only on a transition.** `release_stock()` has deliberately no idempotency
    guard, so the transition check is the *only* thing stopping a re-cancel from
    handing back the same units twice and inventing inventory.
  - **Stock and points move on different conditions.** Undoing a mistaken "paid"
    (the **Not paid** button) reverses points but must NOT release stock — the
    order is pending again and legitimately still holds its reservation.
- `reserveStock()` **fails open**: if the RPC errors it reports `stock.reserve`
  and lets the order through. Blocking every sale over inventory bookkeeping is
  worse than a rare oversell.

## Request validation + checkout pricing
- **Every public POST validates through a zod schema** in `src/lib/schemas.ts`,
  via `parseBody(req, schema)` which returns either typed data or a ready 400.
  Covers orders, contact, subscribe, discount, reviews, chat, shipping-rates,
  client error reports, review-helpful votes, welcome, abandoned-cart and
  loyalty. Validation used to be ad-hoc per route and several routes had none.
- **`chatSchema` described a field that did not exist** — it required `message`
  while the route reads `body`. Worth knowing because a schema can be wrong in
  the direction of *rejecting valid traffic*, and nothing type-checks a zod
  shape against the handler that consumes it.
- **`/api/shipping-rates` returns `{rates: []}` on a bad body, never a 400.** It
  fires on address keystrokes; a 400 there would surface as a broken checkout
  rather than a fallback to the flat rate.
- The 400 message is deliberately generic — field-level detail on a public
  endpoint tells a prober how to shape the next attempt.
- **`attribution` truncates rather than rejects.** It's non-critical metadata and
  a long UTM-laden landing path must never turn a real sale into a 400.
- Schemas use `.passthrough()` where the route still reads extra keys (the orders
  route reads cookie attribution) — stripping unknowns would silently break it.
- 🔴 **Two fields are required ON THE ORDER and optional in the schema: the
  recipient PHONE and a complete POSTAL CODE.** Both are checked in
  `api/orders/route.ts` before anything is written, and both must stay out of
  `address` in `schemas.ts` — that same shape validates `/api/shipping-rates`,
  which fires on every keystroke of the postal field, so tightening it there
  would refuse a quote for everyone mid-typing.
  - **The postal rule was added 2026-09-10, on the client's report:** *"sometimes
    people will use autofill at checkout and it will only fill in the first 3
    digits of a postal code and wix will allow the order to go through"*.
    Three characters is the **forward sortation area** — a district of thousands
    of addresses — so the parcel cannot be labelled and the order stalls after
    it has been paid for.
  - ⚠️ **Nothing downstream would have caught it, because every fallback here
    is a safe one.** `validateShipping()` returns `FLAT_RATE_FALLBACK` for any
    address it cannot quote (`if (!province || !isCanadianPostal(postal))`), so
    an incomplete code produces an ordinary-looking order at a guessed shipping
    price — no rate request, no carrier rejection, no `error_log` row. The gate
    has to be at the one moment it is still free to fix: before the insert.
  - `isCanadianPostal()` already existed and was used **only to decide whether
    to call a carrier**. The lesson worth keeping: a validator wired to one
    decision is not a rule the store enforces, and the two look identical from
    the outside.
  - 🔴 **Empty and INCOMPLETE are different messages.** To the customer, a box
    their browser filled with "V9T" looks filled — "Please enter your postal
    code" reads as the page failing to see it, so they retype the same three
    characters. The second message names the shape ("like V9R 1A1"). Checked in
    the cart, in `/account` → Addresses (a saved address feeds straight into
    checkout, so allowing it there just moves the rejection to the till), and
    authoritatively in the route.
  - **`formatPostal()` in `postal.ts` is what gets STORED** — `A1A 1A1`,
    uppercase, one space, alongside the same normalising the phone gets. It is a
    different job from `normalizePostal()`, which strips the separator for a
    carrier request; this one is read by people on the admin screen, the order
    email and the label. An incomplete code passes through it unchanged rather
    than being padded into something that looks valid.
  - Pinned by `postal.test.ts` (16 tests, five mutations verified), including
    that the refusal sits **before** `.from('orders').insert` and that the
    shared schema stays permissive. Browser check:
    `scratchpad/verify-postal.js` drives checkout at desktop and phone width
    with each shape and reads the message off `aria-describedby`.
    ⚠️ Its own trap, worth not repeating: `/Please enter[^]*?$/` matches the
    **empty string** — lazy plus an end anchor is satisfied by matching nothing
    — so the first version reported no message for every case and read as the
    copy being missing.
- 🔴 **The PROVINCE must agree with the postal code** (`provinceMismatch` in
  `postal.ts`, added 2026-09-17). The checkout form pre-selects **BC** and the
  province is what `calcTax` charges from, so an Alberta customer who never
  opens the dropdown is billed **12% instead of 5%** — PST collected from
  someone who does not owe it — and the label carries a province that
  contradicts its own postal code.
  ⚠️ **No order has ever done this.** Checked against the live `orders` table:
  zero mismatches across the whole history, so customers do change the dropdown.
  **That result is why the pre-selected BC was KEPT rather than removed** —
  dropping it adds a required step to checkout on the ~99% phone path to prevent
  something that has not happened, while a check costs nothing to anyone filling
  the form in correctly. `error_log` is what shows it *can* happen: fourteen live
  quotes went out as BC with a postal code from Edmonton, Toronto, Nova Scotia,
  Quebec, Kingston or Calgary, each refused by UPS with "invalid for BC Canada".
  Those were people mid-typing who fixed it in time. Nothing guarantees the next.
  - The first letter of a Canadian postal code is assigned strictly by province,
    so this is decisive. **`X` is deliberately absent** — it covers NT *and* NU,
    and a code mapping to two provinces cannot contradict either.
  - **Checked AFTER the incomplete-postal rule, never before**: a code that
    cannot be read cannot name a province, and reporting this first sends the
    customer to the field they got right.
  - 🔴 **The province `<select>` rendered no error at all.** It is hand-rolled
    rather than a `FormField`, so an error could be set and never drawn —
    pressing Place order would appear to do nothing. Its a11y wiring is written
    out like `FormField`'s, for the same reason.
  - Pinned by `postal.test.ts`, **seven mutations verified**. ⚠️ One test had to
    be widened: both incomplete-postal cases used `'BC'`, which is exactly what a
    mutant falling back to `?? 'BC'` invents, so neither could tell them apart.
    What that mutant breaks is an **Ontario** customer mid-typing being told
    their own address is in BC.
- 🔴 **The unit line and the notes field say, in their own labels, which one
  reaches the driver** (client, 2026-09-13: put *"Apartment or unit
  number/additional delivery instructions"*, and change *"Additional notes"* to
  *"Additional order notes for us only (this will not be printed on the shipping
  label)"*). Both fields already existed; what was wrong was that only the
  **hints** drew the distinction, and a hint is read *after* the box has been
  typed into — by which point "buzz 204" is already sitting somewhere the
  courier will never see it. `address.unit` goes to both carriers as address
  line 2; `notes` is sent to neither.
  ⚠️ **They are a PAIR and must be edited as one.** Pinned by
  `addressUnit.test.ts`, which fails if the unit label stops naming delivery
  instructions, if the notes label stops disclaiming the label, **or if both
  claim it** — which is what a half-applied edit to either one leaves.
  ⚠️ The hints were shortened in the same pass: the old notes hint became the
  same sentence twice a few pixels apart once the label carried it, which is the
  Ship modal trap. What is left is the half the label does not say — where
  instructions *do* go.
  🔴 **`maxLength={30}` on the unit field matches the `slice(0, 30)`
  `shipping.ts` applies to `street2`, and the test asserts the two are equal.**
  🔴 **30 is CLICKSHIP'S limit, not a layout choice** (owner via Kyle,
  2026-09-17: *"clickship doesn't allow any more and the label won't print if
  someone puts more in there"*). It was 80, and the two call sites agreed at 80
  — agreeing is not the same as being right, so `addressUnit.test.ts` now names
  the ceiling as well as tying the two together. The hint states the number: a
  `maxLength` that silently stops the typing reads as a broken field.
  Without the cap a long instruction is accepted, stored on the order in full,
  shown in `/admin` in full — and silently cut on the label, so the customer,
  the screen and the parcel disagree and only the parcel is wrong. The zod
  `unit: shortText(80)` is asserted to be the *looser* bound, or the order is
  rejected for a value the form invited.
  ⚠️ **Measured, not eyeballed**: both labels wrap to two lines at 320 and 390px
  (19px each, no horizontal overflow) and fit one line at 1280. The placeholder
  carries **two** examples — a third is clipped by the input's own width at
  390px, and a placeholder cut off mid-word reads as the page being broken.
  🔑 Driving this in a browser has a trap worth knowing: there are **two**
  "Continue to checkout" buttons (the summary card and the sticky mobile
  footer) and one is `display: none` at each width, so a `.first()` locator
  picks a hidden element at phone width and the click is swallowed — which
  presents as the checkout form not existing at all. Use `button:visible`.
- **Checkout pricing lives in `src/lib/checkout.ts` (`priceOrder`)**, not in the
  route. The stage order is load-bearing: subtotal (from the catalogue, never the
  client) → shipping (re-quoted) → discount (re-validated) → points (capped) →
  **tax last**. Tax computed before the discounts would charge the customer tax on
  money they didn't spend.
- `priceOrder` takes the catalogue and a Supabase client as arguments, so the
  whole computation is testable without a database — see `checkout.test.ts`.

## The abandoned-cart email has an ON/OFF switch (2026-09-30)
Client: *"a function where we can turn off the 'you left something in your
cart' email"*. `/admin` → Emails → the Abandoned-cart card → **Turn off / Turn
on**. Stored as the `site_content` row **`abandoned_cart_email_enabled`**
(`src/lib/abandonedCartSetting.ts`) — **no migration, no env var**, takes effect
on the next daily cron run.
- 🔴 **Absent means ON; unreadable means DON'T SEND.** No row = every store that
  never touched it, so today's behaviour is kept. A failed read in the cron is a
  500 + `cron.abandoned-cart.setting` and sends nothing — it may be switched
  off, and emailing customers against that is worse than one skipped day.
- The admin GET reports an unreadable setting as `null` and offers **no toggle**
  (a guessed state saved back would flip it over a blip). The toggle checks
  `res.ok` before showing the new state.
- Carts are **not** marked reminded while it is off, so switching it back on
  picks up carts still inside the 7-day window.
- ⚠️ The PATCH on `/api/admin/email-templates` writes **that one key only**;
  `loyaltyEditor.test.ts`'s site_content guard allows it by
  `ABANDONED_CART_EMAIL_KEY`. Cart capture (`/api/abandoned-cart`) keeps running
  either way, so Reports still counts abandoned checkouts.
- Pinned by `abandonedCartSetting.test.ts`.

## Error monitoring (src/lib/report.ts)
Several paths here fail **open** on purpose so a third-party outage can't break
checkout — email, loyalty award/reverse/referral, the loyalty config read. That's
correct, but it used to mean the only trace was a `console.error` in an ephemeral
Vercel log. `reportError(scope, err, { detail, alert })` gives them a durable
record plus an alert.
- Table `error_log`, deduplicated by **fingerprint** (`scope` + message with
  digits collapsed to `#`), so 50 failures differing only by order id are one row
  and **one** email, not 50.
- `record_error` RPC decides whether to alert inside a row lock, so concurrent
  failures can't each send their own. At most one email per fingerprint per hour.
- `reportError` **never throws** — it's the last line of defence. On any failure
  it falls back to `console.error` alone.
- `alert: false` for email failures (`email.rejected` / `email.failed`): emailing
  someone to say email is broken can't work. Those are table-only.
- `report.ts` imports `./email` **lazily**, inside the alert branch. A static
  import would cycle, since `email.ts` reports its own failures through here.
- Client render errors: `error.tsx` / `global-error.tsx` POST to `/api/report`,
  which is public so it's IP-rate-limited, length-capped, and forces the scope
  into the `client.*` namespace.
- 🔴 **Alerts are routed BY SCOPE, in `src/lib/adminAddresses.ts`
  (`alertRecipients`).** They were going to `ADMIN_EMAIL`, which is
  `SITE.contactEmail` — the shop's customer-facing inbox, and also
  `SITE.etransferEmail` — so a failing scope arrived where customer mail and
  payment notices are read. Asked to stop 2026-09-18. `ERROR_ALERT_EMAIL`
  **unset** → `ADMIN_EMAIL`, exactly as before; **set** → there instead;
  **blank or `off`/`none`/`no`/`false`/`-`** → nobody. Every occurrence is still
  written to `error_log` and still listed on `/admin/dev` → Errors, so switching
  the mail off loses the push and nothing else. No alerting at all if both are
  unset.
  🔴 **`shipping.delivery.problem` ALWAYS goes to `ADMIN_EMAIL`, whatever the
  override says, and that is the trap this change had to avoid.** Two different
  kinds of mail come out of `reportError`'s alert branch: nearly all of it is
  the developer's, but a **returned or failed parcel** needs a refund, a re-ship
  or a conversation, it is the one outcome nobody finds on their own, and
  nothing else anywhere reports it. Routing "the errors" away would have taken
  it along silently, and the symptom is a customer who never hears back.
  `SHOP_ALERT_SCOPES` is deliberately a short explicit list — a `shipping.*`
  prefix rule would catch a dozen developer-facing scopes, and a flag on the
  call site makes the next shop-facing alert route itself wrong by omission.
  ⚠️ **Editing `ADMIN_EMAIL` is NOT the same fix**, which is the whole reason a
  second variable exists here against the rule in `adminAddresses.ts`: that one
  also carries the new-order alert, the form inquiries, the weekly subscriber
  digest, the campaign test-send fallback and the Reply-To, and it is the
  **allow-list for the admin password reset** — so quieting one class of mail by
  removing an address takes four others and a way back into `/admin` with it.
  ⚠️ **`splitAddresses` moved to `adminAddresses.ts`** and is re-exported from
  `email.ts` so no call site changed. It had to: `report.ts` reads the routing,
  and it cannot import `email.ts` (which reports its own send failures back
  through `report.ts`) — that is the cycle the lazy import in the alert branch
  exists to avoid, and the routing decision happens *before* that branch. So
  the module is **import-free**, same rule as `shippingRates.ts` / `fx.ts`.
  Pinned by `adminRecipients.test.ts` (27 tests, **seven mutations verified**),
  including that each scope on the shop list is a real `reportError` call that
  can actually alert — a typo there fails silently in the worst direction, and
  so does `alert: false` on all of its call sites.
  ⚠️ Its doc comments must not name the address: `contactEmail.test.ts` sweeps
  every `.ts` for email literals and does **not** strip comments. That is what
  the first run of this change failed on.
- `prune_error_log()` drops rows unseen for 90 days; not on a cron yet.

## RPC grants (IMPORTANT when adding any function)
Every `security definer` function in `public` must be **service-role only**. They
are all called with the service key; none is meant to be reachable from a browser.

- **`revoke execute ... from public` alone does NOT lock a function down on
  Supabase.** Supabase sets `alter default privileges ... grant all on functions
  to anon, authenticated, service_role`, so a new function gets *explicit*
  per-role grants at creation. Revoking PUBLIC clears the `=X/` ACL entry and
  leaves `anon=X/` sitting there. Revoking only the named roles has the mirror
  problem. **Both halves are required.**
- This bit twice. `2026_07_lock_down_rpcs.sql` fixed
  `increment_discount_uses` / `was_recently_created`, but every function added
  afterwards copied only the `from public` half, so `check_rate_limit`,
  `clear_rate_limit`, `record_error`, `reserve_stock`, `release_stock`,
  `prune_error_log` and `prune_rate_limits` were all callable by anyone holding
  the anon key that ships in the browser bundle — `clear_rate_limit` in
  particular made admin-login brute-force protection a no-op, and
  `release_stock` let anyone invent inventory.
  Closed by **`2026_08_lock_down_rpcs_v2.sql`**, which loops over every
  `prosecdef` function instead of listing them, flips the schema's *default*
  privileges so new functions aren't born public, and **asserts** at the end
  (raises if any `security definer` function is still anon-executable) so a
  partial application can't look like success.
- **Enforced by `src/lib/rpcGrants.test.ts`**, part of `npm test`. It parses
  `supabase/migrations/*.sql` and fails if any function revoked from PUBLIC isn't
  also revoked from `anon` and `authenticated`, naming the offending signatures.
  Static (no DB credentials), so it runs in CI like any other test. Fixing the
  live DB is not enough — the migration folder is the source of truth, and
  replaying it onto a fresh project must not recreate the hole.
- Verify against the live DB at any time — this must return zero rows:
  ```sql
  select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.prosecdef
    and has_function_privilege('anon', p.oid, 'execute');
  ```
- The advisor's 13 INFO `rls_enabled_no_policy` notices are the **desired** state
  for server-only tables: RLS on with no policy denies anon/authenticated
  outright, and `service_role` bypasses RLS. Don't "fix" them by adding policies.

## Form inquiries (wholesale / partner / contact)
- All three public forms — `/wholesale`, `/partner`, `/contact` — POST to the one
  route `/api/contact` and differ only in the `type` they send. It writes a row to
  `inquiries` **and** emails `ADMIN_EMAIL`.
- **The table was written and read by nothing.** Nothing in `/admin` selected from
  `inquiries`, so a wholesale quote existed only as a notification email; if that
  bounced, was unset, or went to spam, the enquiry was gone as far as anyone could
  see. A table with a writer and no reader fails silently by construction. Now at
  `/admin` → Messages → **Form inquiries** (`/api/admin/inquiries`).
- It's a **sub-view of the Messages tab, not a fifteenth sidebar item** — these are
  customer messages arriving through a form rather than the chat widget, and the
  nav's vertical budget is spent (see below). Gated on the existing `messages`
  permission: perms are baked into the session token at login, so a *new* section
  would be invisible to every signed-in admin until re-granted and re-signed-in.
- The **Messages badge is chat unread + inquiry unread**. Both are polled from
  `AdminPage` regardless of the open tab; the callbacks `MessagesTab` passes down
  only make the badge clear *immediately* on read rather than at the next poll.
  The badge poll uses `?unread=1`, which returns a count — not 300 message bodies
  every 15 seconds.
- `/api/contact` used to return `{ ok: true }` unconditionally, including from a
  bare `catch`, so a customer saw "we'll be in touch" for a message that had been
  dropped. It now reports the insert failure to `error_log` (`contact.insert`) and
  **only** answers ok if the row stored or the email sent. Note `sendEmail` returns
  `false` on failure, it does not throw.
- **`src/lib/inquiries.test.ts` sweeps every `/api/admin/**/route.ts`**: each
  exported handler must refuse with 401/403 *before* it calls
  `createServiceClient`. These routes run with the service key and bypass RLS
  entirely, so an unguarded one hands out customer emails and messages. The sweep
  matches on that shape rather than on gate names — routes gate through
  `requirePerm`, `hasPerm`, a local `auth(req)` and a local `isAdmin(req)`, and
  widening a name list every time is how the check erodes.

### Reply buttons on each inquiry (`src/lib/inquiryReply.ts`, 2026-09-30)
**✉ Reply by email** (`mailto:`) and **Reply in Gmail ↗** (compose URL, new
tab), subject `Re: …` and the message quoted. Opening either marks it read.
- 🔴 **Two links because a bare mailto can do NOTHING** on a computer with no
  mail app set up, and the store's inbox is Gmail in a browser.
- 🔴 **The address is checked before it goes into a URL** — it came from a
  public form, and one carrying `?`/`&`/`#` would add recipients or rewrite the
  subject. An unsafe one gets no button.
- The quote is capped at `REPLY_QUOTE_MAX` (800) — long mailto URLs get
  truncated mid-escape and open a blank draft.

## Site navigation
- **The desktop header's "More" dropdown is gone.** `NAV_LINKS` (Shop, Handling &
  Purity, Blog, About) is the whole desktop nav; the seven `MORE_LINKS` are reached
  from the **footer**, which shows all of them at once, grouped, on every page —
  a better index than a menu you must open to read.
- `MORE_LINKS` still exists and is still load-bearing: it feeds `SHEET_LINKS`, the
  mobile menu sheet, which on a phone is the only route to those pages.
- Because the footer is now the **only** desktop navigation to them, `nav.test.ts`
  asserts every `MORE_LINKS` href appears in `Footer.tsx`. Deleting a footer row
  otherwise leaves a page built, routed, in the sitemap, and unreachable by
  clicking. It also asserts the dropdown hasn't come back.

## Delivery tracking (`src/lib/trackingStatus.ts`)
- Before this the store knew only that an order had been **dispatched**
  (`fulfillment_status = 'fulfilled'` + a tracking number) and linked out to the
  carrier. Nobody learned a parcel had arrived — or been **returned** — without
  clicking through, so "did it get there?" had no answer on any screen.
- `trackShipment({provider, carrier, tracking, txn})` reads it through **the
  provider that sold the label**, from `orders.label_provider`. Shippo uses
  `GET /tracks/{slug}/{tracking}`; ClickShip has no tracking endpoint in the spec
  so it reads the shipment record, which needs `label_txn`, not the tracking
  number. Hardcoding a provider here is the same bug that broke label refunds.
- **Three outcomes, deliberately distinct**: a status; the provider answered but
  said nothing useful (`unknown`, no error); the provider could not be asked
  (`unknown` **and** an error). Collapsing the last two makes a broken
  integration look like a slow carrier forever.
- **A Shippo 404 is `pre_transit`, not a fault** — it means the carrier hasn't
  scanned the parcel. Reporting it would fill `error_log` with normal operation.
- ⚠️ **`normalizeTrackingStatus` checks failure/return BEFORE the delivered
  tests**, because `delivery_failed` contains `deliver`. Telling a customer their
  parcel arrived when the carrier said the opposite is the worst wrong answer
  this function can give. Pinned by a test.
- **`unknown` is NOT final.** The cron re-checks anything non-final, and treating
  unknown as settled would strand a parcel checked before its first scan.
- `shippoCarrierSlug()` bridges the display name (`Canada Post`, which
  `trackingUrl()` switches on) to Shippo's token (`canada_post`). Returns null
  for an unmapped carrier so the caller can say so, rather than asking a nonsense
  URL and getting a 404 that reads as "no tracking yet". A test asserts every
  carrier `trackingUrl()` knows also has a slug.
- **`/api/cron/track-shipments`** daily at 13:00 UTC, `MAX_PER_RUN` 60 within a
  45s budget, oldest-checked first so a backlog drains fairly. A **returned or
  failed** parcel reports to `error_log` under `shipping.delivery.problem` **with
  an alert** — it is the one outcome nobody finds on their own, and it needs a
  refund or a re-ship.
- Needs **`2026_08_order_delivery_status.sql`**. The orders route selects `*`, so
  the columns appear on their own once applied; the cron names the migration in
  its error rather than reporting a successful run over zero orders, which is
  what "nothing to do" looks like.
- Not yet done: showing it on the customer's own order page, and a
  "your order was delivered" email (queued behind Resend).

## 🔴 An order line is `qty` PACKS of `pack` UNITS (`src/lib/orderLine.ts`)
Reported by a real customer via Kyle, 2026-09-14: *"the receipts are not coming
out right… the tabs are only showing a single tablet like 2$ for example but the
total shows $200 because we actually have lets say 100 tablets purchased"*, and
*"listing unit amounts instead of grams for the powder both on site and on the
receipt"*. The receipt read:

    15 mg 7OH Tablet - Pineapple × 1      $2.65
    30 mg 7OH Tablet - Strawberry Lime × 1  $5.25
    15 mg 7OH Tablet - Berry Cherry × 1   $2.65
    Total                               $238.13 CAD

🔑 **One expression, written out five times, wrong in four of them.** `qty`
counts **packs** and `pack` is **units per pack** — so `× ${qty}` is the number
of boxes, not the number of tablets, and `price × qty` multiplies the **per-unit**
price by the number of boxes. Every surface that lists an order had its own copy:
the confirmation email, the abandoned-cart email, `/account`'s order list, the
order detail page and the admin's expanded row. This is the `trackingUrl()`
failure again, and the receipt is where it finally cost something — three lines
adding to $10.55 under a $238.13 total reads as the store having charged for
something it did not send.
- **`orderLines(items, catalog)` is now the only place either half is worked
  out**, and `orderItemsHtml` **does no arithmetic at all** — it takes
  `{label, amount}` and prints them. That is deliberate: the two email callers
  had *disagreed about what `price` meant* (abandoned-cart passed a pack price,
  the orders route a per-unit one), so a renderer that multiplies could only
  ever be right for one of them. There is nothing left there to get wrong.
- 🔴 **The size is `packTierLabel`, the wording on the tile the customer
  clicked** — "100-pack" for a tablet, **"1 g" for a powder**. Powder quantities
  are stored in **tenths of a gram**, so `pack: 10` is one gram; the admin row
  printed `${pack}-pack · ${units} units` for everything and therefore read
  **"10-pack · 10 units"**, which on the screen used to pack the parcel reads as
  ten grams — ten times what was bought.
  ⚠️ Kristine read that as "should say 10 grams". It should say **1 g**; the
  `10` is tenths. Don't ship the tenfold reading.
- ⚠️ **A single unit of an item-sold product keeps the plain `name × qty`
  form.** "Berry Cherry — Single × 3" is worse than "Berry Cherry × 3", and that
  is the common case. `unit` decides on its own, so a powder at `pack: 1` is
  still "0.1 g" rather than a bare item.
- 🔑 **`orderLineAmount` is `packPrice(p, pack) × qty`, which is exactly what
  `priceOrder` sums** — so a receipt built from it reconciles to its own footer
  instead of contradicting it. Pinned by a test that walks both.
- **An unknown product keeps its line with a null amount**, never dropped: a
  line vanishing is how a total stops adding up with nothing to explain it, and
  eight products are `active = false` on purpose.
- ⚠️ **The same slip was in `handleReorder` on the order detail page** —
  `addItem(item.id, item.qty)` with no pack, so reordering one 100-pack rebuilt
  the cart as a **single tablet**. `/account`'s own Buy-it-again already passed
  it; that copy did not. Pinned.
- **`DbProduct` now carries `unit`.** The admin fetches it beside the names and
  runs it through `cleanUnit()` — a malformed row would otherwise divide by zero
  and print "Infinity g" on the packing screen. It is the **fourth** column
  whose absence from a mapping would be silent, after `unit` in `dbToProduct`,
  `sale_percent` and `sold_out_packs`; a test asserts the interface declares it,
  because without it the map is silently all-empty and every powder goes back to
  "10-pack · 10 units".
- **`orderItemsHtml` escapes the label.** Product names are admin-editable and
  an unescaped `<` in one breaks the markup of every order confirmation.
- ⚠️ **The template preview's `itemsTable` sample is a PACK line and a powder
  line**, not two singles. The old "Berry Cherry × 2" sample is the one shape
  that cannot show whether the pack wording is right, which is how a test send
  would have gone on hiding this.
- The chat widget's cart summary goes through `orderLineLabel` too — whoever
  answers has to see the real cart, and `(10-pack)` on a powder is one gram.
- Pinned by `src/lib/orderLine.test.ts` (21 tests, **twelve mutations
  verified**). ⚠️ One assertion had to be widened during that: `not.toMatch(/\*\s*(i|l)\.qty/)`
  let `* (l.qty ?? 1)` straight through. The rule is that **quantities are not
  the renderer's business at all**, so it now forbids `qty` anywhere in that
  function body — a check narrowed to one spelling of a mistake catches one
  spelling of a mistake.

## 🔴 Product JSON-LD belongs on a PRODUCT page and nowhere else
Google Search Console, 2026-09-14: **5 Merchant listing issues and 1 Product
snippet issue on `7ohyea.ca`** — missing `price` (twice, under two names),
missing `image`, and missing `shippingRate` / `deliveryTime` / `validFrom`.

🔑 **All six came from ONE block, and it was not on a product page.** The city
landing pages (`app/cities/[city]/page.tsx`) emitted a `Product` schema named
`7OH Tablets — Toronto` with an Offer carrying `priceCurrency` and
`availability` and **no price**, no `image` key at all, and a `shippingDetails`
holding only a `shippingDestination`. The product pages' own markup was correct
throughout — which is why nothing on screen looked wrong.
- 🔴 **It was DELETED, not completed.** There is no product there to describe:
  no SKU, no price, no photograph, and the Offer's `url` pointed at the landing
  page rather than at anything buyable. Filling the fields in means **inventing
  a price and an image for a product that does not exist**, and structured data
  that disagrees with the page is how a rich result gets pulled and a Merchant
  listing suspended — silently, because it validates perfectly while being
  false. Same rule as the standing ban on publishing `products.rating` as
  `aggregateRating`.
- ⚠️ **The `FAQPage` schema on those pages is legitimate and stays.** Those
  questions really are on the page. Pinned, so "remove the structured data from
  the city pages" cannot take it too.
- 🔴 **A half-filled `shippingDetails` is worse than none**, and completing this
  one honestly is impossible: no page here may name a shipping price
  (`shippingCopy.test.ts`), because the real figure comes from the customer's
  address at checkout and `FLAT_RATE_FALLBACK` fires only when a carrier cannot
  be asked. `productSchema.test.ts` therefore says: a `shippingDetails` carries
  a rate **and** a delivery time, or it does not exist. Today it does not exist.
- ⚠️ **`image` on the product page is conditional ON PURPOSE and is NOT the
  bug.** Eleven catalogue products carry no photograph, so `absoluteImageUrl`
  returns nothing and the key is omitted. **The remedy is photographs, a content
  task.** Pinned against a "fix" that substitutes the OG plate or another
  product's picture — the rule that stopped the SR17018 tablet being given the
  7OH Orange tablet's photo. Those eleven get no product rich result until they
  have one of their own, and that is the honest state.
- Pinned by `src/lib/productSchema.test.ts` (10 tests, **nine mutations
  verified**): exactly one file may declare a `Product` schema, the offer states
  price / currency / availability, the price is the **sale** price
  (`unitPrice(p)`, never `p.price`), the rating still comes from
  `getReviewAggregate`, and the city pages keep their FAQ.

### 🔴 Site-wide JSON-LD: `src/lib/siteSchema.ts` (2026-10-12)
Three external crawls in a row reported **"Json ld missing"** at HIGH severity
on `/`, `/about`, `/contact`, `/terms`, `/partner` and every URL that redirects
to `/shop`. **The finding was TRUE** — only four files emitted structured data
(the product page, the blog article, the city pages, `/shipping`), so most of
the site described itself to a crawler as an untyped document.
🔑 **The fix is the SITE's own facts, not the payload that came with the
report.** Every suggested block was refused for the reasons in the section
below, and the gap it named was real anyway. Those are two separate questions
and conflating them is how a legitimate finding gets ignored three times.
- **`Organization` + `WebSite` in ONE `@graph`, rendered in the ROOT layout**,
  so it reaches every page. `/` is a client component with no layout of its own
  between it and `app/layout.tsx`, so there is nowhere more specific to put it.
  🔑 **Repeating it on ~130 pages is safe BECAUSE of the `@id`s** (`…/#organization`,
  `…/#website`). Nodes sharing an `@id` are one node to a consumer; drop them
  and every page declares a separate identically-named organisation.
  `publisher: { '@id': ORG_ID }` is then a reference rather than a second copy.
- 🔴 **NO `legalName`.** `billingName.test.ts` keeps the entity off every
  crawlable page — a customer's search for it returned this storefront, which
  is why it was stripped — and a `legalName` would put it back on all of them
  at once, in a field built to be machine-read.
- 🔴 **NO `potentialAction` / `SearchAction`.** The obvious addition is a
  sitelinks search box at `/shop?q={search_term_string}`, and **`/shop` holds
  its search in component state and reads no query parameter at all**, so that
  template silently resolves to the unfiltered shop. Same class of claim as an
  invented SKU. Build URL-driven search first if it is ever wanted.
- ⚠️ **`contactEmail`, never `etransferEmail`** — the second is a bank
  auto-deposit address that *contains the billing entity*, and two surfaces had
  already reached for the wrong one while the strings matched. ⚠️ **No
  `sameAs`**: every handle in `SITE.social` is empty, and a guessed profile URL
  tells Google this brand is somebody else.
- **`/shop` additionally gets `CollectionPage` + `ItemList`**, in its layout
  (the page is a client component, same split the metadata already uses). It is
  the landing site for ~15 redirected Wix URLs carrying the rankings this whole
  migration protects.
  🔴 **Built from `getProducts()`, never a hand-written list** — eight products
  are `active = false` and the set has drifted three times in a month.
  🔴 **Each entry is `url` + `name` and NO OFFER.** A nested `Product` per item
  is the shape every pasted payload wanted, and it would restate the catalogue
  in a second place able to disagree with the product page that already states
  it correctly. `productSchema.test.ts`'s "exactly one file declares a
  `Product`" rule still holds and covers this automatically.
  🔴 **`export const revalidate = 3600` is LOAD-BEARING.** `getProducts()` goes
  through Supabase's own client rather than an instrumented `fetch`, so Next
  prerenders `/shop` once and would freeze `itemListElement` at deploy time —
  advertising a switched-off product to Google, in markup no screen shows. Same
  note, same reason, as `sitemap.ts`. An hour rather than `force-dynamic`: a
  Supabase query per visitor to be fresher than anyone needs.
  ⚠️ **An empty catalogue omits `mainEntity` entirely** rather than publishing
  `itemListElement: []`, which would state that the shop sells nothing on the
  one morning the database is down. The `dbFallback.ts` rule.
- Pinned by **`siteSchema.test.ts`** (17 tests, **ten mutations verified**),
  including the root layout rendering nothing (the whole change inert, with
  nothing failing), a hardcoded shop list, an empty list published, a
  `legalName`, the payment address, a `SearchAction`, an offer on a list entry,
  a dropped `@id`, a relative logo URL and a testing claim in a description.
  ⚠️ **The testing sweep is its own assertion here**: `testingCopy.test.ts`
  reads page copy and its patterns do not reach a JSON-LD property name, which
  is exactly how two banned claims survived the 2026-09-06 sweep inside
  `metadata` objects.
- ⏭️ **Not added, and deliberately:** `ContactPage` / `AboutPage` / `WebPage`
  wrappers on the individual pages. The sitewide graph already gives each of
  them structured data, and a `ContactPage` carrying nothing Google reads is
  markup for a checklist rather than for a reader.

### ⚠️ What an SEO tool's SUGGESTED payload is worth here (2026-10-12)
Three audits now have arrived with ready-made JSON-LD to paste in, and all were
**refused**. Recorded so it is not re-litigated every time one lands.
🔑 **Refusing the payload is NOT refusing the finding** — see the section above,
where the real gap those reports named was closed from the site's own facts.
- 🔴 **The data in them is INVENTED.** The 2026-10-12 batch offered
  `sku: "7OH-30MG-ICE-BERRY"`, `mpn: "7OH-2505-IB"`, nine priced offers
  ($6.00–$1200.00) and `availability: InStock` — for `ice-berry-30`, a product
  that is **switched off**. It also wrote `shippingRate: {value: "0.00"}`, which
  is false, and which `shippingCopy.test.ts` forbids any page from stating.
  Structured data that disagrees with the page is how a rich result gets pulled
  and a Merchant listing suspended, and it validates perfectly while being
  wrong.
- 🔴 **It carries the BANNED claims, and the guard would NOT have caught
  them.** The payloads assert `"verified alkaloid content"` and
  `additionalProperty: "Certificate status: COA available"`; the suggested meta
  descriptions say "lab-tested", "View the COA" and "certificates of analysis".
  Only the **powders** are tested and no COA is published — and
  `testingCopy.test.ts`'s patterns do not match those particular spellings, so
  the build would have gone green. **That is a stronger reason to refuse than
  "the test would fail".**
- 🔴 **The suggested TITLES conflict with instructions already on file.** It
  wants the home title changed, which the owner set verbatim on 2026-09-22, and
  wants the head term added to every product title — the exact spread two
  sections up forbids, since it splits the signal between pages that then
  compete.
- ⚠️ **"Image missing alt text" is a FALSE POSITIVE on all four hits.** The
  hero plate, `newsletter-bc.webp` and `about.jpg` all carry `alt=""`
  deliberately: they are decorative, the headline beside them carries the
  meaning, and `HeroCarousel` hardcodes it with a comment saying so. A crawler
  cannot tell an absent `alt` from an empty one. **Inventing alt text for a
  decorative photo makes a screen reader worse, not better** — do not "fix" it.
- 🔑 **What the audits ARE good for is the OUTCOME they observe**, which is why
  both were worth reading: the duplicate `<h1>` on ~130 pages, and three
  products serving `Product not found`. Take the finding, refuse the remedy.
  ⚠️ Note also that every URL it crawls is a **Wix legacy path**, so it reports
  whatever the redirect lands on against the old URL — several "problems" are
  just `/shop`'s own title and description seen through a 308.

### 🔴 Two false testing claims were found in the same pass
The deleted schema's description read *"Premium **lab-tested**
7-hydroxymitragynine **tablets** with fast shipping to Toronto"*, and the city
hero's eyebrow read *"Lab-tested · Ships across Canada"* on a page selling
tablets. Both are the claim the 2026-09-06 sweep removed from ~50 places — only
the **powders** are tested.
- 🔑 **They survived that sweep because they were not page copy.** One was
  inside a JSON-LD object, one was a two-word eyebrow. The sweep corrected 36
  instances in `cities.ts` and read past both in the file beside it. A third,
  `"Wholesale pricing on lab-tested 7OH tablets"`, was in
  `wholesale/layout.tsx`'s **metadata** — the sweep's notes name
  `wholesale/page.tsx`, not its layout.
- **`testingCopy.test.ts` now has a pattern for the one shape that cannot be
  read both ways**: `lab-tested` sitting directly on `tablet`.
  🔴 **The 30-character budget was MEASURED and a looser one flags the CORRECT
  sentence.** `"lab-tested 7OH tablets"` is 5 characters between the two words
  and `"lab-tested 7-hydroxymitragynine tablets"` is 22; the true wording on
  `/about` and `/` — *"lab-tested for purity and alkaloid content before a
  tablet is made"* — is 41, and *"...before they go into a tablet"* is 47. At 60
  both true sentences fail. **Re-measure before widening it.** The character
  class also excludes quotes and commas, so `purity: 'Lab-tested', form:
  'Pressed tablet'` in `products.ts` is not a phrase — that field renders under
  the label "Purity of the input powder".
- ⏭️ **STILL OUTSTANDING, and it needs the owner's wording: 7 of 25 product
  BLURBS make the banned claim.** `berry-cherry-15`, `grape-15`, `mojito-15`
  and four others read *"Research-grade and lab-tested for consistent,
  reproducible alkaloid content batch to batch"* — a **measured alkaloid content
  per tablet**, batch by batch, which is explicitly on the false list. It is
  served in the product page's JSON-LD `description`, so Google has it.
  🔴 **`blurb` is a DB column edited in /admin; `products.ts` is only the outage
  fallback**, so this is a SQL `UPDATE` plus the fallback in the same pass — the
  `products.sub` trap. Not guessed at here: rewriting seven product
  descriptions is the owner's copy decision. **Add the guard pattern in the same
  change that fixes them**, never before, or the build goes red and then goes
  unread.

## The customer is told PROCESSED, never shipped (`src/lib/fulfilmentCopy.ts`)
Owner via Kyle, 2026-09-17: *"orders do not show as shipped on peoples accounts
on the site when labels have been printed. Needs to say 'order processed and
shipping soon, please keep an eye on your tracking'"*.

🔴 **`fulfillment_status = 'fulfilled'` means A LABEL WAS BOUGHT and nothing
more.** The parcel sits in Nanaimo until it is handed over — next business day,
or Tuesday over a long weekend. The account pages said "Shipped", so a customer
watched a tracking number report nothing for two days and concluded the parcel
was lost. There IS a real delivery status (`orders.delivery_status`, filled by
`/api/cron/track-shipments`) but **no customer-facing page reads it yet**, so
`fulfilled` cannot honestly be narrowed to "in transit" here.
- 🔑 **One module because the wording is on FOUR surfaces** — the account order
  list, the detail pill, its shipment block and its no-tracking line — plus the
  shipped email in its own file. It had **already drifted**: the email was
  corrected 2026-09-14 and the account pages went on saying "Shipped" for three
  more days, which is exactly what Kyle reported.
- ⚠️ **The no-tracking line must not promise a number that may never come.** It
  said *"Tracking info will appear here once available"* — "once", not "if" —
  and a local drop-off has no tracking number ever (`fulfilGuard.test.ts` exists
  because hand-fulfilling with an empty box is supported). The first replacement
  made the same promise in softer words and the test caught it, which is why
  that assertion is written against the **promise**, not the verb.
- ⚠️ **Import-free** — both readers are client components.
- Pinned by `fulfilmentCopy.test.ts` (9 tests, **eight mutations verified**).

## 🔴 The order records the IP it was placed from (`orders.client_ip`, 2026-10-10)
Kristine, of an address reported as spamming the store: *"Also see if we can get
IP of attacker to ban them?"* — and nothing could answer it.
🔑 **The only IPs the system held were the rate limiter's own `order:<ip>` keys
in `rate_limits`, and `prune_rate_limits()` deletes those after ONE DAY.** So
the evidence for any incident is gone by the next morning, which is exactly
when somebody gets round to looking. `orders` held no IP at all, so there was
no history to go back to and no way to build one retroactively.
✅ **`2026_10_order_client_ip.sql` APPLIED 2026-10-11** (owner ran it and
reported *"Success. No rows returned"*, which is the normal response to DDL;
recorded on her word — the sandbox cannot read this database). The proof that
arrives on its own needs no database access: a new order's expanded row in
`/admin` → Orders shows an IP under the email. If it never does, check
`/admin/dev` → Errors for `order.ip_unsaved`, which is where the failed write
reports and which names the migration.
- 🔴 **It is NOT in the INSERT, and that is the whole safety argument.**
  PostgREST rejects an insert naming a column that does not exist, and this
  insert *is* the order — so until `2026_10_order_client_ip.sql` is applied
  **by hand**, putting it there would 500 **every checkout on the site**. It is
  a best-effort UPDATE after the insert, where a failure costs one missing IP.
- 🔴 **Its own statement, never folded into the attribution UPDATE above it.**
  Sharing that one is the smaller diff and takes `source`/`medium`/`campaign`/
  `referrer`/`landing` down with it for as long as the migration is
  outstanding — PostgREST fails the whole update over the one unknown column.
  Two statements cost a round trip and cannot take each other down.
- 🔴 **The value comes from `clientIp(req)` and NEVER from the body.**
  `createOrderSchema` is `.passthrough()`, so a request can carry `client_ip`
  — and an attacker-supplied IP is worse than none, because it is the one field
  anybody actually acts on. Same rule as the subtotal and the parcel's `unit`.
  ⚠️ `clientIp` reads the **LAST** hop of `x-forwarded-for`, not the first: the
  first entry is whatever the client claimed, and Vercel's edge appends the
  real address at the end. Reading the wrong end records a header the spammer
  controls and calls it proof.
- ⚠️ **`'unknown'` is stored as NULL.** That is what `clientIp` answers with no
  usable header; as a literal it reads like an address, groups every
  unidentifiable order under one value, and is precisely the sort of thing
  somebody eventually pastes into a firewall.
- 🔴 **A failed write reports `order.ip_unsaved` (`alert: false`)**, where the
  attribution write beside it is silent. The difference is deliberate: an
  unapplied migration here leaves the column empty on exactly the orders
  somebody will later need, and they would discover that *during* the next
  incident. One row on `/admin/dev` → Errors naming the migration, not mail.
- ✅ **A COLUMN IS FINE HERE, where `staff_notes` had to be its own table** —
  and the precedent next door says the opposite, so the difference is written
  into the migration. `orders_select_own` hands a signed-in customer the whole
  row, which disqualified a staff note (written *about* them). An IP is the
  customer's **own** — the address their browser connected from — so returning
  it discloses nothing they do not have. No separate table, and **no
  column-level revoke**, which would break their `select('*')` outright.
- ⚠️ **It is rendered in `/admin` → Orders → expand**, under the email,
  `user-select: all` so it is one click to paste into a firewall. Capturing a
  value nothing ever shows is the `inquiries` table again — written for months,
  read by nothing, found useless at the moment it was needed.
- ✅ **RETENTION IS 30 DAYS** (owner's call 2026-10-11), enforced by
  `/api/cron/prune` — daily, beside the two RPC prunes. `ORDER_IP_RETENTION_DAYS`
  is the one place the number lives.
  🔴 **It NULLS the column and never deletes the row.** The order is a financial
  record; only the address goes. That misreading is one word away in a route
  whose other two tasks delete rows, so it is pinned.
  🔴 **In the ROUTE, not as an RPC in a migration** — every migration here is
  applied by hand, so a function added now would leave the retention inert until
  somebody remembered to run it. That is the `subscribers.source` trap on the one
  job whose entire value is that it happens without anybody thinking about it.
  ⚠️ **`.not('client_ip', 'is', null)` is load-bearing twice.** Without it the
  statement rewrites NULL over NULL on every order past the window every day, and
  the `cleared` count then reports all of them — so the one number on the
  response stops meaning anything.
  ⚠️ **It is a retention window, not a ban window**, and the two get conflated.
  Nothing here blocks anybody; see the bullet below on why an IP ban is worth
  less than it sounds.
  ⚠️ A failure reports **`cron.prune.order_ips`** and the detail names the
  migration — PostgREST refuses a statement naming an unknown column and says
  only that, which reads as a code fault rather than an unapplied migration.
  Pinned by `orderIp.test.ts` (**eleven mutations verified** on this half,
  including a `delete()`, the filter dropped, a literal window beside an unused
  constant, the window widened to 365, the call moved inside the TASKS loop, and
  the cron entry removed from `vercel.json`).
  ⚠️ One of my own assertions **survived its first run**: it sliced *forward*
  from the call and checked the `try` looked right, so wrapping the whole thing
  in a loop matched the regex and passed. It is anchored on **order** now — the
  call must come after the TASKS loop's own catch. *Measure the property, not
  the shape of the code around it.*
- 🔴 **The PRIVACY POLICY moved in the same change**, and must move back if
  this is ever removed. Section 1 now names the IP among what is collected,
  section 2 states the purpose *and bounds it* (not profiling, not advertising,
  not cross-site), and the revision date moved — section 8 promises material
  changes are dated, so a stale date is the one factually false sentence a
  privacy policy can carry about itself. Same rule the GA4 pass followed.
- ⚠️ **An IP ban is worth less than it sounds, and that was said before
  building this.** A residential address rotates (mobile data, carrier NAT), so
  a ban can catch bystanders sharing that NAT while not stopping anyone
  deliberate. This column exists to make an incident *answerable*, which is a
  different and more durable thing than making it blockable.
- Pinned by `orderIp.test.ts` (15 tests, **thirteen mutations verified**),
  including the column pasted into the INSERT, folded into the attribution
  update, taken from the body, `'unknown'` stored as a literal, `NOT NULL` on
  the column, the index dropped, the admin stopping rendering it, and the
  policy sentence or its revision date reverted.
  ⚠️ **One mutation survived the first run** and it is this repo's own recorded
  trap: `if (false) void reportError(…)` leaves every character of the call in
  place, so matching the call text proves nothing. The assertion anchors on the
  **guard** (`if (ipErr)`) now — the same correction `shippedEmail.test.ts`
  already carries for `const emailed = false && await sendShippedEmail(…)`.
  ⚠️ **A second assertion failed against CORRECT code**: a bare `/not null/`
  matched the migration's own prose (`where client_ip is not null`, in the
  retention snippet it suggests). SQL comments are stripped before matching and
  the pattern is narrowed to the column's own constraint. `noComments()` for
  the **tenth** time in this file — assume it applies to any new check.
  Replayed twice against a scratch Postgres: idempotent, existing rows
  untouched and still NULL, index created.

## 🔴 Private staff notes: `order_notes`, NEVER a column on `orders` (2026-09-27)
Owner via the client: *"a place for me to add notes to orders that only I can
see"*. `/admin` → Orders → expand, below the customer's own checkout note, with
a `✎` marker on the row so a note can be found again.
🔴 **A COLUMN ON `orders` COULD NOT HAVE BEEN PRIVATE, and that decided the
whole design.** `orders_select_own` grants a signed-in customer SELECT on their
own order rows, and **RLS is ROW-level, not column-level** — it hands over the
whole row. `src/app/account/page.tsx` does a plain `.from('orders').select('*')`
through the browser's own client, so `orders.staff_notes` would arrive in the
customer's network tab whether or not anything rendered it.
⚠️ **Narrowing that select fixes nothing**: the customer holds a real token and
can ask PostgREST for `?select=staff_notes` directly. A column-level
`revoke select (staff_notes) … from authenticated` is *worse* than useless —
Postgres then errors their `select('*')` outright, so the account page breaks
for everyone rather than leaking for one. **Check this before adding any
"internal" field to `orders`.**
- ✅ **`2026_09_order_staff_notes.sql` — APPLIED 2026-09-28** (owner's word).
  Its own table, RLS on and no policy, the
  standing pattern for the thirteen server-only tables here. anon and
  authenticated read nothing at all; `service_role` bypasses RLS, and
  `/api/admin/order-notes` behind the `orders` permission is the only way in or
  out. `on delete cascade`, because orders have been emptied twice here.
  🔴 **The migration REFUSES TO COMMIT if a policy exists on the table.** The one
  edit that would undo all of this is a well-meaning "the customer should see
  their own row" pass, and it would be silent. Verified by adding one.
- ⚠️ **`orders.notes` is a DIFFERENT and older field** (`2026_09_order_notes.sql`):
  the CUSTOMER's checkout note, shown back to them and printed in their
  confirmation email. Opposite audience. The two are rendered in visibly
  different blocks — amber vs dashed sage — and the staff one is labelled
  **"not shown to the customer"**. That sentence is the feature, not decoration:
  somebody who is not certain which box is which writes nothing, or writes it
  somewhere worse.
- 🔴 **The read is PAGED.** A plain select is silently capped at 1000 rows and
  the notes that vanish would be the ones on the OLDEST orders — where an empty
  box reads as "I never wrote one here" rather than "this did not load".
  A failed read answers **500, never `{}`**: "you have written no notes" is the
  wrong answer to "I could not read your notes", and it is the one that gets
  acted on. Same empty-vs-broken rule as `dbFallback.ts`.
- ⚠️ **A blank note DELETES the row rather than storing `''`.** Two spellings of
  "no note" is how the row marker starts pointing at orders with nothing in them.
- ⚠️ The unapplied migration is reported on screen with the filename, not
  thrown — every migration here is applied by hand, and a note box that silently
  refuses to save is reported as the admin being broken.
- ⚠️ **The marker adds no COLUMN** — it sits inside the existing order-number
  disclosure, which already truncates. That grid is 1314px and already scrolls
  sideways; a thirteenth column pushes Actions further off screen
  (`adminTable.test.ts`). It carries `role="img"` + a label rather than
  `aria-hidden`: it is the only thing saying the order has a note.
- Pinned by **`orderStaffNotes.test.ts`** (22 tests, **ten mutations verified**),
  including a second reader added to the customer's order GET and a policy added
  to the migration. Replayed twice against a scratch Postgres.
  ⚠️ **One assertion failed against correct code on its first run**: a bare
  `/order_notes/` also matches the older `2026_09_order_notes.sql`, and that
  filename appears as a real string in `/api/orders`' error hint. `\border_notes\b`
  separates them — there is no word boundary inside `2026_09_order_notes`,
  because `_` is a word character.

## Orders table + shipment details

### 🔴 The Method cell is a coloured chip, and it is no longer hidden on a phone (2026-10-29)
Owner via Kristine: *"make the etransfer orders a bit different color than the
credit card orders"*. `src/lib/paymentMethod.ts`.
🔑 **It is a WORK QUEUE, which is what makes a colour worth spending here.** The
three methods are reconciled in three different places and only one is
automatic: card lands in Square by itself, an e-Transfer arrives at
`SITE.etransferEmail` and — since the account came **off auto-deposit on
2026-10-25** — has to be *accepted* by hand, and crypto is a USDC transfer
checked against a wallet. "Which of these are e-Transfers" is asked of this
table daily and could only be answered by reading a column of identical grey.
- 🔴 **It was NOT rendering on a phone at all, and the note justifying that was
  wrong on its own terms.** `.admin-td-detail` drops the money breakdown below
  760px on the stated grounds that *"the row's own ▶ expander shows every one of
  them in full"* — true of subtotal, shipping and tax, and **false of the
  method**, which `OrderDetail` has never named. So on the surface the owner
  actually reads this admin on, the thing being coloured was absent. The cell
  lost `admin-td-detail`: the method is not money, it is a property of the order
  like Payment and Fulfilment, both of which stay. ⏭️ Four breakdown lines are
  still hidden and that decision is unchanged.
- 🔴 **A CHIP, not a `Badge`, and the difference is load-bearing.** Payment and
  Fulfilment sit two columns along on desktop and as the *very next lines of the
  same card* on a phone. Those are uppercase mono letter-spaced because they are
  STATES somebody acts on; this is sentence case and proportional because it is
  a property that never changes. Three pills that look identical a few pixels
  apart read as three of the same kind of decision — the Ship modal trap.
- 🔴 **`card` keeps the grey it already had.** It is the common case and the one
  needing nothing from anybody, so the request is answered by making the other
  two stand out. A table where every row is coloured says as little as one where
  none is.
- ⚠️ **Blue and violet because every other hue here is spoken for** — red means
  stop, `--warn` amber means "works but needs attention", `--ok` green means
  fine. A payment method is none of those, and borrowing one is how the dev
  panel ended up painting a passing check in the brand red. Neither is red by
  `brand.test.ts`'s own `isRed`, which **already sweeps all of `src/`** — so
  there is deliberately no second copy of that predicate in the new test.
- ⚠️ Contrast measured on the chip's **own ground**, not on white (a tinted pill
  is its own background): e-Transfer **5.77:1**, crypto **6.06:1**, card
  **5.13:1**. The test reads `--paper-2` / `--ink-3` out of `globals.css`, so
  moving either token fails here rather than quietly dropping under AA.
- ⚠️ **An unrecognised method is PRINTED, never filed under Card.**
  `payment_method` is a stored column and this is a display map, so they can
  disagree — a legacy `stripe` row, or a fourth value added to
  `orders_payment_method_check` first. Falling back to "Card" hides it under the
  one method that needs no attention, the dangerous direction.
- ⚠️ **The label is on the WRAPPER, never on the chip** — the chip is
  `display: inline-block`, which beats the phone rule, so a `data-l` on it would
  print "METHOD" *inside* the coloured pill. Same trap and same fix as the
  Payment badge beside it.
- **Import-free**, same rule as `shippingRates.ts` / `fx.ts` / `numericField.ts`.
- ✅ **`/cart`'s payment-method picker takes the same three colours** (asked for
  the same day: *"Also changed it in the checkout page"*), on the **icon**, and
  **only while the row is unselected**.
  🔑 **That restriction is the whole safety argument for touching a
  conversion-critical control.** Colour in that picker already means *selected*
  — red border, tinted ground, red radio — so painting a selected row by method
  would put two meanings on one property. The selected state is byte-identical
  to what it was; unselected is also exactly when the customer is comparing.
  🔑 **It closes a real defect on the customer's side**: e-Transfer and crypto
  **share `IconTransfer`**, so two of the three rows were identical but for the
  words. `card` resolves to `var(--ink-3)`, the grey the picker already drew, so
  that row is unchanged either way.
  ⚠️ **`paymentMethodColor()` DELEGATES to `paymentMethodChip()`** rather than
  keeping its own map — one blue, both surfaces. Measured on the unselected
  row's own `--card` white: e-Transfer **6.70:1**, crypto **7.10:1**, card
  **5.13:1**.
  ⏭️ **Deliberately NOT done**: tinting the whole e-Transfer row, or styling it
  as the recommended no-fee option. Both are merchandising decisions and are the
  owner's to ask for; neither is inferable from "a bit different color".
- Pinned by `paymentMethod.test.ts` (21 tests, **seventeen mutations verified**,
  including the cell reverting to grey text, `admin-td-detail` pasted back, the
  `data-l` moved onto the chip, the chip made uppercase mono, a hardcoded hex in
  place of the map, e-Transfer painted the same as card, crypto the same as
  e-Transfer, an unknown method filed under Card, a colour under AA, the picker
  reverted to a flat grey, the picker given its own palette, and the selected
  row painted by method).
  ⚠️ **Two survived the first run on the checkout half and both are
  instructive.** Giving `paymentMethodColor()` its own `etransfer ? '#2563eb'`
  ladder passed everything, because every assertion read the **call site** — the
  call site was fine, and the thing that would have disagreed with `/admin` is
  the function. And a ladder carrying the **same** hexes is an *equivalent*
  mutant no value check can see: harmless today, a second place to edit the
  first time a colour moves. So the helper is now checked both by value and by
  body.
  Browser check: **`scratchpad/verify-payment-method.js`** (60 assertions at 390
  and 1440, over `/admin` **and** the real `/cart` picker), which reads the
  **computed** colour and the `::before` content — the only thing that can say
  the label landed outside the pill.
  ⚠️ **The card-vs-e-Transfer comparison is made AFTER switching the
  selection.** Card is the default choice, so at rest it is brand red whatever
  this change does, and the obvious assertion passes against a picker nobody
  touched.
  ⚠️ **Verified failing against the old cell pasted back and rebuilt**, not just
  passing against correct code.
  ⚠️ Two of my own anchors failed first, the standing lesson again: `MoneyRow`
  sits *above* `OrderDetail` and `ImageField` 500 lines *below* `MethodChip`, so
  both windows ran to -1 or to the end of a 7,600-line panel. There is an
  `fnBody()` helper now that stops at the next top-level declaration and
  **self-checks its own size**.

- **Tracking lives in the FULFILMENT column, not Actions.** It was a fourth item
  in a fixed 168px actions cell beside two or three buttons, so a shipped order's
  row ran past the edge of the table and the buttons were clipped. It was also
  the wrong column: a tracking number is not something you can do. The actions
  cell now wraps (`flexWrap`, no `flexShrink: 0`) instead of pushing out.
- **The expanded row has a SHIPMENT block** — carrier, full linked tracking
  number with Copy, and what the customer paid for shipping. None of it was on
  screen before: a fulfilled order still showed only what the customer *chose*,
  and the tracking number was truncated to ten characters and unlinked in the
  actions column. Everything else meant opening Shippo.
- **`carrier` is what shipped; `shipping_method` is what was sold.** When they
  disagree the block flags **NOT WHAT THEY PAID FOR** (`shippedDiffers()`,
  compared on the carrier only — a different *service* from the same carrier is
  a normal re-quote and not worth flagging). The customer's shipped email names
  `carrier`, so a silent substitution is a support call nobody saw coming.
- **The label PDF is stored** in `orders.label_url`
  (`2026_08_order_label_url.sql`), written by the buy route as its own statement
  — folding it into the fulfilment write would mean Postgres rejecting the whole
  update over one unknown column, i.e. a bought label leaving the order
  unfulfilled. The SHIPMENT block shows a **⬇ Label PDF** link when there is one.
  Orders shipped before the column existed have no URL to offer and cannot be
  backfilled, so they still get the "it's in Shippo" line — that is the honest
  state, not a gap.
- ⚠️ **Optional admin fields must clear to `null`, never `undefined`.** Reported
  as "Badge text does not allow blank": the handler was
  `set('badge', v || undefined)`, and `JSON.stringify` **omits undefined keys**,
  so emptying the box sent a PATCH with no `badge` key at all and Postgres kept
  the old value. The editor closed as if it had saved. The same slip was on
  `compare_at` (a sale price could never be removed), `stock` (a tracked product
  could never go back to untracked) and `cost`. `gallery` already had it right.
  The interface fields carry `| null` so the fix typechecks, and
  `clearableFields.test.ts` fails on `set('<field>', … undefined)` for any of
  them.
### 🔴 A tracking number added AFTER fulfilment emailed nobody (fixed 2026-09-22)
Kyle, 2026-09-22: *"people still not getting tracking emails"*. Three defects
that compose into one silent hole, and every step of it was documented,
supported behaviour:
1. **Mark shipped with the tracking box empty** — a real workflow
   (`fulfilGuard.test.ts` exists for it: a local drop-off has no number, and
   often one simply is not to hand yet). The customer is emailed, and the
   no-tracking branch of `shippedEmail.ts` says *"Your tracking number will
   follow shortly."*
2. **The Ship button then disappears** — `openFulfill` is offered only while
   `fulfillment_status === 'unfulfilled'`, so there was **no screen anywhere in
   the panel** that could fill the number in afterwards.
3. **And if it were filled in, nothing would send** — the orders PATCH gated on
   the *transition* to `fulfilled`, which had already happened.
🔑 **So the store made a promise in writing and had no code path that could
keep it**, with nothing failing and nothing logged. From the customer's side it
is indistinguishable from the mail going to spam, which is why it survived a
week of looking at deliverability instead.
- 🔴 **The rule is about the CUSTOMER'S KNOWLEDGE, not a status change.**
  `shouldSendShipped(prev, next)` in **`src/lib/shippedNotify.ts`** (import-free):
  send when the order is fulfilled and carries a number they have not been told
  — first fulfilment (unchanged), a number arriving later, or a **corrected**
  one. Not on a restated number, not on a cosmetic whitespace/case edit, not
  when the number is cleared, not when un-fulfilling. The no-re-send property
  the old transition gate existed for is preserved; only the mechanism moved.
  ⚠️ `prev` must select **`tracking_number`** or "the number arrived" is
  undetectable and the fix is inert — pinned, because nothing else would notice.
- 🔴 **The PATCH now CHECKS the send result.** `sendEmail` returns `false`
  rather than throwing and this call site ignored it, while the buy-label path
  reported the identical failure as `shipping.label.email_unsent`. **One of the
  two paths being observable is why "people are not getting tracking emails"
  went a week without a single row of evidence.** New scope:
  `shipping.shipped.email_unsent`.
- ⚠️ **The two customer emails no longer share one bare `catch {}`.** A throw
  while sending the payment-received notice skipped the shipped email entirely.
  Each has its own try/catch and the shipped one reports.
- **`TrackingEditor`** in `/admin` → Orders → expand → SHIPMENT adds or corrects
  the number, and says on screen that saving **emails the customer** — the one
  control in the panel whose whole purpose is to send a message. It PATCHes
  `fulfillment_status: 'fulfilled'` alongside the number, the same body
  `submitFulfill` sends: a PATCH carrying only `tracking_number` stores it and
  mails nobody, because `shouldSendShipped` reads the status off the request.
  ⚠️ The SHIPMENT block's `&& (o.tracking_number || o.carrier)` condition was
  **removed** — a fulfilled order with neither is exactly the state that needs
  the control, and it was the one state that rendered no block at all. A missing
  number now shows in amber as a promise outstanding, not an empty field.
- Pinned by `shippedNotify.test.ts` (12 tests, **five mutations verified**,
  including reverting to the transition gate). ⚠️ **Two tests had to be
  rewritten in this change**, both instructive: `shippedEmail.test.ts` required
  the literal `prev…fulfillment_status !== 'fulfilled'`, i.e. it **pinned the
  mechanism that caused the bug**, and was rewritten to pin the property (one
  shipment, one email) instead; and my own new assertion sliced from
  `sendShippedEmail(o)` to look for `const emailed`, which sits *before* it —
  it failed against correct code until anchored on the assignment.

### 🔴 Buying a label sent the customer NOTHING (fixed 2026-09-12)
Found by the owner's first real end-to-end test order. The parcel was fulfilled,
the tracking number was on the order, the Label PDF was there — and no shipped
email ever went out.
- **The mechanism.** `/api/admin/shipping` writes
  `fulfillment_status: 'fulfilled'` **straight to Supabase**, and a direct table
  write runs no application code. The shipped email lived inline in the orders
  PATCH, which that path never calls. Its own comment claimed the write
  *"triggers the shipped email"* — **the note asserted the behaviour instead of
  the code providing it**, which is how it survived every review.
- 🔑 **The manual path worked, which is exactly why nobody caught it.**
  "Already shipped it yourself? Enter tracking by hand" goes through `patch()`
  → the PATCH → the email. So the feature was demonstrably fine whenever it was
  checked by hand, and broken on the path a real parcel takes.
- **One implementation now, `src/lib/shippedEmail.ts`**, called from both. Two
  copies would drift on what they say about the same parcel — the failure
  `trackingUrl()` already taught this codebase once.
- 🔴 **The PATCH now sends only on a TRANSITION to fulfilled**, read off the
  same `prev` row that stops a re-cancel handing back stock twice. Without it,
  buying a label (email from the buy route) and then any later PATCH restating
  `fulfilled` would send a second copy.
- The buy route **awaits** it — a floating promise in a serverless function can
  be killed when the response returns — and checks the result, because
  `sendEmail` returns `false` rather than throwing. A false reports
  `shipping.label.email_unsent`. An email failure never fails the purchase: the
  postage is already bought and the admin has to be told that.
- ⚠️ Pinned by `shippedEmail.test.ts`, **eleven mutations verified**. Two
  survived the first pass and both are instructive: `const emailed = false &&
  await sendShippedEmail(…)` keeps the call text, so the assertion has to anchor
  on the *assignment*; and `carrier: label.carrier || null` appears in the
  fulfilment write a few lines above, so a whole-file check passes on the wrong
  occurrence — the argument list is sliced out and asserted on its own.

### 🔴 An order marked fulfilled with no label behind it (2026-09-13)
Reported: *"tried to buy a label for quinton moulton's order and nothing
happened, it's marked as fulfilled but no tracking or label download. This stuff
isnt showing up in shippo either."*
- 🔑 **Buying a label CANNOT produce that combination, and that is the
  diagnosis.** `shippoBuy` throws unless Shippo answers `SUCCESS`; `clickshipBuy`
  throws on every failure path and only returns once it has a tracking number or
  a label URL. A failed purchase is therefore a 500 that writes **nothing** — the
  order stays unfulfilled. So `fulfilled` + no carrier + no tracking + no label +
  nothing at the provider has exactly one source: the manual **"Mark as
  shipped"** with the tracking box empty.
- 🔴 **The modal invited the misclick.** The manual form is open by default
  whenever no rates loaded (`manualOpen || !canBuyLabel`) — correct, since with
  no rates it is the only way to ship — but in that state its button is the
  **only red control on the screen**, so somebody who came to buy a label
  presses it. The rate list rendered an **empty column** when it had nothing: no
  rows, no message. **An empty list and a list nobody asked for look identical
  until one of them is named**, and it now is.
- 🔴 **Hand-fulfilling with no tracking CONFIRMS, it does not refuse.** Shipping
  without a tracking number is a real workflow (a local drop-off), so refusing
  breaks it. What was missing is that the consequence was invisible: the orders
  PATCH sends the customer a **"your order has shipped" email** on the transition
  to fulfilled, and with no tracking that email promises a number for a parcel
  with no label. The confirm names what the click does *not* do and that the
  customer hears about it.
  ⚠️ The tracking box said **"Optional"** — true of the form and false of the
  parcel, and what made an empty box read as fine to submit.
- 🔴 **The buy route's fulfilment write was UNCHECKED.** supabase-js returns
  `{ error }` rather than throwing — the shape this repo keeps getting wrong
  (`/api/contact`, `/api/subscribe`, `sendEmail`) — so a failed write told the
  admin the label was bought while the order sat unfulfilled with no tracking.
  That looks exactly like a purchase that never happened, so the obvious next
  move is to **buy a second label**. It reports `shipping.label.fulfil_unsaved`
  and returns `saved: false`; the panel then says the label WAS bought, gives the
  tracking number, and says not to buy again. It never *fails* the request — the
  postage is paid and the txn, the label URL and the shipped email all still have
  to run.
- **How to tell which one happened on a given order**, since the sandbox cannot
  read this database: `/admin/dev` → Errors, or
  `select scope, message, detail, last_seen from error_log where scope like
  'shipping%' order by last_seen desc limit 20`. A real buy failure leaves a row
  (`shipping.clickship.buy`, `shipping.shippo.*`); **the misclick leaves none at
  all**, which is itself the answer.
- **Undoing one**: clear the fulfilment so the order is workable again —
  `update orders set fulfillment_status='unfulfilled', carrier=null,
  tracking_number=null where order_number='…'` — then buy the label. ⚠️ The
  customer has already had the shipped email; re-fulfilling sends another,
  because the PATCH gates on the *transition* and this makes a fresh one.
- Pinned by `src/lib/fulfilGuard.test.ts` (8 tests, **eight mutations
  verified**), including that both providers still throw — the property the
  whole diagnosis rests on.

### The email header is the logo LOCKUP on a white ground
`emailWrapper()` renders `public/logo-lockup-light.png` at **40px tall** (the
artwork is 4.27:1, so 171px wide — the size the admin login already uses).

⚠️ **It was the MARK for a few hours on 2026-09-12 and is now the LOCKUP**
(owner: *"https://7ohyea.ca/logo-lockup-light.png use this in the Email HTML"*).
Both decisions are the owner's and both are recorded here, because the reasoning
below was written for the mark and only half of it survived the change.
- 🔴 **The ground is WHITE, and with the lockup that is no longer merely
  preferable.** `logo-lockup-light.png` is the **light colourway — black
  wordmark**, which on the brand red measures **1.9:1** and is unreadable. The
  mark alone had a softer version of the same problem: its disc is one step off
  that red on two channels (below the threshold of vision, which is why
  `brand.ts` records them as one colour), so it vanished into the band and left
  a white cross floating in a rectangle. A 1px rule underneath is what keeps the
  header reading as a header now that the band carries no colour of its own.
  ⚠️ **`logo-lockup-dark.png` is the white-wordmark pair** and is the file to
  use if this ever moves onto a dark ground. Changing the ground without
  changing the file is the failure, in either direction.
- ⚠️ **40px, not the mark's 52.** A 4.27:1 lockup at 52 tall is 222px wide —
  nearly half the 496px content column — and reads as a banner rather than a
  header.
- ⚠️ **Accepted cost: ~28 KB, fetched on every order email.** A dedicated
  email-sized asset would be about a third of that, which is precisely why
  `logo-email-mark.png` exists at 104px instead of pointing at the 512px mark.
  Judged worth it for one URL across every email surface; if it ever matters,
  render a 342×80 lockup in `scripts/render-logo.mjs` and repoint.
  🔑 **`logo-email-mark.png` is NOT now unused** — see the sender-avatar note
  below. Don't delete it.
- 🔑 **Most clients block remote images** and render the alt text using the
  `<img>`'s own inline styles, so the tag carries `color:#df413f;
  font-weight:700; font-size:20px` and `alt="7OHYEA"` — a legible wordmark
  rather than an empty box. Red on white is 4.23:1, under the AA floor for body
  text but comfortably over the 3:1 covering large bold type, which is what
  this is.
- 🔴 **The `<img>` declares a HEIGHT and no WIDTH, and that is the fix for a
  real defect.** A blocked image renders its alt text **inside the box the
  width declares**, so `width="52"` clipped the brand's own name to **"7OHY"** —
  the owner photographed it off a live email 2026-09-12. It had been wrong in
  every order confirmation since the header was built, and it is invisible to
  anyone whose client loads images, which is why nobody saw it. "7OHYEA" at
  20px bold needs ~90px; the source is square, so height alone still lands the
  picture at 52px while the text takes the width it needs.
  ⚠️ **The accepted cost**: a client that ignores `height` draws the 104px
  source at full size. A logo twice its intended size is a worse-looking email;
  a clipped brand name is a wrong one, and it happened by default rather than
  in an edge case.
  🔑 **`shippedEmail.test.ts` asserted `width="52" height="52"` — the test
  encoded the bug**, the same shape as the UPS service rule. It was rewritten
  in this change rather than deleted: the property it existed for (the mark
  renders square, not stretched) is still true and still checked. Now pinned in
  three places — the wrapper (`email.test.ts`), the five Supabase templates
  (`authEmailTemplates.test.ts`) and here.
- ⚠️ **Don't point it at `logo-mark.png`** to save a file: 512px and 29 KB for a
  52px slot, on every order email.

### 🔴 The sender AVATAR is BIMI — not a code change, and not a PNG
Owner, 2026-09-12: *"https://7ohyea.ca/logo-email-mark.png use this in the
profile picture of the email."* The intent is right and the asset is the right
artwork, but **nothing in this repo can set it**, and the file cannot be the one
that does. Worth stating in full so it is not re-filed as a task.
- The circular picture beside the sender in Gmail comes from **BIMI** (Brand
  Indicators for Message Identification), which is a **DNS TXT record** at
  `default._bimi.7ohyea.com`. An `<img>` in the message body cannot influence
  it; it is not part of the HTML at all.
- 🔴 **BIMI requires SVG Tiny Portable/Secure — PNG is not accepted.** So
  `logo-email-mark.png` is the wrong format by the spec, though `brand/` now
  holds the vector it would be derived from. The file must also be square, carry
  a `<title>`, and drop every external reference and script.
- 🔴 **Gmail additionally requires a VMC** (Verified Mark Certificate) from
  DigiCert or Entrust, which needs a **registered trademark** and runs roughly
  US$1,000+/year. Without one Gmail keeps showing the letter avatar however
  correct the DNS is. Some clients (Apple Mail, Yahoo, Fastmail) honour BIMI
  without a VMC, so it is not worthless — just not the Gmail result.
- **It also needs DMARC at enforcement** (`p=quarantine` or `p=reject`) on the
  sending domain. ✅ **Measured 2026-09-18: `7ohyea.com` is at `p=none`**, so
  BIMI is blocked on that too — enforcement is a prerequisite and the record is
  monitor-only today. (This note used to say the sandbox could not check; plain
  DNS does resolve from here — see the sending-domain section.)
- ⚠️ **So `logo-email-mark.png` stays in the repo**: it is no longer the email
  header, and it is the asset a BIMI SVG would be cut from. It is generated by
  `scripts/render-logo.mjs` like everything else.
- 🔴 **`EMAIL_LOGO_URL` exists for the cutover window and nothing else.** The
  default is `NEXT_PUBLIC_SITE_URL + /logo-email-mark.png`, correct permanently
  — but while `7ohyea.ca` is answered by Wix that URL 404s, so the logo is a
  broken image in every email **even though the deployment is healthy**.
  🔴 **The `.vercel.app` origin CANNOT be used for it.** The project has Vercel
  Authentication on with `all_except_custom_domains`, so every `.vercel.app`
  URL returns a login page to anything not signed into the Vercel account —
  and an email client fetches images through its own proxy, which is not.
  Tried 2026-09-12 and it failed exactly that way; the owner's own browser sees
  the file fine, which is what makes it confusing. Use a genuinely public host
  (the Supabase `product-images` bucket serves it) or wait for the cutover.
  ✅ Same setting confirms **`7ohyea.ca` will NOT be protected** at cutover.
  ✅ **Resolved by the cutover 2026-09-12** — `7ohyea.ca` now serves the file,
  so the default is correct and `EMAIL_LOGO_URL` should be **unset**. Left in
  place it is a permanent override pointing wherever it was last aimed.

### 🔴 There is a SECOND set of emails, and `emailWrapper()` is not in them
`supabase/email-templates/` — five HTML files, added 2026-09-12.

Password reset, signup confirmation, invite, magic link and email change are
sent by **Supabase Auth**, not by our code, and Supabase renders them from
templates stored in its own dashboard. So they had none of the branding: the
owner's reset email arrived as bare Times New Roman while her order
confirmations carried the logo, and nothing in `src/` could have fixed it.
- 🔴 **These files cannot be deployed** — there is no API that sets an Auth
  template, so they are pasted in by hand (Authentication → Emails →
  Templates). They are kept in the repo as the source of truth for what *should*
  be pasted, and so the next person changing the brand discovers there is a
  second set to change. **Nothing in CI can assert the live templates match.**
- 🔴 **Each renders the link twice** — as a button and as a copyable plain URL.
  Some clients strip the `href` off a styled anchor, and a reset email whose
  only link is dead leaves no recovery path at all; the customer cannot even
  read the address out.
- ⚠️ **`{{ .ConfirmationURL }}` — the leading dot is load-bearing.** Supabase
  renders an unresolved variable as *literal text*, so `{{ ConfirmationURL }}`
  puts the braces in the customer's email where the link belongs, and nothing
  fails anywhere.
- 🔑 **The `<img>` styles its own alt text** (`color`, `font-size`,
  `font-weight`). Most clients block remote images and render `alt` using the
  tag's inline styles, so a blocked logo is a legible red `7OHYEA` wordmark
  rather than an empty box. Don't tidy those properties off an image.
- ⚠️ **The logo URL is hardcoded to `https://7ohyea.ca/...` with no override.**
  `EMAIL_LOGO_URL` reaches only our own emails. A future DNS move breaks the
  logo in these five and the fix is re-pasting five templates.
- Pinned by **`src/lib/authEmailTemplates.test.ts`** (36 tests, ten mutations
  verified). 🔑 **Its palette check is an allow-list, not a hue classifier** —
  the first version borrowed `brand.test.ts`'s `abs(g-b) < 30` clause, which
  exists there to separate red from the warning amber, and a mutation to
  `#e11d48` walked straight through it. Naming the palette also catches a
  one-step-off `#de403f`, which is the change no eye would see.

- **`trackingUrl()` is defined once**, in `src/lib/tracking.ts`. It used to exist
  twice — in `account/page.tsx` (a page component imported as a utility by the
  order-detail page) and privately inside `api/orders/route.ts` for the shipped
  email — which is how one carrier gets added in one place and the email links to
  a Google search while the account page links to the carrier. `tracking.test.ts`
  asserts there is exactly one definition and that all three call sites import it.

## Which emails actually went out (`email_log` + `src/lib/emailLog.ts`)
Kyle, 2026-09-18: *"still getting too many people not getting their
confirmation/tracking emails, can we look at using a different company for
sending out these emails"*. Nothing recorded which email reached which
customer, so "too many people" could not be turned into a list of who.

🔴 **Without that list the two possible causes are indistinguishable, and they
need OPPOSITE decisions.** Either the provider **refused** the mail (quota,
rate limit, unverified domain), which a higher tier or a different provider
fixes — or it **accepted** it and the message was filtered into a spam folder,
which changing provider makes **worse**: a fresh sending domain starts with no
reputation and is filtered harder for weeks. `error_log` already carried the
refusals, but only as a deduplicated count with no recipient on it, so it could
never answer *"did THIS customer's receipt go out?"*.
- 🔑 **`provider_id` is the field that earns the table.** Resend returns a
  message id on every accepted send and the code threw it away. It is the handle
  that looks a message up in **Resend's own dashboard**, where delivered /
  bounced / complained is decided — the one thing neither this database nor a
  session here can see. Without it a row reading `sent` means only "Resend took
  it" and the trail stops at our own door.
- **Logged inside `sendEmail`**, the single choke point, so nothing has to
  remember. `EmailMeta` is optional in the type and **required in practice** —
  `emailLog.test.ts` sweeps every call site and fails on one with no `kind`.
  It has to be optional or 21 call sites could not compile in one step, and it
  has to be swept or a row lands under a default kind and answers nothing. Same
  shape as the `defaultParcel` call sites.
  🔑 **That sweep balances parentheses rather than reading a fixed window.**
  Half these calls carry several hundred characters of inline HTML, so a
  600-character version reported **nine correctly-tagged sites as untagged**
  while `tsc` was clean — a check that fails against correct code gets loosened
  until it catches nothing.
- 🔴 **A missing `RESEND_API_KEY` is logged as a FAILURE, not skipped.** "Email
  is switched off entirely" is precisely the state that produces "nobody is
  getting their confirmations", and it is invisible everywhere else because
  `sendEmail` returns false rather than throwing.
- ⚠️ **One row per RECIPIENT.** An admin alert goes to a list, and "did this
  address get it?" is the question — one row naming three people answers it for
  none of them.
- ⚠️ **Awaited, never floating.** A promise still running when a serverless
  function returns can be killed (the shipped-email trap), and a log that drops
  rows under load reads as *"no email was sent"* — the wrong conclusion
  entirely. It never throws, on the `reportError` contract.
- 🔴 **It refuses to run without real Supabase credentials.**
  `createServiceClient()` falls back to a **placeholder** url, so without that
  guard every send in CI would make a real request to a domain nobody owns and
  any test stubbing `fetch` would see it.

### 🔴 Every email carries a text/plain part (`src/lib/emailText.ts`)
Owner, 2026-09-18: *"some customers don't receive emails but when I check
Resend's log it went successful"* — and then, asked which word the log used:
**"delivered"**.
🔑 **That single word decides the whole question.** `Delivered` means the
RECEIVING server accepted it, so the mail is in the mailbox and filed somewhere
unread — spam, or Gmail's Promotions tab. Nothing about handing it over is
broken, which is why **changing provider cannot help and would actively hurt**:
new sending IPs restart a reputation that is only days old. Say that plainly
when it is proposed again; it has been asked twice.
- 🔴 **Every email the store sent was HTML-ONLY**, and that is a real spam
  signal rather than a cosmetic gap — `MIME_HTML_ONLY` in SpamAssassin, and
  weighted harder by several corporate gateways. **It is the only thing in this
  codebase that affects where an ACCEPTED message lands**, which is what makes
  it worth doing; it is a contributing factor, not the whole answer. Domain age
  and the receiver's own classifier matter more and neither is ours to change.
- **Derived from the HTML inside `sendEmail`, never passed per call site.** A
  hand-written text body would drift from what the customer is actually sent —
  the `trackingUrl()` failure again, and invisible, because most clients render
  the HTML and nobody would read the other one.
- ⚠️ **The conversion runs OUTSIDE the try that reports a send failure.** Inside
  it, a fault building the alternative would be caught and reported as
  `email.failed` — a working send recorded as broken. `htmlToText` also returns
  `''` rather than throwing, so the HTML still goes out either way.
- 🔴 **A table CELL boundary is a SPACE — not nothing, and not a newline.**
  Every order line is a `<tr>` of `<td>`s, so the first version read
  `…Pineapple (100-pack)$238.13`: the name welded to the price, on the one line
  a receipt exists for. A newline instead splits each row in two and loses which
  price belongs to which item. **Found by rendering a real order email**, not by
  reading the code — do that before trusting a change here.
- 🔴 **Link targets are kept** (`Pay by card (https://…)`). The order-received
  email's only route to paying is that button, and a text part reducing it to
  two words leaves a customer reading that version unable to pay at all.
  ⚠️ Not when the label already *is* the URL — the auth templates render every
  link a second time as copyable plain text, which would otherwise print twice.
- ⚠️ **Import-free, and deliberately no HTML parser**: the input is our own
  `emailWrapper()` output, not arbitrary web pages. Same rule as
  `shippingRates.ts` / `fx.ts`.
- Pinned by `emailText.test.ts` (13 tests, **eight mutations verified**).
  🔑 **Two of those eight survived the first pass and both are instructive.**
  One mutation never actually applied — a shell-quoting slip meant the file was
  unchanged, so "the test passed" said nothing; **check the mutant landed before
  believing a survivor.** The other was a real weakness: the "outside the try"
  assertion compared against the `fetch` call *inside* the block, so moving the
  conversion to the try's first line sailed through. **A position test has to
  anchor on the boundary it cares about**, which is the `try {`.

### 🔴 ONE refusal used to lose a receipt for ever (retries, 2026-09-24)
Kyle via Kristine: *"there was one more email order confirmation last night that
was not delivered to recipient and not in junk"*, *"we are getting like 2
complaints a day"*. Resend was offered each message **exactly once**.
- 🔑 **A refused message never reaches Resend's own log**, so the dashboard
  shows nothing for that recipient and the search moves on to spam folders and
  filters — which is precisely the shape of the report. It is a *different*
  fault from the `p=none`/HTML-only deliverability work above, and the two look
  identical from the customer's side. **`email_log` is what separates them**:
  `status='failed'` means the store never handed it over, `sent` with a
  `provider_id` means Resend took it and the question moves to their dashboard.
- 🔴 **Resend's default is 2 requests per SECOND and one checkout fires two
  sends back to back** — the customer's receipt, then the admin alert, with no
  gap. `campaign.ts` has paced itself at `CAMPAIGN_SEND_GAP_MS` for exactly
  this reason since it was written; the transactional path had no pacing and no
  retry at all. Two checkouts in the same second is four requests.
- `sendEmail` now offers a message `SEND_ATTEMPTS` (3) times, backing off
  `[600, 1400]`ms. ⚠️ **`SEND_BACKOFF_MS` must carry `SEND_ATTEMPTS - 1`
  entries** — the loop indexes it by attempt, and a missing one sleeps
  `undefined`, i.e. **zero**, hammering the limit the retry exists to ride out.
  Same trap as `CLICKSHIP_POLLS` derived from its own schedule.
- 🔴 **Only 429 and 5xx are retried.** A 422 for a malformed body, a 403 for an
  unverified domain, a bad recipient — all fail identically for ever, so a
  retry only burns the request budget and adds to the rate-limit pressure that
  is the usual cause.
- 🔴 **`Idempotency-Key` is what makes the ambiguous retries safe.** A 429 is
  refused before the message is processed, so re-sending cannot duplicate it —
  but a 5xx or a dropped connection may mean Resend accepted it and we never
  saw the answer. ⚠️ **The key must NOT be derived from the order number and
  the template.** That spelling looks tidier and breaks the admin's **Resend**
  button: same order + same kind = same key = deduplicated, so the button
  appears to work and sends nothing. It is a fresh UUID per *deliberate* call,
  reused across that call's retries.
- 🔴 **The waits are bounded because this runs inside a request.** The orders
  route has `maxDuration = 30` and its shipping re-quote can spend ~17s of it,
  so the backoff adds at most ~2s. A `Retry-After` longer than
  `MAX_RETRY_WAIT_MS` is honoured by **giving up**, not by sleeping through it —
  sitting out a 60s limit would kill the checkout response, and the logged row
  is more use than a hung request. ⚠️ `Retry-After` has two legal forms, a
  seconds count and an HTTP-date; reading only the first returns NaN for the
  second.
- 🔴 **The failure is reported ONCE, on the final outcome.** `record_error`
  counts by fingerprint and that count is read as "how many customers this
  hit"; reporting per attempt trebles it. A send that only succeeded on a
  *later* attempt reports **`email.throttled`** (`alert: false`) — its own
  scope, because a retried success is not a failure and must not share a
  fingerprint with one. **That row is the evidence the store is at Resend's
  limit rather than past it**, which nothing else could show.
- 🔴 **`/api/orders` now CHECKS the result** and reports
  **`order.confirmation_unsent`**. `sendEmail` returns `false` rather than
  throwing and this call site ignored it — so the one email customers actually
  chase was also the one whose failure left no row naming the flow, while the
  buy-label path had reported the identical failure since 2026-09-12. It
  **alerts**, and is in `SHOP_ALERT_SCOPES`: a customer with no receipt is the
  same shape as a returned parcel — nobody finds it alone, and the fix is one
  click of Resend on the Orders screen. ⚠️ It never *fails* the order; the
  money and the stock are committed by then, and a 500 would tell the customer
  their order did not go through.
- Pinned by `emailLog.test.ts` (21 tests, **nine mutations verified**).
  ⚠️ **One existing test had to be rewritten in the same change** per the
  standing rule: it required the two `log('failed', …)` calls to sit literally
  inside the `!res.ok` branch and the `catch (err)`, i.e. it **pinned the
  mechanism**, and went red against correct code once both routes funnelled
  into one terminal exit. The property — each failure route reaches a `failed`
  row carrying its reason — is unchanged and still checked.
  🔑 **Two of my own new assertions failed on their own anchors**, both the same
  mistake and both worth not repeating. The "reports once" slice ended at
  `indexOf("await log('failed'")` — which is the **missing-API-key branch near
  the top of the file**, so it sliced backwards to an empty string and passed
  against anything; a mutation moving the report into the loop survived until
  it was anchored on `reportError(lastScope` instead. And the idempotency-key
  check read a fixed 400-character window, which runs past the function's
  closing brace into `sendEmail`'s signature, where the word `subject` appears.
  **Slice to the boundary you mean, never to a character count.**

### Resending one (`/api/admin/order-email`)
`/admin` → Orders → expand shows the trail and a button per email.
- 🔴 **The content comes from the ORDER ROW, never the request.** The body
  carries an order number and which email to send. Nothing about what the
  customer receives is client-supplied, so the `orders` permission cannot become
  a way to send arbitrary HTML from the store's own DKIM-signed domain — the
  same property the campaign test-send has.
- 🔴 **Rebuilt, not replayed.** Storing rendered HTML would be byte-faithful and
  would also cost ~20 KB a row, hundreds of MB a year. Rebuilding is *better*
  where it matters: a shipped email re-sent after a tracking number arrives now
  carries it, where a replay would send the same empty box again.
- 🔴 **It refuses to assert a state the order is not in** — `shipped` needs
  `fulfilled`, `payment_received` needs `paid`. "Your order has been processed"
  for a parcel nobody has packed is worse than no email, and told the money
  arrived a customer stops paying. `order_confirmation` has no precondition: the
  order exists, so the receipt is true.
  ⚠️ **This is the defect consolidation found.** The old shipped-only action had
  the fulfilment guard; the replacement did not, and would have shipped without
  it. The old route's tests are what caught it.
- ⚠️ **`isOrderEmailKind` is an allow-list, not a cast.** `TemplateKey` also
  covers `password_reset`, which mints a credential-bearing link — an order
  permission must not buy the ability to fire one at a customer.
- 🔑 **`orderPlacedEmail` in `src/lib/orderEmails.ts` is ONE implementation**,
  shared by checkout and the resend. It was inline in `/api/orders` built from
  the request body, so resending needed a second copy — the `trackingUrl()`
  failure this codebase has already paid for twice.
- ⚠️ **The old `resend-shipped-email` action on `/api/admin/shipping` is GONE.**
  Two routes for one user-visible action is the plumbing half of the same
  duplication. Its tests moved rather than being deleted.
- 🔑 The `inquiries.test.ts` sweep caught this route's auth **inverted**:
  `requirePerm` returns a **boolean**, so `const denied = requirePerm(...); if
  (denied) return denied;` bails for authorised admins and lets everyone else
  through. Exactly the shape that sweep exists for.
- Needs **`2026_09_email_log.sql`**. The panel says so rather than reporting an
  unapplied migration as "no emails were sent" — which is the conclusion it
  exists to test.

## The admin's day is a CANADIAN day (`src/lib/storeTime.ts`)
🔴 **"Orders today" and "Revenue today" were a UTC day, so they rolled over at
5pm Pacific.** `/api/admin/overview` did `new Date(); setUTCHours(0,0,0,0)`, so
from late afternoon the dashboard reported the *next* day: an evening with
thirty orders behind it read **"Orders today: 2"**, and the revenue figure reset
while the shop was still taking orders. Reports shared the boundary, so a 6pm
order was charted on the following day.
- 🔑 **`America/Vancouver`, not the viewer's clock.** A revenue day belongs to
  the business, and two people in different time zones reading one dashboard
  must see the same number for "today". Same zone as the dispatch cutoff, for
  the same reason — the parcels are handed over in Nanaimo.
- ⚠️ **It MEASURES the UTC offset, never assumes one.** A hardcoded −8 is wrong
  for eight months of the year and −7 for the other four, and the two days the
  clocks move are exactly when a dashboard an hour out goes unnoticed.
- ⚠️ **Customer-facing dates are deliberately untouched.** Someone reading their
  own order history should see their own local date, which a bare
  `toLocaleDateString('en-CA')` in a client component already gives them.
- **Every date render names `en-CA`**, swept by `storeTime.test.ts` — without a
  locale the browser decides between `09/18/2026` and `2026-09-18`. Scoped to
  the *date and time* formatters: `Number.toLocaleString()` groups integers
  identically in both locales, and sweeping it up would fail on the loyalty
  point balances for no gain.
- ⚠️ One assertion here banned the spelling `getUTC*` and **failed against
  correct code** — the Monday anchor is built from the store-local key at UTC
  noon and reads it back deliberately. Narrowed to `d.getUTC`, the incoming
  instant, which is the actual bug. Four mutations verified.
- 🔴 **`storeTimeOfDay()` renders the ORDER TIME in `/admin` → Orders**
  (Kristine, 2026-09-22: *"can we add in admin a time stamp when the order is
  made"*). It sits on a second line inside the existing **Date** column, not a
  thirteenth column: that grid is already 1314px and horizontally scrolled, so
  a new column pushes Actions further off screen while a second line costs
  height the row has spare.
  🔑 **It is the STORE's clock, which is the whole reason it is a helper here
  rather than a `toLocaleTimeString()` at the call site.** A bare browser format
  renders an 11pm Pacific order as the next day for a reader further east — so
  the row and the Overview's "Orders today" above it would disagree about which
  day an order belongs to, i.e. the bug `storeDayKey` exists to prevent,
  reintroduced one column over.
  ⚠️ It prints `PDT`/`PST` via `timeZoneName: 'short'`, and that is not
  decoration: a bare "6:00 p.m." is unambiguous only to someone who already
  knows which clock it is on, and the point is that it is not theirs. A literal
  `PT` would be wrong for part of the year, on the days nobody is checking.
- 🔴 **The CSV export was on the UTC day and is now on the store's.** `dateOnly`
  was `iso.slice(0, 10)`, reading the date straight off the timestamp — so every
  order placed after 5pm Pacific exported on the **following** day, disagreeing
  with the Orders table, the Overview count and the Reports chart, in the one
  place those get reconciled against a bank statement. Long-standing and silent;
  found only because the new on-screen timestamp would have contradicted it one
  screen away. Six mutations verified across both.

## Sales by product (`src/lib/productSales.ts`) — Reports → "By product"
Kyle via the meeting notes, 2026-09-25: he *"has to infer what is selling from
day-to-day activity unless he manually reviews data"*, and wants top and bottom
performers so he can **discontinue weak SKUs and rotate flavours**. Reports
already broke revenue down by **source** and by **province**; by **product** —
the one dimension a shop owner buys stock against — did not exist at all.

🔴 **THE LIST IS SEEDED FROM THE CATALOGUE, NOT FROM THE ORDERS, and that is
the whole design.** A product that sold nothing appears in no order, so a
breakdown built by grouping orders can only ever show the winners — the SKUs
worth dropping are precisely the rows that would be missing. Half the question
asked is answered only by the zero rows, which is why `productSales()` starts
from every product and fills sales in, rather than the reverse. The card states
the count ("3 of 25 products sold · 4 live products sold nothing") because that
sentence is the actual deliverable.
- 🔴 **The route reads `select('*')` with NO `active` filter.** `getProducts()`
  filters to active and would hide a SKU that sold inside the range and has
  since been switched off — eight are `active = false` on purpose — as well as
  seeding the zero rows from a shorter list than the owner sees in Products.
  It maps through the **exported `dbToProduct`** rather than a second
  hand-written copy: `unit`, `sale_percent` and `sold_out_packs` have each been
  silently dropped by a hand mapping before, and `unit` is exactly what stops a
  powder being counted tenfold here.
- 🔴 **Revenue APPORTIONS each order's stored `subtotal` across its lines; it
  does not price them from today's catalogue.** The order row carries `items`
  and one `subtotal` — never what each line cost. Summing `packPrice` at
  today's prices would restate every order placed before a price change or a
  sale, so this column would disagree with the revenue card one card above it
  and neither figure could be trusted. Apportioning makes the column **sum to
  money that was really taken**, and a later price change only shifts the split
  between lines. Exact whenever prices have not moved, which is the ordinary
  case.
  ⚠️ **An unpriceable order splits EVENLY, never to zero.** Zero would silently
  drop real revenue out of the report; an even split is visibly approximate and
  keeps the column honest about its own total. A single unpriceable *line*
  still takes nothing, because guessing would steal from the lines that can be
  priced.
  ⚠️ **It is product value only — no shipping, no tax** — so it deliberately
  does NOT match the totals above it. Stated on screen, or the gap reads as a
  bug.
- 🔴 **Units are in the PRODUCT'S OWN unit and are never totalled down the
  column.** Powder quantities are tenths of a gram, so a 1 g pouch is
  `pack: 10`; read raw it reports **ten** of something and makes one pouch
  outrank ten tablets. That is the same tenfold misreading that printed
  "10-pack · 10 units" on the packing screen. `unit.per` divides, `unit.label`
  travels **per row** — "50 g" and "200 units" sit in one column and mean
  different things, so a grand total over both is a number about nothing.
- 🔴 **A repeat buyer is a second ORDER, never a second pack.** Three 100-packs
  in one checkout is a big basket; someone who came back next month is a repeat
  customer, and only the second says a flavour is worth keeping — which is the
  decision the column exists to inform. Counted on **`norm_email`** so one
  address in two casings is one person.
  ⚠️ **A guest checkout is in `orders` and NOT in `buyers`.** Guests carry no
  normalised address, so two of them cannot be told apart; giving them a shared
  key would report strangers as one person and manufacture repeat purchases
  that never happened. Said on the card, or the rate reads as mysteriously low.
  ⚠️ Sorting by repeat rate breaks ties on **buyer count**: one buyer who
  happened to come back is 100% and evidence of nothing.
- ⚠️ **The same product on two lines of one order is ONE order.** Two pack
  sizes of one flavour is a single order containing it; counting lines would
  inflate every multi-size basket and make this disagree with the order count
  on the card above. Both lines still count toward units and revenue.
- **It rides `.admin-table` + `tableVars`**, so it becomes labelled cards below
  760px for free rather than reintroducing the inline-grid trap this file has
  recorded eight times. Verified in a browser rather than assumed.
- **Import-free apart from `products.ts`** (for `packPrice`), same rule as
  `orderLine.ts` — the admin panel is a client component and renders this.
#### 🔴 `orders` HAS NO `norm_email`, AND NAMING IT TOOK THE WHOLE TAB DOWN (2026-09-26)
Kristine, with a photograph of the live Reports tab: every card reading **$0**
and **0 orders** — today, this week, *and this month* — on a store taking
orders daily. Shipped in `dbe8914` and live for a day.
🔑 **"This month: $0" is the tell, and it is what identifies this fault.**
Those three cards are computed from the **full** fetch, not from the date range
on screen, so they cannot be explained by a badly chosen range. Zero paid
orders in a month is not a plausible reading of this shop; a failed query is.
🔴 **`coupon_redemptions` and `abandoned_carts` each carry a `norm_email`.
`orders` does not, and no migration adds one** — it stores `email` raw, which
is what `/api/admin/customers` has always grouped on. The product breakdown's
select named the normalised spelling, PostgREST refuses a select naming an
unknown column, `data` came back `null`, and `(ordersRes.data || [])` turned
that into an empty array. So the chart, both breakdowns, all three cards and
the new table were computed off nothing.
- 🔴 **THE REAL FAULT IS THE SILENT ZERO, NOT THE COLUMN.** supabase-js returns
  `{ data: null, error }` rather than throwing, and the route never read
  `.error`. Any future dropped column does this again, identically and in
  silence. The route now **500s** on a failed read of either table and reports
  `admin.reports.read`. Reports is a screen decisions are read off; a wrong
  number that looks right is worse than a section that admits it is broken,
  and the panel already renders that as "This section couldn't load". Same
  rule as `/api/cron/shipping-watch` ("0 of 0, all fine" from a broken query
  is a clean bill of health nobody earned) and the same empty-vs-broken
  distinction as `dbFallback.ts`.
- 🔑 **The test ENCODED the bug.** It asserted `selectArg(route, 'orders')`
  matched `/norm_email/` — a hand-written list standing next to the code it
  checks, which is the shape this file already records for the UPS service
  rule and `okService()`. It is replaced by a guard **derived from the
  schema**: the columns parsed out of `supabase/schema.sql`'s `CREATE TABLE`
  plus every `alter table … add column` in the migrations, with the route's
  select checked against that set. It fails with the offending column named.
  ⚠️ It self-checks that the parse found a real schema (`order_number`,
  `total`) — mutation-verified by breaking the parser, since a guard that
  silently matched nothing would pass against anything.
- ⚠️ **The browser check could not have caught it either**: it stubs
  `/api/admin/reports` wholesale, which is right for a layout test and blind
  to the query. Two green checks, one live outage.
- Pinned by `productSales.test.ts` (24 tests, **sixteen mutations verified**),
  including the catalogue seeding, the tenfold powder read, revenue priced
  instead of apportioned, orders counted per line, repeat counting packs, the
  original bad column pasted back, deleting the failed-read guard, downgrading
  its 500 to a 200, and the route filtering to active or dropping `email` —
  that last one being
  silent in the worst way, since every row would simply report `0 of 0` for
  ever. Browser check: **`scratchpad/verify-product-sales.js`** (18 assertions).
  ⚠️ **Three traps in it, each of which read as the table being broken.** A
  bare `button` lookup for the **Orders** sort control clicks the SIDEBAR's
  Orders tab and navigates out of Reports, after which there are no rows and
  the next assertion dies on `undefined` — scope it to the card ("Units"
  happens not to collide, which is why it passed for one button and died on
  the next). The other two failed against perfectly correct code:
  `grid-template-columns` still computes to the declared track list on an
  element the phone rule has switched to `display: block`, and the phone
  labels are `::before` content, so they are **not in `innerText`**. Read
  `display` and the pseudo-element instead.
  ⚠️ **Two of my own wiring assertions failed on their own anchors**, the same
  lesson again: slicing from `from('orders')` to the next `)` finds the close
  of `from('orders')` **itself**, an empty window that matches nothing and
  fails against correct code. They anchor on `.select(` now. **Slice to the
  boundary you mean.**
- ⏭️ **Not built, and worth knowing what this does NOT answer.** There is no
  per-product *profit*, because `products.cost` is unset on most of the
  catalogue (the Reports banner already says so) — adding a column that reads
  as margin while being revenue would be worse than leaving it out. And the
  range is whatever Reports is set to; there is no "compare to last month".

## Admin panel: live data, selection, scheduling
- **The open tab is in the URL hash** (`/admin#orders`), read lazily into
  `useState` so the first paint is already right. It was state alone, so every
  reload dropped you on Overview — and most sections only fetch on mount, so
  reloading is what you do while working one. An unrecognised hash falls back to
  Overview rather than leaving `tab` set to a string no section renders for.
- **`aFetch` sends `cache: 'no-store'`.** Every admin read is live operational
  state, and a bare browser `fetch()` may serve from cache — which presents as
  "reloading is the only way to see it".
- **Admin chat replies: `mergeThread` unions by id, never assigns.**
  `src/lib/chatThread.ts`, extracted to be testable. The thread polls every 3s
  AND refetched after a send, so a poll that left before the send and landed
  after it used to rewind the conversation and erase the reply until a reload.
  The POST now returns its row (`.select().single()`), so the placeholder is
  swapped in one update and nothing depends on a refetch. Placeholders (`tmp-`
  ids) are matched to the stored copy on **sender AND body** — body alone lets a
  visitor quoting the reply back cancel it.
  - `send()` checks `res.ok`. fetch doesn't throw on 401/400/500, and the old
    `await aFetch(...)` alone meant a rejected send ran the success path.
- **Bulk selection is scoped to the rows on screen** (Subscribers, Customers).
  Select-all covers the *filtered* list; unticking it clears only the visible
  rows so a selection made under another filter survives; every action uses
  `selectedShown`, the intersection. Select-all meaning the whole table, on a
  screen filtered to 3 of 800, is how "remove 3 spam signups" becomes "remove
  the list". `selection.test.ts` pins the shape.
  - Subscribers has **DELETE** (capped at 500/request, matches both the address
    as sent and its lowercase form — old rows predate normalisation and
    postgrest has no case-insensitive `in`). Customers deliberately has none: a
    row there is derived from an auth user *or* just an address that has ordered,
    so there's nothing single to delete. Its API is read-only.
  - Both exports go through `csv.ts` and carry the count in the button label.
- **Promotions have a start date** (`starts_at`, `2026_08_discount_schedule.sql`).
  NULL = live now, mirroring NULL `expires_at` = never ends, so old codes are
  unaffected. Enforced in `validateDiscount` — without that the badge would say
  "Scheduled" while the code already discounted orders.
  - Both ends are `datetime-local`, not `date`. A bare `type="date"` wrote
    `YYYY-MM-DD` into a `timestamptz` as **midnight UTC**, so "expires Aug 31"
    died at 5pm on the 30th in Vancouver, and with no time on screen nothing
    contradicted it. `promoWindow.ts` does the local-clock round trip.
  - `promoState()` is the single status rule, shared by the filter chips and the
    badge, checked in the same order as the server: disabled → scheduled →
    expired → used-up → active. The admin used to recompute expiry inline, so the
    chip and the checkout could disagree.
  - The migration also adds **`min_order`**, which `coupons.ts` has always read
    and no migration ever created: that check silently never fired, and the
    COMEBACK5 seed inserts the column, so replaying migrations onto a fresh
    project failed.
- **Messages settings report failures.** The save was six awaited PUTs in
  `try { } catch {}`, and `aFetch` doesn't throw on 4xx — so "✓ Saved" appeared
  even on a 401 from an expired session. Each PUT is checked and failures are
  named per key (the route takes one key per request, so a partial save is
  possible and is stated as such). Half-typed FAQ/canned rows block the save and
  are named rather than being silently dropped. Unsaved changes are marked and
  closing asks first.
  - `parseFaqs`/`parseCanned` now distinguish **unset from deliberately empty**.
    The old `Array.isArray(v) && v.length` meant a stored `[]` fell back to the
    defaults, so deleting every FAQ appeared to work and then undid itself on
    reload. That was also the only path to the defaults, hence the explicit
    "Restore defaults" buttons.

## Admin: the developer panel is its own page (`/admin/dev`)
Owner's decision 2026-09-02, in two steps: the carrier diagnostics and the error
log are developer surfaces and should not be in the owner's daily admin — and
then, having seen them as hidden tabs, that they should be **a separate page**.

🔴 **Why the separate route is the better shape.** As tabs inside `/admin`,
keeping them from the owner took three mechanisms: gate the nav, gate the
render, and answer `/admin#shipping` with a deliberately vague "Nothing here" —
a screen that misled the owner by design. On their own route the tabs do not
exist in the shop panel, so there is nothing to conceal and nothing to explain
away. Verified: an owner at `/admin#shipping` now lands on Overview, because the
hash matches no tab and hits the ordinary unknown-hash fallback.

- **`src/app/admin/dev/page.tsx`** is the page (login + header + view switcher);
  **`DevPanel.tsx`** holds the three views. They **moved** out of
  `src/app/admin/page.tsx` rather than being shared — the shop panel renders
  none of them, so there is one copy and no risk of the two drifting on what a
  carrier check reports. Pinned by tests that the shop panel neither renders nor
  imports them.
- **`src/lib/adminClient.ts`** holds the session key, `aFetch` and `adminLogin`,
  because there are now two admin pages and both must read the *same* signed
  session. Two module-level copies of the key would mean signing in on one page
  and being anonymous on the other. Also keeps the login on one implementation,
  so the dev page inherits the rate limiting and the identical-for-every-failure
  error message instead of reimplementing both.
- 🔴 **The permission model is what actually enforces this, not the page.**
  `DEV_SECTIONS = ['devhome','shipping','errors']` is **absent from
  `ALL_SECTIONS`**, and that absence is the mechanism: the owner's session
  carries `perms: ALL_SECTIONS`, so anything listed there is reachable by them by
  construction. `sectionAllowed()` in `src/lib/adminSections.ts` skips the
  `owner ||` shortcut for these, and every route they call checks it server-side.
  A page hiding a button would be cosmetic.
- **Not grantable.** They are excluded from `GRANTABLE_SECTIONS`, so no tickbox
  exists and whoever holds Users cannot hand them out. The only way in is
  **`DEVELOPER_PASSWORD`** (Vercel env), entered on `/admin/dev` with no email.
  - Checked **after** the owner password in `getSession` and the auth route, so
    setting both to the same value can only widen access, never take the
    owner's own admin away.
  - The dev page requires **every** `DEV_SECTIONS` entry (`.every`, not
    `.some`) before it renders anything.
  - An owner password on `/admin/dev` is refused with the **same message as a
    wrong one** — "that credential works, but not here" confirms to a prober
    that they have found a real password. Verified in a browser.
  - 🔴 **The developer login has its OWN rate-limit bucket.** Both it and the
    owner login are entered with a blank email, so they shared `id:owner` — and
    fumbling the developer password **locked the owner out of her own store**
    for fifteen minutes, two days before launch (reported 2026-09-02). The dev
    page sends `scope: 'dev'`, which the auth route uses **only** to choose the
    bucket, never to select a credential. That `scope` is client-supplied and
    untrusted, which is fine: it cannot make a password work or skip a check,
    and the second identity bucket it could buy an attacker gains nothing
    because the shared `ip:` bucket is capped the same and binds first.
    ⚠️ **It only separates the IDENTITY bucket. The `ip:` bucket is shared and
    cannot sensibly be split** — that one is the actual brute-force protection.
    So fumbling the developer password from the same machine still consumes the
    owner's allowance and still locks both logins, which is exactly what
    happened on 2026-09-02. The scope fix helps when the two credentials are
    used from different addresses; it does not help one person at one desk.
    Do not record this as "solved".
    ⚠️ The symptom reads as a wrong password unless you actually read the amber
    line — it says "Too many failed attempts", which is a different problem
    with a different fix.
    ✅ **Clicking Sign in while locked does NOT extend the lockout.**
    `check_rate_limit` returns early on a live `locked_until` without touching
    it, so the countdown really counts down. To clear it now:
    `delete from public.rate_limits where key like 'id:%' or key like 'ip:%';`
  - 🔴 **The stored value is TRIMMED, and that is load-bearing.** Vercel's
    environment-variable field keeps a trailing newline if you paste one, and
    the UI does not show it — so an exact byte comparison made the *correct*
    password answer "Incorrect password", with nothing anywhere to explain it.
    Reported live 2026-09-02, reproduced by setting the value with a trailing
    newline, and pinned by tests (including one that whitespace alone still
    grants nothing, or an unset variable would become a way in).
    ⚠️ **`ADMIN_PASSWORD` is deliberately NOT trimmed** — it doubles as the HMAC
    signing key for every admin token, so changing what it resolves to would
    invalidate live sessions. If the owner login ever fails the same way, that
    is the reason, and it needs its own decision rather than a matching trim.
    ✅ **`ADMIN_PASSWORD` was ROTATED 2026-09-03** (owner's word). The previous
    value appeared in two screenshots pasted into chat on 2026-09-02, so it had
    to go before the store was public. What rotating it does and does not break,
    since it is the HMAC key and not just a password:
    - **Invalidates every live admin session** and any outstanding admin
      password-reset link (`createResetToken` signs with the same key). Everyone
      signs in again. A staff member reporting "I got logged out" on 09-03 is
      this, not a fault.
    - **Does NOT touch staff logins themselves.** `admin_users` passwords are
      scrypt-hashed with their own per-row salt (`hashPassword`), completely
      independent of this variable — so rotating cannot lock a staff member out
      permanently, only end their current session.
    - **Does NOT affect `DEVELOPER_PASSWORD`**, which is a separate credential
      checked after this one.
  - ⚠️ **Unset means nobody can reach the diagnostics**, including the owner.
    Correct closed default, but it must be set in Vercel and deployed before the
    check screens are usable — including for the Friday cutover, which needs
    them at four gates.
- ⚠️ **Nothing an owner or staff member can reach may mention that this role
  exists** (owner's instruction). The shop panel's whole source is grepped for
  the word by `adminDevSections.test.ts`, and the dev login screen says only
  "Diagnostics" — anyone landing on the route should learn that there is a
  password and nothing else.
- ⚠️ **`/api/admin/shipping` gates PER ACTION, not per route.** One route serves
  two jobs: the Ship modal quotes rates and buys labels (`rates`, `buy`,
  `track` → `orders`), and the dev page runs the checks (`diagnose`,
  `diagnose-clickship`, `clickship-methods` → `shipping`). Gating the whole
  route on `shipping` would take fulfilment away from the shop owner — they
  could see an order and no longer buy its label. The body is therefore parsed
  **before** the guard; a second `req.json()` would throw on a consumed stream.
- `/api/admin/errors` needs `errors`, not `reports`. It rode on `reports` for
  months, which handed the full error log — response bodies, internal scopes,
  customer context — to any staff member granted a sales screen.
- **`devhome`** is the developer's landing view (`DevOverview`): the last 24
  hours of `error_log` grouped by scope prefix, from the same endpoint the
  Errors view reads. Without it they land on Shipping, which answers "are the
  carriers quoting?" rather than "is anything wrong?", which is the question you
  arrive with. The carrier checks stay one click away because each spends a real
  request against a real account.
- Nav budget: this **removes** two items from the owner's sidebar (15 → 14) and
  a whole group with them. Verified in a browser: the owner sees 14 items across
  Today/Shop/Marketing/Settings; the developer page has three views.

## Admin → Users: roles (`src/lib/adminRoles.ts`)
Owner's request, 2026-09-22: *"In admin Users add a role field"*. The screen had
thirteen tick boxes and nothing above them, so adding a staff member meant
reading every label and deciding one at a time, and there was no way to see at a
glance what somebody had been given. A **Role** picker sits on the new-user form
and on every row: Manager · Fulfilment · Customer support · Marketing.
- 🔴 **DERIVED FROM `perms`, NOT STORED — there is no column and no migration.**
  `perms` stays the one source of truth: it is what `sectionAllowed()` reads and
  what is baked into the session token at login. `roleFor(perms)` reads the
  label back off it. A stored role could disagree with the array beside it, and
  then the screen would say "Fulfilment" while the panel enforced something
  else, with **nothing on screen able to say which was right** — and in this
  project a migration is applied by hand, so the column would also be absent in
  prod until somebody remembered. Same reasoning as `categoriesAreUseful()`:
  derive the label, don't add a second fact to keep in step. Pinned by a test
  that neither the route nor the table mentions `role`.
- 🔴 **A role is a shortcut for ticking boxes and NEVER a permission of its
  own.** Every preset is filtered through `GRANTABLE_SECTIONS`, so it cannot
  hand out `users` (an account that can edit permissions can grant itself
  everything, which makes every other restriction decorative) or any
  `DEV_SECTIONS` entry (not grantable to anybody). Without that filter this
  file becomes a second, quieter place where the grantable set is decided.
  ⚠️ **Manager is deliberately not the owner** — it is every *grantable*
  section, so `users` is excluded by construction rather than by the list being
  written carefully.
- 🔑 **The filter needed a test that supplies its own bad preset.** Every
  shipped role is already clean, so deleting the filter changed nothing any
  assertion could see — the mutation survived the first pass. The guard now
  pushes a synthetic role naming `users` and a dev section, and separately
  asserts the *declared* `sections` are clean, because the filter makes a bad
  declaration harmless at runtime and therefore invisible. **Today's data
  cannot exercise a guard that exists for tomorrow's edit.**
- 🔴 **Picking a role REPLACES the tick list, in one PATCH.** Merging would
  leave sections ticked that the label no longer describes, so the badge on the
  row would be a lie about the row directly under it.
- ⚠️ **"Custom" is an honest readout, not an error.** Every staff account
  predating this screen has hand-ticked permissions and most match no preset;
  snapping them to the nearest role would change what somebody can see,
  silently, on a screen nobody opened. It is offered in the `<select>` only
  while it is already the truth — selecting it could only mean "leave the ticks
  alone", i.e. a menu entry that does nothing. `roleFor` is **set equality**,
  not a subset test: a subset test reports a manager as "Fulfilment", which
  understates access, and the label is what the owner audits by.
- ⚠️ **`USER_SECTIONS` in `admin/page.tsx` is a hand-maintained duplicate of
  `GRANTABLE_SECTIONS`** and is now pinned to match it. A section in one and not
  the other is silent: in `ALL_SECTIONS` only, it is grantable by a crafted
  request and invisible on the screen; in `USER_SECTIONS` only, ticking it saves
  nothing and the box springs back on reload, which reads as a broken button.
- **Import-free** apart from `adminSections` (itself import-free) — the admin
  panel is a client component. Same rule as `loyaltyAdmin.ts` / `upload.ts`.
- Pinned by `adminRoles.test.ts` (21 tests, **nine mutations verified**).
  Browser check: `scratchpad/verify-roles.js`. ⚠️ Two traps in it, both of which
  present as "the section is broken": the panel reads its session from
  **`sessionStorage`** (`adminClient.ts`), not localStorage, so seeding the
  wrong store leaves you on the login screen; and Playwright tries the
  **last-registered** route first, so an `**/api/admin/**` catch-all added after
  the `/users` stub swallows it and the list renders empty.

### 🔴 Add user created an account that could see NOTHING (2026-09-24)
Kristine: *"can you check adding a user works in admin? I think it has some
issues or bugs"*. Four defects, found by driving the form rather than reading
it — `scratchpad/verify-add-user.js`.
- 🔴 **The obvious path produced a broken account.** `form.perms` starts `[]`,
  so typing the three fields and pressing **Add user** POSTed `perms: []`. That
  account signs in *perfectly*: the password is right, the session is issued,
  and then the sidebar renders **empty** and the panel says **"Nothing here —
  pick one from the sidebar."** Nothing on any screen says access was never
  granted, so it reads as the admin being down.
  🔑 **The cause is one word.** `roleFor([])` matches no preset and answers
  `custom` — correct for that function, which reports what a tick list adds up
  to — but as a *label on a blank form* "Custom" claims the sections were
  chosen by hand when none have been. It read as a settled choice, so there was
  nothing to tell the owner a step was outstanding. **`NO_ROLE` is now the
  blank-form state** and the picker opens on **"Choose a role…"**.
  ⚠️ `roleFor` itself is unchanged — the fix is in the form, not the function.
- 🔴 **Refused on create in BOTH the panel and the route.** The panel's message
  has to arrive while the form is still on screen; the route is what makes it a
  rule rather than a hint one caller happens to give (the `isCanadianPostal`
  lesson). **POST only** — taking every section *off* an existing account is
  how you park somebody without deleting them, so PATCH still allows it.
- 🔴 **"Pick one from the sidebar" was an instruction the screen gave no way to
  follow.** `SectionDenied` now takes `hasAny` and says *"This account has no
  sections yet… ask whoever set it up"* when the sidebar is empty. ⚠️ The
  branch is on whether **this** account holds anything, which is a fact about
  their own access — the owner holds fourteen and never sees it, so the
  developer-role concealment the component exists for is untouched, and a test
  asserts the word never appears.
- 🔴 **`savePerms` / `toggleActive` / `del` ignored the response.** `aFetch`
  does not throw on a 4xx — the rule this panel keeps relearning — so a 403
  from an expired session left the tick sitting there looking saved and
  springing back hours later on a reload, with nothing connecting the two. They
  roll the optimistic update back and report now. A silent **Disable** is the
  worst of the three: somebody keeps signing in while the screen says they
  cannot.
- ⚠️ **The temp password stays VISIBLE and gained `autoComplete="new-password"`.**
  Masking it buys a typo nobody can check — the owner has to read that value
  back to the person it is for — but as a bare input the browser fills the
  admin's *own* saved password in and then offers to save the temp one over it.
- Pinned by `adminRoles.test.ts` (25 tests, **eight mutations verified**).
  ⚠️ **Two existing assertions had to be rewritten in the same change**, both
  because they pinned a mechanism: one required the literal
  `const formRole = roleFor(form.perms)`, the other banned the *word* `role`
  anywhere in the route — which the new refusal message ("Pick a role, or tick
  at least one section") broke, a sentence shown to the owner rather than a
  column. The properties are unchanged and still checked.
  🔑 **Two of my own new assertions failed on their own anchors**, the same
  lesson twice more. `indexOf('const del = async')` found a *different* `del`
  further up the 7,600-line panel, so the check ran against another section
  entirely — every assertion here is now sliced to `UsersSection`'s own body.
  And the `role`-column ban read only standalone occurrences, so a mutation
  adding `role` to a `.select('id, email, …')` list **survived**: a column
  creeping into a list is precisely the drift being guarded, so the guard reads
  the lists themselves.
  ⚠️ `verify-add-user.js` navigates via **`about:blank` first**. Going to the
  same url-with-hash is a *fragment* navigation — the document is not reloaded
  and React never remounts — so a notice set by an earlier step stayed on
  screen and the next step read it as its own result.

## The wide admin tables become CARDS on a phone (`.admin-table*`)
Owner, 2026-09-23: *"I just want the admin to respond properly in mobile"* —
and *"is it possible to get all of it?"*. The panel already had a phone layout
(the ≤820px drawer, and `.admin-prod-*`); what had never been touched is the
four tables, which were pinned wider than any phone:
**Orders 1314px · Customers 800 · Promotions 700 · Subscribers 420.** Inside
their sideways scrollers all four were *reachable* on a 390px screen and none
was readable — one order row is 3.4 screens, so you scroll right to find a
column and lose which row you were on.
- 🔴 **THE FIX IS THAT THE GRID MOVED OUT OF THE JSX.** `gridTemplateColumns`
  and `minWidth` were **inline**, and an inline style outranks a media query —
  so no breakpoint could reach them and the table stayed desktop-width on a
  phone however the CSS was written. `tableVars(cols, minPx)` passes them as
  the custom properties `--at-cols` / `--at-min`, which `.admin-table` /
  `.admin-table-row` consume; every dimension lives in `globals.css`. **What
  goes inline is DATA the stylesheet cannot obtain** — this table's column
  list. Same split and same reason as `railVars()`, and this is the SEVENTH
  time this file has recorded that trap (`.buy-row`, `.nl-copy`,
  `.ship-countdown`, the pack tiles, the shop-order arrows, `.product-rail`).
- ⚠️ **A cell may not set `display` inline either** — one level down, same
  failure: the cell keeps its desktop layout inside the card and its label
  never renders. The two that did are now `.admin-td-fulfil` and
  `.admin-td-actions`. Pinned, including the old inline form verbatim.
  🔑 **The payment badge is WRAPPED rather than labelled**, because `Badge` is
  `display: inline-block`: a `::before` on it renders the label *inside* the
  coloured pill.
- 🔴 **Below 760px the header row is dropped and each cell carries its own
  label** (`data-l` → `::before`). Three properties that are each a real
  defect if lost: a labelled cell that is **empty on this row** is hidden (a
  label with nothing after it reads as data having gone missing); the wrapper
  stops being `overflow: auto` (an `auto` with nothing to scroll still
  **clips**, so a dropdown or focus ring is cut at the card edge); and values
  **wrap instead of truncating** — an ellipsis is a desktop device that exists
  because the column is narrow, and on a full-width card it loses the customer
  name or tracking number the row is read for.
- 🔴 **The money BREAKDOWN is hidden on a phone, and only that.** Subtotal,
  shipping, tax, method and source are five more lines on a card that already
  has seven, and **the row's own ▶ expander shows every one of them in full**
  — that disclosure is what makes hiding them honest rather than lossy, so it
  is pinned too. Total, payment and fulfilment stay: they are what the table
  is read FOR.
- ✅ **Desktop is byte-identical, measured rather than assumed.** Against a
  build of the previous commit at 1440px: row height 91px, row width 1314px
  and all **thirteen** column positions the same to the pixel.
  ⚠️ That comparison was wrong on its first run and said so loudly — the
  selector fell back to "first grid with these columns", which on the OLD
  build is the **header** (44px), so it reported a regression against a table
  that had not moved. **Anchor a before/after on the element you mean**, not
  on a shape both rows share.
- Pinned by `adminTable.test.ts` (13 tests, **nine mutations verified**).
  ⚠️ Its `phoneBlock()` finds the breakpoint **by content**, because an
  unrelated `@media (max-width: 760px)` for `.overview-grid` sits above it and
  the first draft matched that one and failed against correct code. The
  inline-grid ban is likewise scoped to the four wide tables: the Overview
  cards and Reports rows are also inline grids and are *fine*, since they
  carry no `minWidth` and shrink with the screen.
- Measured by **`scratchpad/verify-admin-mobile.js`** at 320/390/768/1280.
  🔴 **It FAILS when a row did not render, and that guard is the point.** With
  no Supabase here an unstubbed run renders empty tabs and every overflow
  check passes — a first attempt reported "no overflow anywhere" while Orders
  was still 1314px wide. Each table is stubbed with a row and the script
  refuses to report on one it could not find. ⚠️ Its stubs must name the real
  endpoints: Orders is **`/api/orders`**, not `/api/admin/orders`, and
  Promotions is `/api/admin/discount-codes`.
  ⚠️ Sideways scroll **above** the breakpoint is the desktop scroller working,
  not a fault; the script labels those rows `(desktop)`.
- ⏭️ **Not done, and worth knowing.** Only these four tables were converted.
  Products already had its phone pass; the remaining tabs' flex rows shrink on
  their own but were never *measured* with real rows, for the same sandbox
  reason above. If a tab looks wrong on a phone, the `.admin-prod-*` notes
  below are the first place to look.
  ⚠️ This entry used to say the other tabs' **`auto-fit` grids** shrink on
  their own too. They do not — see the stat cards below, where that assumption
  was the bug. Rewritten in the change that fixed it.

### 🔴 The stat cards above each table: TWO-UP on a phone (`.admin-stats`)
Owner, 2026-09-24, from five photographs of the live admin: *"It should look
like overview"*. Overview's four counters sat 2-up and compact; Orders,
Customers, Subscribers and Reports each stacked **one full-width ~200px card
per row**, so Orders took about four screens before the search field.
🔑 **One symptom, two unrelated causes** — which is why fixing either alone
would have left half the screenshots unexplained:
- Orders / Customers / Subscribers rode the **storefront's**
  `.grid-4col-gap16`, whose ≤480px rule is `1fr`. Right for /about's four
  feature blocks, wrong for a counter. They no longer use that class at all;
  `/about` still does.
- Reports / Overview / Messages / Loyalty wrote
  `repeat(auto-fit, minmax(Npx, 1fr))` **inline**. `auto-fit` collapses to one
  column the moment `2N + gap` exceeds the container, and the admin content
  area is **~358px at 390px** — so Reports' 200px floor (needing 414px) could
  never have been two columns, and Overview's 160px floor collapsed at 320px.
- 🔴 **The template travels as `--as-cols`, never inline.** An inline style
  outranks a media query, so while the grid lived in the JSX no breakpoint
  could reach it. That is the **eighth** time this file has recorded the trap
  (`.buy-row`, `.nl-copy`, `.ship-countdown`, the pack tiles, the shop-order
  arrows, `.product-rail`, `.admin-table`). `statVars(cols, gap, md?)` owns it,
  exactly as `tableVars()` / `railVars()` do: what goes inline is **data the
  stylesheet cannot obtain** — how many cards this row has, and the floor its
  own numerals need — and every dimension stays in CSS.
- ⚠️ **`--as-cols-md` is why the tablet did not regress.** Orders, Customers
  and Subscribers stepped 4→2 at 1024px under `.grid-4col-gap16` and still do;
  the auto-fit rows answer that width perfectly well on their own and forcing
  them to 2 would be a change nobody asked for. Measured either side:
  **768 / 1024 / 1280 are identical to the pixel**, all five tabs.
- ⚠️ **A bare `var(--as-cols-md)` in the ≤1024 rule is the silent mutation.**
  `grid-template-columns` does not inherit, so for a row that passes no tablet
  shape it would compute to `none` — one column on every tablet. The fallback
  chain `var(--as-cols-md, var(--as-cols))` is load-bearing.
- **What it bought, at 390px** (`scratchpad/measure-admin-stats.js`, which
  injects the old template in the same page load so nothing is rebuilt between
  the two readings): Orders **−242px**, Customers −236, Subscribers −124,
  Reports −120. At 320px Overview gains too (−254), because its 160px floor
  collapsed there as well.
- ⚠️ The card **padding and type sizes are still inline and were left alone**
  on purpose: they are Overview's own, and Overview is the thing being matched.
  Trimming them means moving six more inline styles for no complaint.
- Pinned by `adminStats.test.ts` (9 tests, **eight mutations verified**,
  including putting `auto-fit` back in the phone rule and dropping
  `STATS_MD_2`). ⚠️ Its `mediaBlock()` finds a breakpoint **by content** —
  `@media (max-width: 760px)` appears more than once — the same mistake
  `adminTable.test.ts` already records.
  ⚠️ **The measuring script's Overview stub must use the REAL key names.**
  `money(data.revenueToday)` on a payload without it throws, the section's
  ErrorBoundary catches it, and the tab renders "This section couldn't load" —
  which reads exactly like the change under test having broken Overview. That
  cost a false failure here.

## Admin: bulk mark paid / not paid on Orders
Select rows, then **Mark paid** / **Mark not paid** from a bar above the table.
Same scoping rule as Subscribers and Customers, and for the same reason:
- **Select-all covers the FILTERED rows** (`shownIds` from `sorted`, never
  `orders`). "Select all" meaning the whole table while a filter shows three
  orders turns "mark these three paid" into "mark the quarter paid", and nothing
  about the click says which it did. Every action reads `selectedShown`.
- **Unticking clears only the visible rows**, so a selection built under another
  filter survives. When rows are selected off screen the bar **says so** rather
  than silently ignoring them.
- **Sequential, not `Promise.all`** — each PATCH writes the loyalty ledger and
  may send email; fifty at once races the ledger's idempotency indexes and
  Resend's rate limit together. It calls the route directly rather than
  `patch()`, which reloads the whole table after every write.
- ⚠️ **`aFetch` does not throw on 4xx**, so every response is checked. Counting
  a rejected write as done is how a bulk action reports success over orders it
  never touched — the same shape as the campaign sender and `sendEmail`.
- **Failures stay selected** for a retry; only rows that actually changed leave
  the selection. A partial failure is reported, not swallowed.
- The confirm names the count and the consequence — in particular that unmarking
  reverses points but **keeps the stock reservation**, because the order is
  pending again rather than cancelled (`statusEffects`).
- The grid gained a leading `22px` track; the table's `minWidth` went 1280 →
  1314. Guarded by `src/lib/orderBulk.test.ts`.

## Deleting an order (`src/lib/orderDelete.ts`)
Two rules, and only one of them is absolute. Deleting is **the only action in
this panel with no undo of any kind** — Cancel can be re-paid, "Mark paid" has
"Not paid", this has nothing — so both are enforced **server-side** against the
stored row, not by hiding a button: a request naming an order id is trivial to
shape by hand.
- 🔴 **CANCELLED ONLY, and this one never bends.** A cancelled order has already
  given its stock back (`statusEffects` → `releaseStock`) and had its loyalty
  ledger reversed, so deleting the row moves neither. Deleting a **pending**
  order strands its reservation **for ever**: `release_stock()` is driven by the
  order row, so once the row is gone nothing can hand those units back and the
  shelf count is permanently short with nothing on any screen saying why.
- 🔴 **A SHIPPING LABEL IS A CONFIRMATION, NOT A REFUSAL (changed 2026-11-04).**
  It was an outright block, on the original ask *"only allow deletion of orders
  that has no shipping#"*. The owner reversed it: *"need to still be able to
  delete an order that has a shipping label printed for it"*.
  🔑 **The money argument behind the block was weaker than it read, and that is
  the part worth keeping.** Deletion already requires `cancelled`, and
  `statusEffects()` returns `refundLabel: releaseStock` — so **cancelling has
  already ATTEMPTED the postage refund**, with its outcome sitting in
  `orders.label_refund` by the time the row is deletable. Deleting costs nothing
  further; what it destroys is a *copy* of a record whose authoritative version
  is the **carrier account**, where the billing lives.
  🔴 **So it is DOWNGRADED, not removed.** The caller must pass
  `{ confirmShipping: true }`, and without it those rows are refused exactly as
  before. Two things that buys: the **bulk bar cannot sweep one in by accident**
  (it deletes "the cancelled rows currently on screen"), and a hand-shaped
  request still cannot do it silently.
  ⚠️ **`=== true`, never truthy.** It arrives in a JSON body where the *string*
  `"false"` is truthy — the `z.coerce.boolean()` trap the checkout opt-in
  records — on the one field here whose whole job is to be hard to set.
  ⚠️ **It unlocks NOTHING else.** `not_cancelled` and `not_found` ignore it; no
  flag in a request body may buy a stranded stock reservation. Pinned.
- 🔴 **The dialog NAMES each labelled order, it does not count them.** "3 of
  these had labels" is not something the reader can check against the rows in
  front of them, which is the whole test a confirm has to pass. Each line also
  carries `labelRefundNote(o)` — what became of that refund — because the
  question at that moment is *"am I throwing postage away?"*, and it is already
  answered. A dialog that says only "this had a label" leaves them to guess, and
  the safe guess is to not press the button, i.e. the workflow stays blocked.
  ⚠️ **`queued` may not be reported as refunded.** Shippo refunds
  asynchronously, so that state is in-progress; claiming it landed is a
  statement nothing here can support. An absent `label_refund` likewise proves
  nothing and says so.
- ⚠️ **The row still shows "Has a shipping #"** beside the button, where it used
  to show "Kept (has a shipping #)" *instead* of one. Dropping the marker with
  the block would make a shipped order look identical to one that never shipped
  at the exact moment of deleting it.
- ⚠️ **`deletableSelected` counts labelled rows**, so the bulk button's own
  invariant holds — "Delete (12)" must delete twelve. Filtering them out would
  understate by exactly the rows the dialog is about to name.
- Pinned by `orderDelete.test.ts` (29 tests, **eight mutations verified**:
  the `=== true` relaxed, the flag unlocking `not_cancelled`, the route reading
  it and never threading it, the panel sending it unconditionally, `queued`
  claiming a refund, an absent record implying one, the check deleted outright,
  and the dialog counting rather than naming).
  ⚠️ **Two existing assertions were rewritten in the same change**, per the
  standing rule: both pinned a literal call spelling (`partitionDeletable(ids,
  found)` and `canDeleteOrder(o)`) and went red against correct code the moment
  an argument was added. The properties are unchanged and still checked.
  Browser check: **`scratchpad/verify-order-delete-shipped.js`** (19 assertions),
  which reads the **DELETE body that actually leaves the browser** — the only
  thing proving `confirmShipping` survives the dialog, the fetch and
  `JSON.stringify`. ✅ Verified failing against a panel that never sends it,
  **rebuilt first** (`next start` serves a stale `.next` otherwise, the trap
  `verify-payment-settings.js` already records).

## Admin panel layout
- The sidebar is **grouped**, not a flat list: `Today` (Overview/Orders/Messages)
  · `Shop` · `Marketing` · `Settings`, defined as `NAV` in `src/app/admin/page.tsx`.
  Fifteen equally-weighted items meant a section opened monthly looked as
  important as one opened hourly. No feature was removed — grouping was the fix.
- **Nav vertical budget is exhausted — measure before adding an item.** The four
  headings plus inter-group spacing cost ~125px, which initially pushed Reports and
  Users below the fold at 1280×900. Row padding, gaps and the brand/shell padding
  were trimmed to pay for it, then the 15th item (Shipping) spent what was left.
  Adding the **16th (Loyalty)** cost 34px at 1280×800 and was paid for the same
  way — `.admin-nav` gap 1→0, `.admin-nav-group + .admin-nav-group` margin-top
  8→5, `.admin-nav-group-label` line-height 1.4→1.2, `.admin-brand` padding
  6/11→4/8, `.admin-foot` padding-top 12→10 and margin-top 8→6. All whitespace;
  the 32px rows were not touched. Removing **Page content** on 2026-08-18 gave one
  item back, so the current measurement is **fits to 800px, 3px short at 768px**
  — a little slack, not licence to spend it twice.
  **That is the end of it — a 17th item cannot be paid for in padding** and needs
  a real decision (a fifth group, a collapsible section). A nav whose last entries
  need scrolling is worse than the flat list it replaced.
  Measure with `getBoundingClientRect` on `.admin-nav`: `scrollHeight -
  clientHeight` is the overflow. Do NOT measure the footer against the viewport —
  `.admin-side` is `height: 100vh` with the nav scrolling inside it, so the footer
  always reports as on-screen and an item below the fold looks fine.
- **Under 820px the sidebar becomes a sticky bar with a hamburger** opening a
  full-width drawer (`.admin-side-body.open`). It replaced a horizontal scrolling
  strip, where the later items were effectively hidden. The drawer
  is vertical, so the group headings are useful here rather than dropped.
  Three traps worth knowing, all of which bit during the build:
  - The backdrop is a sibling **inside** `.admin-side`, which has its own
    `z-index`, so it stacked over the toggle and left no way to close the menu but
    Escape. `.admin-menu-btn` needs `position: relative; z-index: 42`.
  - **There must be exactly one scroll container, and it is now the nav.** The
    drawer used to be it (`.admin-side-body { overflow-y: auto }`) with the nav
    reset to `flex:none; overflow:visible` — because leaving the base
    `flex:1; overflow-y:auto` on the nav gave **two nested scrollers**, which
    clipped the last rows even when the drawer had room. Sixteen items don't fit
    on a 390×844 phone however tightly they're packed, and with the drawer as the
    scroller that pushed *"View site"* and *"Sign out"* ~90px below the fold — the
    two controls most likely to be wanted, behind everything else. So it's
    inverted: the drawer is `overflow: hidden`, the nav is
    `flex: 1 1 auto; min-height: 0; overflow-y: auto`, and the footer stays
    pinned. **`min-height: 0` is load-bearing** — a flex child defaults to
    `min-height: auto` and refuses to shrink below its content, so without it the
    nav grows full height, pushes the footer out of the hidden drawer, and the
    rows it was meant to scroll are clipped away instead. Still one scroller;
    don't let the drawer scroll again.
  - Row padding stays at 11px (~43px rows, near the 44px touch guideline). Space
    to fit everything came from surrounding whitespace, not from touch targets.
- Accessibility on the drawer: `aria-expanded` / `aria-controls` on the toggle,
  `aria-label` (it's icon+text but the icon carries `aria-hidden`), `aria-current`
  on the active tab, Escape to close, focus returned to the toggle on close, Tab
  cycled within the drawer, and a `:focus-visible` outline (the default ring is
  invisible on `--forest-darker`).
- Permissions are per-tab, so a restricted admin can empty a whole group — the
  heading is dropped with it rather than labelling nothing.
- Overview cards carry a **sub-line**, because "Revenue today $0" beside "Orders
  today 2" read as a contradiction (revenue counts paid only, and nothing said so).
  The line is height-reserved even when empty so the four cards don't jitter.
- **A 200 response missing a key used to blank the entire admin page.** The panel
  is one big client component, so a throw inside any section's render takes the
  whole thing down, not just that tab. Two cases found and fixed: Overview did
  `data?.recentOrders.map` (the `?.` guarded `data`, not the array), and Reports
  read `data.series.length` in ten places. Reports now normalises `series` /
  `bySource` / `byPlace` to `[]` once where the state is set, which is the pattern
  to copy — cheaper and harder to miss than guarding each read site.
- **Every section is now wrapped in an `ErrorBoundary`** keyed on `tab`, with a
  `SectionError` fallback. Normalising the two known cases fixed those two; the
  boundary is what stops the *next* one taking the whole panel down, so a bad
  Reports payload costs you Reports and not Orders. The `key={tab}` matters —
  without it the boundary stays latched in its error state after you navigate
  away, and every subsequent tab renders the fallback.

## Admin reviews: product filter
- `/admin` → Reviews has a **product** dropdown beside the rating and sort
  filters (added 2026-08-15), showing full product names with per-product counts
  — "…Full Spectrum Tablet - Mint (3)".
- **Only products that actually have reviews are listed.** Offering all 13 fills
  the menu with options that select nothing, and the counts are what make it
  useful: it answers "which products have feedback?" without clicking anything.
  The whole control hides when reviews span fewer than two products.
- Names come from `/api/products`, **not** the static catalogue — a product added
  through the panel exists only in the database, and its reviews would otherwise
  sit under an option labelled with a raw id. Falls back to the id if that fetch
  fails, which is still usable.
- The empty state names the filters in force and offers **Clear filters**.
  "No reviews." while a product *and* a rating are selected reads as "this
  product has none", which may be false — it may just have none at 3★.

## Cart / checkout on mobile
- 🔴 **`1fr` is not `minmax(0, 1fr)`, and the difference clips the page.** The
  mobile `.grid-cart-layout` used plain `1fr` — which is `minmax(auto, 1fr)`, so
  the track cannot shrink below its content's min-content width. At 360px that
  made the column 353px inside a 328px container: the summary and form cards hung
  9px past the right edge and the prices were cut in half on a real phone
  (2026-08-15). The rule for `.grid-2col-product` two lines below already carried
  the fix and the comment explaining it; this line was simply missed.
- 🔴 **`minmax(0, 1fr)` on the track is only HALF the fix — the grid ITEMS need
  `min-width: 0` too.** A grid item defaults to `min-width: auto`, so the card
  still refuses to shrink below its own content even once the track is free. With
  a **signed-in** customer the points row (input + Max + Apply) has a min-content
  width of 422px, which made the card 422px wide inside a 360px screen and put
  **Apply off the edge** — after the track fix had already shipped. Fixing one
  half looks correct because the signed-out card happens to be narrow enough.
- ⚠️ **The points row only renders when signed in with a balance**, so a
  signed-out sweep measures a clean page and proves nothing about it. To exercise
  it in the sandbox, seed `sb-<ref>-auth-token` in localStorage (the ref is
  `placeholder` with no `NEXT_PUBLIC_SUPABASE_URL`) — the cart calls
  `supabase.auth.getSession()` first and skips `/api/loyalty` entirely without one
  — then stub `/api/loyalty`. Stubbing alone does nothing.
- **An `<input>` needs `minWidth: 0` to shrink**, not just `flex: 1`. Its
  min-content width comes from `size` (default 20 characters), and a flex item's
  min-width is auto, so `flex: 1` alone will not compress it — it pushes its
  siblings out of the row instead. The promo and points inputs both carry it.
- ⚠️ **`document.scrollWidth` cannot detect any of this.** `<html>` is `overflow-x: clip`,
  so the overflow is *clipped*, not scrolled, and the page reports zero horizontal
  overflow while the damage is plainly visible. Compare **each element's
  `getBoundingClientRect().right` against `clientWidth`** — the same lesson as the
  admin product rows below, which are clipped by `.card { overflow: hidden }`.
- **The chat button's mobile offset is conditional.** It sits at
  `--bottom-nav-h + 14px`; the extra lift to `+76px` applies only while a sticky
  buy bar is on screen, keyed on `html[data-buybar='1']`, which `StickyBuyBar`
  sets and clears. The lift was originally unconditional, which parked the button
  in the middle of the right-hand column on every other page — over the referral
  field on checkout and the quantity on an order row.
  Set by attribute rather than `:has()` **deliberately**: where `:has()` isn't
  supported the fallback would leave the button resting on "Add to cart", which is
  the one thing it must never cover. A fixed button does pass over content while
  scrolling — that is unavoidable; what's checked is that it covers nothing *at
  rest* (`.cart-safe-bottom` pads for this) and that any field it crosses keeps
  most of its tap target (worst case measured: 11%).

## 🔴 Fixing the delivery address BEFORE the label prints (2026-09-27)
Client: *"is there a way you can allow me to edit the address to add a note on
the shipping label in the backend before it gets printed? In case someone
forgets the unit number etc."* `src/lib/shipAddressEdit.ts` +
`action: 'address'` on `/api/admin/shipping`, rendered at the TOP of the Ship
modal, above the rates.
🔑 **The unit line is the case he described and the one that fails most
quietly.** `address.unit` reaches both carriers as address line 2 — Shippo's
`street2`, ClickShip's `address_line_2` — so without it the label prints, the
courier reaches the building, and the parcel stops in the lobby. Nothing errors
and nothing logs. `addressUnit.test.ts` already said as much and ended on *"the
point the address can no longer be edited"*; this is that point becoming
editable. The panel says **"No unit or buzzer number"** when there is none,
which is the only place that absence is visible.
- 🔴 **THE PROVINCE CANNOT MOVE, and that is TWO rules, not one.** It is the tax
  basis — `calcTax` charged from it and the money is already taken — so an edit
  that changed it would leave the order's own arithmetic wrong with nothing
  reconciling the two. **Fixing the field alone is not enough**: correcting
  `V9T 5V3` to `T5G 2L7` does the same thing by the back door. A postal code
  from another province is refused through the same `provinceMismatch()` the
  checkout route uses, and **the screen says why** — a silent read-only field
  reads as a bug and gets worked around, by editing the postal code.
- 🔴 **SAVING THROWS THE RATE LIST AWAY, and that is not tidiness.** A Shippo
  rate id is a token bound to the shipment Shippo **already rated**, so buying
  one quoted before the edit prints a label for the **OLD address** — postage
  paid, parcel routed exactly where the correction was meant to stop it going,
  and nothing failing anywhere. The route answers `requote: true`; the panel
  clears `shipRates` / `ratesLoaded`.
- ⚠️ **The unit carries ClickShip's 30-character cap**, tied to `shipping.ts`'s
  `slice(0, 30)` by a test rather than agreeing with it by coincidence — the
  checkout cap and that slice agreed at **80**, and 80 was wrong. The hint names
  the number: a `maxLength` that stops the typing silently reads as a broken
  field.
- Street, city, a **complete** postal code and a phone are all required, for the
  reasons checkout requires them rather than for symmetry — the phone in
  particular, because `toAddress()` once dropped it and every ClickShip booking
  failed with `bad or missing data` while the quote succeeded.
- ⚠️ **The validator spreads the STORED address first**, so a field the form
  does not show survives the edit. A form that rebuilds the object from its own
  inputs drops whatever it never knew about — which is exactly how `toAddress()`
  lost the phone.
- ⚠️ The route validates server-side and writes **`checked.address`, never
  `body.address`**, and the action sits **above** the provider gate: an order
  shipped by hand still needs its address right, and a store with no carrier
  keys would otherwise be told to add a `SHIPPO_API_KEY` when all it wanted was
  a unit number.
- ⚠️ `<AddressEditor>` is **keyed on the order id**, so it remounts. It seeds its
  draft once; without the key React reuses the instance when the modal opens on
  a different order and an open form still holds the previous customer's
  address, ready to be saved onto this one.
- 🔴 **The modal overlay now SCROLLS.** With the editor open the card is
  **1042px** tall (measured), and the overlay was a centred, non-scrolling flex
  box — on an 800px laptop that put the header ~120px above the top of the
  screen and "Mark as shipped" ~90px below the bottom, with nothing able to
  reach either, Cancel included.
  ⚠️ **`align-items: center` plus `overflow: auto` is NOT the fix** — a centred
  flex item that overflows has its **start** clipped and cannot be scrolled back
  to. `align-items: flex-start` on the overlay plus `margin: auto` on the card:
  auto margins take precedence over `align-items` and centre a short card
  without ever clipping a tall one. Measured at 800/900/1050 both ways.
- Pinned by **`shipAddressEdit.test.ts`** (30 tests, **sixteen mutations
  verified**). Browser check: **`scratchpad/verify-ship-address.js`** (21
  assertions), which reads the **request body that actually leaves the browser**
  — the only thing proving no province is sent — and drives both ends of the
  modal at 800px.
  ⚠️ **Its locators are scoped by LABEL, never by index.** The Orders tab behind
  the modal has its own date inputs, so `page.locator('input').nth(n)` picks
  those up — which presents as the modal's fields being missing.
  ⚠️ `text=Buy a shipping label` matches **two** elements (the modal's intro
  sentence and the section heading); use `getByText(..., { exact: true })`.

## Ship-order modal (admin → Orders → Ship)
Reworked 2026-08-15 after the owner reported it read as confusing. Three
overlapping problems, all of them "two things that look like the same decision":
- **The customer's service was stated twice** — once in a grey "Customer chose
  and paid for" box, and again in the rate row right below it carrying a
  CUSTOMER'S CHOICE badge, same carrier, same price. The box now renders **only
  when no rate row is showing that service** (rates not loaded, or that service
  isn't being quoted), so it's a fallback rather than a duplicate.
- **Two full-width red buttons competed**: Buy, and Mark as shipped. Buying a
  label fills the carrier and tracking number in for you, so the manual form is
  the fallback, not the second half of the job. It now folds behind "Already
  shipped it yourself? Enter tracking by hand", and **Mark as shipped only exists
  while it's open** — one primary action on screen at a time.
- ⚠️ **The fold is conditional, and has to be.** With no rates (Shippo not
  connected — the state the store is in today) the manual form is the *only* way
  to ship, so it opens by default: `manualOpen || !canBuyLabel`. Collapsing it
  unconditionally would leave an admin staring at a modal with nothing to do.
- `Refresh rates` is a quiet text link, not a full-width button — it's a recovery
  action, and at button weight it read as a step in the flow.
- `manualOpen` resets in `openFulfill`, or it stays open for the next order.

### 🔴 ENTER buys the label (`src/lib/shipModalEnter.ts`, 2026-10-30)
Owner via Kristine: *"when I hit the ship button and the window pops up, is it
possible to make it so that when I hit the enter button on my keyboard it
clicks the 'buy label' button?"*
🔑 **The ask names ONE button and that is the whole design.** Opening the modal
on an ordinary order shows the shortcut labelled exactly *Buy label* — the
customer's own service, bought in one click — so Ship-then-Enter is a single
unambiguous action and nothing else needs to be reachable from a keypress.
- 🔴 **THE RULE IS "EXACTLY ONE BUY ON SCREEN", not a list of cases.** Buying a
  label spends real money and cannot be undone by pressing Escape, so the key
  may only fire where there is no decision left. Counting what is *rendered*
  covers every arrangement this modal has and the ones it grows later, where a
  list of named states only covers the ones somebody remembered: shortcut alone
  (1) fires · one collapsed Buy row (1) fires · four rows expanded (4) nothing ·
  shortcut beside a rate list, i.e. their service is not quoted (1+N) nothing ·
  empty modal (0) nothing. **The last two are the screen *asking* something;
  firing there answers it for them.**
- 🔴 **It NEVER fires "Mark as shipped".** That fulfils the order and emails the
  customer that it shipped with no parcel behind it — the 2026-09-13 report,
  where the manual form was the only red button on screen and somebody who came
  to buy a label pressed it. A shortcut onto it is that accident with no click
  to regret.
- 🔴 **It never fires "Get rates" either, deliberately.** Enter would load the
  rates, the list would collapse to one Buy row, and a second Enter — or a key
  held a moment too long — buys a label. **Nothing may chain a read into a
  purchase.**
- 🔴 **`shipModal` (a `useMemo`) is ONE computation the screen and the key both
  read.** The shortcut's visibility and the rate list's filter are the same two
  facts — did the customer choose a service, is it being quoted — and a copy
  that drifts means the key fires on a button nobody can see. The
  `trackingUrl()` failure, on a control that spends money. One `filter` in the
  file, inside the memo; a test counts it.
- 🔴 **The dialog TAKES FOCUS when it opens**, and that is not an accessibility
  nicety here. Chrome and Firefox focus a clicked button, so without it the
  operator's Ship click leaves the Ship BUTTON focused and `focusConsumesEnter`
  suppresses the shortcut — **the feature doing nothing, on the browsers it is
  used in, with nothing to say why.**
- 🔴 **A focused BUTTON suppresses it, and the reason is the OPPOSITE of the
  obvious one.** The instinct is that the browser's own activation would fire
  the buy twice; it would not, because the handler calls `preventDefault()`,
  which cancels that activation. What actually happens is worse — the focused
  button's own action is **replaced**: Enter on "Mark as shipped" buys a label
  instead of marking the order shipped. **Measured in a browser; the first
  version of that comment claimed the double-fire and was wrong.**
- 🔴 **Suppressed while the address editor is open.** Somebody is mid-correction
  and a label bought now prints the address the correction exists to fix.
  `AddressEditor` reports its own `open` up through `onOpenChange`, and **every
  `setOpen` goes through `show()`** or the parent's copy silently stops
  matching; `openFulfill` clears the flag, since the editor remounts per order
  but this copy is the parent's.
- 🔴 **It fires through a REF holding the latest render's functions, never a
  closure in a dependency array.** `buyChosen` / `buyRate` read values the
  keydown effect does not list, and one was reachable: **`autoPrint`'s tickbox
  is INSIDE this modal**, so ticking it and pressing Enter bought the label and
  then did the opposite of what the box said about the print dialog. A dep array
  fixes that one value and has to be re-audited every time either function grows
  another; a ref cannot go stale at all — the guard is the invariant, not a list
  of the values somebody remembered.
  ⚠️ **No dependency array on the latest-ref effect** — one is exactly what
  makes the ref stale, i.e. the bug it exists to prevent.
  🔑 **The keydown effect's `eslint-disable react-hooks/exhaustive-deps` went
  UNUSED after the change**, which is independent confirmation: with the call
  routed through the ref the effect reads only values it lists, so the rule is
  satisfied on its own. A disable directive going quiet is a signal worth
  reading rather than deleting silently.
- ⚠️ **`repeat` and `isComposing` are both refused.** Autorepeat arrives faster
  than React re-renders, so `busy` is still false when the second one lands; and
  on a Japanese, Chinese or Korean keyboard Enter commits the candidate being
  typed, which must not buy a label. Modifiers are excluded rather than ignored
  — ⌘⏎/Ctrl+⏎ mean "submit" elsewhere.
- ⚠️ **Import-free**, same rule as `shippingRates.ts` / `fx.ts` /
  `numericField.ts` / `paymentMethod.ts`.
- Pinned by `shipModalEnter.test.ts` (28 tests, **twenty mutations verified**).
  ⚠️ One survived the first run and it is the standing anchor lesson: a
  whole-file match for `shipModal.shortcut` is satisfied by the **key handler's
  own** reference while the shortcut block quietly recomputes the condition. The
  tightened version then **failed against correct code**, because running the
  window on to `buyChosen(` swallowed the markup where `o.shipping_method` is
  legitimately *printed*. *Slice to the boundary you mean, and check you found
  it.*
- Browser check: **`scratchpad/verify-ship-enter.js`** (9 scenarios). It stubs
  `/api/admin/shipping` and **counts the `action: 'buy'` POSTs** — the only
  thing that distinguishes "fired once" from "fired twice", and obviously the
  only way to test this at all. ⚠️ It clicks Ship with a **real mouse**, because
  focusing that button is precisely the condition the dialog's focus has to
  overcome. ⚠️ There are **two "Cancel" buttons** on screen with the editor open
  and the last is the modal's own — clicking that closes the dialog, after which
  the re-check measures nothing and reports a working feature as broken.
  ✅ Verified failing against the handler disabled (5 assertions), against the
  focus check removed (3, including Enter on "Mark as shipped" buying a label
  and **not** marking it shipped), and — case 9 — against the stale closure
  pasted back, where unticking the print box and pressing Enter still opened
  the print dialog. **Case 9 is the only check that can see `autoPrint`**: it
  counts requests to the label proxy, which is that flag's sole observable
  consequence.
  ⚠️ **Its tickbox is located by LABEL, never by index.** The Orders table
  behind the modal carries a bulk-select checkbox per row, so
  `input[type=checkbox]`.first() picks one of those — it unticks nothing
  visible, `autoPrint` stays on, and the case reports a failure that is
  entirely the script's own. Same trap `verify-ship-address.js` records for
  the date inputs.
  ⚠️ **`document.body.focus()` is a NO-OP while a focusable element still holds
  focus.** The earlier cases get away with it only because their clicked button
  had been removed from the DOM. After ticking a checkbox, focus is still on it
  and Enter is correctly suppressed — case 9 asserts that, then `blur()`s.

## Account sections
- **Three tabs: Orders · Saved · Profile.** Password and addresses live *inside*
  Profile — they're all "your account details".
- **Name, email and password are ONE form with ONE Save**
  (`AccountDetailsSection`). They were two sections with a button each, which
  asked the customer to notice that changing their name and changing their
  password were separate errands. Addresses stay separate because they save
  themselves as you add or remove one.
- **Read-only until Edit.** At rest the details are text with an Edit button —
  a page of inputs reads as work waiting to be done when someone only came to
  check their email address. Edit reveals the fields; Cancel restores what was
  stored (including clearing the password boxes) and returns to the text view.
- **Save appears from the first real change — absent, not disabled.** A visible
  Save on an unchanged form is a control that does nothing, and a disabled one
  invites a tap that gives no feedback.
- The button says **Update**, not Edit. (The Addresses block still has its own
  per-address `Edit` — a different control, left alone.)
- 🔴 **Order history shows the real product photo** (`OrderItemThumb`, used by
  both the order list and the order detail page). Both drew the generic "7OH"
  placeholder tile and never looked at `product.img`, so every order looked
  identical — the worst place for that, since the photo is how someone
  recognises which flavour they bought without reading the name. Falls back to
  the placeholder only when a product genuinely has no image.
  `alt=""` on purpose: the product name is text right beside it, and announcing
  it twice is worse than leaving a decorative thumbnail undescribed.
  Checked the cost too — `sizes` is doing its job, the browser fetches a 64px
  0.5 KB variant, not the 3840px fallback that appears in the `src` attribute.
- ⚠️ **`ReadRow` lives at module scope, not inside the component.** A component
  declared during render is a new type every render, so React unmounts and
  remounts the subtree each time, losing focus and any state inside it. The
  `react-hooks` lint rule catches this — it fired here and was right.
  `baseName`/`baseEmail` track what's stored rather than reading `user`: an email
  change doesn't land on `user` until the customer confirms it from their inbox,
  so comparing against `user.email` would leave Save on screen indefinitely.
- 🔴 **Password validation runs before ANY write, and the order is the point.**
  Length, match and the HaveIBeenPwned check all happen first, so a rejected
  password means *nothing* was saved. Profile-first would tell the customer the
  save failed while their name had already changed. Verified: a name edit plus a
  short password makes zero auth calls.
- 🔴 **This is the fix that made the mobile layout a non-problem.** Five tabs
  didn't fit across a phone, and that constraint was worked around three times in
  one day: a sideways scroller (which hid Addresses off-screen entirely), then a
  two-column pill grid, then a drill-down menu. Merging two settings tabs into
  Profile removed the constraint instead, and the plain underline strip now fits
  at 360px with room to spare. **Fewer destinations beat a cleverer way of
  showing too many** — reach for that first if a fourth tab is ever proposed.
- **The loyalty points history is collapsed by default**, behind a
  "Points history (N)" toggle. The balance and how to earn it are what people
  come for; the ledger is for checking one specific entry, a rarer visit. Left
  open it pushed the tabs and everything below off the first screen.
- **Opened, it shows four entries and then scrolls** (`.loyalty-history`,
  `max-height: 156px`). The ledger grows for the life of the account — every
  order, review, referral and expiry — so an unbounded list pushes the rest of
  the page further down the longer someone stays a customer. A row measures
  **38.5px**, so four is 154px and the cap clears exactly four without showing a
  fifth. `.loyalty-history-row` exists so that figure can be *measured*; if the
  row's font or padding changes, re-measure rather than adjusting by eye.
  `overscroll-behavior: contain` keeps a flick inside the list from carrying on
  into the page.

## Admin table rows on mobile (a trap worth knowing)
- Product rows (`.admin-prod-*` in `globals.css`) were broken on a real phone:
  the price painted on top of the subtitle, and Edit/Delete were cut off.
  Two separate causes:
  - Only the **name** had `overflow:hidden/ellipsis/nowrap`; the `sub` had none, so
    it spilled out of its zero-width flex parent and over the price. **Both lines
    need the truncation triple.**
  - Every control after the text had `flex-shrink: 0`, so the row needed ~415px
    inside a ~320px card. Below 640px `.admin-prod-actions` now wraps to its own
    line (`flex: 1 0 100%`).
- **A page-level horizontal-overflow check does NOT catch this**, which is why an
  earlier sweep reported "0px overflow" on a visibly broken screen: the row is
  inside `.card { overflow: hidden }`, so content is clipped rather than making the
  document scroll. To catch it, compare each cell's `getBoundingClientRect()`
  against the card's, and assert Edit/Delete sit within the viewport.
- Painted text overflow is invisible to geometry too — a block still reports its
  parent's width. Assert the computed `overflow`/`text-overflow`/`white-space`
  instead. A geometry-only check passed happily while the bug was on screen.
- Other admin tabs use the same flex-row-of-fixed-controls shape. If one looks
  wrong on a phone, this is almost certainly why.

## Orders CSV export
- `/admin` → Orders → **Export CSV**. Exports the rows **currently on screen** —
  active search, filter and sort — not the whole table, because the filters are
  how you pick a batch to work on ("needs fulfillment"). The button label carries
  the count (`Export CSV (12)`) so that's unambiguous, and the filename records
  the scope: `7ohyea-orders-pending-2026-08-04.csv`.
- `visible` is sorted once into `sorted`, which both the table and the export use.
  Sorting was previously inline in the table's `.map()`; duplicating it would let
  "export what I'm looking at" quietly become false.
- Generation lives in **`src/lib/csv.ts`**, not in the component, so the escaping
  is testable (`csv.test.ts`, 20 tests, mutation-verified). Two rules matter and
  both are load-bearing because every string here is customer-supplied:
  - **Quoting** — a comma, quote or newline in a name must not shift every later
    column. The test parses the CSV rather than counting commas; a comma inside a
    quoted cell is legitimate, so counting gives a false failure.
  - **Formula injection** — a cell starting with `= + - @` (or tab/CR) is executed
    by spreadsheets on open, so a hostile order name could attack whoever exports.
    Those get an apostrophe prefix *inside* the quotes.
- Money columns are emitted as **bare numbers**, not `"12.50"` strings, so the
  column still sums in a spreadsheet. `csvMoney` guards null/undefined *before*
  `Number()` — `Number(null)` is `0`, which would export an unset tax as a
  confident `0.00`.
- Output starts with `CSV_BOM`. Without it Excel on Windows reads UTF-8 as the
  local codepage and mangles `Montréal`.

## 🔴 WHERE THE TESTING ACTUALLY HAPPENS (read before writing any copy)
Corrected 2026-09-06 on the owner's word. The site had been claiming something
stronger than the truth, in about fifty places.

**TRUE.** The 7OH, MGM-15 and mitragynine **powders** are third-party lab-tested
before the tablets are pressed. The tablets are made at a **local facility in
British Columbia**, to **7OHYEA's own formulation and specifications**, from
those powders. **Nothing is repackaged from an unknown source.** The powders are
also sold as products, so the input material is on the shelf next to the tablet.

**FALSE.** That the finished **tablets** are tested. They are not tested after
production — *not yet*, which is why the copy says nothing either way about
future testing rather than promising it. So nothing may claim:
- "every batch tested before it ships" / "each batch is tested"
- "100% of batches lab-tested"
- "nothing goes out untested"
- a **measured** alkaloid content *per tablet*
- "tablet weight uniformity: pass"
- a certificate whose **batch number matches the tablet** the customer receives
- that COAs are **published or posted on the site** — they are not; every product
  page offers one **by email request**, and that was a second, independent
  untruth the sweep turned up.

⚠️ **The distinction is easy to lose because both versions share their
vocabulary** — the true and the false claim both contain "third-party
lab-tested". That is why every sentence now names the **powder** explicitly
rather than saying "it", "the product" or "every batch". **If a sentence could be
read as being about the tablet, rewrite it.**

- **Enforced by `src/lib/testingCopy.test.ts`**, which scans every `.ts/.tsx`
  under `src/` (comments stripped, per the `cron.test.ts` precedent) for each
  shape above, and separately asserts the *true* claim is still made on the home
  page — a store that goes silent about testing has thrown away something real.
  It found two offenders in `cities.ts` that a by-hand pass had already missed.
- **It also bans "pharmaceutical grade / standards", GMP and "Health Canada
  approved".** That was already a standing rule here, and the sweep found
  "manufactured to pharmaceutical standards" sitting in the Toronto city page —
  a worse claim than the one being fixed, found only because this pass read
  every sentence about how the tablets are made.
- **Files touched:** `page.tsx` (marquee, REASSURANCE, hero stat, How it's
  made), `product/[id]/page.tsx` (About tab, the whole Lab report tab),
  `shop/page.tsx`, `about/page.tsx`, `learn/page.tsx` + its layout,
  `layout.tsx`, `shop/layout.tsx`, `showcase/page.tsx`, `wholesale/page.tsx`,
  `lib/products.ts` (FAQ + `EDU.alkaloids`), and **`lib/cities.ts`, which held
  more than half of them** — 36 instances of "lab-tested" as an adjective on a
  tablet, plus six FAQ answers making specific checkable claims.
- 🔴 **'Salmonella / E. coli — Not detected' was REMOVED from the Lab report
  tab 2026-09-12**, after a customer asked to see it on the certificate and it
  is not on there. The COA carries no microbial screen, so that row was the most
  specific and most checkable claim the site made about a document — and the
  document does not make it. **It predated this sweep, which is the only reason
  it survived it.** Banned by `testingCopy.test.ts`; put it back only when a COA
  that reports it is in hand.
  ⚠️ **The ban is on the CLAIM, not the vocabulary.** `/api/blog/[slug]`'s "how
  to read a COA" article names both organisms while describing what a microbial
  screen contains, which is a general explanation rather than an assertion about
  our certificate. The pattern therefore requires a *result* beside the organism
  — mutation-checked against the original row and against a reworded
  "Microbial screen — Salmonella negative".
  ⚠️ **"Heavy metals — Below limit" is still on that tab and was NOT touched**,
  because only the microbial row was asked about. If the COA does not report
  heavy metals either, it is the same defect and should go the same way — worth
  one look at the certificate rather than an assumption in either direction.
- ⚠️ **`p.purity` defaults to the string `'Lab-tested'`** in `dbToProduct`, and
  the Lab report tab renders it against "Purity of the input powder". Circular
  rather than false, but weak — the real figure is per product and editable in
  `/admin` → Products. Worth filling in; don't "fix" it by inventing a number.
- ✅ **The chat rows were checked and are CLEAN of testing claims** (owner read
  them out of `site_content` 2026-09-06). `chat_faqs` and `chat_canned` say
  nothing about lab testing at all, so the sweep above is complete.
  🔴 **They did carry a different retired claim, though — "Standard 2–4 business
  days, Express 1–2".** That service menu has never existed; there is one rate
  and nothing to choose. The code stopped saying it when `/shipping` and
  `cities.ts` were corrected, and these two rows went on offering the choice
  because **no code search reaches the database**. That is the SECOND time these
  exact two rows have been the last place a retired claim survives — the first
  was free shipping over $300. Fixed by
  **`2026_09_chat_shipping_copy.sql`**, whose values are generated from
  `chatDefaults.ts` so the stored copy and the code fallback are the same text,
  and which refuses to commit unless both rows still parse as arrays of the
  right length (a malformed value there does not look broken — it silently
  empties the widget).
  🔑 **The standing lesson: `site_content` is part of the search.** When any
  claim is retired from the site, read `chat_faqs` and `chat_canned` in the same
  pass. Two for two so far.

## Page ↔ audience doubt mapping
Every public page should resolve one of six doubts drawn from the five personas
(chronic pain, daily users, harm reduction, enthusiasts, first-timers). Owner
pages: **1 label accuracy** → `/shop` + `/product`; **2 safety / overdoing it** →
`/learn`; **3 where to start** → `/learn` + blog; **4 legality** → `/legality`;
**5 delivery & discretion** → `/shipping`, `/contact`, checkout; **6 can I rely on
this supply** → `/about`.
- `/legality` exists purely to own doubt 4 — it was previously answered only
  inside a city-page FAQ and shop body copy. **Every legal statement on it is
  wording reused from elsewhere on the site.** Don't add new legal claims there,
  and don't restore "fully compliant with Canadian laws" to `/shop` — that was
  removed as a firmer assurance than the site can give.
- `/learn` §03 Tolerance covers the daily/chronic-pain doubt that the six
  responsible-use principles never touch. Deliberately written as mechanism and
  what's reported, **not as a dosing protocol** — the page is framed for
  laboratory use, and the blog is where frank consumption guidance lives.
- ⚠ **`/about` is the one unowned doubt (6) and is deliberately still thin.**
  Writing it needs facts nobody has confirmed: how long 7OHYEA has operated, who
  is behind it, what the BC facility actually is, and where the material is
  sourced. The owner is verifying these with the client. **Do not invent them** —
  a supply-reliability page built on guesses is the worst possible place to be
  caught out.

## Adding subscribers in bulk (`/admin` → Subscribers → **+ Add subscribers**)
Jasmin, 2026-09-13: *"can you make a way on the 7ohyea admin panel so that we can
add subscribers in manually? we have a word doc from kyle for the 2000 extra
subscribers but i couldnt seem to find a way to add those"*. Until this, the only
writer to `subscribers` was the public signup form — the table could be read,
exported and deleted from, and not added to.
- 🔴 **`PUT /api/admin/subscribers`, not POST.** POST on that route already emails
  the team the digest CSV. One verb serving both, distinguished by a field in the
  body, is how a mis-shaped request becomes the wrong operation.
- 🔴 **It inserts with `ignoreDuplicates`, and that is the whole reason it cannot
  reuse the signup route's code.** `/api/subscribe` upserts
  `{ email, subscribed_at: now }`, which *refreshes* the date — correct there,
  since a re-subscribe is a fresh act of consent. Here it would rewrite the
  signup date of every address already on the list to today, silently, for every
  row the pasted document happens to overlap, and the originals would be gone.
  `ON CONFLICT DO NOTHING` also makes the response honest: `.select()` then
  returns only the rows really inserted, so **"added 812, already on the list
  381" is read back from the database** rather than assumed from the size of the
  paste. Verified by replaying against a scratch Postgres — an existing row kept
  its 2024 date while the new one landed.
- 🔴 **An imported address is NOT a new signup**, so `products.featured`-style
  provenance matters here: `2026_09_subscriber_source.sql` adds
  `subscribers.source` (`signup` | `import`), and the **New this week / New this
  month** counters and the **weekly digest** both exclude imports. Without it a
  1,193-address paste reads as "1,193 new this week" on the dashboard and arrives
  as a digest email with that subject and a 1,193-row CSV, describing an event
  that never happened.
  ⚠️ **`!== 'import'`, never `=== 'signup'`.** Before the migration no row carries
  a source at all, and treating those as imports empties both counters and the
  digest of the real signups the list already has.
  🔴 **The column is OPTIONAL and the feature works without it.** Every migration
  here is applied by hand, and a feature that is broken until somebody remembers
  to run SQL gets reported as broken. The write retries without `source` on a
  PostgREST 42703 and the screen says the migration is pending (the loyalty
  manual-adjustments shape); the **read** paths use `select('*')`, so naming a
  column that does not exist yet cannot 400 the Subscribers tab or silently stop
  the digest.
- 🔴 **Parsing is pure, in `src/lib/subscriberImport.ts`, and import-free** —
  `/admin` is a client component and renders the preview from it. Same rule as
  `upload.ts` / `loyaltyAdmin.ts` / `shippingRates.ts`.
  🔴 **A SPACE IS NOT A TOP-LEVEL SEPARATOR**, and the first version got this
  wrong. Splitting on `[\s,;]+` in one pass turns `Person 672 <p672@…>` into
  three candidates, so **every display name in a contacts export is reported as a
  rejected address** — hundreds of them beside a perfectly good import, which
  reads as the feature being broken and makes the preview worth ignoring. Found
  by testing against the real 1,193-row shape, not by reading it. The rule now:
  split on line breaks / commas / semicolons / tabs, then within a chunk the
  tokens containing `@` are the candidates and everything else is a **label**
  dropped silently; a chunk with no `@` at all is reported **once, verbatim**, so
  a stray sentence is one findable entry rather than one per word.
  🔴 **Lowercased, matching the subscribe schema exactly.** `subscribers.email`
  is `unique` and compared case-sensitively, so `BOB@example.com` beside an
  existing `bob@example.com` is a SECOND row for one person: every campaign
  twice, and unsubscribing removes only the copy they clicked. The DELETE route
  already carries a note about legacy rows stored as typed — nothing new should
  be adding to them.
  ⚠️ **Rejects are reported, never dropped.** A swallowed line is a customer who
  quietly never hears from the store again and nobody would know to look.
- **Re-validated and re-normalised SERVER-SIDE.** The panel's preview is a
  courtesy; the route is what writes to a list the store sends mail to, and it is
  reachable with any body.
- **Sent in chunks of `IMPORT_CHUNK` (500), sequentially**, checking `res.ok` on
  each — `aFetch` does not throw on a 4xx, the campaign-sender rule. A failure
  stops and reports **how far it got**, and re-running is safe by construction
  because of `ignoreDuplicates`. 500 matches the DELETE cap: one number for how
  many subscriber rows a request may touch, in either direction.
- ⚠️ **Consent is the importer's claim and the screen says so**, in one amber
  line above the box, because that is the only moment it can be read at the right
  time. Nothing in software can check it.
- Pinned by `src/lib/subscriberImport.test.ts` (28 tests, **fourteen mutations
  verified**, one of them the existing `inquiries.test.ts` sweep catching an
  unguarded route). Browser check: **`scratchpad/verify-subscriber-import.js`**
  — panel, live preview, and the request bodies that actually leave the browser.
  ⚠️ **It STUBS the write, and has to.** There is no Supabase in the sandbox, so
  the first chunk genuinely fails — which is the route and the panel both
  behaving correctly, and means the chunk loop never runs past request one. With
  the stub: 3 requests, 500/500/193, 1,193 addresses, all lowercase and unique.
  ⚠️ Doc-comment examples must use `@example.com` — `contactEmail.test.ts` sweeps
  every `.ts` for address literals and does **not** strip comments.
- ✅ **The 1,193 addresses are IN — imported 2026-10-02** (Kristine, recorded on
  her word; the sandbox cannot read this database). Jasmin's
  `unique_emails.docx` held **1,193 unique addresses, not the ~2,000 she
  mentioned** — worth knowing before anyone reconciles a count. They are Kyle's
  existing customers.
  ✅ **`subscribers.source` landed on them — checked 2026-10-11** (owner's
  word). So `2026_09_subscriber_source.sql` is applied and the 1,193 are marked
  `import`: they are correctly excluded from **New this week / New this month**
  and from the weekly digest. The hazard that was being checked for, kept
  because it is silent and the next bulk import can recreate it: an unapplied
  migration makes the write retry **without** the column, those rows carry no
  source, and the counters read `!== 'import'` — so the digest announces ~1,193
  new subscribers with a CSV of Kyle's existing customers. The rows themselves
  are correct either way, which is why nothing would look broken.

## Campaign sending (resumable — read this before touching it)
**This is the newsletter feature: `/admin` → Marketing → Campaigns.** Subject,
HTML body, an optional discount code, and it goes to every row in `subscribers`
with an unsubscribe link appended. It was already built when it was asked for
again on 2026-09-10; what that round added was the test send and the readiness
banner below.

A campaign is sent in **slices**, not in one request, and every recipient is a
row. `/api/admin/campaigns` POST sends what fits in `CAMPAIGN_BUDGET_MS` (45s of
the route's `maxDuration = 60`), then returns `{campaignId, sent, failed,
remaining, done}`; the admin panel calls again with `campaignId` until `done`.

### Send test to myself (`{ test: true }` on the same POST)
One copy of the email as written, so the owner can read it before an
irreversible send to the whole list. It creates **no campaign row and no
recipient rows**, so it never appears in the history as mail that reached
customers and can never be resumed.
- 🔴 **The destination is resolved SERVER-SIDE and never comes from the request
  body** (`testRecipient()` in `campaign.ts`). This is the security property of
  the whole feature: a campaign body is arbitrary HTML sent from the store's own
  DKIM-signed domain, so a body-supplied recipient would turn the `campaigns`
  permission into a spam relay — and the reputational cost lands on the sending
  domain every other customer email depends on. Pinned by a test that the branch
  calls `testRecipient(getSession(...))` and that the body destructure names no
  `to` / `email` / `recipient`; mutation-checked against a `bodyTo ||` fallback.
- ⚠️ **The owner and developer sessions carry `'owner'` / `'developer'` as their
  email**, not an address — there is no `admin_users` row behind either — so
  those fall through to `ADMIN_EMAIL`. The owner is the main user of this
  button, so treating the session email as usable makes the feature broken for
  exactly the person it is for, while looking implemented.
- 🔴 **It runs BEFORE every gate a real campaign has to pass** — the
  `BUSINESS_ADDRESS` refusal, the in-flight 409, the campaign insert. That
  ordering is the point: a test is how the owner *discovers* that the mailing
  address is unset, the recipient migration was never applied, or that email is
  not sending at all. Behind those gates it could report none of them.
- **A refused test is reported as a failure, not as sent.** `sendEmail` returns
  `false`, it does not throw — and here the consequence is worse than in the
  send loop: told the test worked, the owner would conclude sending works and
  blast the real list into the same void.
- The subject is prefixed **`[TEST]`** so a test sitting in the inbox cannot be
  mistaken for the campaign having already gone out, which is the one way a
  preview feature could cause the mistake it exists to prevent.
- ⚠️ **`creates the campaign row before sending` had to be re-anchored.** That
  test used the FIRST `sendEmail(` in the route, which is now the test send, so
  it failed — correctly noticing that mail leaves before the insert, and wrongly
  calling it a defect. It anchors on `sendEmail(row.email` now: narrowed to the
  customer path it is about, **not relaxed**, so a real send moving above the
  insert still fails the build.

### Readiness is stated before the form, not at Send
GET returns `emailConfigured`, `hasBusinessAddress` and `testTo`, and the tab
shows a warning for the first two. Each of them refuses or swallows a campaign,
and each used to announce itself only *after* the email was written and the
button pressed — on the one action in the panel that cannot be taken back.
⚠️ The client defaults each field to its **optimistic** value (`!== false`), so
an older deployment whose response lacks them shows no banner: a warning caused
by a missing key in the payload rather than a missing variable in the
environment is a false alarm nobody can act on.
- **One request can never finish a real list**, which is what the original code
  assumed. It looped over the whole list sequentially and inserted the history
  row *after* the loop, so the platform's 10s default killed it after a few dozen
  emails and left **no record at all** — making a retry unsafe at exactly the
  moment one was needed, since the only way to reach the missed customers was to
  re-send to everyone.
- **`sendEmail` returns `false` on failure, it does not throw.** The old route
  did `try { await sendEmail(...); sent++ } catch {}`, so the catch never fired
  and the counter incremented on rejected addresses. A campaign the provider
  refused outright was recorded as fully delivered. Never wrap it in try/catch
  and infer success.
- Counts are **re-read from `campaign_recipients`** (`count: 'exact'`) rather than
  tallied in the loop, so a killed request can't leave the summary disagreeing
  with the rows.
- A recipient stays `pending` until `CAMPAIGN_MAX_ATTEMPTS` (3), because the usual
  failure is the provider's rate limit and its response is indistinguishable from
  a bad address. Giving up on the first refusal would silently drop a real
  customer — on the password-reset announcement, someone who never gets into
  their account.
- Sends are **sequential with a `CAMPAIGN_SEND_GAP_MS` (550ms) gap**, not
  parallel: Resend's default is 2 req/s and exceeding it makes `failed` rows lie.
- Starting a campaign while another is `sending` returns **409**. Otherwise an
  impatient second click queues the whole list again.
- Unique index on `(campaign_id, lower(email))` so even a buggy resume can't
  create a second send for one address.
- ✅ Migration `2026_08_campaign_recipients.sql` — **applied, verified against
  the live database 2026-09-12** (`to_regclass('public.campaign_recipients')` is
  not null). This note said "not yet applied" for weeks after it had been; the
  owner ran it at some point and nothing here recorded it. Campaigns send.
- `campaign.test.ts` (20 tests, all five key assertions mutation-verified) pins
  the ordering (insert before send), the `pending` filter, the 409, the
  no-try/catch rule, and the migration's idempotency.

## Dec 2026 SEO audit pass (2026-12-21)
Seven audit items, all closed. What changed and what not to undo:
- **Structured data**: `breadcrumbSchema()` on product, article and city pages;
  `merchantReturnPolicy()` on every product offer (30 days, buyer pays return
  shipping, from /shipping's own wording; `RETURN_DAYS` and that page move
  together or `breadcrumbSchema.test.ts` fails); BlogPosting `author` is the
  Organization by `@id`. Still no `datePublished`.

### 🔴 `returnFees` named a fee the store does not charge (2026-12-22)
Search Console, on `7ohyea.ca`: *"Missing field `returnShippingFeesAmount` (in
`offers.hasMerchantReturnPolicy`)"* — one non-critical Merchant listings issue,
confirmed live on the deployed JSON-LD rather than inferred.
🔑 **The reported field was not the defect — the enum beside it was.**
`ReturnShippingFees` is the value for a fee **THE MERCHANT levies** to take the
item back, which is exactly why Google then requires the amount. This store
levies no such fee: the customer mails it back with their own carrier, and what
that costs is decided by their address and their choice of service.
`ReturnFeesCustomerResponsibility` is the value that means *"the buyer handles
and pays for return shipping"*, and it takes no amount. **So Google was
correctly asking the price of a fee we do not charge**, and the fix is the
honest enum, not a number.
- 🔴 **NEVER silence that warning by inventing an amount.** It is a shipping
  price, which `shippingCopy.test.ts` forbids any surface from naming — *"no
  page can know whether a live rate or the fallback will apply, so any figure
  is a coin flip"* — and here it would be a machine-readable claim about the
  customer's money that Google shows in shopping results. Structured data
  disagreeing with the page is how a Merchant listing gets suspended, which is
  the warning this function's own comment already carried.
- ⚠️ **`returnFees` is OPTIONAL**, so deleting it also clears the warning. It is
  kept because the customer bearing the return postage is true and worth
  stating; the test pins the value so a later "cleanup" cannot quietly drop it.
- ⚠️ **The guard is the invariant, not the string.** `breadcrumbSchema.test.ts`
  fails on **both** ways back: a `ReturnShippingFees` with no amount, and a
  `returnShippingFeesAmount` at all. **Six mutations verified**, including the
  original value pasted back, an invented `$12.00` under either enum, a `0`
  value (which reads as free return shipping), `FreeReturn`, and `returnFees`
  deleted outright.
- ⚠️ **One existing assertion was rewritten in the same change that made it
  false**, per the standing rule: it pinned `ReturnShippingFees`, i.e. **the
  test encoded the bug** — the `okService()` failure again. The property it
  existed for (the schema says what /shipping says) is unchanged and still
  checked.
- 🔑 **developers.google.com, schema.org and every SEO-doc host are blocked by
  this sandbox's egress policy** — all four fetches died on `ENOTFOUND`.
  `WebSearch` goes out by a different route and is the only way to read a spec
  from here. Worth knowing before spending a round on fetches that cannot work.
- ⏭️ **Not done, and it is a content question:** /shipping says only *"returned
  within 30 days, less shipping"*, which is about the refund excluding the
  original postage and says nothing about who pays to send it back. The schema
  now states the customer does. That is how the store actually operates (no
  return label is issued), but the page does not say it in so many words, and
  one sentence there would make the two agree outright.
- **og:url**: /about, /legality, /reviews and /privacy set a canonical but
  inherited the root `og:url`. Each now has its own `openGraph` with
  `images: [OG_IMAGE]`.
- **Thin pages**: /7oh-tablets and /sr-17018 have six FAQs and longer intros;
  the 13 template cities in `cities.ts` were rewritten (Toronto and Vancouver
  untouched). Cutoffs are stated in local time *derived from* 2 PM Pacific, e.g.
  "5 PM Eastern (2 PM Pacific)", never a bare Eastern time as the dispatch rule.
- 🔴 **`--ink-4` is `#707078`, not `#9a9aa2`.** The old value was 2.68:1 on
  `--paper`, the "2.7:1 small print" the audit flagged. Do not lighten it back.
- 🔴 **Tap targets are 44px boxes around unchanged discs.** `.site-notice-x` is
  44px with 5px padding and `background-clip: content-box` (the painted disc is
  still 34px) and margins `-11px -11px -11px -5px`, which keep the bar's height
  and text width identical; measured side by side against the old rule at eight
  widths. `.fav-btn-card` is a transparent 44px button with the 36px disc on its
  `::before`. Footer links are 44px rows below 768px, footer small print went
  from 42% to 58% white, and FAQ answers (`.faq-a`) are 16px on a phone.

### CTR sprint, 2026-12-21
- 🔴 **The "14% to 9%" CTR drop is a mix change, not lost clicks.** Branded
  queries (`7ohyea`, `7oh yeah`) still click at about 83%. Impressions grew
  from about 200 a day to about 1,300, mostly non-branded: `7oh` (7,590
  impressions, 2% CTR, pos 8.9), the MGM-15 vs 7OH comparison (about 3%) and
  /shop. Judge titles by CTR at a given position, not the sitewide figure.
- **"Lab-Tested" is gone from the home title and four tablet titles** (only the
  powders are tested). Home is now `Buy 7OH Canada | 7-OH & MGM-15 Tablets,
  7OHYEA`; the old sprint-brief exemption was removed from `testingCopy.test.ts`.
- Anchor text to the hub is now "MGM-15 Canada" (was bare "MGM-15").

## Open items / notes
- **⏭️ AFTER LAUNCH — a rich text editor for the blog body.** Agreed 2026-09-01,
  deliberately deferred out of launch week. Today `/admin` → Blog → the body is
  a bare textarea labelled "use `<p>`, `<h2>`, `<ul>`, `<blockquote>` tags",
  i.e. the owner hand-writes HTML.
  **The constraint that decides the library:** `.article-body` in `globals.css`
  styles a precise tag set — `p h2 h3 ul ol li strong a blockquote img hr`,
  `table/th/td` inside `.table-scroll`, and the `.callout` class. A generic
  WYSIWYG emits `<span style>`, `<div>` and `<font>`, none of which that CSS
  matches, so articles would come out unstyled. **Use TipTap**: the allowed
  nodes and marks are declared, so the permitted output *is* that tag list and
  the constraint is structural rather than a filter bolted on. Quill and CKEditor
  both emit their own class-based markup and would fight the hand-written CSS.
  Three things to build with it: a **Source tab** (39 imported articles carry
  hand-tuned markup and will need direct fixing), **server-side sanitising on
  save** — `body` renders through `dangerouslySetInnerHTML`, and a rich editor
  invites pasting from the web — and the `.callout` box as a custom block.
- **⏭️ NEXT SESSION — live chat, unfinished.** Reported 2026-08-23 as "messages
  from customers don't reach Admin". Diagnosed to the read side; the fix is
  deployed but **unverified**, and there is **an unanswered customer conversation
  from 2026-08-19** waiting in it.
  - **The write side works.** Live DB has 1 conversation / 4 messages, latest
    `2026-08-19 17:34`. Nothing was lost.
  - **The schema is complete** — `chat_conversations`, `chat_messages` and all
    four of `topic`/`page`/`context`/`assigned_to` exist. The
    missing-migration theory was WRONG; **do not re-run the chat migrations** as
    a fix, and don't re-file it.
  - Two silent-failure paths found and fixed: the widget had no error state at
    all (`if (d.conversationId)` with no else — a 500 left the visitor looking at
    their own message as if delivered), and the admin's `loadList` did the same,
    rendering a failed request as **"No messages yet."** Commits `17e51c4`,
    `ee3accb`.
  - **What's left to do, in order:** reload `/admin` → Messages and read the new
    banner. Most likely it says the account lacks the `messages` permission →
    grant it in Users (or `update admin_users set perms = perms ||
    '["messages"]'::jsonb where email = '…'`), then **sign out and back in** —
    perms are baked into the session token at login. Also worth ruling out
    first: the admin token has a **7-day TTL**, so a stale session 401s
    everything, and before `ee3accb` most tabs showed empty rather than saying
    so. Then answer the 19 Aug conversation.
  - Not yet checked: whether the same `if (Array.isArray(...))`-with-no-else
    pattern hides failures in the OTHER admin sections. Messages is fixed; the
    rest were not audited.
  - 🔴 **A third failure, found live on 2026-09-01 and fixed: a stale
    `conversationId` wedged the widget PERMANENTLY.** The widget keeps the id in
    `localStorage` and the route answered `404 Not found` for a row it could not
    match, so once the conversation was gone — deleted, or belonging to another
    environment's database — *every* subsequent message failed with "Not found.
    Your message is back in the box", forever. The only remedy was clearing site
    data, which no customer will do, and to the store it looks like a visitor
    who simply stopped writing.
    The 404 now carries `reset: true`; the widget discards the stored
    conversation and re-sends the same text once as a new one, clearing
    `seenIds`/`lastTs` with it (they belong to the dead thread and would filter
    the new conversation's own messages out as already seen) while keeping the
    pending bubble so the message doesn't vanish off screen on success.
    ⚠️ **The retry is gated on `reset`, not on the status alone.** The lookup
    now uses `.maybeSingle()` and reports a real lookup failure as
    `chat.lookup` + a 500, because `single()` cannot tell "no rows" from "the
    database is unreachable" — and answering 404 on a blip would throw away a
    live conversation and split the thread in the admin's inbox. Same rule as
    `/api/blog/[slug]`; see "Empty vs broken".

### ⏸ Was deferred to the Kyle account migration — the migration is now DONE
Both were held back because they configure Supabase/Vercel settings that a move
would have made you redo. **That move happened on 2026-08-14** (both projects
transferred in place into Kyle's org/team — see `HANDOFF.md` §4a and the banner
at the top of `MIGRATE.md`), so **the ownership reason for deferring is gone**.
Neither is a code task even now, and both are still gated on something else:
- (1) needs the Resend domain, which needs DNS off Wix (`MIGRATE.md` step 0).
- (2) needs email to work at all, so it queues behind (1).

Don't re-diagnose these from scratch. The settings are now entered in **Kyle's**
Supabase project settings, not the owner's.

1. **Password reset email is a different pipeline from Resend, and nobody had
   noticed.** `account/forgot-password` calls
   `supabase.auth.resetPasswordForEmail`, so that mail is sent by **Supabase**,
   not by our code. So verifying the Resend domain fixes order confirmations
   and leaves password reset just as broken. Supabase's built-in email is
   development-only and rate-limited to a handful per hour on the free tier.
   Needs custom SMTP in Supabase → Authentication → SMTP Settings pointed at
   Resend, **plus** the redirect allowlist under URL Configuration or the link
   in the mail lands nowhere. Steps are in `MIGRATE.md` step 8.
   ⚠️ **This never reaches `error_log`** — Supabase sends the mail, so our
   fail-open reporting never sees it. The only symptom is a customer locked out.
   Three reset flows, worth keeping straight: customer reset → Supabase Auth;
   admin reset (`api/admin/forgot-password`) → Resend directly; everything else
   → Resend via `sendEmail`.

2. ✅ **DONE 2026-09-12 — newsletter subscribe now sends a confirmation.**
   `api/subscribe` used to validate, rate-limit, upsert and return `{ok:true}`
   with nothing reaching the subscriber. Reported as "subscribe email not
   working" 2026-08-12; it had never been built, and it needed working email
   first, which the cutover provided. See "Newsletter confirmation email" below.
   Both halves are fixed: the missing email, and the `catch {}` that let a
   failed insert show the visitor a tick with no row and no trace.

- 🔴 **EMAIL IS DOWN AGAIN AS OF 2026-09-02, and it is the launch blocker.**
  The owner removed `emberpeaks.ca` from Resend while attempting the Supabase
  SMTP setup, so there is **no verified sending domain**. `error_log` shows
  `email.rejected` **403 "The emberpeaks.ca domain is not verified"**, 14
  occurrences, including a payment-received notice for a real order
  (`ORD-MTK7KTKJ`) that the customer never got. It fails silently by design —
  `sendEmail` returns `false` rather than throwing, so a Resend outage cannot
  500 a checkout — which is exactly why nobody notices.
  **The fix is `7ohyea.com`** (owner's decision 2026-09-03; see the sending-domain
  section near the top of this file for why `.com` and not `.ca` or
  `emberpeaks.ca`). Until that domain verifies, every customer-facing email is
  dead: order confirmations, payment-received notices, shipped mail with
  tracking, form alerts, the subscriber digest and admin campaigns.
  ⚠️ **Do not read the 2026-08-31 proof below as current state.** It was true
  when written and the whole chain — API key, From line, `ADMIN_EMAIL`, DKIM,
  SPF — was exercised by a real contact-form submission landing in the inbox,
  not in spam. What broke is only the domain verification, so once `.com`
  verifies the rest of the chain is known-good rather than untested.
  🔴 **Customer password reset is a different pipeline and is ALSO broken**:
  Supabase sends it, not us, so verifying a Resend domain does not fix it.
  Custom SMTP in Supabase → Authentication → SMTP Settings (host
  `smtp.resend.com`, port 465, username the literal word `resend`, password a
  Resend API key, sender `orders@7ohyea.com` once verified) plus the
  redirect allowlist under URL Configuration, or the link in the mail lands
  nowhere. Attempted 2026-08-31 and blocked on Supabase's own dashboard refusing
  to save.
  ⚠️ **What actually went wrong on the first attempt is worth knowing**: the SMTP
  password field was pasted with a Resend key AND a Shippo key in one string
  (`re_… shippo: shippo_live_…`). SMTP auth fails on that with no useful message,
  and both keys had to be treated as exposed. The password takes the
  Resend key alone — no label, no second value.
  ✅ **Both keys were rotated 2026-09-02** (owner confirmed). If either the
  Resend or the Shippo key is ever pasted into a chat, a screenshot or a
  dashboard field again, rotating is not optional and not a formality — a live
  Shippo key buys postage on the account's own money.
  **The history below is kept because the DNS reasoning still applies to
  `7ohyea.ca`, which has not moved.**
- ~~**Email does not send at all yet.**~~ No
  verified sending domain, so `RESEND_FROM_EMAIL` has nowhere valid to point.
  A customer can complete an order and never receive a confirmation. It fails
  *silently* by design (`sendEmail` logs and returns false when
  `RESEND_API_KEY` is missing) so a Resend outage can't 500 a checkout — which
  also means nobody notices.
  ⛔ **Blocked on a DNS move, not on writing code.** `7ohyea.ca` serves Kyle's
  old **Wix** site and its nameservers point at Wix. Resend refuses to verify:
  Wix cannot create `MX` records on a subdomain, and Resend needs one at
  `send.7ohyea.ca`. Nameservers must move to Namesilo (or anywhere that isn't
  Wix) before any of this can proceed — records added at a registrar that isn't
  the DNS host do nothing at all. Don't spend time debugging Resend or the
  Namesilo panel; this is the whole problem.
  ✅ **RESOLVED 2026-08-31, from CIRA's own WHOIS.** Hard facts for `7ohyea.ca`:
  - **Registrar of record: `Tucows.com Co.`** (registrar URL `help.opensrs.com`).
    Wix does not register domains itself — it **resells OpenSRS/Tucows**. So the
    management panel is Wix, the auth code for a transfer comes from Wix, but
    the *losing registrar* on any transfer is Tucows. Both "it's at Wix" and
    "it's at Tucows" are true statements about different layers.
  - **Nameservers: `ns12.wixdns.net` / `ns13.wixdns.net`** — Wix is serving DNS,
    which is why Resend cannot be verified: Wix will not create an MX on a
    subdomain.
  - **Created 2025-09-30. Expires 2026-09-30.** Updated 2025-11-29.
  - `7ohyea.com` is registered at **Namecheap** and is the owner's.
  Three answers had been recorded here before this, each believed at the time
  (Namesilo, Wix, Namecheap) — the confusion was that two were partly true, of
  different domains and different layers.
  ✅ **CLEARED 2026-09-02 — the domain renewal is independent of the Wix plan**
  (owner checked and confirmed). So cancelling Premium on 18 September does not
  put the domain at risk on the 30th. The reasoning below is kept because it is
  the right check to run against *any* domain bundled with a hosting plan, and
  because getting it wrong is unrecoverable.
  🔴 **THE DATES ARE TWELVE DAYS APART AND THAT WAS THE REAL RISK.** The Wix
  Premium plan expires **18 September**; the domain expires **30 September**. If
  the domain's renewal is billed through the Wix plan — which is exactly how a
  domain bundled with Premium behaves — cancelling the plan on the 18th can mean
  the domain simply does not renew on the 30th. That does not degrade the site,
  it **deletes the whole business**: storefront, email, and every ranking the
  redirect map exists to protect. **Do not cancel the Wix plan until the domain
  renewal is confirmed paid independently, or the domain has been transferred
  out.** Confirm in Wix → Domains whether renewal is a separate charge.
  Consequences for the launch path:
  - the `.ca` nameserver change happens **in Wix**, and on a Wix-served domain
    that change IS the cutover — Wix stops answering the moment it propagates;
  - the `.com` at Namecheap gives **full DNS control today**, which matters far
    more than it looks (see the Resend note below).
  **The test, one login, minutes:** Namecheap → Domain List. If `7ohyea.ca` is
  there with an expiry date and a Manage button, Namecheap is the registrar and
  the Wix entry is a *connected* domain. If it is absent, it is not at Namecheap.
  What points at Wix: the Wix Domains screen showed `7ohyea.ca` with its own
  expiry (2026-10-01) and an auto-renew toggle the owner used to extend it.
  Registrars show expiry and renewal; a domain merely connected to Wix shows as
  *"managed by third party, connected by DNS"*, which is exactly how `7ohyea.com`
  appeared on that same screen. So the `.ca` entry did not look connect-only.
  What would make both true: bought at Namecheap and later transferred to Wix,
  or Wix reselling the registration.
  **If it turns out to be Namecheap, that is materially better** and several
  worries below dissolve: full DNS control means the `send.7ohyea.ca` MX Resend
  needs becomes possible, cancelling the Wix Premium plan cannot take the domain
  with it, and the "does the domain renew with the plan?" question is moot. Also
  worth checking what the Wix "Extend" actually charged for in that case.
  Two ways out **if Wix is in fact the registrar**, and both are Kyle's account:
  - **External nameservers in Wix** (Domains → the domain → Advanced →
    nameservers). Fast, no transfer, gives full DNS control including the `send`
    MX Resend needs. But Wix stops serving the site the moment it propagates
    unless the records are recreated wherever the nameservers now point — so on
    a Wix-registered domain this is effectively the launch.
  - **Transfer the domain out.** Needs unlock + auth code, and `.ca` transfers
    go through CIRA with registrant approval — days, not minutes. Cleaner
    long-term. Start it early if it's the choice.
  ⚠️ **Open question with real stakes, only if Wix holds it: does the domain
  renew independently of the Wix plan that expires 18 September?** A domain
  bundled free with a Wix Premium plan can lapse with it. Confirm before the
  plan does.
  ✅ **`7ohyea.com` IS the owner's, at Namecheap** (confirmed 2026-08-31 against
  the account). A note here previously said a third party held it, inferred from
  Wix showing it as *"managed by third party, connected by DNS"* and from its
  absence in Namesilo. Both observations were correct and the conclusion was
  wrong: Wix says that about any domain it doesn't register, and the account it
  is in is **Namecheap**, which nobody had looked in.
  🔑 **This unblocks email without waiting for the `.ca` DNS move.** Namecheap
  holds the REGISTRATION but **Wix serves the zone** (`ns12/ns13.wixdns.net`,
  confirmed 2026-08-31 — an earlier note here assumed Namecheap's DNS because
  Wix labelled it "connected by DNS"; that label means only that Wix did not
  register it). The nameservers can be switched to Namecheap BasicDNS **from
  the Namecheap panel, unilaterally**, and then the `send.` subdomain MX + DKIM
  Resend needs can be created — the thing Wix cannot do and the
  sole reason `RESEND_FROM_EMAIL` has nowhere to point. `RESEND_FROM_EMAIL` is a
  standalone env var, not tied to `NEXT_PUBLIC_SITE_URL`, so sending from
  `@7ohyea.com` while the storefront is `.ca` is purely a configuration choice.
  It is the same brand, so a customer recognises it; `emberpeaks.ca` (Namesilo)
  is the other credible candidate and matches the card statement.
  **What the owner actually holds at Namesilo** (all on `dnsowl.com`, i.e. real
  DNS control, expiring 2027-07-18): **`7ohyeah.ca`** and **`7ohyeah.com`** —
  note the trailing **h**, which makes them lookalikes of the brand rather than
  the brand. Plus `emberpeaks.ca` (expiring 2027-06-23), currently pointed at
  Wix's nameservers.
  ⚠️ **Do not send transactional mail from a `7ohyeah.*` domain.** One letter
  off the real domain is what a phishing attempt looks like, to recipients and to
  spam filters. They are worth keeping as typo defence and redirects, nothing
  more.
  `RESEND_FROM_EMAIL` is still a standalone env var and NOT tied to the site
  domain, so a different sending domain remains possible — but it has to be one
  a customer would recognise. `emberpeaks.ca` is the only credible candidate the
  owner controls, and it already matches what card statements read
  ("Ember Peaks Inc."); using it means moving its nameservers off Wix to
  Namesilo first.
  Full step-by-step, including the Namesilo hostname trap that silently breaks
  verification, is **SETUP.md → Step 2c** — accurate for whichever domain ends
  up hosting the DNS at Namesilo.
  ⚠️ Confirm the domain before doing anything: the code hardcodes `7ohyea.ca`
  in `robots.ts`, `cities/[city]/page.tsx` and `blog/[slug]/layout.tsx`, and
  uses it as the `NEXT_PUBLIC_SITE_URL` fallback. If the registered domain
  differs, those change in the same pass or the sitemap and canonicals point at
  a domain nobody owns.
- ~~Free shipping is NOT implemented~~ — **superseded 2026-08-26. Free shipping
  over $300 IS implemented** and advertised. It lives in `priceOrder` via
  `qualifiesForFreeShipping` (`src/lib/shippingRates.ts`), measured on the
  pre-discount subtotal, and is standing copy rather than the switchable
  announcement-banner promo this note originally proposed — the owner's call.
  See "Shipping copy vs. shipping code".
  History: the claim was once made in 16 places in the code, all removed, plus
  two `site_content` rows (`chat_faqs` "Shipping cost?" and a `chat_canned`
  button literally labelled "Free shipping") that survived the code sweep and
  were only found later. Those were fixed 2026-08-08 and verified live.
  🔑 **The reusable lesson: when retiring a claim from the site, grep the
  `site_content` values too, not just `src`.** Page copy, chat FAQs and canned
  replies all live in the database where no code search will ever see them.
  Editing them is also the one case where writing `site_content` by SQL beats a
  `replace()`: the values are JSON, and the fix here included renaming a button
  label, which no find-and-replace could reach. Parse, edit by key, assert the
  entry count and shape are unchanged, and confirm it still parses before
  writing — a malformed value breaks the chat widget rather than just looking
  stale.
- ✅ **`2026_09_order_staff_notes.sql` applied 2026-09-28** (owner ran it and
  reported done; recorded on her word — the sandbox cannot read this database).
  Private staff notes on an order now save.
  🔑 **The proof that matters arrives on its own and needs no database access:**
  the note box in `/admin` → Orders → expand saves and the text is still there
  after a reload. If it instead says *"Notes are not stored yet — run
  2026_09_order_staff_notes.sql"*, the script did not take.
  ⚠️ **If Supabase's advisor later flags `order_notes` under `rls_enabled_no_policy`,
  that is the DESIRED state**, like the other thirteen server-only tables. Adding
  a policy is the one edit that would hand these notes to the customer they are
  about.
- ✅ **Four migrations applied 2026-09-17** (owner ran them; recorded on her
  word — the sandbox cannot read this database):
  `2026_09_discount_product_scope.sql` (`discount_codes.product_ids`),
  `2026_09_discount_cap_and_sale.sql` (`max_discount`, `exclude_sale`),
  `2026_09_shipped_email_template_reset.sql` and
  `2026_09_chat_autoreply_address.sql`.
  🔴 **The email-template reset is the one whose absence was invisible.**
  `renderEmail()` reads `email_templates` first, so a template ever opened and
  saved in /admin keeps sending the saved copy for ever — a code change deploys
  and does nothing, with nothing anywhere saying why. If the shipped email still
  reads "has shipped", that row came back.
- 🔴 **The chat auto-reply address lived in `site_content`, not in code.** Kyle
  reported the widget naming an old `marketing…` address while every file in
  `src/` already used `SITE.contactEmail`. **That is the THIRD time a retired
  value has outlived the code in these same rows**, after "free shipping over
  $300" and the Standard/Express service menu. The standing lesson —
  *`site_content` is part of the search* — keeps being learned after the fact,
  so it now sits on `DEFAULT_AUTOREPLY` itself rather than only here.
  ⚠️ That constant was also written out in **two** files and had drifted: the
  admin editor previewed "as soon as possible — usually" while the route sent
  "as soon as possible, usually". The owner was proof-reading text no customer
  received. One export now, in `chatDefaults.ts`.
- 🔴 **A PASSING carrier check was painted in the brand red.** `/admin/dev` →
  Shipping drew its healthy banner with `var(--forest)`, which is this site's
  stop/danger colour everywhere else, so "Live rates are working" read as an
  error and was reported as one. The palette simply had **no success colour** —
  that is how the brand red got borrowed for one. `--ok` (`#1a7f37`, 5.12:1 on
  white) now exists: red = broken, amber = works but misconfigured, green = fine.
  ⚠️ The test asserted the old literal, so it **encoded the bug**; rewritten in
  the same change, keeping the property it existed for (three states, warning
  separate from error).
- **`2026_08_review_images.sql` is applied** — run by the owner 2026-08-15 and
  verified against `information_schema.columns`: `images | ARRAY | NO |
  '{}'::text[]`. The `review-images` storage bucket is still uncreated; the
  upload route makes it on first use.
- ✅ **`2026_08_loyalty_review_clawback.sql` is applied and the clawback is
  verified live** (2026-08-15). The owner unapproved a real review and the point
  left the account; re-approving put it back. That exercised the parts that fail
  *silently* — the check constraint accepting `reverse_review` (a rejected row
  would be swallowed by the best-effort caller), the reversal reading the amount
  from the original ledger row, and `awardReviewPoints` clearing the reversal so
  a re-approve doesn't cancel itself out to zero.
- ✅ **The first review import is done** (2026-08-15). Seven reviews transcribed
  from the old Wix product pages: 5 on `fullspectrum-mint-15` (**avg 4.60**) and
  2 on `mojito-15` (**avg 5.00**), both matching the old site's stated averages —
  which is the check that the star ratings were read off the screenshots
  correctly. Three carry owner replies, dated to when they were written rather
  than to the import.
  Consequences worth knowing: **`reviews` is no longer empty**, so those two
  products now publish a real `aggregateRating` in their JSON-LD — truthfully,
  from approved rows, which is the whole point of the rule against falling back
  to `products.rating`. The other 11 products still show "No reviews yet" because
  they genuinely have none; their review pages haven't been transcribed yet.
  Imported rows were written **already approved**, so the admin approve action —
  the only thing that awards review points — never ran for them.
- **`2026_08_loyalty_rates.sql` is applied** — run by the owner in the Supabase
  SQL editor 2026-08-14, all 12 `loyalty_*` rows verified live (earn 0.02, redeem
  0.5, review 1, signup 10, referral 20, tiers 0). Its assertions passed, so the
  1% return is real and not a partial apply.
- **`2026_08_order_label_url.sql` was applied by the owner** on 2026-08-27, by
  hand in the SQL editor — MCP approval wasn't available in that session, so this
  is recorded on the owner's word rather than read back from
  `information_schema`. The proof that matters is behavioural and arrives on its
  own: **the next label bought shows a ⬇ Label PDF link** in the order's SHIPMENT
  block. If it instead shows "no label saved", the column isn't there — check
  `error_log` for scope `shipping.label.url_unsaved`, which is where the failed
  write reports. Confirm directly when the MCP is up:
  ```sql
  select column_name from information_schema.columns
  where table_schema='public' and table_name='orders' and column_name='label_url';
  ```
- ✅ **`2026_08_discount_schedule.sql` is applied — VERIFIED 2026-09-12**
  against `information_schema` (`discount_codes.starts_at` present). It was
  recorded on the owner's word on 2026-08-26 with the MCP offline, and that has
  now been checked rather than trusted: the Promotions **Starts** field saves
  and the `min_order` check in `coupons.ts` fires, which it silently did not for
  months before the column existed.
- **`2026_08_products_drop_flavored.sql` was run by the owner on 2026-08-28**,
  together with the `loyalty_enabled = 0` upsert. Recorded on her word — the
  Supabase MCP was disconnected that session and the sandbox has no egress, so
  neither was verified against the live database. ⚠️ **Worth confirming once**,
  because the code copy and the live copy are different things here: `products.sub`
  is a column edited in `/admin`, and `src/lib/products.ts` is only the outage
  fallback. If the word is still on `/shop`, the SQL is what didn't take, not the
  deploy.
  Customer reviews were deliberately left untouched — several discuss taste in
  their own words, and rewriting a review puts words in a reviewer's mouth.
  Unpublish in `/admin` → Reviews if any have to go.
- **All other migrations are applied, including `2026_08_blog_post_image.sql`.**
  `blog_posts.img` is present live — verified 2026-08-08 by reading
  `information_schema.columns`, not inferred from the migration folder. The note
  that used to sit here said it was outstanding; it was already done by the time
  anyone looked.
- Also verified live the same day, both already clean, so **don't re-file these
  as data fixes**: no `products.name` contains an em or en dash (the hyphen
  change is fully in effect), and `site_content` has 25 rows of which 5 still
  contain an em dash. Those 5 are page copy, editable from `/admin` → Page
  content, and were **not** changed — a blanket `replace()` over prose is a
  judgment call for the owner, not a migration.
- Includes `2026_08_order_cancel.sql` and
  `2026_08_order_shipping_method.sql` (owner ran both 2026-08-05; verified live —
  `label_txn`, `label_refund` and `shipping_method` all present on `orders`).
- `2026_08_stock_reservation.sql` was applied by
  the owner and verified live: over-order rejected with nothing decremented, two
  lines of the same product aggregated (6+6 > 10 fails rather than passing as two
  legal 6s), unknown id rejected, exact-remainder allowed, release restores, and
  `stock IS NULL` products ignored rather than treated as zero.
- Error monitoring is fully live: `2026_08_error_log.sql` was applied by the owner
  in the Supabase dashboard (the MCP was down that session), so `error_log`,
  `record_error()` and `prune_error_log()` all exist. Worth an occasional
  `select * from error_log order by last_seen desc` — the fail-open paths were
  never observable before this, so anything sitting in there is a real failure
  that had been silent.
- ✅ **Leaked-password protection is ON at both layers** (owner enabled the
  Supabase setting 2026-08-15).
  Authentication → Attack Protection → "Prevent use of leaked passwords" is
  switched on, which clears the advisor WARN. If that WARN ever reappears, the
  toggle got turned off — it is no longer the permanently-unclearable one that
  older notes said to ignore (that reasoning came from the Free tier; the project
  is on **Supabase Pro**).
  **Keep our own check as well, because the two fail differently.** Supabase's
  runs at the auth boundary, so nothing can skip it by posting straight to the
  auth API and it does not depend on our page code — that is the layer that
  actually enforces. Ours runs client-side before `signUp`/`updateUser` and
  **fails open** by design, so on its own it stops nobody determined; what it adds
  is the inline warning while the customer is still typing, which the server-side
  check cannot give. Ours
  lives in `src/lib/password.ts` (HaveIBeenPwned k-anonymity range API: only the
  first 5 chars of the SHA-1 are sent) and is called from all three places a
  password is set — `account/register`, `account/reset-password`, and the
  change-password form in `account/page.tsx`. It **fails open** on timeout or
  error, deliberately: a third-party outage must not block signup. Client-side,
  matching where `signUp`/`updateUser` already run.
- Minimum password length is now consistent: all three call sites (register,
  reset-password, and the account change-password form) import `MIN_PASSWORD`
  from `src/lib/password.ts`. Change it there, not per-page.
- **`orders` is empty, and that's deliberate.** Cleared 2026-08-08 (three test
  orders the owner placed, $73.11 all marked `paid`, which would have skewed
  Reports and AOV from the first real sale). Full rows were dumped to the
  session transcript first.
  Worth copying if it's ever done again — **`coupon_redemptions` references
  orders by `order_number`, not a foreign key**, so deleting orders leaves
  orphaned redemptions that still count against per-account discount limits.
  And `increment_discount_uses` bumps `discount_codes.uses_count` at order time
  with nothing to decrement it, so the code keeps a use that has no order behind
  it. Both were cleaned up alongside; `loyalty_points` was already empty.
- **`orders` was emptied once before, deliberately.** All 8 rows were test data and were
  deleted 2026-08-04 with the owner's go-ahead. Five were `paid`, totalling
  **$192.00 of phantom revenue** that was already feeding Reports and would have
  skewed AOV from the first real sale. Safe to delete because: `loyalty_points`
  was empty (all 8 were guest checkouts, and loyalty is account-holders only), no
  `coupon_redemptions` or discount codes to unwind, and no product had `stock` set
  so no reservation was stranded. Only `loyalty_points.order_id` refs orders
  (`ON DELETE SET NULL`). The full rows were dumped to the session transcript
  before deletion. First order placed from now on is real.
- **Shippo is live and working** — verified 2026-08-05 end-to-end: Run check
  returned 9 CAD rates from UPS + Canada Post (20 carrier accounts, 2 active), and
  a real checkout to Niagara Falls priced UPS Standard $15.35 / Canada Post
  Expedited $18.85 with correct ON HST on product + shipping.
  - It had appeared broken for several rounds. The cause was almost certainly a
    **random/unresolvable destination postal code** while testing — Shippo returns
    zero rates for an address it can't resolve, which is indistinguishable from
    "Shippo is off". Use a real address when testing rates.
  - Two of my own diagnostic bugs found this way, both worth not repeating:
    the UI flagged **HTTP 201** red (Shippo answers a shipment POST with 201, not
    200 — `shippoRates()` gates on `res.ok` so checkout was never affected), and
    every test stubbed `200`, a status Shippo never returns there.
  - ✅ **`SHIP_FROM_PHONE` is set** — **`1-250-848-4079` since 2026-10-10**, the
    owner's second line; see "The label's phone is a SECOND LINE" above, which
    also records that its subscription expires 2026-10-16. ⚠️ It has now been
    edited **three** times (`2507561234` → `1-250-713-3371` → this), and this
    note was stale on two of them; **take the Run check's own line over anything
    written here**. It was unset for a
    long time before that, which is worth knowing because the symptom is
    delayed: rates don't need it, but UPS and Purolator can refuse to sell a
    *label* without one, so it fails at fulfilment rather than checkout. It
    prints on the label, so it's visible to every customer.
    The full origin reads `3206 Arrowsmith Rd, Nanaimo BC V9T 5V3, CA`.
  - UPS attaches `RatedShipmentAlert: your invoice may vary from the displayed
    reference rates` — these are UPS **list** rates, not negotiated ones, so UPS
    may bill more than the customer was charged. Watch the first real UPS
    shipments; the fixes are connecting an own UPS account or Canada Post only.
- Admin rate limiting is DB-backed (`rate_limits` + `check_rate_limit`), and both
  it and `error_log` are now pruned daily by **`/api/cron/prune`** (03:00 UTC,
  `vercel.json`). One route calls both `prune_rate_limits()` and
  `prune_error_log()` rather than two cron entries, because Vercel counts cron
  *jobs* against the plan limit and there were already four. (On **Vercel Pro**
  since 2026-08-15, which lifts the Hobby cron limits, so the five jobs should now
  run on the schedules `vercel.json` actually states rather than being capped and
  approximated. Unverified — a session cannot reach Vercel; check last-run times
  in the dashboard's Cron Jobs tab. Combining them is still the right shape.)
  It reports row counts
  before/after so a job that silently deletes nothing is distinguishable from one
  with nothing to do, and each task is independent so one failing RPC doesn't skip
  the other.
- **All five cron routes now fail CLOSED**, via `cronAuthorized()` in
  `src/lib/cron.ts`. They each used to inline `if (!secret) return true`
  (`subscriber-digest` used the equivalent `if (secret && ...)`), so with
  `CRON_SECRET` unset — which it was in Production until 2026-08-04 — anyone with
  the URL could trigger customer-facing email (`abandoned-cart`,
  `loyalty-expire`) and loyalty balance expiry. Confirmed live at the time:
  `/api/cron/loyalty-winback` returned `{"ok":true,...}` to an anonymous browser
  request; after setting the secret it returns 401.
  A missing secret is *reported* (`reportMissingCronSecret` →
  `error_log` scope `cron.<name>.config`) rather than 401-ing silently, since a
  job that never runs looks the same as one with nothing to do.
- **`CRON_SECRET` is set in Vercel Production** (owner did it + redeployed).
  Changing it requires a redeploy to take effect — env vars don't reach an
  existing deployment.
- Enforced by the route sweep in `src/lib/cron.test.ts`: every directory under
  `src/app/api/cron/` must call `cronAuthorized` and must not contain
  `if (!secret) return true`, `if (secret &&`, or a direct `process.env.CRON_SECRET`
  read. It strips comments first, so prose describing the old bug isn't mistaken
  for the bug. Duplication is what let all five routes share one flaw.

## Attribution
End commit messages with the Co-Authored-By trailer. Don't put internal model
identifiers in commits/PRs. Be frugal with GitHub comments.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
