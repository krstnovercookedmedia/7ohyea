import Link from 'next/link';
import type { Metadata } from 'next';
import GuidePage, { type GuideFaq } from '@/components/GuidePage';
import { OG_IMAGE } from '@/lib/seo';

// Added 2026-12-13. The safe version of a "7OHYEA vs 7OH Labs" page (backlog
// item 3): it names NO competitor and makes NO claim about one, because none
// of those facts has been verified. It states what to ask any Canadian seller
// and how 7OHYEA answers each question, using only facts already on the site.
const TITLE = 'How to Compare 7OH Suppliers in Canada';
const DESCRIPTION =
  'A checklist for comparing Canadian 7OH suppliers: shipping origin, what is tested, price per weight, dispatch and returns, plus how 7OHYEA answers.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/compare-7oh-suppliers' },
  openGraph: { title: `${TITLE} — 7OHYEA`, description: DESCRIPTION, url: '/compare-7oh-suppliers', type: 'website', images: [OG_IMAGE] },
};

const FAQS: GuideFaq[] = [
  {
    q: 'What should I ask a 7OH supplier in Canada?',
    a: 'Ask where it ships from, whether the testing covers the powder or the finished tablet, whether a price is per weight or per tablet, when orders are dispatched, what shipping costs and what the return terms are.',
  },
  {
    q: 'Where does 7OHYEA ship from?',
    a: 'British Columbia. Orders ship tracked to Canadian addresses only, so there is no customs wait, no border fee and no USD exchange.',
  },
  {
    q: 'Does 7OHYEA include a certificate with every order?',
    a: 'No. The powder is sent to a third-party lab and its certificate of analysis is available by email on request. We do not ship a batch-specific certificate with each order, and the pressed tablets are not tested separately.',
  },
  {
    q: 'What are the return terms?',
    a: 'Unopened items can be returned within 30 days. Our shipping page has the details.',
  },
];

export default function CompareSuppliersPage() {
  return (
    <GuidePage
      slug="compare-7oh-suppliers"
      crumb="Compare 7OH suppliers"
      h1="How to compare 7OH suppliers in Canada"
      faqs={FAQS}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          Sellers describe themselves in similar words, so the useful comparison is a short list of concrete questions.
          This page lists them and shows how 7OHYEA answers each one. The same questions work for any supplier, and
          we make no claims here about anyone else.
        </p>
        <p style={{ margin: 0 }}>
          Everything we sell is for laboratory and research use only, not for human consumption, to customers 19 or older.
        </p>
      </>}
      table={{
        caption: 'Questions to put to any supplier, and the 7OHYEA answer to each.',
        head: ['Question', 'Why it matters', 'How 7OHYEA answers'],
        rows: [
          ['Where does it ship from?', 'A Canadian origin keeps shipping domestic.', 'British Columbia, tracked, to Canadian addresses only. No customs wait, border fee or USD exchange.'],
          ['What exactly is tested?', 'Powder testing and finished-tablet testing are different claims.', 'The powder goes to a third-party lab. Tablets are pressed from it and are not tested separately.'],
          ['Is a certificate included?', 'Some sellers send one per order, others on request.', 'The powder\'s certificate of analysis is available by email on request. None is shipped with each order.'],
          ['Is the price per weight or per tablet?', 'A powder price and a tablet price are not like for like.', 'Powder is priced for a stated weight, from 0.5 g. Tablets are priced per tablet.'],
          ['When does an order go out?', 'Dispatch time varies between sellers.', 'Order by 2 PM PT on a business day for same-day dispatch.'],
          ['What does shipping cost?', 'It can change the real price.', 'Calculated from your address at checkout and shown before you pay.'],
          ['What are the return terms?', 'Terms differ, and some sellers allow none.', 'Unopened items can be returned within 30 days.'],
        ],
      }}
      sections={[
        {
          h: 'Reading testing claims',
          body: (
            <p style={{ margin: 0 }}>
              &ldquo;Lab-tested&rdquo; can mean the raw powder, a sample, or the finished product. Ask which. On this
              site the testing is of the powder, and our <Link href="/learn">handling and testing page</Link> says so
              in full. If you want the powder&rsquo;s certificate, email us and we will send it.
            </p>
          ),
        },
        {
          h: 'See what we sell',
          body: (
            <p style={{ margin: 0 }}>
              Browse the <Link href="/7oh-tablets">7OH tablets</Link> and <Link href="/7oh-powder">7OH powder</Link>, read{' '}
              <Link href="/tablets-vs-powder">tablets vs powder</Link>, or check <Link href="/shipping">shipping and returns</Link>{' '}
              and <Link href="/legality">where 7OH stands in Canada</Link>.
            </p>
          ),
        },
      ]}
    />
  );
}
