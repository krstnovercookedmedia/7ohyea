# Releasing 7OHYEA

**There is one branch: `clean-main`.** Push to it, Vercel deploys it, that's the
whole process. This is how the project has always worked and nothing about it
has changed.

A second `production` branch is an *option* for after the client handoff, but it
is not in use right now — the promote workflow is dormant and nothing deploys
from that branch. Read on only when you're ready to turn it on.

⚠️ **One tidy-up outstanding: delete the `production` branch.** GitHub →
Branches → delete `production`, or `git push origin --delete production`. It is
stale and gets staler, and a stale `production` is the one thing that can turn
the cutover below into a rollback. Nothing is lost by deleting it — every commit
on it is also on `clean-main`, and step 1 below recreates it current.

## Day to day

1. Work, run `npm run build`, push to `clean-main`.
2. CI runs typecheck, lint, unit tests, the build, and the Playwright checkout
   smoke suite. It reports *after* the push, so the local build is still the
   real gate.
3. Vercel deploys it live.

## Turning on the staging split, later

The point of the split is that a change lands somewhere you can look at it
before customers can. Worth doing when someone other than you is relying on the
site not breaking.

1. **Run the promote workflow once**: Actions → Promote to production → Run
   workflow, type `promote` in the confirm field. This creates `production` at
   the current head of `clean-main`.
2. **Point Vercel at it**: Vercel → project 7ohyea → Settings → Git →
   Production Branch → `production`.
3. Confirm in Vercel → Deployments that the newest Production deployment came
   from `production` and the site still looks right.

From then on: push to `clean-main`, check the Preview URL, and promote when
you're happy.

⚠️ **Do steps 1 and 2 in that order, close together.** This is the one genuinely
dangerous moment and it looks perfectly safe.

While Vercel deploys `clean-main`, promoting changes nothing anyone can see — so
nobody does it, and `production` quietly falls behind with every push. Point
Vercel at it in that state and it serves whatever old commit the branch was
parked on: the live site rolls backwards, losing everything since. The
fast-forward guard cannot help, because nothing is being promoted — the
*cutover itself* is the regression.

This nearly happened. `production` was created, this file recorded "same commit,
so flipping changes nothing", and six commits later that sentence was still
here, no longer true. Deleting the branch is partly why — **a branch that
doesn't exist can't be stale**, and step 1 always creates it current.

If there is ever a `production` branch sitting around again, check before
trusting it:

```
git fetch origin && git rev-list --count origin/production..origin/clean-main
```

It must print `0`. If it doesn't, promote first.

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
