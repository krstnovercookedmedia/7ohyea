/* ============================================================
   7OHYEA — Shop listing + Product detail
   ============================================================ */

function Shop({ go, addToCart }) {
  const [cat, setCat] = useState("all");
  const [strength, setStrength] = useState("all");
  const [sort, setSort] = useState("featured");

  let list = PRODUCTS.filter(p => (cat === "all" || p.cat === cat) && (strength === "all" || p.strength === strength));
  if (sort === "low") list = [...list].sort((a,b) => a.price - b.price);
  if (sort === "high") list = [...list].sort((a,b) => b.price - a.price);
  if (sort === "rated") list = [...list].sort((a,b) => b.rating - a.rating);

  const strengthFilters = [
    { id: "all", label: "All strengths", dot: null },
    { id: "s15", label: "15 mg", dot: "vein-green" },
    { id: "s30", label: "30 mg", dot: "vein-gold" },
    { id: "s50", label: "50 mg", dot: "vein-red" },
    { id: "pure", label: "Powder", dot: "vein-gold" },
  ];

  return (
    <div className="rise">
      {/* header band */}
      <section style={{ background: "var(--card)", borderBottom: "1px solid var(--line)" }}>
        <div className="wrap" style={{ padding: "44px 32px 40px" }}>
          <span className="eyebrow" style={{ marginBottom: 14 }}>The shop</span>
          <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, flexWrap: "wrap" }}>
            <h1 className="display" style={{ fontSize: 40, maxWidth: 520 }}>Lab-tested, research-grade 7OH — calibrated for your studies.</h1>
            <p style={{ fontSize: 14.5, color: "var(--ink-3)", maxWidth: 280, lineHeight: 1.55 }}>
          Every item links to its certificate of analysis. Filter by strength or format to match your protocol.
            </p>
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: "30px 32px 40px" }}>
        {/* controls */}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
          {CATEGORIES.map(c => (
            <button key={c.id} className={"chip" + (cat === c.id ? " active" : "")} onClick={() => setCat(c.id)}>{c.label}</button>
          ))}
        </div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", marginBottom: 26 }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {strengthFilters.map(v => (
              <button key={v.id} className={"chip" + (strength === v.id ? " active" : "")} onClick={() => setStrength(v.id)}>
                {v.dot && <span className={"dot " + v.dot} />}{v.label}
              </button>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 13, color: "var(--ink-3)" }}>{list.length} products</span>
            <select value={sort} onChange={e => setSort(e.target.value)} style={{
              fontFamily: "var(--sans)", fontSize: 14, padding: "9px 14px", borderRadius: 99,
              border: "1px solid var(--line)", background: "var(--card)", color: "var(--ink)", cursor: "pointer",
            }}>
              <option value="featured">Featured</option>
              <option value="low">Price: low → high</option>
              <option value="high">Price: high → low</option>
              <option value="rated">Top rated</option>
            </select>
          </div>
        </div>

        {/* grid */}
        {list.length ? (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 22 }}>
            {list.map(p => <ProductCard key={p.id} p={p} onOpen={id => go("product", id)} onAdd={addToCart} />)}
          </div>
        ) : (
          <div style={{ padding: "60px 0", textAlign: "center", color: "var(--ink-3)" }}>
            No products match those filters.
            <div style={{ marginTop: 14 }}><button className="btn btn-ghost btn-sm" onClick={() => { setCat("all"); setStrength("all"); }}>Clear filters</button></div>
          </div>
        )}
      </section>
    </div>
  );
}

/* ---------------- Product detail ---------------- */
function Product({ id, go, addToCart }) {
  const p = PRODUCTS.find(x => x.id === id) || PRODUCTS[0];
  const [qty, setQty] = useState(1);
  const [tab, setTab] = useState("about");
  const [added, setAdded] = useState(false);
  const related = PRODUCTS.filter(x => x.id !== p.id && (x.cat === p.cat || x.strength === p.strength)).slice(0, 3);
  const liveReviews = productReviews(p.id);
  const liveAvg = productRating(p.id) || p.rating;
  const liveCount = liveReviews.length;

  const tabs = [
    { id: "about", label: "About" },
    { id: "lab", label: "Lab report" },
    { id: "dosing", label: "Handling" },
  ];

  return (
    <div className="rise wrap" style={{ padding: "26px 32px 20px" }}>
      <button onClick={() => go("shop")} style={{ fontSize: 13.5, color: "var(--ink-3)", marginBottom: 22, display: "inline-flex", alignItems: "center", gap: 6 }}>← Back to shop</button>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 48, alignItems: "start" }}>
        {/* gallery */}
        <div style={{ position: "sticky", top: 92 }}>
          <PH tone={p.tone} ratio="1 / 1" label={p.form.toLowerCase()} img={p.img} style={{ borderRadius: "var(--r-xl)" }} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12, marginTop: 12 }}>
            {["front","back · label","texture","COA scan"].map((l, i) => (
              <PH key={i} tone={p.tone} ratio="1 / 1" label="" mark="" img={i === 0 ? p.img : undefined} style={{ opacity: i ? .7 : 1, border: i === 0 ? "2px solid var(--forest)" : "1px solid var(--line)" }} />
            ))}
          </div>
        </div>

        {/* info */}
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
            <LabBadge>Batch #7OH-2406 · COA</LabBadge>
            {p.badge && <span className="tag tag-clay">{p.badge}</span>}
          </div>
          <h1 className="display" style={{ fontSize: 38, marginBottom: 8 }}>{p.name}</h1>
          <p style={{ fontSize: 16, color: "var(--ink-3)", marginBottom: 16 }}>{p.sub}</p>
          <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 22 }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}><Stars value={liveAvg} /> <span style={{ fontSize: 13.5, color: "var(--ink-2)" }}>{liveAvg} · {liveCount} review{liveCount === 1 ? "" : "s"}</span></span>
            <span style={{ color: "var(--line)" }}>|</span>
            <StrengthTag strength={p.strength} />
          </div>

          <p style={{ fontSize: 16, lineHeight: 1.65, color: "var(--ink-2)", marginBottom: 24 }}>{p.blurb}</p>

          {/* spec strip */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 0, border: "1px solid var(--line)", borderRadius: "var(--r)", overflow: "hidden", marginBottom: 26 }}>
            {[["7OH / tablet", p.mg], ["Purity", p.purity], ["Count", p.count]].map(([k, val], i) => (
              <div key={k} style={{ padding: "14px 16px", borderLeft: i ? "1px solid var(--line)" : "none", background: "var(--card)" }}>
                <div className="mono" style={{ fontSize: 11, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--ink-4)", marginBottom: 4 }}>{k}</div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>{val}</div>
              </div>
            ))}
          </div>

          {/* purchase */}
          <div className="card" style={{ padding: 22, marginBottom: 22 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <span style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <span className="display" style={{ fontSize: 30, fontWeight: 700, color: p.compareAt ? "var(--warn)" : "inherit" }}>${p.price.toFixed(2)}</span>
                {p.compareAt && (
                  <span style={{ fontSize: 18, color: "var(--ink-3)", textDecoration: "line-through" }}>${p.compareAt.toFixed(2)}</span>
                )}
                {p.compareAt && (
                  <span className="tag tag-lab" style={{ fontSize: 11 }}>Save ${(p.compareAt - p.price).toFixed(2)}</span>
                )}
              </span>
              <span style={{ fontSize: 13, color: "var(--ink-3)" }}>{p.serving}</span>
            </div>
            <div style={{ display: "flex", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--line)", borderRadius: 99, overflow: "hidden" }}>
                <button onClick={() => setQty(q => Math.max(1, q-1))} style={{ padding: "12px 16px", fontSize: 18, color: "var(--ink-2)" }}>−</button>
                <span className="tnum" style={{ width: 28, textAlign: "center", fontWeight: 600 }}>{qty}</span>
                <button onClick={() => setQty(q => q+1)} style={{ padding: "12px 16px", fontSize: 18, color: "var(--ink-2)" }}>+</button>
              </div>
              <button className="btn btn-primary btn-block" style={{ flex: 1 }}
                onClick={() => { addToCart(p.id, qty); setAdded(true); setTimeout(() => setAdded(false), 1400); }}>
                {added ? "Added to cart ✓" : `Add ${qty} to cart · $${p.price * qty}`}
              </button>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 14, fontSize: 12.5, color: "var(--ink-3)" }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
              Discreet packaging · ships in 1 business day · age verified at delivery
            </div>
          </div>

          {/* tabs */}
          <div style={{ display: "flex", gap: 4, borderBottom: "1px solid var(--line)", marginBottom: 18 }}>
            {tabs.map(t => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{
                padding: "10px 16px", fontSize: 14.5, fontWeight: 600,
                color: tab === t.id ? "var(--forest)" : "var(--ink-3)",
                borderBottom: tab === t.id ? "2px solid var(--forest)" : "2px solid transparent", marginBottom: -1,
              }}>{t.label}</button>
            ))}
          </div>

          <div style={{ minHeight: 150 }}>
            {tab === "about" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14, fontSize: 15, lineHeight: 1.6, color: "var(--ink-2)" }}>
                <p><strong style={{ color: "var(--ink)" }}>Intended use:</strong> {p.use}.</p>
                <p>Produced and lab-tested in British Columbia, Canada in small, traceable batches. We rotate batches often, so the certificate you see always matches the material you receive.</p>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                  {["Research-grade", "Lab-tested", "No fillers", "Made in Canada"].map(t => <span key={t} className="chip static">{t}</span>)}
                </div>
              </div>
            )}
            {tab === "lab" && (
              <div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
                  <span style={{ fontSize: 14, fontWeight: 600 }}>Certificate of Analysis · Batch #7OH-2406</span>
                  <button className="btn btn-ghost btn-sm">Download PDF</button>
                </div>
                {[["7-hydroxymitragynine", p.mg + " / tablet", "ok"], ["Purity", p.purity, "ok"], ["Heavy metals", "Below limit", "ok"], ["Salmonella / E. coli", "Not detected", "ok"], ["Tablet weight uniformity", "Pass", "ok"]].map(([k, val]) => (
                  <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: "1px solid var(--line-2)", fontSize: 14 }}>
                    <span style={{ color: "var(--ink-2)" }}>{k}</span>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 600 }}>
                      {val}<span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--forest)" }} />
                    </span>
                  </div>
                ))}
                <p style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 12 }}>Tested by an ISO-17025 accredited independent lab. Full chromatography report in the PDF.</p>
              </div>
            )}
            {tab === "dosing" && (
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <p style={{ fontSize: 15, lineHeight: 1.6, color: "var(--ink-2)" }}>This material is supplied strictly for laboratory and analytical research — <strong>{p.serving}</strong>. Handle only in a controlled environment by trained personnel.</p>
                {[
                  { t: "Use protective equipment", d: "Gloves, eye protection, and proper ventilation when handling reference material." },
                  { t: "Store securely", d: "Cool, dark, sealed, and away from children and untrained persons." },
                  { t: "Follow your protocol", d: "Quantities and methods depend on your study design and institutional safety guidelines." },
                ].map((d,i) => (
                  <div key={i} style={{ display: "flex", gap: 14, alignItems: "baseline" }}>
                    <span className="mono" style={{ width: 60, fontWeight: 700, color: "var(--forest-deep)", fontSize: 13.5 }}>{String(i+1).padStart(2,"0")}</span>
                    <div><span style={{ fontWeight: 600, fontSize: 14 }}>{d.t}</span><div style={{ fontSize: 13, color: "var(--ink-3)" }}>{d.d}</div></div>
                  </div>
                ))}
                <div style={{ padding: 14, background: "var(--warn-bg)", borderRadius: "var(--r-sm)", fontSize: 13, color: "var(--warn)", lineHeight: 1.5, marginTop: 6 }}>
                  Not for human or animal consumption. For research and analytical use only. Confirm the legal status of these materials in your jurisdiction before ordering.
                </div>
                <button className="btn btn-ghost btn-sm" style={{ alignSelf: "flex-start", marginTop: 4 }} onClick={() => go("learn")}>Learn more →</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* reviews */}
      <ReviewsSection product={p} />

      {/* related */}
      <div style={{ marginTop: 70 }}>
        <h2 className="display" style={{ fontSize: 26, marginBottom: 22 }}>Pairs well with</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 22 }}>
          {related.map(r => <ProductCard key={r.id} p={r} onOpen={i => go("product", i)} onAdd={addToCart} />)}
        </div>
      </div>
    </div>
  );
}

Object.assign(window, { Shop, Product });
