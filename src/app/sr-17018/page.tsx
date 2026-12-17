import Link from 'next/link';
import type { Metadata } from 'next';
import CategoryLanding, { type LandingFaq } from '@/components/CategoryLanding';
import { categoryPage } from '@/lib/categoryPages';
import { OG_IMAGE } from '@/lib/seo';

const page = categoryPage('sr-17018');

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: `/${page.slug}` },
  openGraph: { title: `${page.title} — 7OHYEA`, description: page.description, url: `/${page.slug}`, type: 'website', images: [OG_IMAGE] },
};

export const revalidate = 3600;

// ⚠️ See the note on this entry in categoryPages.ts: no testing claim and no
// legal-status claim for SR-17018 is made here, because the site has a source
// for neither. Expanded 2026-12-21 (Dec 21 audit: ~115 words on the hub for
// "sr17018 canada"); the research descriptions are the SR-17018 reference
// post's own, which cites the papers.
const FAQS: LandingFaq[] = [
  {
    q: 'What is SR-17018?',
    a: 'SR-17018 is a synthetic research compound (CAS 2134602-45-0) that published studies describe as a G protein-biased µ-opioid receptor agonist. Most published work uses it as a tool compound for studying how µ-opioid receptors signal.',
  },
  {
    q: 'Is SR-17018 the same as SR17018?',
    a: 'Yes. SR-17018, SR17018 and SR-17 are three ways of writing the same compound. Product names and papers use all three.',
  },
  {
    q: 'Is SR-17018 a kratom alkaloid or a 7OH product?',
    a: 'No. It is made synthetically and is a different compound from 7-hydroxymitragynine and from mitragynine. It is not related to 7-OH by origin, and research on one does not carry over to the other.',
  },
  {
    q: 'What forms of SR-17018 do you sell?',
    a: 'A 50 mg pressed tablet (green apple) and a 99% pure powder sold by weight from 0.5 g. The 99% figure is the product’s listed purity. Both are packed and shipped from British Columbia.',
  },
  {
    q: 'Do you ship SR-17018 across Canada?',
    a: 'Yes, tracked from British Columbia to any Canadian address, in plain packaging. Orders placed before 2 PM Pacific on a business day ship the same day. We ship within Canada only, to customers 19 or older.',
  },
  {
    q: 'What is SR-17018 sold for?',
    a: 'Research and analytical use only. It is not for human consumption, and this page gives no guidance on use. Researchers are responsible for following the rules that apply to their lab.',
  },
];

export default function SrSeventeenPage() {
  return (
    <CategoryLanding
      page={page}
      faqs={FAQS}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          <strong>SR-17018 (also written SR17018 or SR-17) is a synthetic research compound that
          published studies describe as a G protein-biased µ-opioid receptor agonist.</strong> It
          is a different compound from 7-hydroxymitragynine and from mitragynine: it is not a
          kratom alkaloid and not a 7OH product.
        </p>
        <p style={{ marginBottom: 14 }}>
          We carry it as a 50 mg pressed tablet and as 99% pure powder sold by weight from 0.5 g,
          packed and shipped from British Columbia. Most published work treats SR-17018 as a tool
          compound for studying how µ-opioid receptors signal. The powder suits labs that prepare
          their own standards; the tablet gives a fixed amount per unit.
        </p>
        <p style={{ margin: 0 }}>
          Everything here is sold for research and analytical use only, not for human
          consumption, and ships within Canada only. For what it is and what the published
          research reports, read the <Link href="/blog/sr-17018">SR-17018 reference page</Link>.
          Looking for 7-OH instead? See{' '}
          <Link href="/7oh-tablets">7OH tablets</Link>, <Link href="/7oh-powder">7OH powder</Link>{' '}
          or <Link href="/mgm-15">MGM-15 Canada</Link>.
        </p>
      </>}
    />
  );
}
