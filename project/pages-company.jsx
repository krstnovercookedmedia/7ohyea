/* ============================================================
   7OHYEA — Company pages: About · Shipping & Returns ·
   Contact · Terms · Partner (reframed affiliate)
   Reuses global SecHead from pages-learn.jsx
   ============================================================ */

/* ---------- shared page hero ---------- */
function PageHero({ eyebrow, title, sub, dark }) {
  return (
    <section style={dark ? { background: "var(--forest)", color: "var(--paper)" } : { borderBottom: "1px solid var(--line)", background: "var(--card)" }}>
      <div className="wrap" style={{ padding: dark ? "58px 32px 54px" : "48px 32px 44px" }}>
        <span className="mono" style={{ fontSize: 12, letterSpacing: "0.14em", textTransform: "uppercase", color: dark ? "var(--sage-soft)" : "var(--forest)" }}>{eyebrow}</span>
        <h1 className="display" style={{ fontSize: "clamp(34px,4.2vw,52px)", lineHeight: 1.04, margin: "16px 0 0", maxWidth: 720 }}>{title}</h1>
        {sub && <p style={{ fontSize: 17, lineHeight: 1.6, color: dark ? "#d4ddcf" : "var(--ink-3)", maxWidth: 560, marginTop: 16 }}>{sub}</p>}
      </div>
    </section>
  );
}

/* ============================== ABOUT ============================== */
function About({ go }) {
  const A = SITE.about;
  const values = A.values;
  return (
    <div className="rise">
      <PageHero eyebrow="Our story" title={A.heroTitle} />
      <section className="wrap" style={{ padding: "56px 32px 0" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1.1fr .9fr", gap: 48, alignItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {A.paras.map((p, i) => (
              <p key={i} style={{ fontSize: i === 0 ? 18 : 16, lineHeight: 1.65, color: i === 0 ? "var(--ink-2)" : "var(--ink-3)" }}>{p}</p>
            ))}
          </div>
          <PH tone="t2" ratio="4 / 5" label="facility — Nanaimo, BC" style={{ borderRadius: "var(--r-xl)", boxShadow: "var(--sh-2)" }} />
        </div>
      </section>

      <section className="wrap" style={{ padding: "60px 32px 0" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 16 }}>
          {values.map((v, i) => (
            <div key={i} className="card" style={{ padding: 24, borderTop: "3px solid var(--forest)" }}>
              <h3 style={{ fontSize: 17, marginBottom: 8 }}>{v.t}</h3>
              <p style={{ fontSize: 13.5, color: "var(--ink-3)", lineHeight: 1.5 }}>{v.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: "60px 32px 0" }}>
        <div className="card" style={{ padding: 0, overflow: "hidden", display: "grid", gridTemplateColumns: "repeat(3,1fr)" }}>
          {A.stats.map(({ n, l }, i) => (
            <div key={i} style={{ padding: "34px 28px", borderLeft: i?"1px solid var(--line-2)":"none" }}>
              <div className="display" style={{ fontSize: 32, fontWeight: 700, color: "var(--forest)" }}>{n}</div>
              <div style={{ fontSize: 14, color: "var(--ink-3)", marginTop: 4 }}>{l}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: "44px 32px 0" }}>
        <div className="card" style={{ padding: "20px 24px", background: "var(--warn-bg)", border: "none", display: "flex", gap: 12, alignItems: "flex-start" }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--warn)" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}><circle cx="12" cy="12" r="10"/><path d="M12 8v5M12 16h.01" strokeLinecap="round"/></svg>
          <p style={{ fontSize: 13.5, color: "var(--warn)", lineHeight: 1.55 }}>
            Products are sold for laboratory and research use. They are not approved by Health Canada or the FDA, and nothing on this site is intended to diagnose, treat, cure, or prevent any disease. You must be of legal age in your province to purchase.
          </p>
        </div>
      </section>

      <CTA go={go} />
    </div>
  );
}

/* ====================== SHIPPING & RETURNS ====================== */
function Shipping({ go }) {
  const ship = SITE.shipping.options;
  const faqs = SITE.shipping.faqs;
  return (
    <div className="rise">
      <PageHero eyebrow="Shipping & returns" title={SITE.shipping.heroTitle} sub={SITE.shipping.heroSub} />
      <section className="wrap" style={{ padding: "52px 32px 0" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
          {ship.map((s,i)=>(
            <div key={i} className="card" style={{ padding: 26 }}>
              <h3 style={{ fontSize: 18, marginBottom: 6 }}>{s.t}</h3>
              <p style={{ fontSize: 13.5, color: "var(--ink-3)", marginBottom: 14 }}>{s.d}</p>
              <span className="tag tag-lab">{s.p}</span>
            </div>
          ))}
        </div>
      </section>
      <section className="wrap" style={{ padding: "48px 32px 0", maxWidth: 820 }}>
        <SecHead n="—" title="The details" sub="Everything else you might want to know before ordering." />
        <div>
          {faqs.map((f,i)=>(
            <div key={i} style={{ borderBottom: "1px solid var(--line)", padding: "20px 0" }}>
              <h3 style={{ fontSize: 17, marginBottom: 8 }}>{f.q}</h3>
              <p style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.6, maxWidth: 640 }}>{f.a}</p>
            </div>
          ))}
        </div>
      </section>
      <CTA go={go} />
    </div>
  );
}

/* ============================== CONTACT ============================== */
function Contact({ go }) {
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ name: "", email: "", subject: "", message: "" });
  const setK = (k, v) => setF(p => ({ ...p, [k]: v }));
  const send = () => {
    submitInquiry({ type: "contact", name: f.name, email: f.email, subject: f.subject, message: f.message });
    setSent(true);
  };
  const C = SITE.contact;
  return (
    <div className="rise">
      <PageHero eyebrow="Contact" title={C.heroTitle} sub={C.heroSub} />
      <section className="wrap" style={{ padding: "52px 32px 0" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1.2fr .8fr", gap: 40, alignItems: "start" }}>
          {/* form */}
          <div className="card" style={{ padding: 28 }}>
            {sent ? (
              <div style={{ textAlign: "center", padding: "40px 0" }}>
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: "var(--sage-tint)", display: "grid", placeItems: "center", margin: "0 auto 18px" }}>
                  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
                </div>
                <h3 className="display" style={{ fontSize: 24, marginBottom: 8 }}>Message sent</h3>
                <p style={{ color: "var(--ink-3)", fontSize: 14.5 }}>Thanks — we'll reply within one business day.</p>
              </div>
            ) : (
              <React.Fragment>
                <h3 style={{ fontSize: 19, marginBottom: 18 }}>Send us a message</h3>
                <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                    <CField label="Name" placeholder="Your name" value={f.name} onChange={v => setK("name", v)} />
                    <CField label="Email" placeholder="you@email.com" value={f.email} onChange={v => setK("email", v)} />
                  </div>
                  <CField label="Subject" placeholder="Order #, lab report, getting started…" value={f.subject} onChange={v => setK("subject", v)} />
                  <label style={{ display: "block" }}>
                    <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 5 }}>Message</span>
                    <textarea rows="5" placeholder="How can we help?" value={f.message} onChange={e => setK("message", e.target.value)} style={{
                      width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5, resize: "vertical",
                      border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)", outline: "none",
                    }} onFocus={e=>e.target.style.borderColor="var(--forest)"} onBlur={e=>e.target.style.borderColor="var(--line)"}></textarea>
                  </label>
                  <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={send}>Send message</button>
                </div>
              </React.Fragment>
            )}
          </div>
          {/* info */}
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {C.blocks.map((b,i)=>(
              <div key={i} className="card" style={{ padding: 22 }}>
                <h4 style={{ fontSize: 12.5, fontFamily: "var(--mono)", letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--ink-4)", marginBottom: 10 }}>{b.h}</h4>
                {b.lines.map((l,j)=><div key={j} style={{ fontSize: 15, color: "var(--ink-2)", marginBottom: 3 }}>{l}</div>)}
              </div>
            ))}
            <div className="card" style={{ padding: 22, background: "var(--forest-darker)", color: "var(--paper)", border: "none" }}>
              <h4 style={{ fontSize: 15, marginBottom: 6 }}>{C.supportTitle}</h4>
              <p style={{ fontSize: 13.5, color: "#cdd7c9", lineHeight: 1.55, marginBottom: 10 }}>{C.supportBody}</p>
              <div className="mono" style={{ fontSize: 16, fontWeight: 700 }}>{C.supportLine}</div>
            </div>
          </div>
        </div>
      </section>
      <CTA go={go} />
    </div>
  );
}
function CField({ label, placeholder, value, onChange, type = "text" }) {
  const controlled = onChange !== undefined;
  return (
    <label style={{ display: "block" }}>
      <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 5 }}>{label}</span>
      <input type={type} placeholder={placeholder}
        {...(controlled ? { value: value || "", onChange: e => onChange(e.target.value) } : {})}
        style={{
        width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5,
        border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)", outline: "none",
      }} onFocus={e=>e.target.style.borderColor="var(--forest)"} onBlur={e=>e.target.style.borderColor="var(--line)"} />
    </label>
  );
}

/* ============================== TERMS ============================== */
function Terms({ go }) {
  const secs = SITE.terms.sections;
  return (
    <div className="rise">
      <PageHero eyebrow="Legal" title="Terms & Conditions" sub={`Last updated: ${SITE.terms.lastUpdated}. Please read these terms carefully before purchasing.`} />
      <section className="wrap" style={{ padding: "36px 32px 0", maxWidth: 820 }}>
        <div className="card" style={{ padding: "16px 20px", background: "var(--warn-bg)", border: "none", display: "flex", gap: 11, alignItems: "flex-start", marginBottom: 36 }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--warn)" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}><path d="M12 2L2 20h20L12 2z" strokeLinejoin="round"/><path d="M12 9v5M12 17h.01" strokeLinecap="round"/></svg>
          <p style={{ fontSize: 13, color: "var(--warn)", lineHeight: 1.55 }}>
            This is a draft template for demonstration only — it is <strong>not legal advice</strong>. Have a qualified lawyer review and adapt these terms for your jurisdiction before going live.
          </p>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
          {secs.map((s,i)=>(
            <div key={i}>
              <h3 style={{ fontSize: 18, marginBottom: 8 }}>{s.h}</h3>
              <p style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.65 }}>{s.b}</p>
            </div>
          ))}
        </div>
      </section>
      <CTA go={go} />
    </div>
  );
}

/* ===================== PARTNER (reframed affiliate) ===================== */
function Partner({ go }) {
  const [sent, setSent] = useState(false);
  const [pf, setPf] = useState({ name: "", email: "", track: "Wholesale", message: "" });
  const setPK = (k, v) => setPf(p => ({ ...p, [k]: v }));
  const sendPartner = () => {
    submitInquiry({ type: "partner", name: pf.name, email: pf.email, subject: pf.track + " partner application", message: pf.message });
    setSent(true);
  };
  const tracks = [
    { t: "Wholesale", d: "Licensed retailers and labs ordering at volume. Tiered pricing, batch documentation, and priority restock." },
    { t: "Practitioners", d: "Naturopaths, harm-reduction orgs, and clinics who want a vetted, tested source to refer to — with full COA access." },
    { t: "Educators", d: "Writers and community voices who share responsible-use information. We support content with data and lab access, not per-sale bounties." },
  ];
  const principles = [
    "We don't pay per-click or per-sale bounties that reward pushing volume.",
    "Partners must follow FTC/Competition Bureau disclosure and make no health claims.",
    "Every partner is reviewed individually — we can say no, and sometimes do.",
  ];
  return (
    <div className="rise">
      <PageHero dark eyebrow="Partner program" title="A vetted partner network — not a volume affiliate scheme." sub="We work with wholesalers, practitioners, and educators who share our standards. Built around transparency, not commission on quantity." />
      <section className="wrap" style={{ padding: "52px 32px 0" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 16 }}>
          {tracks.map((t,i)=>(
            <div key={i} className="card" style={{ padding: 28 }}>
              <span className="mono" style={{ fontSize: 13, color: "var(--forest)", fontWeight: 700 }}>{String(i+1).padStart(2,"0")}</span>
              <h3 style={{ fontSize: 19, margin: "8px 0 8px" }}>{t.t}</h3>
              <p style={{ fontSize: 14, color: "var(--ink-3)", lineHeight: 1.55 }}>{t.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: "44px 32px 0" }}>
        <div className="card" style={{ padding: 32, background: "var(--sage-tint)", border: "none" }}>
          <h3 className="display" style={{ fontSize: 22, marginBottom: 16 }}>How we keep it responsible</h3>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {principles.map((p,i)=>(
              <div key={i} style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, marginTop: 2 }}><path d="M20 6L9 17l-5-5"/></svg>
                <span style={{ fontSize: 15, color: "var(--ink-2)", lineHeight: 1.5 }}>{p}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="wrap" style={{ padding: "44px 32px 0", maxWidth: 720 }}>
        <SecHead n="—" title="Apply to partner" sub="Tell us who you are and how you'd work with us. We review every application personally." />
        <div className="card" style={{ padding: 28 }}>
          {sent ? (
            <div style={{ textAlign: "center", padding: "30px 0" }}>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 8 }}>Application received</h3>
              <p style={{ color: "var(--ink-3)", fontSize: 14.5 }}>We'll be in touch after review — typically within a week.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <CField label="Name / business" placeholder="Your name or company" value={pf.name} onChange={v => setPK("name", v)} />
                <CField label="Email" placeholder="you@email.com" value={pf.email} onChange={v => setPK("email", v)} />
              </div>
              <label style={{ display: "block" }}>
                <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 5 }}>Which track?</span>
                <select value={pf.track} onChange={e => setPK("track", e.target.value)} style={{ width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5, border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)" }}>
                  <option>Wholesale</option><option>Practitioner</option><option>Educator</option>
                </select>
              </label>
              <label style={{ display: "block" }}>
                <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 5 }}>Tell us about your work</span>
                <textarea rows="4" value={pf.message} onChange={e => setPK("message", e.target.value)} placeholder="Who you reach, and how you'd represent the products responsibly." style={{ width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5, resize: "vertical", border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)", outline: "none" }}></textarea>
              </label>
              <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={sendPartner}>Submit application</button>
            </div>
          )}
        </div>
      </section>
      <CTA go={go} />
    </div>
  );
}

/* ===================== WHOLESALE INQUIRIES ===================== */
function Wholesale({ go }) {
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ name: "", email: "", phone: "", volume: "", message: "" });
  const setK = (k, v) => setF(p => ({ ...p, [k]: v }));
  const send = () => {
    submitInquiry({ type: "wholesale", name: f.name, email: f.email,
      subject: "Wholesale inquiry" + (f.volume ? " · " + f.volume : ""),
      message: `Phone: ${f.phone || "—"}\nEstimated volume: ${f.volume || "—"}\n\n${f.message}` });
    setSent(true);
  };
  const perks = [
    { t: "Tiered bulk pricing", d: "Volume discounts on tablets and reference powders, scaled to your order size." },
    { t: "Batch documentation", d: "COA and purity reports for every batch you receive — ready for your records and clients." },
    { t: "Priority restock", d: "Standing orders and early access to new strengths and formats before they hit the catalog." },
    { t: "Domestic & discreet", d: "Shipped from British Columbia within Canada — no border fees, no USD exchange, plain packaging." },
  ];
  return (
    <div className="rise">
      <PageHero dark eyebrow="Wholesale inquiries"
        title="Bulk 7OH for retailers, clinics, and labs."
        sub="Ordering at volume? We supply licensed retailers and research teams across Canada with tiered pricing and full batch documentation." />

      {/* email callout */}
      <section className="wrap" style={{ padding: "40px 32px 0" }}>
        <div className="card" style={{ padding: "26px 30px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, flexWrap: "wrap", background: "var(--sage-tint)", border: "none" }}>
          <div>
            <div className="mono" style={{ fontSize: 12, letterSpacing: ".1em", textTransform: "uppercase", color: "var(--forest-deep)", marginBottom: 6 }}>For bulk purchasing options, contact</div>
            <a href="mailto:7ohyea@gmail.com" className="display" style={{ fontSize: 26, fontWeight: 700, color: "var(--forest-deep)" }}>7ohyea@gmail.com</a>
          </div>
          <a className="btn btn-primary" href="mailto:7ohyea@gmail.com?subject=Wholesale%20inquiry">Email us</a>
        </div>
      </section>

      <section className="wrap" style={{ padding: "40px 32px 0" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 16 }}>
          {perks.map((p, i) => (
            <div key={i} className="card" style={{ padding: 26, borderTop: "3px solid var(--forest)" }}>
              <h3 style={{ fontSize: 18, marginBottom: 8 }}>{p.t}</h3>
              <p style={{ fontSize: 14, color: "var(--ink-3)", lineHeight: 1.55 }}>{p.d}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap" style={{ padding: "48px 32px 0", maxWidth: 720 }}>
        <SecHead n="—" title="Request a wholesale quote" sub="Tell us what you need and we'll get back to you with pricing, usually within one business day." />
        <div className="card" style={{ padding: 28 }}>
          {sent ? (
            <div style={{ textAlign: "center", padding: "30px 0" }}>
              <div style={{ width: 56, height: 56, borderRadius: "50%", background: "var(--sage-tint)", display: "grid", placeItems: "center", margin: "0 auto 18px" }}>
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
              </div>
              <h3 className="display" style={{ fontSize: 22, marginBottom: 8 }}>Inquiry received</h3>
              <p style={{ color: "var(--ink-3)", fontSize: 14.5 }}>Thanks — we'll reply with wholesale pricing shortly.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <CField label="Name / business" placeholder="Your name or company" value={f.name} onChange={v => setK("name", v)} />
                <CField label="Email" placeholder="you@email.com" value={f.email} onChange={v => setK("email", v)} />
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                <CField label="Phone (optional)" placeholder="(555) 000-0000" value={f.phone} onChange={v => setK("phone", v)} />
                <CField label="Estimated monthly volume" placeholder="e.g. 500 tablets / 50 g" value={f.volume} onChange={v => setK("volume", v)} />
              </div>
              <label style={{ display: "block" }}>
                <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 5 }}>What are you looking for?</span>
                <textarea rows="4" value={f.message} onChange={e => setK("message", e.target.value)} placeholder="Products, strengths, and any documentation requirements." style={{ width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5, resize: "vertical", border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)", outline: "none" }}></textarea>
              </label>
              <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={send}>Submit inquiry</button>
            </div>
          )}
        </div>
      </section>
      <CTA go={go} />
    </div>
  );
}

/* ---------- shared closing CTA ---------- */
function CTA({ go }) {
  return (
    <section className="wrap" style={{ padding: "64px 32px 0" }}>
      <div className="card" style={{ padding: "44px", textAlign: "center", background: "var(--sage-tint)", border: "none" }}>
        <h2 className="display" style={{ fontSize: 28, marginBottom: 10 }}>Questions before you start?</h2>
        <p style={{ fontSize: 15, color: "var(--ink-2)", marginBottom: 22, maxWidth: 440, margin: "0 auto 22px" }}>Read the dosing guide, or reach out — we'd rather you ask than guess.</p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn btn-primary" onClick={()=>go("learn")}>Dosing guide</button>
          <button className="btn btn-ghost" onClick={()=>go("contact")}>Contact us</button>
        </div>
      </div>
    </section>
  );
}

Object.assign(window, { About, Shipping, Contact, Terms, Partner, Wholesale, PageHero });
