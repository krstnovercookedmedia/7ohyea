'use client';

import { useEffect } from 'react';
import Link from 'next/link';

// Route-level error boundary. Without this, an unhandled render error drops the
// customer onto Next's default error screen — and nobody finds out it happened.
// Reports once on mount, then offers a real way forward.
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'render',
        message: error.message,
        digest: error.digest,
        path: typeof window !== 'undefined' ? window.location.pathname : '',
      }),
      keepalive: true,
    }).catch(() => {});
  }, [error]);

  return (
    <div style={{ minHeight: '70vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
      <div style={{ width: '100%', maxWidth: 460, textAlign: 'center' }}>
        <p className="eyebrow" style={{ justifyContent: 'center', marginBottom: 12 }}>Something broke</p>
        <h1 className="display" style={{ fontSize: 'clamp(1.8rem, 5vw, 2.4rem)', fontWeight: 700, marginBottom: 12 }}>
          This page didn&apos;t load
        </h1>
        <p style={{ color: 'var(--ink-3)', fontSize: 15, lineHeight: 1.6, marginBottom: 28 }}>
          The problem is on our side, and we&apos;ve been told about it. Your cart is safe —
          nothing you added has been lost.
        </p>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
          <button onClick={reset} className="btn btn-primary">Try again</button>
          <Link href="/shop" className="btn btn-ghost">Back to shop</Link>
        </div>
      </div>
    </div>
  );
}
