'use client';

import { useEffect } from 'react';

// Last-resort boundary: catches failures in the root layout itself, where
// error.tsx can't help because the layout that would wrap it is the thing that
// broke. It has to render its own <html>/<body>, and it can't rely on the
// stylesheet having loaded — hence the inline styles.
export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    fetch('/api/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        kind: 'global',
        message: error.message,
        digest: error.digest,
        path: typeof window !== 'undefined' ? window.location.pathname : '',
      }),
      keepalive: true,
    }).catch(() => {});
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, background: '#faf9f8', color: '#1a1a1a', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
        <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '40px 24px' }}>
          <div style={{ maxWidth: 420, textAlign: 'center' }}>
            <h1 style={{ fontSize: 26, fontWeight: 700, margin: '0 0 12px' }}>The site didn&apos;t load</h1>
            <p style={{ fontSize: 15, lineHeight: 1.6, color: '#4b5563', margin: '0 0 24px' }}>
              Something went wrong at our end and we&apos;ve been notified. Reloading usually fixes it.
            </p>
            {/* Intentionally a plain <a>, not next/link: this boundary catches a
                failure in the root layout, so the router context it would rely on
                is part of what broke. A hard navigation is the reliable escape. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/"
              style={{
                display: 'inline-block', background: '#a4122b', color: '#fff', textDecoration: 'none',
                fontWeight: 700, padding: '12px 22px', borderRadius: 8,
              }}
            >
              Reload the site
            </a>
          </div>
        </div>
      </body>
    </html>
  );
}
