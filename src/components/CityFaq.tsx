'use client';

import { useState } from 'react';
import type { CityFaq } from '@/lib/cities';

export default function CityFaqAccordion({ items }: { items: CityFaq[] }) {
  const [open, setOpen] = useState<number>(-1);
  return (
    <div style={{ maxWidth: 760, margin: '0 auto' }}>
      {items.map((f, i) => (
        <div key={i} style={{ borderBottom: '1px solid var(--line)' }}>
          <button
            onClick={() => setOpen(open === i ? -1 : i)}
            style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, padding: '20px 0', textAlign: 'left', background: 'none' }}
          >
            <span style={{ fontSize: 16, fontWeight: 600 }}>{f.q}</span>
            <span style={{
              width: 28, height: 28, borderRadius: '50%', border: '1px solid var(--line)',
              display: 'grid', placeItems: 'center', flexShrink: 0, fontSize: 18, color: 'var(--forest)',
              transform: open === i ? 'rotate(45deg)' : 'none', transition: 'transform .25s',
            }}>+</span>
          </button>
          <div style={{ maxHeight: open === i ? 400 : 0, overflow: 'hidden', transition: 'max-height .3s ease' }}>
            <p style={{ fontSize: 14.5, color: 'var(--ink-3)', lineHeight: 1.65, paddingBottom: 22, maxWidth: 640 }}>{f.a}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
