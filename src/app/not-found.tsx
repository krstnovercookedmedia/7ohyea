import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="rise">
      <div className="wrap" style={{ padding: '100px 32px', textAlign: 'center' }}>
        <div style={{ maxWidth: 480, margin: '0 auto' }}>
          <div className="mono" style={{ fontSize: 80, fontWeight: 700, color: 'var(--line)', lineHeight: 1, marginBottom: 24 }}>404</div>
          <h1 className="display" style={{ fontSize: 'clamp(28px,4vw,40px)', marginBottom: 14 }}>Page not found</h1>
          <p style={{ fontSize: 16, color: 'var(--ink-3)', lineHeight: 1.65, marginBottom: 36 }}>
            This page doesn&apos;t exist or may have moved. Head back to the catalog — everything you need is there.
          </p>
          <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link href="/shop" className="btn btn-primary btn-lg">Browse the catalog</Link>
            <Link href="/" className="btn btn-ghost btn-lg">Go home</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
