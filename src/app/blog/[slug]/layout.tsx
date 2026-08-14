import type { Metadata } from 'next';
import { absoluteUrl } from '@/lib/seo';

const POSTS: Record<string, { title: string; excerpt: string }> = {
  'what-is-7oh': { title: 'What is 7-hydroxymitragynine, really?', excerpt: 'The alkaloid behind the name 7OHYEA: what it is, how it differs from raw leaf, and why potency demands more care, not less.' },
  'start-low': { title: "Start low, go slow: a beginner's first week", excerpt: 'A practical, no-hype walkthrough of finding your floor before your ceiling.' },
  'read-coa': { title: 'How to actually read a certificate of analysis', excerpt: 'Alkaloid percentages, heavy-metal limits, microbial screens, decoded line by line.' },
  'kratom-sleep': { title: '7OH, rest, and recovery: what people report', excerpt: 'Why some reach for a low evening dose, and the honest limits of what we can claim.' },
  'tolerance': { title: 'Tolerance and rest days, explained', excerpt: 'How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.' },
  'storage': { title: 'Storing botanicals so they actually last', excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." },
};

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  // `params` is a Promise in Next 15+. Read synchronously it is undefined, so
  // POSTS[undefined] missed on EVERY article and each one fell back to the
  // generic "Blog" title with no description and no og:url. TypeScript accepted
  // it because the old signature declared the wrong shape.
  const { slug } = await params;
  const post = POSTS[slug];
  // Bare titles. The root layout applies `template: '%s — 7OHYEA'`, so anything
  // carrying the brand itself renders it twice — "… — 7OHYEA Blog — 7OHYEA".
  if (!post) return { title: 'Blog' };
  return {
    title: post.title,
    description: post.excerpt,
    openGraph: {
      // og:title is NOT templated, so it carries the brand on purpose.
      title: `${post.title} — 7OHYEA`,
      description: post.excerpt,
      url: absoluteUrl(`/blog/${slug}`),
    },
  };
}

export default function BlogPostLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
