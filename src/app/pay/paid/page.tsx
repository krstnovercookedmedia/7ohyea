import Link from 'next/link';
import type { Metadata } from 'next';

/**
 * Where `/pay` sends somebody whose order is already paid.
 *
 * 🔴 **The whole purpose is to be a dead end.** The pay button lives in the
 * confirmation email for ever, and Square's hosted page will take the money a
 * second time without a murmur — correct amount, nothing to stop them. A
 * customer who paid and then re-opens that email has to land somewhere that
 * says so, rather than on a payment form.
 *
 * ⚠️ **No pay link anywhere on this page, deliberately**, and nothing that
 * could be mistaken for one. Pinned.
 */

export const metadata: Metadata = {
  title: 'Order already paid',
  description: 'This order has already been paid.',
  // Not a page anyone should reach from search — it means nothing without the
  // order it was reached from.
  robots: { index: false, follow: false },
};

export default async function AlreadyPaidPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; review?: string }>;
}) {
  const { order, review } = await searchParams;
  const orderNumber = String(order || '').trim().toUpperCase();
  // A payment for this order exists at Square but does not match the total, so
  // the order has deliberately NOT been marked paid. The customer still must
  // not be offered a payment form — see the route — but telling them it is all
  // settled would be false.
  const needsReview = review === '1';

  return (
    <div className="rise">
      <div className="wrap" style={{ padding: '80px 32px', maxWidth: 560, textAlign: 'center' }}>
        <div style={{
          width: 80, height: 80, borderRadius: '50%',
          background: 'var(--sage-tint)',
          display: 'grid', placeItems: 'center',
          margin: '0 auto 24px',
        }}>
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M20 6L9 17l-5-5"/>
          </svg>
        </div>

        <h1 className="display" style={{ fontSize: 40, marginBottom: 14 }}>
          {needsReview ? 'Payment received' : 'Already paid'}
        </h1>

        {/* 🔴 The reassurance comes FIRST. Somebody arriving here clicked a pay
            button; the question in their head is whether they have just been
            charged twice, and every other word on the page is secondary to
            answering it. */}
        <p style={{ fontSize: 16, lineHeight: 1.6, color: 'var(--ink-2)', margin: '0 auto 10px', maxWidth: 440 }}>
          {needsReview
            ? <>We&apos;ve received a card payment for this order and we&apos;re checking it against your total. Please don&apos;t pay again — we&apos;ll email you if anything is outstanding. <strong>You have not been charged again.</strong></>
            : <>We&apos;ve received payment for this order, so there&apos;s nothing more to do. <strong>You have not been charged again.</strong></>}
        </p>

        {orderNumber && (
          <p className="mono" style={{ fontSize: 14, color: 'var(--ink-3)', marginBottom: 28 }}>
            {orderNumber}
          </p>
        )}

        {!needsReview && (
          <p style={{ fontSize: 15, lineHeight: 1.6, color: 'var(--ink-3)', margin: '0 auto 32px', maxWidth: 440 }}>
            Your order is being prepared for shipment. We&apos;ll email tracking as soon as it
            ships, usually within 1–2 business days.
          </p>
        )}

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/shop" className="btn btn-primary">Continue shopping</Link>
          <Link href="/contact" className="btn btn-ghost">Questions? Contact us</Link>
        </div>
      </div>
    </div>
  );
}
