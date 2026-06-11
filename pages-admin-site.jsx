/* ============================================================
   7OHYEA — "Site content" admin tab
   Schema-light editor over the SITE content store. Edits a local
   draft and commits all changes at once. Uses the shared form
   controls exported from pages-admin.jsx.
   ============================================================ */

/* text field shorthand */
function TF({ label, hint, value, onChange, multi, rows }) {
  return (
    <Field label={label} hint={hint}>
      {multi
        ? <TextArea value={value || ""} onChange={onChange} rows={rows || 3} />
        : <TextInput value={value || ""} onChange={onChange} />}
    </Field>
  );
}

/* editor for an array of records (objects) */
function RecordList({ items, fields, onChange, label, addLabel }) {
  const setItem = (i, key, v) => { const n = items.map(x => ({ ...x })); n[i][key] = v; onChange(n); };
  const blank = () => { const o = {}; fields.forEach(f => o[f.key] = f.type === "lines" ? [] : ""); return o; };
  return (
    <div>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {items.map((it, i) => (
          <div key={i} className="card" style={{ padding: 16, background: "var(--paper-2)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
              <span className="mono" style={{ fontSize: 11.5, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--ink-4)" }}>{label} {i + 1}</span>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn btn-ghost btn-sm" disabled={i === 0} style={{ opacity: i === 0 ? .4 : 1, padding: "6px 10px" }}
                  onClick={() => { const n = [...items]; [n[i-1], n[i]] = [n[i], n[i-1]]; onChange(n); }}>↑</button>
                <button className="btn btn-ghost btn-sm" disabled={i === items.length - 1} style={{ opacity: i === items.length - 1 ? .4 : 1, padding: "6px 10px" }}
                  onClick={() => { const n = [...items]; [n[i+1], n[i]] = [n[i], n[i+1]]; onChange(n); }}>↓</button>
                <button className="btn btn-ghost btn-sm" style={{ color: "var(--warn)" }}
                  onClick={() => onChange(items.filter((_, j) => j !== i))}>Remove</button>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: fields.length > 1 && fields.every(f => !f.multi && f.type !== "lines") ? "1fr 1fr" : "1fr", gap: "0 18px" }}>
              {fields.map(f => (
                f.type === "lines"
                  ? <Field key={f.key} label={f.label} hint="One per line.">
                      <TextArea value={(it[f.key] || []).join("\n")} rows={f.rows || 2}
                        onChange={v => setItem(i, f.key, v.split("\n"))} />
                    </Field>
                  : <Field key={f.key} label={f.label}>
                      {f.multi
                        ? <TextArea value={it[f.key] || ""} rows={f.rows || 3} onChange={v => setItem(i, f.key, v)} />
                        : <TextInput value={it[f.key] || ""} onChange={v => setItem(i, f.key, v)} />}
                    </Field>
              ))}
            </div>
          </div>
        ))}
      </div>
      <button className="btn btn-dark btn-sm" style={{ marginTop: 12 }} onClick={() => onChange([...items, blank()])}>
        {addLabel || "+ Add"}
      </button>
    </div>
  );
}

/* simple list of strings */
function LinesList({ items, onChange, rows }) {
  return (
    <div>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {items.map((it, i) => (
          <div key={i} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
            <div style={{ flex: 1 }}><TextArea value={it} rows={rows || 2} onChange={v => { const n = [...items]; n[i] = v; onChange(n); }} /></div>
            <button className="btn btn-ghost btn-sm" style={{ color: "var(--warn)", marginTop: 4 }} onClick={() => onChange(items.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
      </div>
      <button className="btn btn-dark btn-sm" style={{ marginTop: 12 }} onClick={() => onChange([...items, ""])}>+ Add paragraph</button>
    </div>
  );
}

/* collapsible section */
function AccSection({ title, desc, open, onToggle, children }) {
  return (
    <div className="card" style={{ overflow: "hidden" }}>
      <button onClick={onToggle} style={{ width: "100%", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, padding: "18px 22px", textAlign: "left" }}>
        <span>
          <span style={{ fontSize: 16.5, fontWeight: 600, display: "block" }}>{title}</span>
          {desc && <span style={{ fontSize: 12.5, color: "var(--ink-3)", marginTop: 2, display: "block" }}>{desc}</span>}
        </span>
        <span style={{ fontSize: 22, color: "var(--forest)", transform: open ? "rotate(45deg)" : "none", transition: "transform .25s", flexShrink: 0 }}>+</span>
      </button>
      {open && <div style={{ padding: "4px 22px 24px", borderTop: "1px solid var(--line)" }}>{children}</div>}
    </div>
  );
}

function SubLabel({ children }) {
  return <div className="mono" style={{ fontSize: 11.5, letterSpacing: ".07em", textTransform: "uppercase", color: "var(--forest)", margin: "20px 0 12px", fontWeight: 700 }}>{children}</div>;
}

/* ===================== SITE CONTENT EDITOR ===================== */
function SiteContent() {
  const [draft, setDraft] = useState(() => siteClone(SITE));
  const [dirty, setDirty] = useState(false);
  const [open, setOpen] = useState("banner");
  const [savedFlash, setSavedFlash] = useState(false);

  const edit = fn => { setDraft(d => { const n = siteClone(d); fn(n); return n; }); setDirty(true); setSavedFlash(false); };
  const toggle = id => setOpen(o => o === id ? "" : id);

  const commit = () => { if (saveSite(draft)) { setDirty(false); setSavedFlash(true); setTimeout(() => setSavedFlash(false), 2200); } };
  const reset = () => {
    if (!confirm("Reset ALL site content back to the original defaults? Your text edits will be lost.")) return;
    resetSite();
    setDraft(siteClone(window.SITE));
    setDirty(false);
  };

  return (
    <div style={{ position: "relative" }}>
      <p style={{ fontSize: 14, color: "var(--ink-3)", marginBottom: 20, maxWidth: 620 }}>
        Edit the words across the site. Open a section, make changes, then hit <strong>Save changes</strong> at the bottom. Everything is restorable with “Reset to defaults”.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 12, paddingBottom: 96 }}>

        {/* BANNER */}
        <AccSection title="Announcement banner" desc="A thin strip across the very top of every page." open={open === "banner"} onToggle={() => toggle("banner")}>
          <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 14, cursor: "pointer", margin: "16px 0" }}>
            <input type="checkbox" checked={draft.banner.enabled} onChange={e => edit(n => n.banner.enabled = e.target.checked)} style={{ width: 16, height: 16, accentColor: "var(--forest)" }} />
            Show the banner
          </label>
          <TF label="Banner text" value={draft.banner.text} onChange={v => edit(n => n.banner.text = v)} />
        </AccSection>

        {/* HOMEPAGE */}
        <AccSection title="Homepage" desc="Hero, positioning panel, and dosing teaser." open={open === "home"} onToggle={() => toggle("home")}>
          <SubLabel>Hero</SubLabel>
          <TF label="Eyebrow (small text above headline)" value={draft.home.eyebrow} onChange={v => edit(n => n.home.eyebrow = v)} />
          <TF label="Headline" hint="Press Enter for a line break." multi value={draft.home.headline} onChange={v => edit(n => n.home.headline = v)} />
          <TF label="Sub-text" multi value={draft.home.sub} onChange={v => edit(n => n.home.sub = v)} />
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 18px" }}>
            <TF label="Primary button" value={draft.home.ctaPrimary} onChange={v => edit(n => n.home.ctaPrimary = v)} />
            <TF label="Secondary button" value={draft.home.ctaSecondary} onChange={v => edit(n => n.home.ctaSecondary = v)} />
            <TF label="Floating card — title" value={draft.home.badgeTitle} onChange={v => edit(n => n.home.badgeTitle = v)} />
            <TF label="Floating card — subtitle" value={draft.home.badgeSub} onChange={v => edit(n => n.home.badgeSub = v)} />
          </div>
          <SubLabel>Hero stats (the 3 numbers)</SubLabel>
          <RecordList items={draft.home.stats} label="Stat" addLabel="+ Add stat"
            fields={[{ key: "n", label: "Number" }, { key: "l", label: "Label" }]}
            onChange={arr => edit(n => n.home.stats = arr)} />
          <SubLabel>Positioning panel</SubLabel>
          <TF label="Eyebrow" value={draft.home.posEyebrow} onChange={v => edit(n => n.home.posEyebrow = v)} />
          <TF label="Title" value={draft.home.posTitle} onChange={v => edit(n => n.home.posTitle = v)} />
          <TF label="Body" multi value={draft.home.posBody} onChange={v => edit(n => n.home.posBody = v)} />
          <Field label="Tags" hint="One per line."><TextArea value={draft.home.posTags.join("\n")} rows={2} onChange={v => edit(n => n.home.posTags = v.split("\n"))} /></Field>
          <SubLabel>Dosing teaser</SubLabel>
          <TF label="Eyebrow" value={draft.home.dosingEyebrow} onChange={v => edit(n => n.home.dosingEyebrow = v)} />
          <TF label="Title" value={draft.home.dosingTitle} onChange={v => edit(n => n.home.dosingTitle = v)} />
          <TF label="Body" multi value={draft.home.dosingBody} onChange={v => edit(n => n.home.dosingBody = v)} />
          <TF label="Button" value={draft.home.dosingCta} onChange={v => edit(n => n.home.dosingCta = v)} />
        </AccSection>

        {/* REASSURANCE */}
        <AccSection title="Trust strip" desc="The four reassurance points under the hero." open={open === "reassurance"} onToggle={() => toggle("reassurance")}>
          <RecordList items={draft.reassurance} label="Point" addLabel="+ Add point"
            fields={[{ key: "k", label: "Title" }, { key: "v", label: "Detail", multi: true, rows: 2 }]}
            onChange={arr => edit(n => n.reassurance = arr)} />
        </AccSection>

        {/* ABOUT */}
        <AccSection title="About page" open={open === "about"} onToggle={() => toggle("about")}>
          <TF label="Hero title" multi value={draft.about.heroTitle} onChange={v => edit(n => n.about.heroTitle = v)} />
          <SubLabel>Story paragraphs</SubLabel>
          <LinesList items={draft.about.paras} rows={3} onChange={arr => edit(n => n.about.paras = arr)} />
          <SubLabel>Value cards</SubLabel>
          <RecordList items={draft.about.values} label="Value" addLabel="+ Add value"
            fields={[{ key: "t", label: "Title" }, { key: "d", label: "Detail", multi: true, rows: 2 }]}
            onChange={arr => edit(n => n.about.values = arr)} />
          <SubLabel>Stat band</SubLabel>
          <RecordList items={draft.about.stats} label="Stat" addLabel="+ Add stat"
            fields={[{ key: "n", label: "Number" }, { key: "l", label: "Label" }]}
            onChange={arr => edit(n => n.about.stats = arr)} />
        </AccSection>

        {/* SHIPPING */}
        <AccSection title="Shipping & returns" open={open === "shipping"} onToggle={() => toggle("shipping")}>
          <TF label="Hero title" value={draft.shipping.heroTitle} onChange={v => edit(n => n.shipping.heroTitle = v)} />
          <TF label="Hero sub-text" multi value={draft.shipping.heroSub} onChange={v => edit(n => n.shipping.heroSub = v)} />
          <SubLabel>Shipping options</SubLabel>
          <RecordList items={draft.shipping.options} label="Option" addLabel="+ Add option"
            fields={[{ key: "t", label: "Name" }, { key: "d", label: "Detail" }, { key: "p", label: "Price tag" }]}
            onChange={arr => edit(n => n.shipping.options = arr)} />
          <SubLabel>Shipping FAQs</SubLabel>
          <RecordList items={draft.shipping.faqs} label="Q" addLabel="+ Add question"
            fields={[{ key: "q", label: "Question" }, { key: "a", label: "Answer", multi: true, rows: 3 }]}
            onChange={arr => edit(n => n.shipping.faqs = arr)} />
        </AccSection>

        {/* CONTACT */}
        <AccSection title="Contact page" open={open === "contact"} onToggle={() => toggle("contact")}>
          <TF label="Hero title" value={draft.contact.heroTitle} onChange={v => edit(n => n.contact.heroTitle = v)} />
          <TF label="Hero sub-text" multi value={draft.contact.heroSub} onChange={v => edit(n => n.contact.heroSub = v)} />
          <SubLabel>Info cards</SubLabel>
          <RecordList items={draft.contact.blocks} label="Card" addLabel="+ Add card"
            fields={[{ key: "h", label: "Heading" }, { key: "lines", label: "Lines", type: "lines", rows: 2 }]}
            onChange={arr => edit(n => n.contact.blocks = arr)} />
          <SubLabel>Support callout</SubLabel>
          <TF label="Title" value={draft.contact.supportTitle} onChange={v => edit(n => n.contact.supportTitle = v)} />
          <TF label="Body" multi value={draft.contact.supportBody} onChange={v => edit(n => n.contact.supportBody = v)} />
          <TF label="Phone line" value={draft.contact.supportLine} onChange={v => edit(n => n.contact.supportLine = v)} />
        </AccSection>

        {/* LEARN */}
        <AccSection title="Learn & dosing" desc="Hero, dosing ranges, rules, ingredients, lab table." open={open === "learn"} onToggle={() => toggle("learn")}>
          <TF label="Hero eyebrow" value={draft.learn.heroEyebrow} onChange={v => edit(n => n.learn.heroEyebrow = v)} />
          <TF label="Hero title" value={draft.learn.heroTitle} onChange={v => edit(n => n.learn.heroTitle = v)} />
          <TF label="Hero sub-text" multi value={draft.learn.heroSub} onChange={v => edit(n => n.learn.heroSub = v)} />
          <SubLabel>Dosing ranges</SubLabel>
          <RecordList items={draft.learn.dosing} label="Range" addLabel="+ Add range"
            fields={[{ key: "range", label: "Range" }, { key: "label", label: "Label" }, { key: "note", label: "Note", multi: true, rows: 2 }]}
            onChange={arr => edit(n => n.learn.dosing = arr)} />
          <SubLabel>Responsible-use rules</SubLabel>
          <RecordList items={draft.learn.rules} label="Rule" addLabel="+ Add rule"
            fields={[{ key: "t", label: "Title" }, { key: "d", label: "Detail", multi: true, rows: 3 }]}
            onChange={arr => edit(n => n.learn.rules = arr)} />
          <SubLabel>What's inside (ingredients)</SubLabel>
          <RecordList items={draft.learn.alkaloids} label="Row" addLabel="+ Add row"
            fields={[{ key: "name", label: "Name" }, { key: "pct", label: "Percent" }, { key: "role", label: "Role", multi: true, rows: 2 }]}
            onChange={arr => edit(n => n.learn.alkaloids = arr)} />
          <SubLabel>Lab results table</SubLabel>
          <RecordList items={draft.learn.coa} label="Batch" addLabel="+ Add batch"
            fields={[{ key: "batch", label: "Batch #" }, { key: "product", label: "Product" }, { key: "mit", label: "Mitragynine" }, { key: "metals", label: "Metals" }, { key: "micro", label: "Microbial" }]}
            onChange={arr => edit(n => n.learn.coa = arr)} />
        </AccSection>

        {/* FAQ */}
        <AccSection title="FAQ" desc="The accordion on the Learn page." open={open === "faq"} onToggle={() => toggle("faq")}>
          <RecordList items={draft.faq} label="Q" addLabel="+ Add question"
            fields={[{ key: "q", label: "Question" }, { key: "a", label: "Answer", multi: true, rows: 3 }]}
            onChange={arr => edit(n => n.faq = arr)} />
        </AccSection>

        {/* FOOTER */}
        <AccSection title="Footer" open={open === "footer"} onToggle={() => toggle("footer")}>
          <TF label="Tagline" multi value={draft.footer.tagline} onChange={v => edit(n => n.footer.tagline = v)} />
          <TF label="Legal / copyright line" multi value={draft.footer.legal} onChange={v => edit(n => n.footer.legal = v)} />
          <TF label="Notice (bottom-right)" value={draft.footer.notice} onChange={v => edit(n => n.footer.notice = v)} />
          <p style={adminUI.hint}>Footer navigation links map to real pages and are managed in code.</p>
        </AccSection>

        {/* TERMS */}
        <AccSection title="Terms & Conditions" open={open === "terms"} onToggle={() => toggle("terms")}>
          <TF label="Last updated" value={draft.terms.lastUpdated} onChange={v => edit(n => n.terms.lastUpdated = v)} />
          <SubLabel>Sections</SubLabel>
          <RecordList items={draft.terms.sections} label="Section" addLabel="+ Add section"
            fields={[{ key: "h", label: "Heading" }, { key: "b", label: "Body", multi: true, rows: 4 }]}
            onChange={arr => edit(n => n.terms.sections = arr)} />
        </AccSection>
      </div>

      {/* sticky save bar */}
      <div style={{ position: "sticky", bottom: 0, marginTop: -80, display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 14,
        padding: "16px 20px", background: "var(--header-bg-scrolled)", backdropFilter: "saturate(1.2) blur(12px)",
        borderTop: "1px solid var(--line)", borderRadius: "var(--r)" }}>
        {savedFlash && <span style={{ fontSize: 13.5, color: "var(--forest-deep)", fontWeight: 600 }}>✓ Saved — changes are live</span>}
        {dirty && !savedFlash && <span style={{ fontSize: 13, color: "var(--ink-3)" }}>Unsaved changes</span>}
        <button className="btn btn-ghost btn-sm" onClick={reset}>Reset to defaults</button>
        <button className="btn btn-primary" onClick={commit} disabled={!dirty} style={{ opacity: dirty ? 1 : .5 }}>Save changes</button>
      </div>
    </div>
  );
}

Object.assign(window, { SiteContent });
