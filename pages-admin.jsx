/* ============================================================
   7OHYEA — Manage content (no-code admin)
   A friendly forms screen so a non-technical teammate can add,
   edit, and remove products and blog posts. Saves to the browser.
   ============================================================ */

/* shrink an uploaded image to a reasonable size + encode as data URL,
   so it fits in browser storage and loads instantly */
function readImageFile(file, max = 1000) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!/^image\//.test(file.type)) return reject(new Error("That file isn't an image."));
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        let { width: w, height: h } = img;
        if (w > max || h > max) { const s = max / Math.max(w, h); w = Math.round(w * s); h = Math.round(h * s); }
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        c.getContext("2d").drawImage(img, 0, 0, w, h);
        resolve(c.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = () => reject(new Error("Couldn't read that image."));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error("Couldn't read that file."));
    reader.readAsDataURL(file);
  });
}

/* ---------- small form controls (styled to match the site) ---------- */
const adminUI = {
  label: { display: "block", fontSize: 12.5, fontWeight: 600, color: "var(--ink-2)", marginBottom: 7, letterSpacing: ".01em" },
  hint:  { fontSize: 12, color: "var(--ink-4)", marginTop: 6, lineHeight: 1.45 },
  field: { marginBottom: 20 },
  input: {
    width: "100%", padding: "11px 13px", fontFamily: "var(--sans)", fontSize: 14.5,
    border: "1px solid var(--line)", borderRadius: "var(--r)", background: "var(--paper-2)",
    color: "var(--ink)", outline: "none", boxSizing: "border-box",
  },
};

function Field({ label, hint, children }) {
  return (
    <div style={adminUI.field}>
      <label style={adminUI.label}>{label}</label>
      {children}
      {hint && <div style={adminUI.hint}>{hint}</div>}
    </div>
  );
}
function TextInput({ value, onChange, placeholder, type = "text" }) {
  return <input type={type} value={value} placeholder={placeholder} style={adminUI.input}
    onChange={e => onChange(e.target.value)}
    onFocus={e => e.target.style.borderColor = "var(--forest)"}
    onBlur={e => e.target.style.borderColor = "var(--line)"} />;
}
function TextArea({ value, onChange, placeholder, rows = 4 }) {
  return <textarea value={value} placeholder={placeholder} rows={rows}
    style={{ ...adminUI.input, resize: "vertical", lineHeight: 1.5 }}
    onChange={e => onChange(e.target.value)}
    onFocus={e => e.target.style.borderColor = "var(--forest)"}
    onBlur={e => e.target.style.borderColor = "var(--line)"} />;
}
function Select({ value, onChange, options }) {
  return <select value={value} style={{ ...adminUI.input, cursor: "pointer" }} onChange={e => onChange(e.target.value)}>
    {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
  </select>;
}

/* image upload with live preview */
function ImagePicker({ value, onChange, tone, ratio = "4 / 3", label }) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef(null);
  const pick = async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    setBusy(true);
    try { onChange(await readImageFile(file)); }
    catch (err) { alert(err.message); }
    setBusy(false);
  };
  return (
    <div>
      <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
        <div style={{ width: 150, flexShrink: 0 }}>
          <PH tone={tone} ratio={ratio} img={value} label={value ? "" : "preview"} mark={value ? "" : "7OHYEA"}
              style={{ borderRadius: "var(--r)" }} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input ref={inputRef} type="file" accept="image/*" onChange={pick} style={{ display: "none" }} />
          <button type="button" className="btn btn-dark btn-sm" onClick={() => inputRef.current && inputRef.current.click()}>
            {busy ? "Processing…" : value ? "Replace photo" : "Upload photo"}
          </button>
          {value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => onChange(null)}>Remove photo</button>}
          <div style={adminUI.hint}>Optional. No photo? A branded placeholder tile is used instead.</div>
        </div>
      </div>
    </div>
  );
}

const TONE_OPTS = [1,2,3,4,5,6].map(n => ({ value: "t" + n, label: "Tile tint " + n }));

/* =====================  PRODUCT FORM  ===================== */
function blankProduct() {
  return { id: null, name: "", sub: "", price: "", mg: "", count: "", cat: "tablet",
    strength: "s5", purity: "≥98%", form: "Pressed tablet", badge: "", blurb: "",
    use: "", serving: "", tone: "t1", img: null, rating: 4.8, reviews: 0 };
}
function ProductForm({ initial, onSave, onCancel }) {
  const [f, setF] = useState(() => ({ ...blankProduct(), ...initial }));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const editing = !!initial;

  const submit = () => {
    if (!f.name.trim()) return alert("Please give the product a name.");
    const price = parseFloat(f.price);
    if (isNaN(price) || price < 0) return alert("Please enter a valid price.");
    const id = uniqueProductId(f.name, editing ? f.id : null);
    const ok = saveProduct({
      ...f, id, price,
      rating: Number(f.rating) || 4.8, reviews: Number(f.reviews) || 0,
      mg: f.mg || (STRENGTHS[f.strength] ? STRENGTHS[f.strength].label : ""),
      count: f.count || "30 tablets",
    });
    if (ok) onSave(id);
  };

  return (
    <div className="card" style={{ padding: 28 }}>
      <h3 className="display" style={{ fontSize: 20, marginBottom: 4 }}>{editing ? "Edit product" : "New product"}</h3>
      <p style={{ fontSize: 13.5, color: "var(--ink-3)", marginBottom: 24 }}>Fill in what you know — only a name and price are required.</p>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 24px" }}>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Product name" hint="e.g. “7OH Tablets · 20 mg”"><TextInput value={f.name} onChange={v => set("name", v)} placeholder="7OH Tablets · 20 mg" /></Field>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Short tagline"><TextInput value={f.sub} onChange={v => set("sub", v)} placeholder="Higher potency — experience required" /></Field>
        </div>
        <Field label="Price (CAD)"><TextInput type="number" value={f.price} onChange={v => set("price", v)} placeholder="64" /></Field>
        <Field label="What's in the pack"><TextInput value={f.count} onChange={v => set("count", v)} placeholder="30 tablets · 20 mg each" /></Field>
        <Field label="Category"><Select value={f.cat} onChange={v => set("cat", v)} options={CATEGORIES.filter(c => c.id !== "all").map(c => ({ value: c.id, label: c.label }))} /></Field>
        <Field label="Strength tier" hint="Drives the colour-coded potency tag."><Select value={f.strength} onChange={v => set("strength", v)} options={Object.keys(STRENGTHS).map(k => ({ value: k, label: STRENGTHS[k].label + (STRENGTHS[k].note ? " · " + STRENGTHS[k].note : "") }))} /></Field>
        <Field label="7OH per unit"><TextInput value={f.mg} onChange={v => set("mg", v)} placeholder="20 mg" /></Field>
        <Field label="Purity"><TextInput value={f.purity} onChange={v => set("purity", v)} placeholder="≥98%" /></Field>
        <Field label="Form"><TextInput value={f.form} onChange={v => set("form", v)} placeholder="Pressed tablet" /></Field>
        <Field label="Corner badge" hint="Optional label shown on the card, e.g. “New”."><TextInput value={f.badge} onChange={v => set("badge", v)} placeholder="New" /></Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Description" hint="Shown on the product page."><TextArea value={f.blurb} onChange={v => set("blurb", v)} placeholder="A sentence or two about this product…" /></Field>
        </div>
        <Field label="Best for"><TextInput value={f.use} onChange={v => set("use", v)} placeholder="Experienced use only" /></Field>
        <Field label="Suggested serving"><TextInput value={f.serving} onChange={v => set("serving", v)} placeholder="1 tablet (20 mg)" /></Field>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Placeholder tint" hint="Used only when no photo is uploaded."><Select value={f.tone} onChange={v => set("tone", v)} options={TONE_OPTS} /></Field>
        </div>
        <div style={{ gridColumn: "1 / -1" }}>
          <Field label="Product photo"><ImagePicker value={f.img} onChange={v => set("img", v)} tone={f.tone} ratio="4 / 3" /></Field>
        </div>
      </div>

      <div style={{ display: "flex", gap: 10, marginTop: 8 }}>
        <button className="btn btn-primary" onClick={submit}>{editing ? "Save changes" : "Add product"}</button>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/* =====================  POST FORM  ===================== */
const POST_CATS = ["Science", "Responsible use", "Transparency", "Wellness", "Practical"];
function blankPost() {
  return { id: null, title: "", cat: "Science", read: "", date: "", tone: "t1",
    excerpt: "", body: "", img: null, featured: false };
}
function PostForm({ initial, onSave, onCancel }) {
  const [f, setF] = useState(() => ({ ...blankPost(), ...initial }));
  const set = (k, v) => setF(p => ({ ...p, [k]: v }));
  const editing = !!initial;

  const submit = () => {
    if (!f.title.trim()) return alert("Please give the post a title.");
    const id = uniquePostId(f.title, editing ? f.id : null);
    const words = (f.body || "").trim().split(/\s+/).filter(Boolean).length;
    const ok = savePost({
      ...f, id,
      read: f.read || Math.max(1, Math.round(words / 200)) + " min",
      date: f.date || new Date().toLocaleString("en-US", { month: "short", year: "numeric" }),
      excerpt: f.excerpt || (f.body || "").trim().slice(0, 140),
    });
    if (ok) onSave(id);
  };

  return (
    <div className="card" style={{ padding: 28 }}>
      <h3 className="display" style={{ fontSize: 20, marginBottom: 4 }}>{editing ? "Edit post" : "New blog post"}</h3>
      <p style={{ fontSize: 13.5, color: "var(--ink-3)", marginBottom: 24 }}>Only a title is required. Leave “read time” or “date” blank and we'll fill them in for you.</p>

      <Field label="Title"><TextInput value={f.title} onChange={v => set("title", v)} placeholder="What is 7-hydroxymitragynine, really?" /></Field>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "0 24px" }}>
        <Field label="Category"><Select value={f.cat} onChange={v => set("cat", v)} options={POST_CATS.map(c => ({ value: c, label: c }))} /></Field>
        <Field label="Read time" hint="Auto if blank."><TextInput value={f.read} onChange={v => set("read", v)} placeholder="5 min" /></Field>
        <Field label="Date" hint="Auto if blank."><TextInput value={f.date} onChange={v => set("date", v)} placeholder="Jun 2026" /></Field>
      </div>
      <Field label="Excerpt" hint="The one-line summary on the card. Auto-trimmed from the body if blank."><TextArea value={f.excerpt} onChange={v => set("excerpt", v)} rows={2} placeholder="A short, plain-spoken summary…" /></Field>
      <Field label="Article body" hint="Write in plain paragraphs. Start a line with “## ” for a heading or “> ” for a pull-quote.">
        <TextArea value={f.body} onChange={v => set("body", v)} rows={12} placeholder={"Open with the main idea…\n\n## A section heading\n\nMore detail here.\n\n> A line worth pulling out."} />
      </Field>
      <Field label="Hero image"><ImagePicker value={f.img} onChange={v => set("img", v)} tone={f.tone} ratio="16 / 9" /></Field>
      <Field label="Placeholder tint" hint="Used only when no image is uploaded."><Select value={f.tone} onChange={v => set("tone", v)} options={TONE_OPTS} /></Field>
      <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, cursor: "pointer", marginBottom: 20 }}>
        <input type="checkbox" checked={f.featured} onChange={e => set("featured", e.target.checked)} style={{ width: 16, height: 16, accentColor: "var(--forest)" }} />
        Feature this post at the top of the Blog
      </label>

      <div style={{ display: "flex", gap: 10 }}>
        <button className="btn btn-primary" onClick={submit}>{editing ? "Save changes" : "Publish post"}</button>
        <button className="btn btn-ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

/* =====================  LIST ROW  ===================== */
function ContentRow({ tone, img, ratio, title, meta, custom, onEdit, onDelete, onView }) {
  return (
    <div className="card" style={{ display: "flex", alignItems: "center", gap: 16, padding: 12, paddingRight: 16 }}>
      <div style={{ width: 64, flexShrink: 0 }}>
        <PH tone={tone} ratio={ratio} img={img} label="" mark={img ? "" : "7OH"} style={{ borderRadius: "var(--r-sm)" }} />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 600, fontSize: 15, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
        <div style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 2 }}>{meta}</div>
      </div>
      {custom
        ? <div style={{ display: "flex", gap: 8 }}>
            <button className="btn btn-ghost btn-sm" onClick={onView}>View</button>
            <button className="btn btn-dark btn-sm" onClick={onEdit}>Edit</button>
            <button className="btn btn-ghost btn-sm" style={{ color: "var(--warn)" }} onClick={onDelete}>Delete</button>
          </div>
        : <span className="tag" style={{ background: "var(--sage-tint)", color: "var(--ink-3)" }}>Built-in</span>}
    </div>
  );
}

/* =====================  ADMIN ACCESS (passcode gate)  ===================== */
/* NOTE: a front-end passcode keeps casual visitors and buyers out, but it is
   NOT real security — anyone technical can bypass client-side checks. Real
   protection needs a server with proper login (the backend/developer step). */
const ADMIN_PASS_KEY = "7oh_admin_pass";
const ADMIN_SESSION_KEY = "7oh_admin_ok";
function adminPasscode() { return localStorage.getItem(ADMIN_PASS_KEY) || "7ohyea-admin"; }

function AdminLogin({ onPass, go }) {
  const [val, setVal] = useState("");
  const [err, setErr] = useState(false);
  const submit = () => {
    if (val === adminPasscode()) { sessionStorage.setItem(ADMIN_SESSION_KEY, "1"); onPass(); }
    else { setErr(true); }
  };
  return (
    <div className="rise" style={{ minHeight: "72vh", display: "grid", placeItems: "center", padding: "64px 24px" }}>
      <div className="card" style={{ padding: 34, width: "100%", maxWidth: 400 }}>
        <span className="mono" style={{ fontSize: 12, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--forest)" }}>Staff only</span>
        <h2 className="display" style={{ fontSize: 26, margin: "12px 0 6px" }}>Back office</h2>
        <p style={{ fontSize: 14, color: "var(--ink-3)", marginBottom: 22, lineHeight: 1.5 }}>Enter the admin passcode to manage products, posts, and site content.</p>
        <input type="password" value={val} autoFocus placeholder="Passcode"
          onChange={e => { setVal(e.target.value); setErr(false); }}
          onKeyDown={e => { if (e.key === "Enter") submit(); }}
          style={{ width: "100%", padding: "12px 14px", fontFamily: "var(--sans)", fontSize: 15,
            border: `1px solid ${err ? "var(--warn)" : "var(--line)"}`, borderRadius: "var(--r)",
            background: "var(--paper-2)", color: "var(--ink)", outline: "none", boxSizing: "border-box" }} />
        {err && <div style={{ fontSize: 13, color: "var(--warn)", marginTop: 8 }}>Incorrect passcode. Try again.</div>}
        <button className="btn btn-primary btn-block" style={{ marginTop: 16 }} onClick={submit}>Enter</button>
        <button className="btn btn-ghost btn-block" style={{ marginTop: 10 }} onClick={() => { location.hash = ""; go("home"); }}>← Back to store</button>
      </div>
    </div>
  );
}

/* =====================  ADMIN PAGE  ===================== */
function Admin({ go }) {
  const [authed, setAuthed] = useState(() => sessionStorage.getItem(ADMIN_SESSION_KEY) === "1");
  const [tab, setTab] = useState("products");
  const [editing, setEditing] = useState(null); // {type, data} or {type:'new'}
  const [, force] = useState(0);
  useEffect(() => {
    const h = () => force(n => n + 1);
    window.addEventListener("content-changed", h);
    return () => window.removeEventListener("content-changed", h);
  }, []);

  const customProdIds = new Set(customProducts().map(p => p.id));
  const customPostIds = new Set(customPosts().map(p => p.id));
  const posts = window.POSTS || [];
  const pendingReviews = allReviews().filter(r => r.status === "pending").length;
  const newInquiries = allInquiries().filter(q => q.status === "new").length;

  const closeForm = () => setEditing(null);

  if (!authed) return <AdminLogin onPass={() => setAuthed(true)} go={go} />;

  const logout = () => { sessionStorage.removeItem(ADMIN_SESSION_KEY); location.hash = ""; go("home"); };
  const changePass = () => {
    const next = prompt("Set a new admin passcode:", adminPasscode());
    if (next && next.trim()) { localStorage.setItem(ADMIN_PASS_KEY, next.trim()); alert("Passcode updated."); }
  };

  return (
    <div className="rise">
      {/* staff bar */}
      <div style={{ background: "var(--forest-darker)", color: "#cdd7c9" }}>
        <div className="wrap" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "10px 32px" }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: ".06em" }}>● BACK OFFICE · staff only</span>
          <span style={{ display: "flex", gap: 16, alignItems: "center" }}>
            <button onClick={changePass} className="mono" style={{ fontSize: 12, color: "#cdd7c9" }}
              onMouseEnter={e => e.currentTarget.style.color = "#fff"} onMouseLeave={e => e.currentTarget.style.color = "#cdd7c9"}>Change passcode</button>
            <button onClick={() => go("home")} className="mono" style={{ fontSize: 12, color: "#cdd7c9" }}
              onMouseEnter={e => e.currentTarget.style.color = "#fff"} onMouseLeave={e => e.currentTarget.style.color = "#cdd7c9"}>View store</button>
            <button onClick={logout} className="mono" style={{ fontSize: 12, color: "#fff", fontWeight: 700 }}>Log out</button>
          </span>
        </div>
      </div>
      <PageHero eyebrow="Admin · saved to this browser"
        title="Manage content"
        sub="Add and edit products and blog posts without touching any code. Changes appear on the live site right away." />

      <section className="wrap" style={{ padding: "40px 32px 96px", maxWidth: 1000 }}>
        {/* tabs */}
        <div style={{ display: "flex", gap: 10, marginBottom: 28, borderBottom: "1px solid var(--line)", paddingBottom: 0, flexWrap: "wrap" }}>
          {[["products", "Products"], ["posts", "Blog posts"], ["reviews", "Reviews" + (pendingReviews ? ` (${pendingReviews})` : "")], ["inquiries", "Inquiries" + (newInquiries ? ` (${newInquiries})` : "")], ["site", "Site content"]].map(([id, label]) => (
            <button key={id} onClick={() => { setTab(id); setEditing(null); }}
              style={{ padding: "10px 4px", marginRight: 18, fontSize: 15, fontWeight: 600,
                color: tab === id ? "var(--forest)" : "var(--ink-3)",
                borderBottom: tab === id ? "2px solid var(--forest)" : "2px solid transparent",
                marginBottom: -1 }}>{label}</button>
          ))}
        </div>

        {tab === "site" ? (
          <SiteContent />
        ) : tab === "reviews" ? (
          <AdminReviews />
        ) : tab === "inquiries" ? (
          <AdminInquiries />
        ) : editing ? (
          tab === "products"
            ? <ProductForm initial={editing.data} onSave={() => { closeForm(); }} onCancel={closeForm} />
            : <PostForm initial={editing.data} onSave={() => { closeForm(); }} onCancel={closeForm} />
        ) : (
          <React.Fragment>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 18 }}>
              <p style={{ fontSize: 14, color: "var(--ink-3)" }}>
                {tab === "products"
                  ? `${customProdIds.size} added · ${PRODUCTS.length - customProdIds.size} built-in`
                  : `${customPostIds.size} added · ${posts.length - customPostIds.size} built-in`}
              </p>
              <button className="btn btn-primary btn-sm" onClick={() => setEditing({ data: null })}>
                {tab === "products" ? "+ New product" : "+ New post"}
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {tab === "products"
                ? PRODUCTS.map(p => (
                    <ContentRow key={p.id} tone={p.tone} img={p.img} ratio="4 / 3"
                      title={p.name} meta={`$${p.price} · ${p.mg || ""} · ${CATEGORIES.find(c => c.id === p.cat)?.label || p.cat}`}
                      custom={customProdIds.has(p.id)}
                      onView={() => go("product", p.id)}
                      onEdit={() => setEditing({ data: p })}
                      onDelete={() => { if (confirm(`Delete “${p.name}”?`)) deleteProduct(p.id); }} />
                  ))
                : posts.map(p => (
                    <ContentRow key={p.id} tone={p.tone} img={p.img} ratio="3 / 2"
                      title={p.title} meta={`${p.cat} · ${p.date || "—"}${p.featured ? " · featured" : ""}`}
                      custom={customPostIds.has(p.id)}
                      onView={() => go("article", p.id)}
                      onEdit={() => setEditing({ data: p })}
                      onDelete={() => { if (confirm(`Delete “${p.title}”?`)) deletePost(p.id); }} />
                  ))}
            </div>

            <div className="card" style={{ marginTop: 28, padding: "18px 20px", background: "var(--paper-2)", display: "flex", gap: 12, alignItems: "flex-start" }}>
              <span style={{ fontSize: 18 }}>💡</span>
              <p style={{ fontSize: 13.5, color: "var(--ink-3)", lineHeight: 1.55 }}>
                Added items are saved in <strong>this browser only</strong> — great for building out and previewing the catalog.
                To publish content that everyone sees, it needs a shared database (a developer step). Built-in items can't be deleted here.
              </p>
            </div>
          </React.Fragment>
        )}
      </section>
    </div>
  );
}

Object.assign(window, { Admin, Field, TextInput, TextArea, Select, ImagePicker, adminUI, TONE_OPTS });
