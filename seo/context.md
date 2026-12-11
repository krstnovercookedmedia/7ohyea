# 7ohyea.ca: context (built 2026-12-12)

Sources: repo `src/`, live site, Search Console (sc-domain:7ohyea.ca), OpenSEO project 933091ac-91b5-4dba-b7d0-3642af744c9e.

- **Product:** Canadian online store selling 7-OH, MGM-15, mitragynine and SR-17018 tablets and powders for laboratory and analytical use only. Ships from British Columbia, Canada only. Buyers 19+.
- **Conversion:** a paid order (cart -> checkout).
- **Ship mode:** commit locally, push to `clean-main` ONLY after the owner's explicit OK (a push deploys to Vercel).
- **Competitors (saved in OpenSEO):** 7ohlabs.ca (lead; also 7ohlabs.cc), 7ohlab.ca, get7oh.ca.
- **Standing content rules:** no per-lot/batch COA claim (powder COA by email request); powder prices are 0.5 g prices and quoted with weight; no US orders solicited; 19+; laboratory use only; never change a post's slug, date or published flag.
- **Blog posts live in Supabase `blog_posts`.** The owner pastes changes in /admin -> Blog; there is no SQL access. Pending pastes are in `seo/*.md`.
- **Intentionally noindexed:** see `src/lib/blogNoindex.ts` (includes hazardous-materials-shipping-canada, forced-degradation-studies).
- **Timezone:** owner is in the Philippines; site dates use Pacific time.
