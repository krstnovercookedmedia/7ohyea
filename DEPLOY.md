# Releasing 7OHYEA

Two branches, one manual step between them.

| Branch       | What Vercel does with it        | What it means            |
| ------------ | ------------------------------- | ------------------------ |
| `clean-main` | Preview deployment on every push | **Staging.** Where work lands. |
| `production` | Production deployment            | **Live.** Only the promote workflow moves it. |

## Why this exists

Before this, `clean-main` *was* production: every push went live the moment it
built. The local `npm run build` was the only gate, and CI reported after the
fact — by design, because there was nothing left to gate. That is fine for a
one-person project right up until the push that breaks checkout, and then the
first person to find out is a customer.

Nothing about how work gets done changes. Push to `clean-main` exactly as
before. The difference is that the push now lands on a staging URL you can open
and click through, and going live is a separate, deliberate action.

## Day to day

1. Work, run `npm run build`, push to `clean-main`. Same as always.
2. Vercel builds a Preview. CI runs typecheck, lint, unit tests, the build, and
   the Playwright checkout smoke suite.
3. Open the Preview URL and check the thing you changed. This is the step the
   whole arrangement exists for — the automation can tell you the build works,
   not that the page looks right.
4. Promote: **Actions → Promote to production → Run workflow**, type `promote`
   in the confirm field, leave the commit blank to ship the head of
   `clean-main`.
5. Vercel deploys `production`. Watch it in the Vercel dashboard.

Leave `clean-main` ahead of `production` for as long as you like. Several
commits promote together; the workflow fast-forwards past all of them.

## What the promote workflow refuses to do

- Run without `promote` typed into the confirm box.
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

1. **Run the promote workflow.** Not "if it looks stale" — always, as the first
   step. It is free and it is the only thing that makes step 2 safe.
2. Confirm `production` and `clean-main` are on the same commit:
   `git fetch origin && git rev-list --count origin/production..origin/clean-main`
   must print `0`.
3. Change the Vercel setting.
4. Confirm in Vercel → Deployments that the newest Production deployment is the
   one built from `production`, and that the site still looks right.

The workflow is safe to run at any time, including before the setting is
changed — it moves a branch Vercel isn't watching yet.
