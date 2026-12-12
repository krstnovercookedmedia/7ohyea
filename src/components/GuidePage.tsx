import Link from 'next/link';

/**
 * A short, server-rendered guide page: breadcrumb, H1, intro, a comparison
 * table, prose sections, and FAQs with matching FAQPage schema. Used by
 * /tablets-vs-powder and /compare-7oh-suppliers (added 2026-12-13).
 *
 * ⚠️ Facts only. Every sentence passed in must already be true on /shipping,
 * /7oh-powder, /legality or a product page (CLAUDE.md, "WHERE THE TESTING
 * ACTUALLY HAPPENS"): the powder is third-party tested, pressed tablets are
 * not tested separately, the powder COA is sent by email on request.
 */
export interface GuideFaq { q: string; a: string }
export interface GuideSection { h: string; body: React.ReactNode }
export interface GuideTable { caption: string; head: [string, string, string]; rows: [string, React.ReactNode, React.ReactNode][] }

export default function GuidePage({
  crumb, h1, intro, table, sections, faqs, slug,
}: {
  crumb: string; h1: string; intro: React.ReactNode; table: GuideTable;
  sections: GuideSection[]; faqs: GuideFaq[]; slug: string;
}) {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://7ohyea.ca/' },
        { '@type': 'ListItem', position: 2, name: crumb, item: `https://7ohyea.ca/${slug}` },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: faqs.map(f => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
    },
  ];
  const cell = { padding: '12px 14px', borderBottom: '1px solid var(--line)', verticalAlign: 'top' as const, fontSize: 15, lineHeight: 1.6 };
  return (
    <main className="wrap" style={{ paddingTop: 40, paddingBottom: 80 }}>
      {jsonLd.map((d, i) => (
        <script key={i} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(d) }} />
      ))}
      <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: 'var(--ink-3)', marginBottom: 18 }}>
        <Link href="/">Home</Link> <span aria-hidden="true">›</span>{' '}
        <span aria-current="page">{crumb}</span>
      </nav>
      <h1 className="display" style={{ fontSize: 36, lineHeight: 1.12, marginBottom: 14 }}>{h1}</h1>
      <div style={{ maxWidth: 760, fontSize: 16, lineHeight: 1.7, color: 'var(--ink-2)', marginBottom: 32 }}>{intro}</div>

      <div style={{ maxWidth: 900, overflowX: 'auto', marginBottom: 40 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 560 }}>
          <caption style={{ textAlign: 'left', fontSize: 13, color: 'var(--ink-3)', paddingBottom: 8 }}>{table.caption}</caption>
          <thead>
            <tr>
              {table.head.map(h => (
                <th key={h} scope="col" style={{ ...cell, textAlign: 'left', fontWeight: 700, background: 'var(--paper-2)' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map(([a, b, c]) => (
              <tr key={a}>
                <th scope="row" style={{ ...cell, textAlign: 'left', fontWeight: 600 }}>{a}</th>
                <td style={cell}>{b}</td>
                <td style={cell}>{c}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={{ maxWidth: 760, display: 'flex', flexDirection: 'column', gap: 32 }}>
        {sections.map(s => (
          <section key={s.h}>
            <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 10 }}>{s.h}</h2>
            <div style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)' }}>{s.body}</div>
          </section>
        ))}

        <section>
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 18 }}>Frequently asked questions</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
            {faqs.map(f => (
              <div key={f.q}>
                <h3 style={{ fontSize: 17, fontWeight: 700, marginBottom: 7 }}>{f.q}</h3>
                <p style={{ fontSize: 15.5, lineHeight: 1.7, color: 'var(--ink-2)', margin: 0 }}>{f.a}</p>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
