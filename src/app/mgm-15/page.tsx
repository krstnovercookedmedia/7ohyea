import Link from 'next/link';
import type { Metadata } from 'next';
import CategoryLanding from '@/components/CategoryLanding';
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

export default function MgmFifteenPage() {
  return (
    <CategoryLanding
      page={page}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          MGM-15 is a semi-synthetic derivative of 7-hydroxymitragynine. We carry it as
          pressed tablets and as high-purity powder sold by weight. The MGM-15 powder goes to
          a third-party lab for testing first, everything is pressed and packed in British
          Columbia, and a certificate of analysis is available by email from each product page.
        </p>
        <p style={{ margin: 0 }}>
          Everything here is sold for research and analytical use only, not for human
          consumption, and ships within Canada only. For how MGM-15 differs from 7-OH, and
          what the 2026 US scheduling does and does not mean for Canadian labs, read{' '}
          <Link href="/blog/mgm-15-vs-7oh">MGM-15 vs 7-OH</Link>.
        </p>
      </>}
    />
  );
}
