import type { Metadata } from 'next';
import { Analytics } from '@vercel/analytics/react';
import './globals.css';
import ClientWrapper from '@/components/ClientWrapper';

export const metadata: Metadata = {
  title: { default: '7OHYEA — Research-Grade 7OH Tablets', template: '%s — 7OHYEA' },
  description: 'Lab-tested, research-grade 7-hydroxymitragynine in calibrated 15 mg, 30 mg, and 50 mg tablets. Independently verified purity. Ships domestically from British Columbia, Canada.',
  keywords: ['7-hydroxymitragynine', '7OH', 'research grade', 'lab tested', 'kratom alkaloid', 'British Columbia', 'Canada'],
  authors: [{ name: '7OHYEA' }],
  creator: '7OHYEA',
  metadataBase: new URL('https://7ohyea.com'),
  openGraph: {
    type: 'website',
    locale: 'en_CA',
    url: 'https://7ohyea.com',
    siteName: '7OHYEA',
    title: '7OHYEA — Research-Grade 7OH Tablets',
    description: 'Lab-tested 7-hydroxymitragynine in calibrated strengths. Independent COA with every batch. Ships from British Columbia.',
    images: [{ url: '/og-image.png', width: 1200, height: 630, alt: '7OHYEA — Research-Grade 7OH' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: '7OHYEA — Research-Grade 7OH Tablets',
    description: 'Lab-tested 7-hydroxymitragynine tablets. Ships from BC.',
    images: ['/og-image.png'],
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700;800&family=Space+Mono:wght@400;700&family=Cormorant+Garamond:ital,wght@1,500;1,600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <ClientWrapper>
          {children}
        </ClientWrapper>
        <Analytics />
      </body>
    </html>
  );
}
