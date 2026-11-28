'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import ErrorBoundary from '@/components/ErrorBoundary';
import AnimateIn from '@/components/AnimateIn';
import Image from 'next/image';
import { blogImage } from '@/lib/blogImages';
import { blogCategories, categoriesAreUseful, ALL_CATS } from '@/lib/blogCats';
import { sortPosts, BLOG_SORTS, type BlogSort } from '@/lib/blogSort';
import { BLOG_VIEWS, readBlogView, writeBlogView, type BlogView } from '@/lib/blogView';
import { POSTS_PER_PAGE, clampPage, pageCount, pageHref, pageNumbers, pageSlice } from '@/lib/blogPaging';
import { subscribeToNewsletter } from '@/lib/newsletterClient';

export type Post = { id: string; title: string; cat: string; read: string; date: string; tone: string; excerpt: string; featured?: boolean; img?: string };

/**
 * The little glyph inside a layout button.
 *
 * `aria-hidden`, and the button says "Tiles" / "List" in text beside it — the
 * icon adds nothing a screen reader needs, and naming it would make the button
 * announce its shape twice.
 */
function ViewIcon({ kind }: { kind: BlogView }) {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="currentColor" aria-hidden="true" style={{ flexShrink: 0 }}>
      {kind === 'tiles' ? (
        <>
          <rect x="0" y="0" width="6" height="6" rx="1.2" />
          <rect x="8" y="0" width="6" height="6" rx="1.2" />
          <rect x="0" y="8" width="6" height="6" rx="1.2" />
          <rect x="8" y="8" width="6" height="6" rx="1.2" />
        </>
      ) : (
        <>
          <rect x="0" y="1" width="14" height="2.2" rx="1.1" />
          <rect x="0" y="5.9" width="14" height="2.2" rx="1.1" />
          <rect x="0" y="10.8" width="14" height="2.2" rx="1.1" />
        </>
      )}
    </svg>
  );
}

/**
 * The blog index's interactive half: category chips, the sort control and the
 * newsletter form.
 *
 * The ARTICLES arrive as a prop from the server component, they are not fetched
 * here. That is the whole point of the split — this page used to hold them in
 * state and fetch them in an effect, so the HTML a crawler received listed no
 * articles and carried no links to any of them. For 39 imported posts the index
 * is the main internal path to every one, so an empty listing costs more than
 * the page itself.
 *
 * `loadFailed` is passed separately because an empty blog and an unreachable
 * database look identical in an empty array, and they must not read the same to
 * a visitor.
 */
export default function BlogIndex({ posts, loadFailed, initialPage = 1 }: { posts: Post[]; loadFailed: boolean; initialPage?: number }) {
  const [cat, setCatState] = useState(ALL_CATS);
  const [sort, setSortState] = useState<BlogSort>('featured');
  // Seeded from `?page=`, which the server already clamped, so the page a
  // crawler is served and the page React renders are the same one.
  const [page, setPage] = useState(initialPage);
  // Starts at the server-rendered layout, then adopts a remembered choice after
  // mount. Reading localStorage in the initialiser instead would render one
  // layout on the server and a different one on the client, which React 19
  // treats as a hydration error rather than a preference.
  const [view, setView] = useState<BlogView>('tiles');
  const [nlEmail, setNlEmail] = useState('');
  const [nlDone, setNlDone] = useState(false);
  const [nlLoading, setNlLoading] = useState(false);
  const [nlError, setNlError] = useState('');

  useEffect(() => {
    const stored = readBlogView();
    if (stored) setView(stored);
  }, []);

  const chooseView = (v: BlogView) => {
    setView(v);
    writeBlogView(v);
  };

  // Filtering or re-sorting rebuilds the list under the reader, so page 4 of the
  // old list is a meaningless place to land — usually an empty grid, since most
  // categories don't have four pages. Both setters reset to the top.
  const setCat = (c: string) => { setCatState(c); setPage(1); };
  const setSort = (s: BlogSort) => { setSortState(s); setPage(1); };

  /**
   * Move to a page without a navigation.
   *
   * The pager's buttons are real <Link>s to /blog?page=N — that is what a
   * crawler follows to reach the articles listed on pages 2–4, and what someone
   * gets if they open one in a new tab. For a plain click we handle it here
   * instead: a filter or sort the reader chose lives only in React state, and a
   * real navigation would throw it away and drop them back on the unfiltered
   * list.
   *
   * The URL is only rewritten when nothing is filtered or re-sorted, because
   * only then does /blog?page=N actually describe what is on screen. Sharing a
   * link that shows the reader something else is worse than a stale URL.
   */
  const goToPage = (n: number, e?: React.MouseEvent) => {
    // Let modified clicks (new tab, new window, middle click) do their normal
    // thing — intercepting those is how a link stops behaving like a link.
    if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0)) return;
    e?.preventDefault();
    setPage(n);
    if (cat === ALL_CATS && sort === 'featured') {
      try { window.history.replaceState(null, '', pageHref(n)); } catch {}
    }
    // Paging with the grid scrolled past leaves the reader mid-list looking at
    // ten different posts with no indication anything moved.
    document.getElementById('blog-posts')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const subscribeNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nlEmail.trim()) return;
    setNlLoading(true);
    setNlError('');
    // The shared signup path (2026-11-28): it reads the response, so a failed
    // save is reported instead of showing the tick regardless (which this box
    // used to do), and it fires the GA4 signup event like every other form.
    const r = await subscribeToNewsletter(nlEmail, 'blog');
    if (r.ok) setNlDone(true);
    else setNlError(r.error);
    setNlLoading(false);
  };

  const feat = posts.find(p => p.featured) ?? posts[0];
  // Derived from the posts, not hardcoded — see src/lib/blogCats.ts. A category
  // the admin invents gets a chip; one nobody uses doesn't.
  const cats = blogCategories(posts);
  // Hidden entirely while every post shares one category — see blogCats.ts. All
  // 39 imported articles are "General", so the row was two chips selecting the
  // same 38 posts and a badge on every card that told the reader nothing. It
  // comes back on its own the moment a post is given a real category in /admin.
  const showCats = categoriesAreUseful(posts);
  // The chips are re-derived when the real posts land, so a selection made
  // against the placeholder list can stop existing. Falling back to All beats
  // showing an empty grid with no lit chip to explain it — and with no chips on
  // screen there is no way to have chosen anything but All.
  const active = showCats && cats.includes(cat) ? cat : ALL_CATS;
  // Sorted after filtering, so the count beside the control describes what is
  // on screen. 'featured' is the untouched sort_order the admin set, and stays
  // the default — adding this control must not silently rearrange a page
  // somebody curated by hand.
  const rest = sortPosts(
    posts.filter(p => !p.featured && (active === ALL_CATS || p.cat === active)),
    sort,
  );

  // Clamped again here, not just on the server. A category chip can shrink the
  // list from four pages to one while the reader is on page 3, and the reset
  // above only covers changes made through the setters — `initialPage` arrives
  // from a URL somebody may have shared before a post was unpublished.
  const totalPages = pageCount(rest.length);
  const current = clampPage(page, rest.length);
  const shown = pageSlice(rest, current);
  const firstOnPage = rest.length === 0 ? 0 : (current - 1) * POSTS_PER_PAGE + 1;
  const lastOnPage = firstOnPage + shown.length - 1;

  return (
    <div className="rise">
      {/* Hero */}
      <section style={{ borderBottom: '1px solid var(--line)', background: 'var(--card)' }}>
        <div className="wrap" style={{ padding: '48px 32px 44px' }}>
          <AnimateIn>
            <span className="mono" style={{ fontSize: 12, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--forest)' }}>Blog</span>
          </AnimateIn>
          <AnimateIn delay={1}>
            <h1 className="display" style={{ fontSize: 'clamp(34px,4.2vw,52px)', lineHeight: 1.04, margin: '16px 0 0', maxWidth: 720 }}>
              Notes on 7OH, kratom alkaloids and lab work.
            </h1>
          </AnimateIn>
          <AnimateIn delay={2}>
            <p style={{ fontSize: 17, lineHeight: 1.6, color: 'var(--ink-3)', maxWidth: 560, marginTop: 16 }}>
              Plain-spoken writing about kratom and 7OH: the science, lab handling and storage, testing and sourcing, and the transparency the category usually skips.
            </p>
          </AnimateIn>
        </div>
      </section>

      {/* Featured — absent when there are no posts. `feat` is undefined then,
          and reading feat.id threw, which in a client component takes the whole
          page down rather than just this card. */}
      {feat && (
      <section className="wrap" style={{ padding: '48px 32px 0' }}>
        <AnimateIn>
        <Link href={`/blog/${feat.id}`} style={{ textDecoration: 'none' }}>
          <article className="card product-card-hover grid-blog-featured" style={{
            overflow: 'hidden', cursor: 'pointer',
            transition: 'box-shadow .25s, transform 0.25s cubic-bezier(0.16, 1, 0.3, 1)',
          }}
          onMouseEnter={e => {
            (e.currentTarget as HTMLElement).style.boxShadow = '0 12px 40px var(--amber-glow, rgba(232,129,58,0.18)), 0 4px 12px rgba(0,0,0,0.3)';
            (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)';
          }}
          onMouseLeave={e => {
            (e.currentTarget as HTMLElement).style.boxShadow = 'none';
            (e.currentTarget as HTMLElement).style.transform = 'none';
          }}
          >
            <div style={{ position: 'relative', minHeight: 320, overflow: 'hidden' }}>
              <Image src={blogImage(feat.id, feat.img)} alt="" fill sizes="(max-width: 900px) 100vw, 50vw" style={{ objectFit: 'cover' }} />
            </div>
            <div style={{ padding: '40px 38px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16 }}>
                {showCats && <span className="tag tag-lab">{feat.cat}</span>}
                <span style={{ fontSize: 12.5, color: 'var(--ink-4)' }} className="mono">{feat.date} · {feat.read}</span>
              </div>
              <h2 className="display" style={{ fontSize: 30, lineHeight: 1.1, marginBottom: 12 }}>{feat.title}</h2>
              <p style={{ fontSize: 15.5, color: 'var(--ink-2)', lineHeight: 1.6, marginBottom: 22 }}>{feat.excerpt}</p>
              <span className="btn btn-primary btn-sm" style={{ alignSelf: 'flex-start' }}>Read article →</span>
            </div>
          </article>
        </Link>
        </AnimateIn>
      </section>
      )}

      {/* Filters + grid. The whole block is dropped when there is nothing to
          filter — a row of category chips above an empty grid reads as a bug. */}
      {posts.length > 0 && (
      <section id="blog-posts" className="wrap" style={{ padding: '36px 32px 0', scrollMarginTop: 84 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', marginBottom: 26 }}>
          {/* The wrapper stays even with no chips in it: the row is
              space-between, and dropping the first child pulls the count, the
              layout toggle and the sort control over to the left. */}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {showCats && cats.map(c => (
              <button key={c} className={'chip' + (active === c ? ' active' : '')} onClick={() => setCat(c)}>{c}</button>
            ))}
          </div>
          {/* Same shape as the shop's control, so the two pages behave alike. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            {/* "11–20 of 38" rather than a bare total, so the pager below has
                something to be consistent with and the reader can tell where
                they are in a list they can no longer see all of. */}
            <span style={{ fontSize: 13, color: 'var(--ink-3)' }}>
              {totalPages > 1
                ? `${firstOnPage}–${lastOnPage} of ${rest.length}`
                : `${rest.length} ${rest.length === 1 ? 'post' : 'posts'}`}
            </span>
            {/* Buttons rather than a second <select>: there are two options and
                the current one should be visible without opening anything.
                `aria-pressed` (not `aria-current`) because this is a toggle,
                and each button carries its label as text so the icon is purely
                decorative. */}
            <div role="group" aria-label="Article layout" style={{ display: 'flex', gap: 6 }}>
              {BLOG_VIEWS.map(v => (
                <button
                  key={v.value}
                  type="button"
                  className={'chip' + (view === v.value ? ' active' : '')}
                  aria-pressed={view === v.value}
                  onClick={() => chooseView(v.value)}
                >
                  <ViewIcon kind={v.value} />
                  {v.label}
                </button>
              ))}
            </div>
            <label htmlFor="blog-sort" className="sr-only">Sort posts</label>
            <select
              id="blog-sort"
              value={sort}
              onChange={e => setSort(e.target.value as BlogSort)}
              style={{
                fontFamily: 'var(--sans)', fontSize: 14, padding: '9px 14px', borderRadius: 99,
                border: '1px solid var(--line)', background: 'var(--card)', color: 'var(--ink)', cursor: 'pointer',
              }}
            >
              {BLOG_SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
        </div>
        <ErrorBoundary>
        {/* One list, two shapes. Both branches map the same `rest` array to the
            same hrefs — the toggle changes CSS and how much of each post is
            shown, never which posts exist. */}
        {view === 'list' ? (
          <div className="blog-list">
            {shown.map(p => (
              <Link key={p.id} href={`/blog/${p.id}`} style={{ textDecoration: 'none' }}>
                <article className="card product-card-hover blog-list-row">
                  <div className="blog-list-thumb">
                    <Image src={blogImage(p.id, p.img)} alt="" fill sizes="(max-width: 640px) 110px, 200px" style={{ objectFit: 'cover' }} />
                  </div>
                  <div className="blog-list-body">
                    <div className="blog-list-meta">
                      {showCats && <span className="tag tag-lab">{p.cat}</span>}
                      <span className="mono" style={{ fontSize: 12, color: 'var(--ink-4)' }}>{p.date} · {p.read}</span>
                    </div>
                    <h3 className="blog-list-title">{p.title}</h3>
                    <p className="blog-list-excerpt">{p.excerpt}</p>
                  </div>
                </article>
              </Link>
            ))}
          </div>
        ) : (
        <div className="grid-blog-posts">
          {shown.map(p => (
            <Link key={p.id} href={`/blog/${p.id}`} style={{ textDecoration: 'none' }}>
              <article className="card product-card-hover" style={{
                overflow: 'hidden', cursor: 'pointer', display: 'flex', flexDirection: 'column',
                transition: 'transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.25s cubic-bezier(0.16, 1, 0.3, 1)', height: '100%',
              }}
              >
                <div style={{ position: 'relative', aspectRatio: '3/2', overflow: 'hidden' }}>
                  <Image src={blogImage(p.id, p.img)} alt="" fill sizes="(max-width: 700px) 100vw, 33vw" style={{ objectFit: 'cover' }} />
                </div>
                <div style={{ padding: '20px 20px 22px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                  <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 10 }}>
                    {showCats && <span className="tag tag-lab">{p.cat}</span>}
                    <span style={{ fontSize: 12, color: 'var(--ink-4)' }} className="mono">{p.read}</span>
                  </div>
                  <h3 style={{ fontSize: 18.5, lineHeight: 1.15, marginBottom: 8 }}>{p.title}</h3>
                  <p style={{ fontSize: 13.5, color: 'var(--ink-3)', lineHeight: 1.5, flex: 1 }}>{p.excerpt}</p>
                  <span style={{ fontSize: 13, color: 'var(--forest)', fontWeight: 600, marginTop: 14 }}>Read →</span>
                </div>
              </article>
            </Link>
          ))}
        </div>
        )}
        </ErrorBoundary>

        {/* Pager. Every control is a real <Link> to /blog?page=N, which the
            server renders for itself — that is how a crawler (and anyone who
            opens one in a new tab) reaches the articles listed on pages 2–4.
            goToPage intercepts the plain click so an active filter survives. */}
        {totalPages > 1 && (
          <nav className="blog-pager" aria-label="Article pages">
            <Link
              href={pageHref(current - 1)}
              className="blog-pager-btn"
              aria-label="Previous page"
              aria-disabled={current === 1}
              tabIndex={current === 1 ? -1 : undefined}
              onClick={e => (current === 1 ? e.preventDefault() : goToPage(current - 1, e))}
            >
              ← Prev
            </Link>
            {pageNumbers(current, totalPages).map((n, i) =>
              n === 0 ? (
                // Not a button, and not announced: it stands for the pages the
                // control isn't showing, which is nothing to navigate to.
                <span key={`gap-${i}`} className="blog-pager-gap" aria-hidden="true">…</span>
              ) : (
                <Link
                  key={n}
                  href={pageHref(n)}
                  className={'blog-pager-btn' + (n === current ? ' active' : '')}
                  aria-label={`Page ${n}`}
                  aria-current={n === current ? 'page' : undefined}
                  onClick={e => goToPage(n, e)}
                >
                  {n}
                </Link>
              ),
            )}
            <Link
              href={pageHref(current + 1)}
              className="blog-pager-btn"
              aria-label="Next page"
              aria-disabled={current === totalPages}
              tabIndex={current === totalPages ? -1 : undefined}
              onClick={e => (current === totalPages ? e.preventDefault() : goToPage(current + 1, e))}
            >
              Next →
            </Link>
          </nav>
        )}
      </section>
      )}

      {/* Nothing to show. Two different reasons, and telling them apart matters:
          an empty blog is a state the owner chose in /admin, while a failed
          fetch is a fault the reader can retry. The newsletter card below still
          renders in both cases, so the page is never a dead end. */}
      {posts.length === 0 && (
        <section className="wrap" style={{ padding: '56px 32px 0' }}>
          <div className="card" style={{ padding: '44px 38px', textAlign: 'center' }}>
            <h2 className="display" style={{ fontSize: 22, marginBottom: 10 }}>
              {loadFailed ? "We couldn't load the articles." : 'No articles yet.'}
            </h2>
            <p style={{ fontSize: 15, color: 'var(--ink-3)', lineHeight: 1.6, maxWidth: 460, margin: '0 auto 22px' }}>
              {loadFailed
                ? 'Something went wrong fetching them. Refresh the page to try again.'
                : 'New writing is on the way. In the meantime, Handling & Purity covers what 7OH is, how to store it, and how to read a batch report.'}
            </p>
            {!loadFailed && (
              <Link href="/learn" className="btn btn-primary btn-sm" style={{ textDecoration: 'none' }}>
                Handling &amp; Purity →
              </Link>
            )}
          </div>
        </section>
      )}

      {/* Newsletter */}
      <section className="wrap" style={{ padding: '56px 32px 0' }}>
        <AnimateIn>
        <div className="card blog-newsletter" style={{ padding: '38px 40px', background: 'var(--forest)', color: 'var(--paper)', border: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
          <div style={{ maxWidth: 440 }}>
            {/* Owner, 2026-11-28: "Responsible-use notes" read as dosing advice. */}
            <h3 className="display" style={{ fontSize: 24, marginBottom: 8 }}>New flavours, restocks and COA updates.</h3>
            <p style={{ fontSize: 14.5, color: '#c7ccd4', lineHeight: 1.55 }}>One email when there&apos;s something new. Unsubscribe any time.</p>
            {nlError && <p role="alert" style={{ fontSize: 13.5, color: '#fff', fontWeight: 600, marginTop: 8 }}>{nlError}</p>}
          </div>
          {nlDone ? (
            <p style={{ fontSize: 15, fontWeight: 600, color: 'var(--sage-soft)' }}>You&apos;re subscribed. Thanks!</p>
          ) : (
            <form onSubmit={subscribeNewsletter} className="blog-newsletter-form" style={{ display: 'flex', gap: 10, flex: 1, minWidth: 280, maxWidth: 420 }}>
              {/* minWidth: 0 is load-bearing. `flex: 1` implies `min-width: auto`,
                  so the input refuses to shrink below its intrinsic width (~20
                  characters) and pushes the Subscribe button past the card's
                  edge — at 360px the button rendered as "Subscrib". The card
                  already has a mobile rule dropping its padding; that wasn't
                  enough on its own. */}
              {/* Same well as the home page's box — see --forest-well in
                  globals.css. A white alpha here reads as faded red too, and
                  this is the same control on a different page. */}
              <input type="email" required value={nlEmail} onChange={e => setNlEmail(e.target.value)} placeholder="you@email.com" className="field-on-red" style={{ flex: 1, minWidth: 0, padding: '13px 16px', fontFamily: 'var(--sans)', fontSize: 14.5, border: '1px solid var(--forest-well-line)', borderRadius: 'var(--r-pill)', background: 'var(--forest-well)', color: 'var(--paper)', outline: 'none' }} />
              <button type="submit" className="btn" style={{ background: 'var(--paper)', color: 'var(--forest)', fontWeight: 700 }} disabled={nlLoading}>{nlLoading ? '…' : 'Subscribe'}</button>
            </form>
          )}
        </div>
        </AnimateIn>
      </section>
    </div>
  );
}
