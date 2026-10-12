import type { Metadata } from 'next';
import { Hanken_Grotesk, Space_Mono, Cormorant_Garamond } from 'next/font/google';
import { Analytics } from '@vercel/analytics/react';
import './globals.css';
import ClientWrapper from '@/components/ClientWrapper';
import RecoveryRedirect from '@/components/RecoveryRedirect';
import GoogleAnalytics from '@/components/GoogleAnalytics';
import { SITE } from '@/config/site';
import { NOTICE_KEY } from '@/lib/siteNotice';
import { googleVerificationToken } from '@/lib/analytics';
import { siteGraph } from '@/lib/siteSchema';

const hanken = Hanken_Grotesk({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'], variable: '--font-hanken', display: 'swap' });
const spaceMono = Space_Mono({ subsets: ['latin'], weight: ['400', '700'], variable: '--font-space-mono', display: 'swap' });
const cormorant = Cormorant_Garamond({ subsets: ['latin'], weight: ['500', '600'], style: ['italic'], variable: '--font-cormorant', display: 'swap' });

export const metadata: Metadata = {
  // 🔴 `default` IS the home page's headline in Google's results — one string
  // serves both the browser tab and the search snippet, and there is no way to
  // differ them. It read a bare `7OHYEA` until 2026-09-22, which tells a
  // searcher nothing about what the site sells; nobody is searching this store
  // by name yet, so the brand-only title was spending the most valuable line on
  // the site on a word with no demand behind it.
  //
  // 🔑 "Buy 7OH Canada" is the HEAD TERM the old Wix site ranked #1 for, and
  // the Wix product slugs said so literally
  // (`/product-page/buy-7oh-canada-15mg-tablet-grape` — see redirects.ts). It
  // belongs on the home page and /shop and NOWHERE ELSE: two pages competing
  // for one query split the signal, which is the same failure as serving the
  // store on `www` and the apex at once.
  //
  // `template` still appends the brand to every other page, so a tab stays
  // "Shop … — 7OHYEA" and says which page it is. `default` is not templated, so
  // whatever it carries is the whole string.
  //
  // 🔴 **Set verbatim by the owner, 2026-09-22.** It reads as two head terms
  // and NO brand — deliberately, and it is the reason `default` is not
  // templated. "Buy MGM 15 Canada" is the second term: `cherry-30` is a live
  // MGM-15 product with its own `/shop` category, so the claim is true and the
  // page can answer the query. 34 characters, well inside where Google
  // truncates. **Don't "restore" `| 7OHYEA` to match the other pages** — that
  // spends part of the site's most valuable line on a word with no search
  // demand behind it yet, which is the state this title was changed away from
  // in the first place.
  //
  // ⚠️ The casing is the owner's too (`7oh`, `MGM 15` — the site writes `7OH`
  // and `MGM-15` everywhere else). Google matches case- and hyphen-
  // insensitively, so this is how the result LOOKS, not what it ranks for.
  title: { default: 'Buy 7oh Canada | Buy MGM 15 Canada', template: '%s — 7OHYEA' },
  // ⚠️ This said "Lab-tested … tablets. Independently verified purity." until
  // 2026-09-22 — the claim the 2026-09-06 sweep removed from ~50 places. It
  // survived because the guard requires "lab-tested" within 30 characters of
  // "tablets" and here they sat 60 apart, so the pattern read past it. Only the
  // POWDERS are tested; see "WHERE THE TESTING ACTUALLY HAPPENS" in CLAUDE.md.
  description: 'Buy 7OH in Canada — 7-hydroxymitragynine tablets in 15 mg, 30 mg and 50 mg, pressed in British Columbia from third-party tested powders. Ships Canada-wide.',
  keywords: ['buy 7OH Canada', '7-hydroxymitragynine', '7OH', 'research grade', 'third-party tested powder', 'kratom alkaloid', 'British Columbia', 'Canada'],
  authors: [{ name: '7OHYEA' }],
  creator: '7OHYEA',
  metadataBase: new URL('https://7ohyea.ca'),
  openGraph: {
    type: 'website',
    locale: 'en_CA',
    url: 'https://7ohyea.ca',
    siteName: '7OHYEA',
    title: 'Buy 7OH Canada — Research-Grade 7OH Tablets | 7OHYEA',
    description: 'Research-grade 7-hydroxymitragynine in calibrated strengths, pressed in BC from third-party tested powders. Ships from British Columbia.',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: '7OHYEA — Research-Grade 7OH' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Buy 7OH Canada — Research-Grade 7OH Tablets | 7OHYEA',
    description: 'Research-grade 7-hydroxymitragynine tablets, pressed in BC from tested powders. Ships from BC.',
    images: ['/og-image.png'],
  },
  robots: { index: true, follow: true },
  // 🔴 The home page's own canonical, and it was the one page without one.
  // Fourteen routes set `alternates.canonical`; `/` and `/about` did not, which
  // an external SEO crawl found before anybody here did.
  //
  // 🔑 It matters most on exactly this page. `HOST_REDIRECTS` folds `.com` and
  // both `www` hosts into the apex, but a redirect is a request the crawler has
  // already made — and the home page is reachable as `/`, with a trailing
  // slash, and with whatever `?utm_*` an ad or an email appends. A canonical
  // states which of those is the page; without one Google picks, and the
  // storefront's most valuable URL is the worst place to leave that to chance.
  //
  // ⚠️ Relative on purpose. `metadataBase` above resolves it, so the apex is
  // named once in this file rather than twice — and an absolute string here
  // would be a second place to edit if the domain ever moves, which is the
  // split that put `7ohyea.ca` in four files already.
  //
  // ⚠️ This is `title.default`'s page and nothing else inherits it: a child
  // route setting its own `alternates.canonical` overrides this entirely, which
  // is what the other fourteen do.
  alternates: { canonical: '/' },
  // Search Console's `<meta>` verification, emitted only when
  // `GOOGLE_SITE_VERIFICATION` is set — `verification: {}` adds no tag.
  //
  // ⚠️ **A Domain property verified by DNS is the better route and this is the
  // fallback.** Every ranking URL in the Search Console exports is on
  // `www.7ohyea.ca` while the sitemap and every canonical commit to the apex,
  // so a URL-prefix property treats the other host's traffic as outside itself
  // — see `googleVerificationToken` and the `HOST_REDIRECTS` note in CLAUDE.md.
  // The tag is here because it needs no registrar access.
  verification: googleVerificationToken() ? { google: googleVerificationToken()! } : {},
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={`${hanken.variable} ${spaceMono.variable} ${cormorant.variable}`}>
      <head>
        {/*
          ⚠️ There is deliberately NO hand-written <meta name="viewport"> here.
          The App Router emits `width=device-width, initial-scale=1` on its own,
          so one written out by hand is a SECOND, duplicate tag in the served
          HTML — which is what this file carried until 2026-09-23. Both said the
          same thing, so nothing rendered wrong; it is removed because a page
          shipping two viewport declarations is one more thing to rule out the
          next time somebody reports the site laying out at desktop width on a
          phone, and a stricter in-app webview is exactly where that would bite.
          To change it, export `viewport` from this file (see Next's
          generateViewport docs), never a <meta> tag.
        */}
        {/*
          Site-wide structured data: Organization + WebSite, in one `@graph`.

          🔴 It is in the ROOT layout on purpose, so it reaches every page
          rather than only the home page. Three external crawls reported "Json
          ld missing" on `/`, `/about`, `/contact`, `/terms`, `/partner` and
          every URL that redirects to `/shop` — only four files in the repo
          emitted any — and `/` is a client component with no layout of its own
          between it and this file, so there is nowhere more specific to put it.

          🔑 Repeating it is safe BECAUSE of the `@id`s in siteSchema.ts: a
          hundred nodes sharing one `@id` are one node to a consumer. Without
          them this would be a hundred organisations with the same name.

          ⚠️ It describes the SITE and never a product. The product page is the
          only file allowed to declare a `Product`, which `productSchema.test.ts`
          pins — see the note at the top of siteSchema.ts for what was refused.
        */}
        <script type="application/ld+json" suppressHydrationWarning
          dangerouslySetInnerHTML={{ __html: JSON.stringify(siteGraph()) }} />
        {/* Tracking / analytics (LeadJourney, Meta Pixel, GA…) — set in config/site.ts */}
        {SITE.tracking.src ? <script src={SITE.tracking.src} async /> : null}
        {SITE.tracking.inline ? <script dangerouslySetInnerHTML={{ __html: SITE.tracking.inline }} /> : null}
        {/*
          Page content is now server-rendered with the age gate OVERLAID on top,
          rather than the gate replacing it — otherwise nothing reaches the HTML
          and crawlers see an empty page.

          That means the gate is in the server markup for everyone, including
          people who already passed it. This runs before first paint and marks the
          document so CSS can hide the gate immediately, so a returning visitor
          never sees it flash. React removes it properly a moment later on hydration.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem('7oh_age')==='1')document.documentElement.setAttribute('data-age-ok','1')}catch(e){}`,
          }}
        />
        {/*
          Same mechanism, same reason, for the notice bar. It is server-rendered
          so it cannot pop in and shove the page down after hydration; this hides
          it before paint for anyone who already dismissed it.

          🔴 The key is INTERPOLATED from siteNotice.ts rather than retyped. Two
          copies of a storage key drift silently and in the worst direction: the
          script would stop matching what the component writes, so dismissing
          would appear to work and the bar would be back on the next page load,
          for ever, with nothing anywhere reporting it.

          🔴 localStorage, matching SiteNotice's write — the STORAGE AREA is the
          second half of that same trap, and a mismatched one fails exactly like
          a mismatched key. Dismissal is permanent (client, 2026-09-13: "once
          it's clicked away it shouldn't come back for future visits"); the
          reasoning, and the three earlier answers to that question, are on
          `NOTICE_KEY` in siteNotice.ts.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{if(localStorage.getItem(${JSON.stringify(NOTICE_KEY)})==='1')document.documentElement.setAttribute('data-notice-done','1')}catch(e){}`,
          }}
        />
      </head>
      <body>
        {/* 🔴 OUTSIDE ClientWrapper and above everything, because a recovery
            link can land on ANY page — Supabase substitutes its Site URL when
            it does not match a redirect, and the customer then arrives on the
            homepage holding a valid token and no password form. */}
        <RecoveryRedirect />
        <ClientWrapper>
          {children}
        </ClientWrapper>
        <Analytics />
        {/* Google Analytics 4 — renders nothing at all unless NEXT_PUBLIC_GA_ID
            holds a real `G-…` id, so an unset or mis-pasted value leaves the
            page exactly as it was. Vercel's own <Analytics/> above is
            unaffected and stays: it is first-party and needs no consent
            banner, and the two answer different questions. */}
        <GoogleAnalytics />
      </body>
    </html>
  );
}
