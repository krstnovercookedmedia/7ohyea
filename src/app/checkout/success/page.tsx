'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useCart } from '@/lib/cart';

// Generic post-payment landing page. It used to verify a Stripe checkout session
// via ?session_id=, but Stripe is gone — the order is created before payment now,
// so there is nothing to verify here and no session to read an order number from.
// The page is kept (rather than deleted) because an external processor's
// "redirect after payment" setting may still point at this URL, and a 404 is a
// bad thing for a customer who just paid to land on. The order number and
// payment instructions live on /cart, which is where our own flow sends people.
export default function CheckoutSuccessPage() {
  const clearCart = useCart(s => s.clearCart);

  // Belt-and-braces: the cart is already emptied when the order is placed, so
  // this only matters for someone arriving here by an outside redirect.
  useEffect(() => { clearCart(); }, [clearCart]);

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

        <h1 className="display" style={{ fontSize: 40, marginBottom: 14 }}>Payment received!</h1>

        <p style={{ fontSize: 16, lineHeight: 1.6, color: 'var(--ink-2)', marginBottom: 32, maxWidth: 420, margin: '0 auto 32px' }}>
          Your order has been confirmed and paid. We&apos;ll process and ship it within 1–2 business days from British Columbia. A confirmation has been sent to your email.
        </p>

        <div className="card" style={{ padding: 24, marginBottom: 32, textAlign: 'left' }}>
          <h2 style={{ fontSize: 16, marginBottom: 14 }}>What happens next</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { n: '01', t: 'Order processing', d: 'We batch and verify your items within 1 business day.' },
              { n: '02', t: 'Shipped from BC', d: 'Discreet packaging, tracking number emailed to you.' },
              { n: '03', t: 'Delivery', d: 'Canada-wide · 2–4 business days standard.' },
            ].map(step => (
              <div key={step.n} style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
                <span className="mono" style={{ fontSize: 13, fontWeight: 700, color: 'var(--forest)', minWidth: 28 }}>{step.n}</span>
                <div>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{step.t}</div>
                  <div style={{ fontSize: 13, color: 'var(--ink-3)' }}>{step.d}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <Link href="/shop" className="btn btn-primary">Continue shopping</Link>
          <Link href="/contact" className="btn btn-ghost">Contact support</Link>
        </div>
      </div>
    </div>
  );
}
