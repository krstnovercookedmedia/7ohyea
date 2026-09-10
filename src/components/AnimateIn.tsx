'use client';
import { useEffect, useRef, useState, ReactNode } from 'react';

interface Props {
  children: ReactNode;
  delay?: 0 | 1 | 2 | 3 | 4 | 5;
  className?: string;
  fade?: boolean; // fade only, no translate
}

/**
 * Reveals its children when they scroll into view.
 *
 * 🔴 IT MUST FAIL VISIBLE. `.animate-in` starts at `opacity: 0`, so anything
 * that stops this component from adding `visible` leaves real content invisible
 * while still occupying its full height — which reads as a huge blank gap in
 * the middle of the page, not as a broken animation. That was reported on the
 * home page: Top Picks showed two products and then ~630px of nothing, because
 * the second row never got the class.
 *
 * An IntersectionObserver callback is not guaranteed to arrive. It is async and
 * can be skipped by a phone's scrolling-screenshot capture (which jumps the
 * scroll position faster than callbacks are delivered), by a restored scroll
 * position on a back-navigation, and by an element that never quite meets the
 * threshold. Every one of those is a page that looks broken.
 *
 * So there are three ways to become visible and only the first is the pretty
 * one:
 *   1. the observer fires — the intended path, with the transition;
 *   2. the element is already on screen at mount — checked synchronously, which
 *      also removes the flicker on above-the-fold content;
 *   3. a passive scroll/resize listener re-checks the same geometry, so anything
 *      the visitor has actually scrolled to becomes visible whether or not the
 *      observer ever spoke.
 *
 * ⚠️ The backstop is NOT a plain timer, and the first version of this was.
 * A 4s unconditional reveal does guarantee the content, but it also reveals
 * everything below the fold four seconds after load — measured: 19 of 19
 * wrappers visible while 4 of them were still more than two screens down. That
 * silently turns the whole scroll animation off. The backstop has to answer
 * "is this on screen?", which is the same question the observer answers, not
 * "has enough time passed?".
 *
 * 🔴 `visible` is REACT STATE, not `classList.add`, and that is the fourth way
 * this component has managed to leave content invisible. It used to add the
 * class straight to the DOM node — which React does not know about, and which
 * React therefore destroys the next time it writes `className` on that element
 * for any other reason. On the home page that reason is the `delay` prop: Top
 * Picks renders the seeded catalogue first, reveals, and then swaps in the
 * owner's real picks when /api/products lands. A product that survives the swap
 * at a DIFFERENT INDEX gets a new `delay-N`, React rewrites the whole attribute,
 * `visible` goes with it, and the effect's `[]` deps mean nothing ever puts it
 * back. Reported by the client as blank spots on the home page that could still
 * be clicked, right after changing Top Picks in /admin, and reproduced by
 * `scratchpad/verify-picks-visible.js`.
 * ⚠️ So never reach for `el.classList` here again: anything React renders on
 * the same element has to be something React itself is holding.
 */

export default function AnimateIn({ children, delay = 0, className = '', fade = false }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  // Mirrors `shown` for the effect, which closes over the mount render. Also
  // makes reveal() idempotent, so the scroll backstop cannot re-render on
  // every frame after the element is already up.
  const shownRef = useRef(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const reveal = () => {
      if (shownRef.current) return;
      shownRef.current = true;
      setShown(true);
    };

    // Someone who has asked for less motion gets the content, immediately, and
    // none of the machinery below.
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      reveal();
      return;
    }

    // Already on screen at mount. Checked before observing rather than relying
    // on the observer's initial callback, so above-the-fold content is never
    // hidden for even one frame.
    const box = el.getBoundingClientRect();
    if (box.top < window.innerHeight && box.bottom > 0) {
      reveal();
      return;
    }

    // No IntersectionObserver at all (old browser, some in-app webviews): show
    // everything rather than nothing.
    if (typeof IntersectionObserver === 'undefined') {
      reveal();
      return;
    }

    const obs = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          reveal();
          obs.unobserve(el);
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' }
    );
    obs.observe(el);

    // Backstop. Cheap — one rAF-coalesced geometry read per scroll — and it
    // stops itself the moment the element is shown, by either path.
    let queued = false;
    const check = () => {
      queued = false;
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight && r.bottom > 0) { reveal(); stop(); }
    };
    const onScroll = () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(check);
    };
    const stop = () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    return () => { obs.disconnect(); stop(); };
  }, []);

  const baseClass = fade ? 'animate-fade' : 'animate-in';
  const delayClass = delay > 0 ? `delay-${delay}` : '';

  return (
    <div
      ref={ref}
      className={`${baseClass} ${delayClass} ${shown ? 'visible' : ''} ${className}`
        .replace(/\s+/g, ' ')
        .trim()}
    >
      {children}
    </div>
  );
}
