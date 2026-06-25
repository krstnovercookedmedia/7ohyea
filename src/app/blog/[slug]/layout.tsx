import type { Metadata } from 'next';

const POSTS: Record<string, { title: string; excerpt: string }> = {
  'what-is-7oh': { title: 'What is 7-hydroxymitragynine, really?', excerpt: 'The alkaloid behind the name 7OHYEA — what it is, how it differs from raw leaf, and why potency demands more care, not less.' },
  'start-low': { title: "Start low, go slow: a beginner's first week", excerpt: 'A practical, no-hype walkthrough of finding your floor before your ceiling.' },
  'read-coa': { title: 'How to actually read a certificate of analysis', excerpt: 'Alkaloid percentages, heavy-metal limits, microbial screens — decoded line by line.' },
  'kratom-sleep': { title: '7OH, rest, and recovery: what people report', excerpt: 'Why some reach for a low evening dose — and the honest limits of what we can claim.' },
  'tolerance': { title: 'Tolerance and rest days, explained', excerpt: 'How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest.' },
  'storage': { title: 'Storing botanicals so they actually last', excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." },
};

export async function generateMetadata({ params }: { params: { slug: string } }): Promise<Metadata> {
  const post = POSTS[params.slug];
  if (!post) return { title: 'Blog — 7OHYEA' };
  return {
    title: `${post.title} — 7OHYEA Blog`,
    description: post.excerpt,
    openGraph: {
      title: `${post.title} — 7OHYEA Blog`,
      description: post.excerpt,
      url: `https://7ohyea.com/blog/${params.slug}`,
    },
  };
}

export default function BlogPostLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
