'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useCart } from '@/lib/cart';
import { funnel } from '@/lib/track';
import { Suspense } from 'react';

function SuccessContent() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get('session_id');
  const clearCart = useCart(s => s.clearCart);
  const [verified, setVerified] = useState(false);
  const [orderNumber, setOrderNumber] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) return;
    clearCart();
    // Verify with API
    fetch(`/api/verify-checkout?session_id=${sessionId}`)
      .then(r => r.json())
      .then(data => {
        setVerified(true);
        if (data.orderNumber) {
          setOrderNumber(data.orderNumber);
          // Fire purchase once per session, so a page refresh doesn't double-count
          const key = `tracked_${sessionId}`;
          if (!sessionStorage.getItem(key)) {
            funnel.purchase(data.orderNumber, data.total ?? 0);
            sessionStorage.setItem(key, '1');
          }
        }
      })
      .catch(() => setVerified(true));
  }, [sessionId, clearCart]);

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

        {orderNumber && (
          <p className="mono" style={{ fontSize: 14, color: 'var(--forest)', marginBottom: 8, letterSpacing: '0.06em' }}>
            Order {orderNumber}
          </p>
        )}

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

export default function CheckoutSuccessPage() {
  return (
    <Suspense fallback={
      <div className="wrap" style={{ padding: '80px 32px', textAlign: 'center' }}>
        <p style={{ color: 'var(--ink-3)' }}>Verifying your order…</p>
      </div>
    }>
      <SuccessContent />
    </Suspense>
  );
}
