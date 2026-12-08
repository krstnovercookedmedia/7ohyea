import Link from 'next/link';
import type { Metadata } from 'next';
import CategoryLanding from '@/components/CategoryLanding';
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
// for neither.
export default function SrSeventeenPage() {
  return (
    <CategoryLanding
      page={page}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          SR-17018 (also written SR17018) is a synthetic research compound. It is a different
          compound from 7-hydroxymitragynine and from mitragynine: it is not a kratom alkaloid
          and not a 7OH product. We carry it as a 50 mg pressed tablet and as 99% pure powder
          sold by weight, packed and shipped from British Columbia.
        </p>
        <p style={{ margin: 0 }}>
          Everything here is sold for research and analytical use only, not for human
          consumption, and ships within Canada only. For what it is and what the published
          research reports, read the <Link href="/blog/sr-17018">SR-17018 reference page</Link>.
          Looking for 7-OH instead? See{' '}
          <Link href="/7oh-tablets">7OH tablets</Link> or <Link href="/mgm-15">MGM-15</Link>.
        </p>
      </>}
    />
  );
}
