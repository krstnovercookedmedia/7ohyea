import Link from 'next/link';
import type { Metadata } from 'next';
import CategoryLanding, { type LandingFaq } from '@/components/CategoryLanding';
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

// Expanded 2026-12-21 (Dec 21 audit: ~208 words of main content on the hub
// for "7oh tablets canada"). Every claim is one the site already makes: the
// POWDER is what goes to a third-party lab, the tablets are pressed from it and
// not tested separately, 7-OH's Canadian status is /legality's own sentence,
// and no shipping price or guaranteed delivery time is stated.
const FAQS: LandingFaq[] = [
  {
    q: 'What strengths do your 7OH tablets come in?',
    a: '7-hydroxymitragynine tablets in 15, 30, 50 and 80 mg, in several profiles, plus two combination tablets that pair 7OH with mitragynine pseudoindoxyl (10 mg + 5 mg, and 6 mg + 6 mg). Each product page lists its pack sizes and prices.',
  },
  {
    q: 'Are the 7OH tablets lab-tested?',
    a: 'The 7-hydroxymitragynine powder is sent to a third-party lab for testing before it is pressed. The tablets are then pressed from that powder at a local facility in British Columbia, to our own formulation. The pressed tablets are not tested separately.',
  },
  {
    q: 'Is 7OH legal in Canada?',
    a: '7-OH is not listed under Canada’s Controlled Drugs and Substances Act as of December 2026. US rules are different and do not apply in Canada. Our legality page explains what that means and cites its sources. This is not legal advice.',
  },
  {
    q: 'What is the difference between 7OH tablets and 7OH powder?',
    a: 'A tablet holds a fixed amount of 7-hydroxymitragynine, so every unit is the same. The powder is sold by weight from 0.5 g, for labs that prepare their own standards. Our tablets vs powder guide compares the two.',
  },
  {
    q: 'How fast do 7OH tablets ship?',
    a: 'Orders placed before 2 PM Pacific on a business day ship the same day from British Columbia, tracked. Most of Canada receives orders in 1 to 2 business days; delivery times are estimates and are not guaranteed. The shipping cost is calculated at checkout from your postal code.',
  },
  {
    q: 'Do you ship 7OH tablets across Canada?',
    a: 'Yes, to any Canadian address, in plain unmarked packaging. We ship within Canada only. Everything is sold for laboratory and research use only, to customers 19 or older.',
  },
];

export default function SevenOhTabletsPage() {
  return (
    <CategoryLanding
      page={page}
      faqs={FAQS}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          <strong>7OH tablets are pressed tablets of 7-hydroxymitragynine (7-OH), each holding a
          fixed amount.</strong> Ours are pressed at a local facility in British Columbia, to our
          own formulation, from 7-hydroxymitragynine powder that is third-party lab-tested before
          it is pressed. Nothing is repackaged from an unknown source.
        </p>
        <p style={{ marginBottom: 14 }}>
          Pick a strength (15, 30, 50 or 80 mg) and a profile; each product page lists its pack
          sizes and prices. We also carry two combination tablets that pair 7OH with mitragynine
          pseudoindoxyl, for studies that need a defined two-alkaloid matrix.
        </p>
        <p style={{ margin: 0 }}>
          Everything here is sold for research and analytical use only, not for human
          consumption, to customers 19 or older, and ships within Canada from BC in plain
          packaging. New to the formats? Read our guide to <Link href="/blog/7oh-tablet-dosages">choosing
          a tablet strength for lab work</Link>, compare <Link href="/tablets-vs-powder">tablets and
          powder</Link>, see our <Link href="/7oh-powder">7OH powder</Link> sold by weight, or check
          the <Link href="/legality">Canadian legal status of 7-OH</Link>.
        </p>
      </>}
    />
  );
}
