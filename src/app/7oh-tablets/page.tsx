import Link from 'next/link';
import type { Metadata } from 'next';
import CategoryLanding from '@/components/CategoryLanding';
import { categoryPage } from '@/lib/categoryPages';
import { OG_IMAGE } from '@/lib/seo';

const page = categoryPage('7oh-tablets');

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: `/${page.slug}` },
  openGraph: { title: `${page.title} — 7OHYEA`, description: page.description, url: `/${page.slug}`, type: 'website', images: [OG_IMAGE] },
};

// The list comes from the live catalogue; without this Next prerenders it once
// and freezes it at deploy time — the note on /shop's layout, same reason.
export const revalidate = 3600;

export default function SevenOhTabletsPage() {
  return (
    <CategoryLanding
      page={page}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          Our 7OH tablets are pressed at a local facility in British Columbia, to our own
          formulation, from 7-hydroxymitragynine powder that is third-party lab-tested before
          it is pressed. Pick a strength (15, 30, 50 or 80 mg) and a profile; each
          product page lists its pack sizes and prices, and a certificate of analysis for the
          source powder is available by email on request.
        </p>
        <p style={{ margin: 0 }}>
          Everything here is sold for research and analytical use only, not for human
          consumption, and ships within Canada from BC in plain packaging. New to the
          formats? Read our guide to <Link href="/blog/7oh-tablet-dosages">choosing a tablet
          strength for lab work</Link> and our <Link href="/blog/how-to-read-coa">six-step
          COA checklist</Link>.
        </p>
      </>}
    />
  );
}
