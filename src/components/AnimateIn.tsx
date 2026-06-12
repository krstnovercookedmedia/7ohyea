'use client';
import { useEffect, useRef, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  delay?: 0 | 1 | 2 | 3 | 4 | 5;
  className?: string;
  fade?: boolean; // fade only, no translate
}

export default function AnimateIn({ children, delay = 0, className = '', fade = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add('visible');
          obs.unobserve(el);
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const baseClass = fade ? 'animate-fade' : 'animate-in';
  const delayClass = delay > 0 ? `delay-${delay}` : '';

  return (
    <div ref={ref} className={`${baseClass} ${delayClass} ${className}`.trim()}>
      {children}
    </div>
  );
}
