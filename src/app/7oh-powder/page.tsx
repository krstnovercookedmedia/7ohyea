import Link from 'next/link';
import type { Metadata } from 'next';
import CategoryLanding, { type LandingFaq } from '@/components/CategoryLanding';
import { categoryPage } from '@/lib/categoryPages';
import { OG_IMAGE } from '@/lib/seo';

// Owns one search: "7oh powder" (≈110/mo in Canada). Added 2026-12-11; before
// it this store ranked #6 with /shop and had no page for the search.
//
// ⚠️ Claims stay inside what the site can source (CLAUDE.md, "WHERE THE TESTING
// ACTUALLY HAPPENS"): the POWDER goes to a third-party lab, so the copy says so
// about the powder and nothing per-lot — no "batch COA ships with your order".
// Prices are never written into the prose (they change and the cards show them);
// the weight is: powders sell BY WEIGHT from 0.5 g.
const page = categoryPage('7oh-powder');

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: `/${page.slug}` },
  openGraph: { title: `${page.title} — 7OHYEA`, description: page.description, url: `/${page.slug}`, type: 'website', images: [OG_IMAGE] },
};

// Live catalogue, same reason as /7oh-tablets.
export const revalidate = 3600;

const FAQS: LandingFaq[] = [
  {
    q: 'Do you sell 7OH powder in Canada?',
    a: 'Yes. We sell 7-hydroxymitragynine (7OH) research powder, packed in British Columbia and shipped tracked to Canadian addresses only. It is sold for laboratory and research use only, to customers 19 or older.',
  },
  {
    q: 'How is 7OH powder sold?',
    a: 'By weight, from 0.5 g, with larger weights available on each product page. A powder is priced per weight, not per unit, so check the weight shown next to a price before you compare it with a tablet.',
  },
  {
    q: 'Is the powder lab-tested?',
    a: 'Our 7OH powder is sent to a third-party lab for testing, and the purity on each product page is the figure that testing reported. You can ask us for the powder\'s certificate of analysis by email. We do not ship a batch-specific certificate with every order.',
  },
  {
    q: 'What is the difference between 7OH powder and tablets?',
    a: 'Powder is the raw material and is measured by weight. Our tablets are pressed in British Columbia from that powder, so each one is a fixed amount. Our guide to powder versus tablets covers which format suits which kind of lab work.',
  },
  {
    q: 'Is 7OH legal in Canada?',
    a: "As of our last check, 7-hydroxymitragynine is not listed under Canada's Controlled Drugs and Substances Act, and no change to that has been announced. US law does not apply in Canada. Our legality page has the sources and the latest changes.",
  },
  {
    q: 'How fast does 7OH powder ship?',
    a: 'Orders placed before the dispatch cutoff on a business day go out the same day, tracked, in plain packaging, and most Canadian addresses receive them within 1 to 2 business days. Those are carrier estimates, not guarantees. Our shipping page has the cutoff time and details.',
  },
];

export default function SevenOhPowderPage() {
  return (
    <CategoryLanding
      page={page}
      faqs={FAQS}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          This is our 7-hydroxymitragynine (7OH) powder, sold by weight from 0.5 g for
          laboratory and analytical work, and shipped tracked from British Columbia to any
          Canadian address. The powder is sent to a third-party lab for testing; the purity on
          each product page is the figure that testing reported.
        </p>
        <p style={{ margin: 0 }}>
          Everything here is sold for research and analytical use only, not for human
          consumption, to customers 19 or older, and ships within Canada only. Not sure
          whether you want powder or pressed tablets? Read{' '}
          <Link href="/tablets-vs-powder">tablets vs powder</Link> or{' '}
          <Link href="/blog/7oh-powder-vs-tablets">7OH powder vs tablets</Link>, or see our{' '}
          <Link href="/7oh-tablets">7OH tablets</Link> and <Link href="/mgm-15">MGM-15 Canada</Link>.
          Questions about where 7OH stands in Canada? <Link href="/legality">Read the legality page</Link>.
        </p>
      </>}
    />
  );
}
