/* ============================================================
   7OHYEA — Home / landing
   ============================================================ */

function NewsletterSignup() {
  const [email, setEmail] = useState("");
  const [done, setDone] = useState(false);
  const submit = (e) => {e.preventDefault();if (email.trim()) setDone(true);};
  return (
    <section className="wrap" style={{ padding: "80px 32px" }}>
      <div className="card" style={{
        padding: 0, overflow: "hidden", border: "none",
        background: "var(--forest)", color: "var(--on-accent)",
        display: "grid", gridTemplateColumns: "1.15fr .85fr", alignItems: "stretch"
      }}>
        <div style={{ padding: "48px 48px 50px" }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--sage-soft)" }}>Exclusive offers</span>
          <h2 className="display" style={{ fontSize: 32, margin: "16px 0 12px", maxWidth: 420 }}>Stay in the loop</h2>
          <p style={{ fontSize: 15.5, lineHeight: 1.6, opacity: .82, maxWidth: 440, marginBottom: 28 }}>
            Get updates on new drops, product news, exclusive offers, and important announcements from 7OHYEA.
          </p>
          {done ?
          <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 16, fontWeight: 600 }}>
              <span style={{ width: 30, height: 30, borderRadius: 99, background: "rgba(255,255,255,.18)", display: "grid", placeItems: "center" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
              </span>
              You're subscribed — watch your inbox.
            </div> :

          <form onSubmit={submit} style={{ display: "flex", gap: 10, flexWrap: "wrap", maxWidth: 460 }}>
              <input
              type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email here"
              style={{ flex: 1, minWidth: 220, padding: "14px 18px", fontFamily: "var(--sans)", fontSize: 15, border: "none", borderRadius: "var(--r-pill)", background: "rgba(255,255,255,.14)", color: "var(--on-accent)", outline: "none" }} />
            
              <button type="submit" className="btn" style={{ background: "var(--paper)", color: "rgb(255, 255, 255)" }}>Subscribe now</button>
            </form>
          }
          <p style={{ fontSize: 12, opacity: .6, marginTop: 16 }}>No spam. Unsubscribe anytime. Research use only.</p>
        </div>
        <div style={{ position: "relative", background: "var(--forest-deep)", display: "grid", placeItems: "center" }}>
          <PH tone="t2" ratio="1 / 1" label="newsletter — product flatlay" style={{ position: "absolute", inset: 0, borderRadius: 0, width: "100%", height: "100%" }} />
        </div>
      </div>
    </section>);

}

function Home({ go, addToCart }) {
  const S = SITE.home;
  const featured = PRODUCTS.filter((p) => ["berry-cherry-15", "blue-razz-30", "orange-50", "powder-7oh-93"].includes(p.id));
  return (
    <div className="rise">
      {/* ---------- HERO ---------- */}
      <section style={{ position: "relative", overflow: "hidden" }}>
        <div className="wrap" style={{ paddingTop: 36, paddingBottom: 64 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1.05fr .95fr", gap: 56, alignItems: "center" }}>
            <div>
              <span className="eyebrow" style={{ marginBottom: 22 }}>{S.eyebrow}</span>
              <h1 className="display" style={{ fontSize: "clamp(40px, 5vw, 64px)", lineHeight: 1.02, marginBottom: 22, whiteSpace: "pre-line" }}>
                {S.headline}
              </h1>
              <p style={{ fontSize: 18, lineHeight: 1.6, color: "var(--ink-2)", maxWidth: 460, marginBottom: 30 }}>
                {S.sub}
              </p>
              <div style={{ display: "flex", gap: 12, marginBottom: 34, flexWrap: "wrap" }}>
                <button className="btn btn-primary btn-lg" onClick={() => go("shop")}>{S.ctaPrimary}</button>
                <button className="btn btn-ghost btn-lg" onClick={() => go("learn")}>{S.ctaSecondary}</button>
              </div>
              <div style={{ display: "flex", gap: 26, flexWrap: "wrap" }}>
                {S.stats.map(({ n, l }) =>
                <div key={l}>
                    <div className="display" style={{ fontSize: 26, fontWeight: 700, color: "var(--forest)" }}>{n}</div>
                    <div style={{ fontSize: 13, color: "var(--ink-3)", maxWidth: 130 }}>{l}</div>
                  </div>
                )}
              </div>
            </div>
            <div style={{ position: "relative" }}>
              <PH tone="t2" ratio="4 / 5" label="hero — apothecary still life" style={{ borderRadius: "var(--r-xl)", boxShadow: "var(--sh-3)" }} />
              <div className="card" style={{
                position: "absolute", bottom: -22, left: -26, padding: "16px 18px",
                display: "flex", alignItems: "center", gap: 13, boxShadow: "var(--sh-2)", maxWidth: 250
              }}>
                <div style={{ width: 42, height: 42, borderRadius: 12, background: "var(--sage-tint)", display: "grid", placeItems: "center", flexShrink: 0 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5" /></svg>
                </div>
                <div>
                  <div style={{ fontSize: 13.5, fontWeight: 600 }}>{S.badgeTitle}</div>
                  <div style={{ fontSize: 12, color: "var(--ink-3)" }}>{S.badgeSub}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        {/* reassurance strip */}
        <div style={{ borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", background: "var(--card)" }}>
          <div className="wrap" style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)" }}>
            {SITE.reassurance.map((r, i) =>
            <div key={i} style={{ padding: "22px 22px 22px 0", borderLeft: i ? "1px solid var(--line-2)" : "none", paddingLeft: i ? 22 : 0 }}>
                <div style={{ fontSize: 14.5, fontWeight: 600, marginBottom: 4 }}>{r.k}</div>
                <div style={{ fontSize: 12.5, color: "var(--ink-3)", lineHeight: 1.45 }}>{r.v}</div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---------- POSITIONING ---------- */}
      <section className="wrap" style={{ padding: "80px 32px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 18 }}>
          <div className="card" style={{ padding: 38, background: "var(--forest)", color: "var(--on-accent)", border: "none" }}>
            <span className="mono" style={{ fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: "var(--sage-soft)" }}>{S.posEyebrow}</span>
            <h2 className="display" style={{ fontSize: 30, margin: "16px 0 14px", maxWidth: 360 }}>{S.posTitle}</h2>
            <p style={{ fontSize: 15.5, lineHeight: 1.65, color: "var(--on-accent)", opacity: .82, maxWidth: 420 }}>
              {S.posBody}
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 26, flexWrap: "wrap" }}>
              {S.posTags.map((tag) =>
              <span key={tag} className="tag" style={{ background: "rgba(255,255,255,.14)", color: "var(--on-accent)" }}>{tag}</span>
              )}
            </div>
          </div>
          <div style={{ display: "grid", gridTemplateRows: "1fr 1fr", gap: 18 }}>
            {[
            { t: "Every product carries its certificate", d: "Tap the COA on any item to see the exact 7OH content and purity, matched to your batch number — not a generic sample." },
            { t: "We meet you where you are", d: "Whether it's chronic pain, sleep, or stepping down from something heavier — start gentle, with a plan." }].
            map((b) =>
            <div key={b.t} className="card" style={{ padding: 28 }}>
                <h3 style={{ fontSize: 19, marginBottom: 8 }}>{b.t}</h3>
                <p style={{ fontSize: 14.5, color: "var(--ink-3)", lineHeight: 1.55 }}>{b.d}</p>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---------- FEATURED PRODUCTS ---------- */}
      <section className="wrap" style={{ paddingBottom: 30 }}>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", marginBottom: 28, gap: 20 }}>
          <div>
            <span className="eyebrow" style={{ marginBottom: 12 }}>Where most people start</span>
            <h2 className="display" style={{ fontSize: 32 }}>Considered picks</h2>
          </div>
          <button className="btn btn-ghost" onClick={() => go("shop")}>View all products →</button>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 20 }}>
          {featured.map((p) => <ProductCard key={p.id} p={p} onOpen={(id) => go("product", id)} onAdd={addToCart} />)}
        </div>
      </section>

      {/* ---------- DOSING TEASER ---------- */}
      <section className="wrap" style={{ padding: "70px 32px 10px" }}>
        <div className="card" style={{ padding: 0, overflow: "hidden", display: "grid", gridTemplateColumns: "1fr 1.1fr" }}>
          <div style={{ padding: "46px 44px" }}>
            <span className="eyebrow" style={{ marginBottom: 16 }}>{S.dosingEyebrow}</span>
            <h2 className="display" style={{ fontSize: 30, marginBottom: 14 }}>{S.dosingTitle}</h2>
            <p style={{ fontSize: 15.5, color: "var(--ink-2)", lineHeight: 1.6, marginBottom: 26, maxWidth: 420 }}>
              {S.dosingBody}
            </p>
            <button className="btn btn-dark" onClick={() => go("learn")}>{S.dosingCta}</button>
          </div>
          <div style={{ background: "var(--sage-tint)", padding: "40px 44px", display: "flex", flexDirection: "column", justifyContent: "center", gap: 12 }}>
            {SITE.learn.dosing.map((d, i) =>
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 16 }}>
                <span className="mono" style={{ width: 64, fontSize: 14, fontWeight: 700, color: "var(--forest-deep)" }}>{d.range}</span>
                <div style={{ flex: 1, height: 8, borderRadius: 99, background: "rgba(47,107,79,.14)", overflow: "hidden" }}>
                  <div style={{ width: `${(i + 1) * 24}%`, height: "100%", background: i === 3 ? "var(--warn)" : "var(--forest)", borderRadius: 99 }} />
                </div>
                <span style={{ width: 92, fontSize: 13, fontWeight: 600, color: i === 3 ? "var(--warn)" : "var(--ink-2)" }}>{d.label}</span>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ---------- NEWSLETTER ---------- */}
      <NewsletterSignup />
    </div>);

}

Object.assign(window, { Home, NewsletterSignup });