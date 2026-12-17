import Link from 'next/link';
import { PAYMENT_MARKS } from '@/lib/paymentMarks';
import Image from 'next/image';
import NewsletterInline from './NewsletterInline';

const SOCIALS = [
  {
    label: 'Instagram',
    href: 'https://instagram.com/7ohyea',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/>
      </svg>
    ),
  },
  {
    label: 'Facebook',
    href: 'https://facebook.com/7ohyea',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>
      </svg>
    ),
  },
  {
    label: 'TikTok',
    href: 'https://tiktok.com/@7ohyea',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.16 8.16 0 0 0 4.77 1.52V6.75a4.85 4.85 0 0 1-1-.06z"/>
      </svg>
    ),
  },
  {
    label: 'Discord',
    href: 'https://discord.gg/7ohyea',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057.1 18.08.112 18.1.131 18.11a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/>
      </svg>
    ),
  },
  {
    label: 'Telegram',
    href: 'https://t.me/7ohyea',
    icon: (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
        <path d="M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z"/>
      </svg>
    ),
  },
];

// One chip shape for both the logo marks and the text ones, so the row reads as a
// single set rather than two treatments that nearly match.
const PAY_CHIP: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
  height: 34, padding: '0 10px', borderRadius: 6,
  background: 'rgba(255,255,255,.08)', border: '1px solid rgba(255,255,255,.1)',
};

const PAY_CHIP_TEXT: React.CSSProperties = {
  fontSize: 11.5, fontWeight: 600, color: 'rgba(255,255,255,.75)', letterSpacing: '0.02em',
};

const PAYMENT_TEXT_LEFT = ['Interac'];
const PAYMENT_TEXT_RIGHT = ['USDC'];

export default function Footer() {
  return (
    <footer style={{
      background: 'var(--forest-darker)',
      color: 'var(--paper)',
      marginTop: 80,
    }}>
      <div className="wrap" style={{ padding: '44px 32px 0' }}>
        {/* Newsletter, on every page (owner's to-do 2026-10-22: signup "not
            just the homepage"). A band ABOVE the link columns rather than a
            fifth column: .grid-footer is already four across on desktop and
            stacks on a phone, so a column would sit at the very bottom of a
            long footer where nobody reaches it. Capped width so the field does
            not stretch to 1200px on a desktop. */}
        <div className="footer-signup">
          {/* id="subscribe": the Black Friday bar's Subscribe button scrolls here. */}
          <div id="subscribe"><NewsletterInline placement="footer" tone="dark" /></div>
        </div>

        <div className="grid-footer">
          {/* Brand column */}
          <div>
            <Link href="/" style={{ display: 'inline-block', textDecoration: 'none', marginBottom: 20 }}>
              <Image src="/logo-lockup-dark.png" alt="7OHYEA" width={146} height={34} style={{ objectFit: 'contain' }} />
            </Link>

            <p style={{
              fontSize: 13.5, lineHeight: 1.65,
              color: 'var(--sage-soft)',
              maxWidth: 280, marginBottom: 16,
            }}>
              Research-grade 7-hydroxymitragynine, pressed in British Columbia from third-party
              tested powders, for analytical and laboratory use only. Not for human consumption.
            </p>

            <div style={{
              display: 'inline-flex', alignItems: 'center', gap: 8,
              padding: '7px 14px',
              borderRadius: 'var(--r-pill)',
              background: 'rgba(255,255,255,.06)',
              fontSize: 12,
              color: 'rgba(255,255,255,.56)',
            }}>
              {/* brand.ts RED_ON_DARK, which holds the same value as --forest
                  today: this red measures 4.59:1 on the near-black footer and
                  4.23:1 on white, so one shade serves both. The name is kept
                  because if either ground ever needs a contrast fix, only that
                  one should move. */}
              <span aria-hidden="true" style={{
                width: 7, height: 7, borderRadius: '50%',
                background: '#df413f',
                boxShadow: '0 0 0 3px rgba(223,65,63,.25)',
              }} />
              19+ only · Ships within Canada
            </div>

          </div>

          {/* Shop */}
          <div>
            <h2 style={{
              fontFamily: 'var(--mono)',
              fontSize: 11,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'rgba(255,255,255,.58)',
              marginBottom: 18,
            }}>
              Shop
            </h2>
            <div className="footer-col">
              {/* ⚠️ "7OH Tablets" pointed at `/shop?cat=tab7oh` until
                  2026-11-17. That parameter never did anything — /shop reads no
                  query parameter and never has, so the link already landed on
                  the unfiltered shop — but with the category dropdown now gone
                  it named a filter the site does not have anywhere, and it put
                  a second crawlable URL for /shop in the footer of ~130 pages.
                  The label is kept: "7OH Tablets" is anchor text for the head
                  term this store ranks on, and that is the half that was ever
                  doing any work. */}
              {[
                { href: '/shop', label: 'Buy 7OH in Canada' },
                { href: '/7oh-tablets', label: '7OH Tablets' },
                { href: '/7oh-powder', label: '7OH Powder' },
                { href: '/mgm-15', label: 'MGM-15 Canada' },
                { href: '/sr-17018', label: 'SR-17018' },
                { href: '/wholesale', label: 'Wholesale' },
                { href: '/shipping', label: 'Shipping & Returns' },
              ].map(({ href, label }) => (
                // ⚠️ Keyed on the LABEL, not the href: two rows now point at
                // /shop, and `key={href}` would be a duplicate React key.
                <Link key={label} href={href} className="footer-link" style={{
                  fontSize: 14.5,
                  color: 'rgba(255,255,255,.68)',
                  textDecoration: 'none',
                  transition: 'color .15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--paper)')}
                onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,.68)')}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          {/* Learn */}
          <div>
            <h2 style={{
              fontFamily: 'var(--mono)',
              fontSize: 11,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'rgba(255,255,255,.58)',
              marginBottom: 18,
            }}>
              Learn
            </h2>
            <div className="footer-col">
              {[
                { href: '/learn', label: 'Handling & Purity' },
                { href: '/legality', label: 'Is 7OH Legal?' },
                { href: '/7oh-near-me', label: '7OH Near Me' },
                { href: '/tablets-vs-powder', label: 'Tablets vs Powder' },
                { href: '/compare-7oh-suppliers', label: 'Compare Suppliers' },
                { href: '/reviews', label: 'Customer Reviews' },
                { href: '/learn#sec-faq', label: 'Legal Status' },
                { href: '/blog', label: 'Blog' },
                { href: '/about', label: 'About Us' },
              ].map(({ href, label }) => (
                <Link key={href} href={href} className="footer-link" style={{
                  fontSize: 14.5,
                  color: 'rgba(255,255,255,.68)',
                  textDecoration: 'none',
                  transition: 'color .15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--paper)')}
                onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,.68)')}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

          {/* Company */}
          <div>
            <h2 style={{
              fontFamily: 'var(--mono)',
              fontSize: 11,
              letterSpacing: '0.12em',
              textTransform: 'uppercase',
              color: 'rgba(255,255,255,.58)',
              marginBottom: 18,
            }}>
              Company
            </h2>
            <div className="footer-col">
              {[
                { href: '/contact', label: 'Contact' },
                { href: '/partner', label: 'Partner Program' },
                { href: '/terms', label: 'Terms & Conditions' },
                { href: '/privacy', label: 'Privacy Policy' },
              ].map(({ href, label }) => (
                <Link key={href} href={href} className="footer-link" style={{
                  fontSize: 14.5,
                  color: 'rgba(255,255,255,.68)',
                  textDecoration: 'none',
                  transition: 'color .15s',
                }}
                onMouseEnter={e => (e.currentTarget.style.color = 'var(--paper)')}
                onMouseLeave={e => (e.currentTarget.style.color = 'rgba(255,255,255,.68)')}
                >
                  {label}
                </Link>
              ))}
            </div>
          </div>

        </div>

        {/* Payments + Community band */}
        <div style={{
          marginTop: 24,
          paddingTop: 20,
          paddingBottom: 20,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          flexWrap: 'wrap',
        }}>
          {/* Payment badges */}
          <div>
            <div style={{
              fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.08em',
              textTransform: 'uppercase', color: 'rgba(255,255,255,.58)', marginBottom: 10,
            }}>
              We accept
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {/* This row lists exactly what checkout offers — card, Interac
                  e-Transfer and crypto (see the three options in cart/page.tsx).
                  It used to end in a "Debit" chip and omit crypto entirely: debit
                  cards here run on the Visa/Mastercard networks and are already
                  covered by those marks, while a standalone "Debit" chip reads in
                  Canada as Interac Debit, which checkout does not support. USDC is
                  genuinely accepted and was going unadvertised.

                  Interac and USDC stay as text: Interac is absent from every
                  openly-licensed icon set and USDC has no mark there either. Drop
                  an official public/payment/interac.svg in and it can join the row.
                  Hand-drawn approximations of a trademark are not the answer. */}
              {PAYMENT_TEXT_LEFT.map(label => (
                <span key={label} style={{ ...PAY_CHIP, ...PAY_CHIP_TEXT }}>{label}</span>
              ))}
              {PAYMENT_MARKS.map(m => (
                <span key={m.id} style={PAY_CHIP} title={m.title}>
                  <svg
                    role="img"
                    aria-label={m.title}
                    viewBox="0 0 24 24"
                    width={38}
                    height={26}
                    // The paths are normalised to a 24x24 box, so a wide wordmark
                    // like Visa is short within it. `meet` keeps each mark's real
                    // proportions instead of stretching them to fill the chip.
                    preserveAspectRatio="xMidYMid meet"
                    fill="rgba(255,255,255,.82)"
                  >
                    <path d={m.path} />
                  </svg>
                </span>
              ))}
              {PAYMENT_TEXT_RIGHT.map(label => (
                <span key={label} style={{ ...PAY_CHIP, ...PAY_CHIP_TEXT }}>{label}</span>
              ))}
            </div>
          </div>

          {/* Community social icons */}
          <div>
            <div style={{
              fontSize: 11, fontFamily: 'var(--mono)', letterSpacing: '0.08em',
              textTransform: 'uppercase', color: 'rgba(255,255,255,.58)', marginBottom: 10,
              textAlign: 'left',
            }}>
              Community
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-start' }}>
              {SOCIALS.map(({ href, label, icon }) => (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" title={label}
                  style={{ display: 'grid', placeItems: 'center', width: 44, height: 44, borderRadius: 8, background: 'rgba(255,255,255,.07)', color: 'rgba(255,255,255,.68)', textDecoration: 'none', transition: 'background .15s, color .15s', flexShrink: 0 }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,.18)'; (e.currentTarget as HTMLElement).style.color = 'var(--paper)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,.07)'; (e.currentTarget as HTMLElement).style.color = 'rgba(255,255,255,.68)'; }}
                >
                  {icon}
                </a>
              ))}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div style={{
          marginTop: 0,
          paddingTop: 16,
          paddingBottom: 20,
          borderTop: '1px solid rgba(255,255,255,.07)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          flexWrap: 'wrap',
        }}>
          <p style={{ fontSize: 12.5, color: 'rgba(255,255,255,.58)', lineHeight: 1.55, maxWidth: 640 }}>
            © 2026 7ohyea · British Columbia, Canada. Products are for laboratory and research use only and are not intended for human consumption, nor to diagnose, treat, cure, or prevent any disease.
          </p>
          <div style={{ display: 'flex', gap: 16 }}>
            <Link href="/terms" className="footer-link-sm" style={{ fontSize: 12.5, color: 'rgba(255,255,255,.58)', textDecoration: 'none' }}>Terms</Link>
            <Link href="/privacy" className="footer-link-sm" style={{ fontSize: 12.5, color: 'rgba(255,255,255,.58)', textDecoration: 'none' }}>Privacy</Link>
            <Link href="/contact" className="footer-link-sm" style={{ fontSize: 12.5, color: 'rgba(255,255,255,.58)', textDecoration: 'none' }}>Contact</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
