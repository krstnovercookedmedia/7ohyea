import Link from 'next/link';
import type { Metadata } from 'next';
import CategoryLanding, { type LandingFaq } from '@/components/CategoryLanding';
import { categoryPage } from '@/lib/categoryPages';
import { OG_IMAGE } from '@/lib/seo';

const page = categoryPage('mgm-15');

export const metadata: Metadata = {
  title: page.title,
  description: page.description,
  alternates: { canonical: `/${page.slug}` },
  openGraph: { title: `${page.title} — 7OHYEA`, description: page.description, url: `/${page.slug}`, type: 'website', images: [OG_IMAGE] },
};

export const revalidate = 3600;

// ⚠️ Rebuilt 2026-12-11 to own "mgm-15", "mgm15" and "mgm 15" (~260/mo each
// way in Canada) as ONE page: before it, the comparison post held the slot and
// the product pages sat at #13–#16. Every claim here is one the site already
// makes elsewhere: the Federal Register order is the one /legality cites, the
// powder is the thing that is third-party tested, and nothing says a batch COA
// ships with an order. No Canadian legal-status claim is made for MGM-15,
// because the site has a source for 7-OH's status but not for MGM-15's; the
// answer points at /legality instead.
const FAQS: LandingFaq[] = [
  {
    q: 'What is MGM-15?',
    a: 'MGM-15, also written MGM15 or MGM 15, is the common name for dihydro-7-hydroxymitragynine. It is a semi-synthetic derivative of 7-hydroxymitragynine (7-OH): the same structure with one double bond hydrogenated. It is not a compound found in the kratom leaf in meaningful amounts.',
  },
  {
    q: 'Is MGM-15 stronger than 7-OH?',
    a: 'Published laboratory work reports that MGM-15 binds the mu and delta opioid receptors more strongly than 7-hydroxymitragynine does. That is receptor-binding data from lab studies, and it is the reason the two are not interchangeable. Our MGM-15 vs 7-OH comparison goes through the differences and cites the sources.',
  },
  {
    q: 'Is MGM-15 legal in Canada?',
    a: 'In the US, the Drug Enforcement Administration temporarily placed MGM-15, MGM-16 and mitragynine pseudoindoxyl in Schedule I (Federal Register, August 26, 2026). US law does not apply in Canada, and a US order does not change Canadian law. Our legality page has the Canadian position and its sources. This is not legal advice.',
  },
  {
    q: 'What forms of MGM-15 do you sell?',
    a: 'Pressed tablets and a 98% pure powder sold by weight from 0.5 g. The tablets are pressed in British Columbia from powder that is sent to a third-party lab for testing. The purity shown on each product page is the figure that testing reported.',
  },
  {
    q: 'Can I get a certificate of analysis for MGM-15?',
    a: 'Yes. The certificate of analysis for the MGM-15 powder our tablets are pressed from is available by email request. Contact us with the product you are looking at and we will send it. It covers the powder; the pressed tablets are not tested separately.',
  },
  {
    q: 'Do you ship MGM-15 across Canada?',
    a: 'Yes, tracked from British Columbia to any Canadian address, in plain packaging. We ship within Canada only. Everything is sold for laboratory and research use only, to customers 19 or older.',
  },
];

export default function MgmFifteenPage() {
  return (
    <CategoryLanding
      page={page}
      faqs={FAQS}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          <strong>MGM-15 (also written MGM15 or MGM 15) is dihydro-7-hydroxymitragynine, a
          semi-synthetic derivative of 7-hydroxymitragynine.</strong> We carry it as pressed
          tablets and as high-purity powder sold by weight from 0.5 g. The MGM-15 powder goes to
          a third-party lab for testing first, and everything is pressed and packed in British
          Columbia.
        </p>
        <p style={{ marginBottom: 14 }}>
          Everything here is sold for research and analytical use only, not for human
          consumption, to customers 19 or older, and ships within Canada only.
        </p>
        <p style={{ margin: 0 }}>
          How does it differ from 7-OH, and what does the 2026 US scheduling mean for Canadian
          labs? Read <Link href="/blog/mgm-15-vs-7oh">MGM-15 vs 7-OH</Link>, see{' '}
          <Link href="/blog/mgm-15">what MGM-15 is and how Canadian labs source it</Link>, check our{' '}
          <Link href="/legality">legality page</Link>, or see the{' '}
          <Link href="/7oh-tablets">7OH tablets</Link> and <Link href="/7oh-powder">7OH powder</Link>.
        </p>
      </>}
    />
  );
}
