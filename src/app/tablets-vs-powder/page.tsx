import Link from 'next/link';
import type { Metadata } from 'next';
import GuidePage, { type GuideFaq } from '@/components/GuidePage';
import { OG_IMAGE } from '@/lib/seo';

// Added 2026-12-13. Four of the 15 tracked AI-visibility prompts are
// tablet-versus-powder questions and 7ohyea.ca was cited on none of them; the
// only existing page, /blog/7oh-powder-vs-tablets, is framed as a lab protocol
// and its meta description is a cut-off sentence.
// ⚠️ Facts only, all already on /7oh-powder, /shipping and the product pages.
// No dosing, no effects: this page is about format, price units and testing.
const TITLE = 'Tablets vs Powder: 7OH, MGM-15 and Mitragynine';
const DESCRIPTION =
  'How our tablets and powders differ: pressed tablets or powder sold by weight from 0.5 g, what is tested, and how to compare prices. Ships across Canada.';

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: '/tablets-vs-powder' },
  openGraph: { title: `${TITLE} — 7OHYEA`, description: DESCRIPTION, url: '/tablets-vs-powder', type: 'website', images: [OG_IMAGE] },
};

const FAQS: GuideFaq[] = [
  {
    q: 'What is the difference between 7OH tablets and powder?',
    a: 'Powder is the raw material and is sold by weight, from 0.5 g. Our tablets are pressed in British Columbia from that powder, and tablets are sold one unit at a time. Both ship tracked across Canada.',
  },
  {
    q: 'Are the tablets or the powder lab-tested?',
    a: 'The powder is sent to a third-party lab for testing. The tablets are pressed from that tested powder and are not tested separately. The powder\'s certificate of analysis is available by email on request; we do not ship a batch-specific certificate with every order.',
  },
  {
    q: 'How do I compare a powder price with a tablet price?',
    a: 'A powder price is for a stated weight and a tablet price is for one tablet, so the two are not directly comparable. Check the weight or tablet count next to each price before you compare.',
  },
  {
    q: 'Do you sell MGM-15 and mitragynine in both formats?',
    a: 'MGM-15 and mitragynine are each sold as tablets and as powder. Stock changes, so the product pages show what is on sale now.',
  },
  {
    q: 'Do tablets and powder ship the same way?',
    a: 'Yes. Both ship tracked from British Columbia to Canadian addresses only. Order by 2 PM PT on a business day for same-day dispatch. Everything is sold for laboratory and research use only, to customers 19 or older.',
  },
];

export default function TabletsVsPowderPage() {
  return (
    <GuidePage
      slug="tablets-vs-powder"
      crumb="Tablets vs powder"
      h1="Tablets vs powder: how the formats differ"
      faqs={FAQS}
      intro={<>
        <p style={{ marginBottom: 14 }}>
          We sell 7-hydroxymitragynine (7OH), MGM-15 and mitragynine as pressed tablets and as powder.
          The formats differ in how they are sold, how they are priced and what has been tested, so this page
          sets them side by side. Everything here is sold for laboratory and research use only, not for human
          consumption.
        </p>
        <p style={{ margin: 0 }}>
          Ready to browse? See the <Link href="/7oh-tablets">7OH tablets</Link>, the <Link href="/7oh-powder">7OH powder</Link>,{' '}
          <Link href="/mgm-15">MGM-15 Canada</Link> or the <Link href="/shop">full shop</Link>.
        </p>
      </>}
      table={{
        caption: 'Tablets and powder compared. Strengths and weights are those listed on each product page.',
        head: ['', 'Tablets', 'Powder'],
        rows: [
          ['How it is sold', 'Per tablet, one unit at a time', 'By weight, from 0.5 g'],
          ['Made', 'Pressed in British Columbia from third-party tested powder', 'Packed in British Columbia'],
          ['7OH strengths and sizes', '15, 30, 50 and 80 mg tablets', 'Weights from 0.5 g; larger weights on the product page'],
          ['What is tested', 'Not tested separately; pressed from the tested powder', 'Sent to a third-party lab; purity on the product page is the figure testing reported'],
          ['Certificate of analysis', 'The powder\'s certificate, on request by email', 'On request by email'],
          ['Reading a price', 'Price for one tablet', 'Price for the stated weight'],
          ['Shipping', 'Tracked, Canada only', 'Tracked, Canada only'],
        ],
      }}
      sections={[
        {
          h: 'What is tested, and what is not',
          body: (
            <p style={{ margin: 0 }}>
              The testing described on this site is of the powder. We send the 7OH, MGM-15 and mitragynine powders
              to a third-party lab, and the tablets are pressed from that material at a facility in British Columbia.
              The pressed tablets are not tested separately. A certificate of analysis for the powder is available
              by email request, and we do not send a batch-specific certificate with each order. Our{' '}
              <Link href="/learn">handling and testing page</Link> covers this in more detail.
            </p>
          ),
        },
        {
          h: 'Comparing prices fairly',
          body: (
            <p style={{ margin: 0 }}>
              A tablet price is for one tablet and a powder price is for a weight, so look at the count or weight beside
              each price. Powder weights start at 0.5 g, with larger weights listed on each product page. Prices and
              stock change, so they are not repeated here; the product pages always show the current figure.
            </p>
          ),
        },
        {
          h: 'Mitragynine',
          body: (
            <p style={{ margin: 0 }}>
              Mitragynine is sold as a <Link href="/product/lemon-mit-100">100 mg mitragynine tablet</Link> and as{' '}
              <Link href="/product/powder-mit-95">mitragynine powder</Link>. MGM-15 is sold as the{' '}
              <Link href="/product/cherry-30">30 mg MGM-15 tablet</Link> and as <Link href="/product/MGM-15-powder">MGM-15 powder</Link>.
              Our <Link href="/blog/mgm-15-vs-7oh">MGM-15 vs 7-OH comparison</Link> explains how MGM-15 differs from 7OH.
            </p>
          ),
        },
        {
          h: 'Shipping and returns',
          body: (
            <p style={{ margin: 0 }}>
              Both formats ship tracked from British Columbia to Canadian addresses only, so there is no customs wait,
              no border fee and no USD exchange. Order by 2 PM PT on a business day for same-day dispatch. Unopened
              items can be returned within 30 days. See <Link href="/shipping">shipping and returns</Link> for the detail,
              or <Link href="/legality">our legality page</Link> for where 7OH stands in Canada.
            </p>
          ),
        },
      ]}
    />
  );
}
