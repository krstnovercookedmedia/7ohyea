# 7OHYEA

Production e-commerce storefront — Canadian research-supply shop for 7OH and
mitragynine reference material. Live on Vercel, deployed from `clean-main`.

- **Stack:** Next.js 16 (App Router) · React 19 · TypeScript · plain CSS (no framework)
- **Data / auth:** Supabase (Postgres + auth, RLS)
- **Email:** Resend · **Payments:** Square hosted link, Interac e-Transfer, USDC

## Where to look

| Doc | For |
| --- | --- |
| `CLAUDE.md` | **Start here.** Working context: architecture, deploy workflow, payment and loyalty mechanics, and the gotchas worth knowing before changing anything. |
| `SETUP.md` | First-time service setup (Supabase, Square, Resend, Vercel). |
| `HANDOFF.md` | Ownership transfer: env vars, rotating secrets, rebranding. |

## Develop

```bash
npm install
cp .env.local.example .env.local   # fill in Supabase / Resend / admin values
npm run dev
```

`npm run build` must pass before every push — see `CLAUDE.md` for the deploy
rules. CI runs typecheck, lint and build on push (`.github/workflows/ci.yml`).

## Layout

```
src/app/          routes (App Router) — shop, product, cart, account, admin, api
src/components/   shared UI
src/lib/          products, cart, loyalty, shipping, email, auth, tax
supabase/         schema.sql + migrations/ (apply migrations to the live DB too)
public/products/  product photos, cropped to their own edges
```

The original HTML design prototypes (`project/`, root-level `.jsx` files, chat
transcripts) were removed once the Next.js app superseded them. They remain in
git history if ever needed.
