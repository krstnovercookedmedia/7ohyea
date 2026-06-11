/* ============================================================
   7OHYEA — Product reviews & ratings
   Customers leave a rating + written review on a product.
   New reviews are held for moderation in the admin before
   they appear publicly.
   ============================================================ */

function StarPicker({ value, onChange }) {
  const [hover, setHover] = useState(0);
  return (
    <div style={{ display: "flex", gap: 4 }} onMouseLeave={() => setHover(0)}>
      {[1, 2, 3, 4, 5].map(n => {
        const on = (hover || value) >= n;
        return (
          <button key={n} type="button" onMouseEnter={() => setHover(n)} onClick={() => onChange(n)}
            style={{ padding: 2, lineHeight: 0, cursor: "pointer" }} aria-label={n + " stars"}>
            <svg width="26" height="26" viewBox="0 0 24 24" fill={on ? "var(--forest)" : "none"} stroke={on ? "var(--forest)" : "var(--line)"} strokeWidth="1.6" strokeLinejoin="round">
              <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 18.9 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
            </svg>
          </button>
        );
      })}
    </div>
  );
}

function ReviewForm({ productId, onDone }) {
  const user = currentUser();
  const [rating, setRating] = useState(0);
  const [name, setName] = useState(user ? user.name : "");
  const [body, setBody] = useState("");
  const [err, setErr] = useState("");
  const submit = () => {
    if (!rating) return setErr("Please choose a star rating.");
    if (!name.trim()) return setErr("Please add your name.");
    if (body.trim().length < 4) return setErr("Please write a short review.");
    submitReview({ productId, name: name.trim(), rating, body: body.trim(), verified: !!user });
    onDone();
  };
  return (
    <div className="card" style={{ padding: 26 }}>
      <h3 style={{ fontSize: 18, marginBottom: 4 }}>Write a review</h3>
      <p style={{ fontSize: 13, color: "var(--ink-3)", marginBottom: 18 }}>Reviews are checked before they're published.</p>
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <div>
          <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 8 }}>Your rating</span>
          <StarPicker value={rating} onChange={v => { setRating(v); setErr(""); }} />
        </div>
        <label style={{ display: "block" }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 6 }}>Name</span>
          <input value={name} onChange={e => { setName(e.target.value); setErr(""); }} placeholder="Your name or lab"
            style={{ width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5, border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)", outline: "none", boxSizing: "border-box" }}
            onFocus={e => e.target.style.borderColor = "var(--forest)"} onBlur={e => e.target.style.borderColor = "var(--line)"} />
        </label>
        <label style={{ display: "block" }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 6 }}>Your review</span>
          <textarea value={body} onChange={e => { setBody(e.target.value); setErr(""); }} rows={4} placeholder="How was the purity, consistency, shipping, and packaging?"
            style={{ width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5, resize: "vertical", lineHeight: 1.5, border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)", outline: "none", boxSizing: "border-box" }}
            onFocus={e => e.target.style.borderColor = "var(--forest)"} onBlur={e => e.target.style.borderColor = "var(--line)"} />
        </label>
        {err && <div style={{ fontSize: 13, color: "var(--warn)" }}>{err}</div>}
        <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={submit}>Submit review</button>
      </div>
    </div>
  );
}

function ReviewStars({ value }) {
  return (
    <span style={{ display: "inline-flex", gap: 2 }}>
      {[1, 2, 3, 4, 5].map(n => (
        <svg key={n} width="15" height="15" viewBox="0 0 24 24" fill={value >= n ? "var(--forest)" : "none"} stroke={value >= n ? "var(--forest)" : "var(--line)"} strokeWidth="1.6" strokeLinejoin="round">
          <path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 18.9 6.1 20.5l1.2-6.5L2.5 9.4l6.6-.9z" />
        </svg>
      ))}
    </span>
  );
}

function ReviewsSection({ product }) {
  const [open, setOpen] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [, force] = useState(0);
  useEffect(() => {
    const h = () => force(n => n + 1);
    window.addEventListener("content-changed", h);
    return () => window.removeEventListener("content-changed", h);
  }, []);

  const reviews = productReviews(product.id);
  const avg = reviews.length ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10 : null;
  const dist = [5, 4, 3, 2, 1].map(star => ({ star, count: reviews.filter(r => r.rating === star).length }));

  return (
    <section style={{ marginTop: 72, borderTop: "1px solid var(--line)", paddingTop: 44 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 20, marginBottom: 28, flexWrap: "wrap" }}>
        <h2 className="display" style={{ fontSize: 28 }}>Customer reviews</h2>
        <button className="btn btn-primary btn-sm" onClick={() => { setOpen(o => !o); setThanks(false); }}>{open ? "Close" : "Write a review"}</button>
      </div>

      {thanks && (
        <div className="card" style={{ padding: "16px 20px", background: "var(--sage-tint)", border: "none", marginBottom: 24, display: "flex", gap: 10, alignItems: "center" }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
          <span style={{ fontSize: 14, color: "var(--forest-deep)" }}>Thanks! Your review was submitted and will appear once it's approved.</span>
        </div>
      )}

      {open && (
        <div style={{ marginBottom: 32 }}>
          <ReviewForm productId={product.id} onDone={() => { setOpen(false); setThanks(true); }} />
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "260px 1fr", gap: 40, alignItems: "start" }}>
        {/* summary */}
        <div className="card" style={{ padding: 24, position: "sticky", top: 92 }}>
          {avg != null ? (
            <React.Fragment>
              <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                <span className="display" style={{ fontSize: 44, fontWeight: 700 }}>{avg}</span>
                <span style={{ fontSize: 14, color: "var(--ink-3)" }}>/ 5</span>
              </div>
              <div style={{ margin: "8px 0 6px" }}><ReviewStars value={Math.round(avg)} /></div>
              <p style={{ fontSize: 13, color: "var(--ink-3)", marginBottom: 16 }}>{reviews.length} review{reviews.length === 1 ? "" : "s"}</p>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {dist.map(d => (
                  <div key={d.star} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--ink-3)" }}>
                    <span style={{ width: 30 }}>{d.star}★</span>
                    <div style={{ flex: 1, height: 6, borderRadius: 99, background: "var(--line-2)", overflow: "hidden" }}>
                      <div style={{ width: reviews.length ? `${(d.count / reviews.length) * 100}%` : 0, height: "100%", background: "var(--forest)" }} />
                    </div>
                    <span className="tnum" style={{ width: 18, textAlign: "right" }}>{d.count}</span>
                  </div>
                ))}
              </div>
            </React.Fragment>
          ) : (
            <div>
              <h3 style={{ fontSize: 17, marginBottom: 6 }}>No reviews yet</h3>
              <p style={{ fontSize: 13.5, color: "var(--ink-3)", lineHeight: 1.5 }}>Be the first to share your experience with this batch.</p>
            </div>
          )}
        </div>

        {/* list */}
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {reviews.length === 0 && (
            <div style={{ fontSize: 14.5, color: "var(--ink-3)", padding: "20px 0" }}>
              Reviews from verified buyers will appear here once approved.
            </div>
          )}
          {reviews.map(r => (
            <div key={r.id} style={{ borderBottom: "1px solid var(--line-2)", paddingBottom: 18 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8 }}>
                <ReviewStars value={r.rating} />
                <span style={{ fontSize: 14.5, fontWeight: 600 }}>{r.name}</span>
                {r.verified && <span className="tag tag-lab" style={{ fontSize: 10.5 }}>Verified</span>}
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 12.5, color: "var(--ink-4)" }}>{fmtDate(r.date)}</span>
              </div>
              <p style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.6 }}>{r.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

Object.assign(window, { ReviewsSection, ReviewStars });
