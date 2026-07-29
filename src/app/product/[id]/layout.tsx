import { getProductById } from '@/lib/productsServer';
import type { Metadata } from 'next';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = await getProductById(id);
  if (!p) return { title: 'Product — 7OHYEA' };
  return {
    title: `${p.name} — 7OHYEA`,
    description: p.blurb,
    openGraph: {
      title: `${p.name} — 7OHYEA`,
      description: p.blurb,
      url: `https://7ohyea.com/product/${p.id}`,
      images: p.img ? [{ url: `https://7ohyea.com${p.img}` }] : [],
    },
  };
}

export default function ProductLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
