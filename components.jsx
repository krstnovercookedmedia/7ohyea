/* ============================================================
   7OHYEA — Shared components
   ============================================================ */
const { useState, useEffect, useRef } = React;

/* ---------- Logo ---------- */
function Logo({ light, onClick }) {
  /* footer & age gate are dark in BOTH themes, so "light" must be a constant
     light tone — not var(--paper), which flips to charcoal in Restraint. */
  const LIGHT = "#efece1";
  const c = light ? LIGHT : "var(--ink)";
  return (
    <button onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 9 }} aria-label="7OHYEA home">
      <span style={{
        width: 26, height: 26, borderRadius: "50%",
        background: light ? LIGHT : "var(--forest)",
        display: "grid", placeItems: "center", flexShrink: 0
      }}>
        <span style={{
          width: 9, height: 9, borderRadius: "50%",
          background: light ? "var(--forest)" : "var(--paper)"
        }} />
      </span>
      <span className="display" style={{
        fontWeight: 700, fontSize: 21, letterSpacing: "-0.01em", color: c
      }}>7OH<span style={{ color: light ? "#b9c0d4" : "var(--forest)" }}>YEA</span></span>
    </button>);

}

/* ---------- Stars ---------- */
function Stars({ value, size = 13 }) {
  const full = Math.round(value);
  return (
    <span style={{ display: "inline-flex", gap: 1.5, color: "var(--clay)" }} aria-label={value + " out of 5"}>
      {[1, 2, 3, 4, 5].map((i) =>
      <svg key={i} width={size} height={size} viewBox="0 0 24 24"
      fill={i <= full ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6">
          <path d="M12 2.5l2.95 5.98 6.6.96-4.77 4.65 1.13 6.56L12 17.5l-5.9 3.1 1.13-6.56L2.45 9.44l6.6-.96z" strokeLinejoin="round" />
        </svg>
      )}
    </span>);

}

/* ---------- Placeholder image ---------- */
function PH({ tone = "t1", label, mark = "7OHYEA", style, ratio, img }) {
  if (img) {
    return (
      <div className={"ph " + tone} style={{ ...(ratio ? { aspectRatio: ratio } : {}), ...style, backgroundImage: "none" }}>
        <img src={img} alt={label || ""} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      </div>);

  }
  return (
    <div className={"ph " + tone} style={{ ...(ratio ? { aspectRatio: ratio } : {}), ...style }}>
      <div className="ph-mark"><span>{mark}</span></div>
      {label && <div className="ph-label">{label}</div>}
    </div>);

}

/* ---------- Strength dot label ---------- */
function StrengthTag({ strength }) {
  const s = STRENGTHS[strength] || STRENGTHS.mixed;
  if (!s.note) return null;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 7, fontSize: 12.5, color: "var(--ink-3)" }}>
      <span className={"dot " + s.dot} style={{ width: 9, height: 9, borderRadius: "50%" }} />
      {s.note}
    </span>);

}

/* ---------- Lab badge ---------- */
function LabBadge({ children }) {
  return (
    <span className="tag tag-lab">
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 3h6M10 3v6.5L5.2 17.6A2 2 0 007 20.6h10a2 2 0 001.8-3L14 9.5V3" />
      </svg>
      {children || "Lab tested"}
    </span>);

}

/* ---------- Product card ---------- */
function ProductCard({ p, onOpen, onAdd }) {
  const [added, setAdded] = useState(false);
  return (
    <article className="card" style={{ display: "flex", flexDirection: "column", overflow: "hidden", transition: "box-shadow .25s, transform .25s" }}
    onMouseEnter={(e) => {e.currentTarget.style.boxShadow = "var(--sh-2)";e.currentTarget.style.transform = "translateY(-3px)";}}
    onMouseLeave={(e) => {e.currentTarget.style.boxShadow = "none";e.currentTarget.style.transform = "none";}}>
      <div style={{ position: "relative", cursor: "pointer" }} onClick={() => onOpen(p.id)}>
        <PH tone={p.tone} ratio="4 / 3" label={p.form.toLowerCase()} img={p.img} />
        {p.badge &&
        <span style={{ position: "absolute", top: 12, left: 12 }} className="tag tag-ink">{p.badge}</span>
        }
        <span style={{ position: "absolute", top: 12, right: 12 }}><LabBadge /></span>
      </div>
      <div style={{ padding: "18px 18px 20px", display: "flex", flexDirection: "column", gap: 10, flex: 1 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
          <StrengthTag strength={p.strength} />
          <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, color: "var(--ink-3)" }}>
            <Stars value={p.rating} size={12} /> {p.rating}
          </span>
        </div>
        <div onClick={() => onOpen(p.id)} style={{ cursor: "pointer" }}>
          <h3 style={{ fontSize: 19, marginBottom: 3 }}>{p.name}</h3>
          <p style={{ fontSize: 13.5, color: "var(--ink-3)" }}>{p.sub}</p>
        </div>
        <div style={{ display: "flex", gap: 14, marginTop: 2, fontSize: 12, color: "var(--ink-3)" }} className="mono">
          <span>{p.mg}</span>
          <span style={{ color: "var(--line)" }}>·</span>
          <span>{p.count}</span>
        </div>
        <div style={{ flex: 1 }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 6 }}>
          <span style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
            <span className="display" style={{ fontSize: 22, fontWeight: 600, color: p.compareAt ? "var(--warn)" : "inherit" }}>${p.price.toFixed(2)}</span>
            {p.compareAt &&
            <span style={{ fontSize: 14, color: "var(--ink-3)", textDecoration: "line-through" }}>${p.compareAt.toFixed(2)}</span>
            }
          </span>
          <button className="btn btn-primary btn-sm" onClick={() => {onAdd(p.id);setAdded(true);setTimeout(() => setAdded(false), 1200);}}>
            {added ? "Added ✓" : "Add to cart"}
          </button>
        </div>
      </div>
    </article>);

}

/* ---------- Announcement banner ---------- */
function Banner() {
  if (!SITE.banner || !SITE.banner.enabled || !SITE.banner.text) return null;
  return (
    <div style={{ background: "var(--forest)", color: "var(--on-accent)", textAlign: "center", padding: "9px 16px", fontSize: 13.5, fontWeight: 500, letterSpacing: ".01em" }}>
      {SITE.banner.text}
    </div>);

}

/* ---------- Header ---------- */
function Header({ route, go, cartCount, onCart, user }) {
  const [scrolled, setScrolled] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const el = document.querySelector("#scrollroot");
    const onScroll = () => setScrolled((el ? el.scrollTop : window.scrollY) > 8);
    const t = el || window;
    t.addEventListener("scroll", onScroll);
    return () => t.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    if (!moreOpen) return;
    const close = () => setMoreOpen(false);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [moreOpen]);
  useEffect(() => { setMenuOpen(false); }, [route]);
  const nav = [
  { id: "shop", label: "Shop" },
  { id: "learn", label: "Handling & purity" },
  { id: "blog", label: "Blog" },
  { id: "about", label: "About" }];
  const moreLinks = [
  { id: "wholesale", label: "Wholesale inquiries" },
  { id: "shipping", label: "Shipping & returns" },
  { id: "partner", label: "Partner program" },
  { id: "contact", label: "Contact" },
  { id: "terms", label: "Terms & conditions" }];
  const isStaff = (typeof sessionStorage !== "undefined") && sessionStorage.getItem("7oh_admin_ok") === "1";

  return (
    <React.Fragment>
    <header style={{
      position: "sticky", top: 0, zIndex: 40,
      background: scrolled ? "var(--header-bg-scrolled)" : "transparent",
      backdropFilter: scrolled ? "saturate(1.2) blur(12px)" : "none",
      borderBottom: scrolled ? "1px solid var(--line)" : "1px solid transparent",
      transition: "background .3s, border-color .3s"
    }}>
      <div className="wrap" style={{ height: 72, display: "flex", alignItems: "center", gap: 28 }}>
        <Logo onClick={() => go("home")} />
        <nav className="header-nav" style={{ display: "flex", gap: 24, marginLeft: 14, alignItems: "center" }}>
          {nav.map((n) =>
          <button key={n.id} onClick={() => go(n.id)}
          style={{
            fontSize: 14.5, fontWeight: 500, padding: "6px 0",
            color: route === n.id ? "var(--forest)" : "var(--ink-2)",
            borderBottom: route === n.id ? "2px solid var(--forest)" : "2px solid transparent"
          }}>{n.label}</button>
          )}
          {/* More dropdown */}
          <div style={{ position: "relative" }} onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setMoreOpen(o => !o)}
              style={{
                fontSize: 14.5, fontWeight: 500, padding: "6px 0", display: "inline-flex", alignItems: "center", gap: 5,
                color: moreLinks.some(m => m.id === route) ? "var(--forest)" : "var(--ink-2)",
                borderBottom: moreLinks.some(m => m.id === route) ? "2px solid var(--forest)" : "2px solid transparent"
              }}>
              More
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" style={{ transform: moreOpen ? "rotate(180deg)" : "none", transition: "transform .2s" }}><path d="M6 9l6 6 6-6"/></svg>
            </button>
            {moreOpen && (
              <div className="card" style={{ position: "absolute", top: "calc(100% + 12px)", left: 0, minWidth: 220, padding: 8, boxShadow: "var(--sh-3)", zIndex: 60 }}>
                {moreLinks.map(m => (
                  <button key={m.id} onClick={() => { setMoreOpen(false); go(m.id); }}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: "9px 12px", borderRadius: "var(--r-sm)", fontSize: 14, fontWeight: 500, color: route === m.id ? "var(--forest)" : "var(--ink-2)" }}
                    onMouseEnter={e => e.currentTarget.style.background = "var(--sage-tint)"}
                    onMouseLeave={e => e.currentTarget.style.background = "transparent"}>{m.label}</button>
                ))}
                {isStaff && (
                  <React.Fragment>
                    <div style={{ height: 1, background: "var(--line)", margin: "6px 8px" }} />
                    <button onClick={() => { setMoreOpen(false); location.hash = "admin"; go("admin"); }}
                      style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", textAlign: "left", padding: "9px 12px", borderRadius: "var(--r-sm)", fontSize: 14, fontWeight: 500, color: "var(--ink-3)" }}
                      onMouseEnter={e => e.currentTarget.style.background = "var(--sage-tint)"}
                      onMouseLeave={e => e.currentTarget.style.background = "transparent"}>
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg>
                      Admin · staff
                    </button>
                  </React.Fragment>
                )}
              </div>
            )}
          </div>
        </nav>
        <button className="hamburger-btn" onClick={() => setMenuOpen(o => !o)} aria-label="Menu">
          {menuOpen ? (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
          ) : (
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M3 12h18M3 6h18M3 18h18"/></svg>
          )}
        </button>
        <div style={{ flex: 1 }} />
        <button onClick={() => go("learn")} className="chip static" style={{ background: "var(--sage-tint)", border: "none", color: "var(--forest-deep)", fontWeight: 600 }}>
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: "var(--forest)" }} /> 19+ only
        </button>
        <button onClick={() => go(user ? "account" : "login")} className="btn btn-ghost btn-sm" style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg>
          {user ? user.name.split(" ")[0] : "Sign in"}
        </button>
        <button className="btn btn-ghost btn-sm" onClick={onCart} style={{ position: "relative" }}>
          Cart
          <span style={{
            minWidth: 20, height: 20, padding: "0 5px", borderRadius: 99,
            background: cartCount ? "var(--forest)" : "var(--line)",
            color: cartCount ? "var(--paper)" : "var(--ink-3)",
            fontSize: 12, fontWeight: 700, display: "inline-grid", placeItems: "center"
          }} className="tnum">{cartCount}</span>
        </button>
      </div>
    </header>
    {menuOpen && (
      <div className="mobile-nav-overlay">
        {nav.map(n => (
          <button key={n.id} className="nav-item" onClick={() => { go(n.id); setMenuOpen(false); }}>
            {n.label}
          </button>
        ))}
        {moreLinks.map(m => (
          <button key={m.id} className="nav-item" style={{ color: "var(--ink-3)", fontSize: 16 }} onClick={() => { go(m.id); setMenuOpen(false); }}>
            {m.label}
          </button>
        ))}
        {isStaff && (
          <button className="nav-item" style={{ color: "var(--ink-4)", fontSize: 15 }} onClick={() => { location.hash = "admin"; go("admin"); setMenuOpen(false); }}>
            Admin · staff
          </button>
        )}
      </div>
    )}
    </React.Fragment>);

}

/* ---------- Footer ---------- */
function Footer({ go }) {
  return (
    <footer style={{ background: "var(--forest-darker)", color: "var(--sage-soft)", marginTop: 80 }}>
      <div className="wrap" style={{ padding: "64px 32px 36px" }}>
        <div className="grid-footer">
          <div>
            <Logo light onClick={() => go("home")} />
            <p style={{ marginTop: 16, fontSize: 14, lineHeight: 1.6, maxWidth: 300, color: "#b9c6b6" }}>
              {SITE.footer.tagline}
            </p>
          </div>
          {[
          { h: "Shop", items: [["All products", "shop"], ["7OH tablets", "shop"], ["Wholesale", "wholesale"], ["Shipping & returns", "shipping"]] },
          { h: "Learn", items: [["Handling & purity", "learn"], ["Legal status", "learn"], ["Blog", "blog"], ["About us", "about"]] },
          { h: "Company", items: [["Contact", "contact"], ["Partner program", "partner"], ["Terms & conditions", "terms"]] }].
          map((col) =>
          <div key={col.h}>
              <h4 style={{ fontSize: 13, fontFamily: "var(--mono)", letterSpacing: "0.1em", textTransform: "uppercase", color: "var(--sage)", marginBottom: 16 }}>{col.h}</h4>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {col.items.map(([label, dest]) =>
              <button key={label} onClick={() => go(dest)}
              style={{ textAlign: "left", fontSize: 14, color: "#cdd7c9" }}
              onMouseEnter={(e) => e.currentTarget.style.color = "var(--paper)"}
              onMouseLeave={(e) => e.currentTarget.style.color = "#cdd7c9"}>{label}</button>
              )}
              </div>
            </div>
          )}
        </div>
        <hr className="rule" style={{ margin: "40px 0 24px", background: "rgba(255,255,255,.12)" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 24 }}>
          <span style={{ fontSize: 12, fontFamily: "var(--mono)", letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--sage)" }}>We accept</span>
          {["Interac e-Transfer", "Visa", "Mastercard", "Amex", "Debit"].map(m => (
            <span key={m} style={{ fontSize: 12, fontWeight: 600, color: "#cdd7c9", padding: "5px 11px", border: "1px solid rgba(255,255,255,.16)", borderRadius: 6 }}>{m}</span>
          ))}
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 16, fontSize: 12.5, color: "#9fb09c" }}>
          <span>{SITE.footer.legal}</span>
          <span className="mono">{SITE.footer.notice}</span>
        </div>
      </div>
    </footer>);

}

/* ---------- Age gate ---------- */
function AgeGate({ onPass }) {
  const [leaving, setLeaving] = useState(false);
  return (
    <div style={{
      position: "fixed", inset: 0, zIndex: 100,
      background: "var(--forest-darker)", color: "var(--paper)",
      display: "grid", placeItems: "center", padding: 24,
      opacity: leaving ? 0 : 1, transition: "opacity .45s"
    }}>
      <div className="rise" style={{ maxWidth: 460, textAlign: "center" }}>
        <div style={{ display: "inline-flex", marginBottom: 26 }}><Logo light /></div>
        <h2 className="display" style={{ fontSize: 34, lineHeight: 1.1, marginBottom: 16 }}>A few honest things first.</h2>
        <p style={{ fontSize: 15.5, lineHeight: 1.65, color: "#cdd7c9", marginBottom: 14 }}>
          You must be <strong style={{ color: "var(--paper)" }}>19 or older</strong> to enter. Our 7OH tablets are sold for laboratory and research use — not medicine, and not for recreational misuse.
        </p>
        <p style={{ fontSize: 13.5, lineHeight: 1.6, color: "#9fb09c", marginBottom: 30 }}>
          We ship within Canada only, and 7OH isn't legal everywhere. By entering you confirm it's legal where you live and that you'll use it responsibly.
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn btn-lg" style={{ background: "var(--paper)", color: "var(--forest-darker)" }}
          onClick={() => {setLeaving(true);setTimeout(onPass, 420);}}>I'm 19 or older — enter</button>
          <a className="btn btn-lg" href="https://www.google.com" style={{ border: "1px solid rgba(255,255,255,.25)", color: "var(--paper)" }}>Leave</a>
        </div>
      </div>
    </div>);

}

Object.assign(window, { Logo, Stars, PH, StrengthTag, LabBadge, ProductCard, Header, Footer, AgeGate, Banner });
