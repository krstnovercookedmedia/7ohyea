/* ============================================================
   7OHYEA — Admin: customer reviews moderation & inquiries inbox
   ============================================================ */

function useContentRefresh() {
  const [, force] = useState(0);
  useEffect(() => {
    const h = () => force(n => n + 1);
    window.addEventListener("content-changed", h);
    return () => window.removeEventListener("content-changed", h);
  }, []);
}

/* ----------------------- REVIEWS MODERATION ----------------------- */
function AdminReviews() {
  useContentRefresh();
  const [filter, setFilter] = useState("all");
  const reviews = allReviews();
  const counts = {
    all: reviews.length,
    pending: reviews.filter(r => r.status === "pending").length,
    published: reviews.filter(r => r.status === "published").length,
  };
  const shown = reviews.filter(r => filter === "all" || r.status === filter);
  const prodName = id => { const p = PRODUCTS.find(x => x.id === id); return p ? p.name : id; };

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {[["pending", "Pending"], ["published", "Published"], ["all", "All"]].map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)} className="chip static" style={{
            cursor: "pointer", fontWeight: 600,
            background: filter === id ? "var(--forest)" : "var(--sage-tint)",
            color: filter === id ? "var(--paper)" : "var(--forest-deep)", border: "none",
          }}>{label} · {counts[id]}</button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--ink-3)", fontSize: 14.5 }}>
          {filter === "pending" ? "No reviews waiting for moderation." : "No reviews here yet."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {shown.map(r => (
            <div key={r.id} className="card" style={{ padding: 18 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                <ReviewStars value={r.rating} />
                <span style={{ fontWeight: 600, fontSize: 14.5 }}>{r.name}</span>
                <span className="tag" style={{ background: r.status === "pending" ? "var(--warn-bg)" : "var(--sage-tint)", color: r.status === "pending" ? "var(--warn)" : "var(--forest-deep)" }}>{r.status}</span>
                <span style={{ flex: 1 }} />
                <span style={{ fontSize: 12.5, color: "var(--ink-4)" }}>{fmtDate(r.date)}</span>
              </div>
              <div style={{ fontSize: 12.5, color: "var(--ink-3)", marginBottom: 8 }}>on <strong style={{ color: "var(--ink-2)" }}>{prodName(r.productId)}</strong></div>
              <p style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.55, marginBottom: 14 }}>{r.body}</p>
              <div style={{ display: "flex", gap: 8 }}>
                {r.status !== "published" && <button className="btn btn-primary btn-sm" onClick={() => moderateReview(r.id, "published")}>Approve</button>}
                {r.status !== "pending" && <button className="btn btn-ghost btn-sm" onClick={() => moderateReview(r.id, "pending")}>Unpublish</button>}
                <button className="btn btn-ghost btn-sm" style={{ color: "var(--warn)" }} onClick={() => { if (confirm("Delete this review?")) deleteReview(r.id); }}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ----------------------- INQUIRIES INBOX ----------------------- */
const INQ_TYPE_LABEL = { contact: "Contact", wholesale: "Wholesale", partner: "Partner" };
function AdminInquiries() {
  useContentRefresh();
  const [filter, setFilter] = useState("all");
  const [openId, setOpenId] = useState(null);
  const inquiries = allInquiries();
  const counts = {
    all: inquiries.length,
    new: inquiries.filter(q => q.status === "new").length,
    wholesale: inquiries.filter(q => q.type === "wholesale").length,
  };
  const shown = inquiries.filter(q => filter === "all" ? true : filter === "new" ? q.status === "new" : q.type === filter);

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 20, flexWrap: "wrap" }}>
        {[["new", "New"], ["wholesale", "Wholesale"], ["all", "All"]].map(([id, label]) => (
          <button key={id} onClick={() => setFilter(id)} className="chip static" style={{
            cursor: "pointer", fontWeight: 600,
            background: filter === id ? "var(--forest)" : "var(--sage-tint)",
            color: filter === id ? "var(--paper)" : "var(--forest-deep)", border: "none",
          }}>{label} · {counts[id]}</button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="card" style={{ padding: 36, textAlign: "center", color: "var(--ink-3)", fontSize: 14.5 }}>
          No messages here yet. Customer contact, wholesale, and partner inquiries land in this inbox.
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {shown.map(q => {
            const open = openId === q.id;
            return (
              <div key={q.id} className="card" style={{ padding: 0, overflow: "hidden" }}>
                <button onClick={() => { setOpenId(open ? null : q.id); if (q.status === "new") markInquiry(q.id, "read"); }}
                  style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, padding: "16px 18px", textAlign: "left" }}>
                  <span className="tag" style={{ background: "var(--sage-tint)", color: "var(--forest-deep)" }}>{INQ_TYPE_LABEL[q.type] || q.type}</span>
                  {q.status === "new" && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--forest)" }} />}
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ fontSize: 14.5, fontWeight: 600, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{q.subject || "(no subject)"}</span>
                    <span style={{ fontSize: 12.5, color: "var(--ink-3)" }}>{q.name} · {q.email}</span>
                  </span>
                  <span style={{ fontSize: 12.5, color: "var(--ink-4)" }}>{fmtDate(q.date)}</span>
                </button>
                {open && (
                  <div style={{ padding: "0 18px 18px", borderTop: "1px solid var(--line-2)" }}>
                    <p style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.6, whiteSpace: "pre-wrap", margin: "14px 0 16px" }}>{q.message}</p>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <a className="btn btn-primary btn-sm" href={`mailto:${q.email}?subject=Re: ${encodeURIComponent(q.subject || "Your inquiry")}`}>Reply by email</a>
                      <button className="btn btn-ghost btn-sm" onClick={() => markInquiry(q.id, q.status === "new" ? "read" : "new")}>Mark {q.status === "new" ? "read" : "unread"}</button>
                      <button className="btn btn-ghost btn-sm" style={{ color: "var(--warn)" }} onClick={() => { if (confirm("Delete this message?")) deleteInquiry(q.id); }}>Delete</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

Object.assign(window, { AdminReviews, AdminInquiries });
