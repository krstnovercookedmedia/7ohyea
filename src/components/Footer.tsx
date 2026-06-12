import Link from 'next/link';

export default function Footer() {
  return (
    <footer style={{
      background: 'var(--forest-darker)',
      color: 'var(--paper)',
      marginTop: 80,
    }}>
      <div className="wrap" style={{ padding: '64px 32px 0' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: '1.4fr 1fr 1fr 1fr',
          gap: 48,
        }}>
          {/* Brand column */}
          <div>
            <Link href="/" style={{
              display: 'inline-flex', alignItems: 'center', gap: 10,
              textDecoration: 'none', marginBottom: 20,
            }}>
              <div style={{
                width: 38, height: 38, borderRadius: '50%',
                background: 'var(--forest)',
                display: 'grid', placeItems: 'center',
              }}>
                <div style={{
                  width: 9, height: 9, borderRadius: '50%',
                  background: 'var(--paper)',
                }} />
              </div>
              <span className="display" style={{ fontSize: 20, fontWeight: 700, letterSpacing: '-0.02em' }}>
                <span style={{ color: '#7fb89a' }}>7OH</span>
                <span style={{ color: 'var(--paper)' }}>YEA</span>
              </span>
            </Link>

            <p style={{
              fontSize: 13.5, lineHeight: 1.65,
              color: '#8ea898',
              maxWidth: 280, marginBottom: 24,
            }}>
              Research-grade, lab-tested 7-hydroxymitragynine, supplied from British Columbia for analytical and laboratory use only. Not for human consumption.
            </p>

            {/* Payment badges */}
            <div style={{ marginBottom: 20 }}>
              <div style={{
                fontSize: 11,
                fontFamily: 'var(--mono)',
                letterSpacing: '0.08em',
                textTransform: 'uppercase',
                color: '#6b7e72',
                marginBottom: 10,
              }}>
                We accept
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {['Interac', 'Visa', 'Mastercard', 'Amex', 'Debit'].map(b => (
                  <span key={b} style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    background: 'rgba(255,255,255,.08)',
                    border: '1px solid rgba(255,255,255,.1)',
                    fontSize: 11.5,
                    fontWeight: 600,
                    color: '#c0cfc7',
                    letterSpacing: '0.02em',
                  }}>
                    {b}
                  </span>
                ))}
              </div>
            </div>

            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '7px 14px',
              borderRadius: 'var(--r-pill)',
              background: 'rgba(255,255,255,.06)',
              fontSize: 12,
              color: '#8ea898',
            }}>
              <span style={{
                width: 7, height: 7, borderRadius: '50%',
                background: '#5b9b6e',
                boxShadow: '0 0 0 3px rgba(91,155,110,.25)',
              }} />
              Research use only · Ships within Canada
            </div>
          </div>

          {/* Shop */}
          <div>
            <h4 style={{
              fontFamily: 'var(--mono)',
              fontSize: 11,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#6b7e72',
              marginBottom: 18,
            }}>
              Shop
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { href: '/shop', label: 'All products' },
                { href: '/shop?cat=tab7oh', label: '7OH tablets' },
                { href: '/wholesale', label: 'Wholesale' },
                { href: '/shipping', label: 'Shipping & returns' },
              ].map(({ href, label }) => (
                <Link key={href} href={href} style={{
                  fontSize: 14.5,
                  color: '#a8b8af',
                  textDecoration: 'none',
                  transition: 'color .15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--paper)')}
                onMouseLeave={e => (e.currentTarget.style.color = '#a8b8af')}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          {/* Learn */}
          <div>
            <h4 style={{
              fontFamily: 'var(--mono)',
              fontSize: 11,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#6b7e72',
              marginBottom: 18,
            }}>
              Learn
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { href: '/learn', label: 'Handling & purity' },
                { href: '/learn#sec-faq', label: 'Legal status' },
                { href: '/blog', label: 'Blog' },
                { href: '/about', label: 'About us' },
              ].map(({ href, label }) => (
                <Link key={href} href={href} style={{
                  fontSize: 14.5,
                  color: '#a8b8af',
                  textDecoration: 'none',
                  transition: 'color .15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--paper)')}
                onMouseLeave={e => (e.currentTarget.style.color = '#a8b8af')}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          {/* Company */}
          <div>
            <h4 style={{
              fontFamily: 'var(--mono)',
              fontSize: 11,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: '#6b7e72',
              marginBottom: 18,
            }}>
              Company
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {[
                { href: '/contact', label: 'Contact' },
                { href: '/partner', label: 'Partner program' },
                { href: '/terms', label: 'Terms & conditions' },
              ].map(({ href, label }) => (
                <Link key={href} href={href} style={{
                  fontSize: 14.5,
                  color: '#a8b8af',
                  textDecoration: 'none',
                  transition: 'color .15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--paper)')}
                onMouseLeave={e => (e.currentTarget.style.color = '#a8b8af')}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div style={{
          marginTop: 48,
          paddingTop: 24,
          paddingBottom: 28,
          borderTop: '1px solid rgba(255,255,255,.07)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
        }}>
          <p style={{ fontSize: 12.5, color: '#6b7e72', lineHeight: 1.55, maxWidth: 640 }}>
            © 2026 7ohyea · British Columbia, Canada. Products are for laboratory and research use only and are not intended for human consumption, nor to diagnose, treat, cure, or prevent any disease.
          </p>
          <div style={{ display: 'flex', gap: 16 }}>
            <Link href="/terms" style={{ fontSize: 12.5, color: '#6b7e72', textDecoration: 'none' }}>Terms</Link>
            <Link href="/contact" style={{ fontSize: 12.5, color: '#6b7e72', textDecoration: 'none' }}>Contact</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
