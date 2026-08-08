# Releasing 7OHYEA

Two branches and a switch between them.

| Branch       | What it is                                      |
| ------------ | ----------------------------------------------- |
| `clean-main` | Where work lands. Every push runs CI.           |
| `production` | What Vercel is *meant* to deploy — see below.   |

## Which mode you are in

**Right now: one branch, ships immediately.** `AUTO_PROMOTE: 'true'` in
`.github/workflows/promote.yml`, so every green push to `clean-main` is copied
onto `production` automatically. Vercel's Production Branch setting still points
at `clean-main`, so pushes go live exactly as they always have. Nothing is
gated, and that is deliberate — a gate nobody is behind is just friction.

**At client handoff: a real staging gate.** Two changes, in this order:

1. Set `AUTO_PROMOTE: 'false'` in `.github/workflows/promote.yml`.
2. Point Vercel's Production Branch at `production` — see the section at the
   end, and read the warning there first.

After that, a push lands on a Preview URL, somebody looks at it, and going live
becomes a deliberate act.

## Why keep `production` in sync now, when nothing reads it?

Because a branch nobody watches goes stale, and the day you *do* switch Vercel
over, it would serve whatever old commit `production` was parked on — rolling
the live site backwards. Keeping the two in lockstep means the cutover is safe
at any moment rather than only just after someone remembered to promote.

## Day to day (now)

1. Work, run `npm run build`, push to `clean-main`.
2. CI runs typecheck, lint, unit tests, the build, and the Playwright checkout
   smoke suite. Vercel deploys it live.
3. If CI is green, `production` is fast-forwarded to match, automatically. If CI
   is red, nothing is promoted and `production` holds at the last good commit.

Nothing to remember, nothing to click.

## Day to day (after handoff)

1. Work, push to `clean-main`. CI runs; Vercel builds a Preview.
2. **Open the Preview URL and check the thing you changed.** This is the step
   the whole arrangement exists for — automation can tell you the build works,
   not that the page looks right.
3. Promote: **Actions → Promote to production → Run workflow**, type `promote`
   in the confirm field, leave the commit blank to ship the head of
   `clean-main`.
4. Vercel deploys `production`. Watch it in the Vercel dashboard.

Leave `clean-main` ahead of `production` for as long as you like. Several
commits promote together; the workflow fast-forwards past all of them.

## What the promote workflow refuses to do

These hold on both paths, automatic and manual.

- Run a *manual* promotion without `promote` typed into the confirm box. (An
  automatic run has nobody to type it; its equivalent is the CI-conclusion
  check.)
- Promote the head of `clean-main` when CI passed on an *older* commit. An
  automatic run promotes the exact commit CI tested, not whatever has landed
  since.
- Promote a commit that isn't on `clean-main`.
- Promote a commit whose CI run isn't `success` (not `failure`, not still
  running, not missing).
- Move `production` to anything that doesn't descend from where it already is.
  A promotion can only ever go forwards — a deploy that quietly undoes the last
  release is the worst thing this could do.

If you genuinely need to roll back, that is not a promotion. Revert on
`clean-main`, let CI go green, and promote the revert.

## Hotfixes

There is no separate emergency path, on purpose. The full loop is a push, a CI
run and a button — a couple of minutes. A bypass that skips CI is a bypass
that gets used on exactly the changes made under pressure.

## The one setting this depends on

Vercel must be told that production comes from `production`:

**Vercel → project 7ohyea → Settings → Git → Production Branch → `production`**

Until that is changed, `clean-main` is still the production branch and every
push to it still goes live — the promote workflow will run and move the
`production` branch, but Vercel will ignore it.

⚠️ **Promote immediately before you flip the setting, every time.** This is the
one genuinely dangerous moment in the whole arrangement, and it is easy to get
wrong because it looks safe.

While Vercel still deploys `clean-main`, promoting changes nothing anyone can
see — so there is no reason to do it, and `production` quietly falls behind with
every push. Flip the setting in that state and Vercel starts serving whatever
old commit `production` is parked on: the live site rolls backwards, losing
every change made since. The fast-forward guard cannot help here, because
nothing is being promoted — the *cutover itself* is the regression.

This has already nearly happened once. `production` was created at `bc9cfa5`,
this file recorded "same commit, so flipping changes nothing", and six commits
later that sentence was still sitting here, no longer true and now actively
misleading.

So, in this order:

1. **Check that `production` is not stale.** With `AUTO_PROMOTE: 'true'` it
   should already match, but check rather than assume — CI may have been red on
   the last push, in which case `production` is deliberately behind.
   Run the promote workflow by hand if it is.
2. Confirm `production` and `clean-main` are on the same commit:
   `git fetch origin && git rev-list --count origin/production..origin/clean-main`
   must print `0`.
3. Change the Vercel setting.
4. Confirm in Vercel → Deployments that the newest Production deployment is the
   one built from `production`, and that the site still looks right.

The workflow is safe to run at any time, including before the setting is
changed — it moves a branch Vercel isn't watching yet.
