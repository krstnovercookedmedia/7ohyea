/* ============================================================
   7OHYEA — Blog: index + full sample article
   ============================================================ */

const POSTS = [
{
  id: "what-is-7oh",
  title: "What is 7-hydroxymitragynine, really?",
  cat: "Science",
  read: "6 min",
  date: "May 2026",
  tone: "t1",
  excerpt: "The alkaloid behind the name 7OHYEA — what it is, how it differs from raw leaf, and why potency demands more care, not less.",
  featured: true
},
{ id: "start-low", title: "Start low, go slow: a beginner's first week", cat: "Responsible use", read: "5 min", date: "May 2026", tone: "t4", excerpt: "A practical, no-hype walkthrough of finding your floor before your ceiling." },
{ id: "read-coa", title: "How to actually read a certificate of analysis", cat: "Transparency", read: "4 min", date: "Apr 2026", tone: "t3", excerpt: "Alkaloid percentages, heavy-metal limits, microbial screens — decoded line by line." },
{ id: "kratom-sleep", title: "7OH, rest, and recovery: what people report", cat: "Wellness", read: "5 min", date: "Apr 2026", tone: "t5", excerpt: "Why some reach for a low evening dose — and the honest limits of what we can claim." },
{ id: "tolerance", title: "Tolerance and rest days, explained", cat: "Responsible use", read: "4 min", date: "Mar 2026", tone: "t6", excerpt: "How tolerance builds, why daily use backfires, and how rotation keeps your baseline honest." },
{ id: "storage", title: "Storing botanicals so they actually last", cat: "Practical", read: "3 min", date: "Mar 2026", tone: "t2", excerpt: "Light, heat, and humidity are the enemies of alkaloid content. Here's the simple fix." }];


function Blog({ go }) {
  const cats = ["All", "Science", "Responsible use", "Transparency", "Wellness", "Practical"];
  const [cat, setCat] = useState("All");
  const feat = POSTS.find((p) => p.featured);
  const rest = POSTS.filter((p) => !p.featured && (cat === "All" || p.cat === cat));

  return (
    <div className="rise">
      <PageHero eyebrow="Blog" title="Notes on the leaf — and using it well." sub="Plain-spoken writing about kratom and 7OH: the science, the responsible-use practices, and the transparency the category usually skips." />

      {/* featured */}
      <section className="wrap" style={{ padding: "48px 32px 0" }}>
        <article className="card" style={{ overflow: "hidden", display: "grid", gridTemplateColumns: "1.05fr .95fr", cursor: "pointer" }}
        onClick={() => go("article", feat.id)}
        onMouseEnter={(e) => e.currentTarget.style.boxShadow = "var(--sh-2)"} onMouseLeave={(e) => e.currentTarget.style.boxShadow = "none"}>
          <PH tone={feat.tone} label="featured article" img={feat.img} style={{ minHeight: 320, borderRadius: 0 }} />
          <div style={{ padding: "40px 38px", display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 16 }}>
              <span className="tag tag-lab">{feat.cat}</span>
              <span style={{ fontSize: 12.5, color: "var(--ink-4)" }} className="mono">{feat.date} · {feat.read}</span>
            </div>
            <h2 className="display" style={{ fontSize: 30, lineHeight: 1.1, marginBottom: 12 }}>{feat.title}</h2>
            <p style={{ fontSize: 15.5, color: "var(--ink-2)", lineHeight: 1.6, marginBottom: 22 }}>{feat.excerpt}</p>
            <span className="btn btn-primary btn-sm" style={{ alignSelf: "flex-start" }}>Read article →</span>
          </div>
        </article>
      </section>

      {/* filters */}
      <section className="wrap" style={{ padding: "36px 32px 0" }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 26 }}>
          {cats.map((c) => <button key={c} className={"chip" + (cat === c ? " active" : "")} onClick={() => setCat(c)}>{c}</button>)}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 22 }}>
          {rest.map((p) =>
          <article key={p.id} className="card" style={{ overflow: "hidden", cursor: "pointer", display: "flex", flexDirection: "column", transition: "box-shadow .25s, transform .25s" }}
          onClick={() => go("article", p.id)}
          onMouseEnter={(e) => {e.currentTarget.style.boxShadow = "var(--sh-2)";e.currentTarget.style.transform = "translateY(-3px)";}}
          onMouseLeave={(e) => {e.currentTarget.style.boxShadow = "none";e.currentTarget.style.transform = "none";}}>
              <PH tone={p.tone} ratio="3 / 2" label="" img={p.img} />
              <div style={{ padding: "20px 20px 22px", display: "flex", flexDirection: "column", flex: 1 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 10 }}>
                  <span className="tag tag-lab">{p.cat}</span>
                  <span style={{ fontSize: 12, color: "var(--ink-4)" }} className="mono">{p.read}</span>
                </div>
                <h3 style={{ fontSize: 18.5, lineHeight: 1.15, marginBottom: 8 }}>{p.title}</h3>
                <p style={{ fontSize: 13.5, color: "var(--ink-3)", lineHeight: 1.5, flex: 1 }}>{p.excerpt}</p>
                <span style={{ fontSize: 13, color: "var(--forest)", fontWeight: 600, marginTop: 14 }}>Read →</span>
              </div>
            </article>
          )}
        </div>
      </section>

      {/* newsletter */}
      <section className="wrap" style={{ padding: "56px 32px 0" }}>
        <div className="card" style={{ padding: "38px 40px", background: "var(--forest)", color: "var(--paper)", border: "none", display: "flex", justifyContent: "space-between", alignItems: "center", gap: 28, flexWrap: "wrap" }}>
          <div style={{ maxWidth: 440 }}>
            <h3 className="display" style={{ fontSize: 24, marginBottom: 8 }}>Responsible-use notes, occasionally.</h3>
            <p style={{ fontSize: 14.5, color: "#d4ddcf", lineHeight: 1.55 }}>New lab batches and the odd well-researched article. No spam, no hype.</p>
          </div>
          <div style={{ display: "flex", gap: 10, flex: 1, minWidth: 280, maxWidth: 420 }}>
            <input placeholder="you@email.com" style={{ flex: 1, padding: "13px 16px", fontFamily: "var(--sans)", fontSize: 14.5, border: "none", borderRadius: "var(--r-pill)", background: "rgba(255,255,255,.12)", color: "var(--paper)", outline: "none" }} />
            <button className="btn" style={{ background: "var(--paper)", color: "rgb(255, 255, 255)" }}>Subscribe</button>
          </div>
        </div>
      </section>
    </div>);

}

/* ----------------------- Article ----------------------- */
function Article({ id, go }) {
  const post = POSTS.find((p) => p.id === id) || POSTS[0];
  const more = POSTS.filter((p) => p.id !== post.id).slice(0, 3);

  return (
    <div className="rise">
      <article className="wrap" style={{ maxWidth: 760, padding: "32px 32px 0" }}>
        <button onClick={() => go("blog")} style={{ fontSize: 13.5, color: "var(--ink-3)", marginBottom: 24, display: "inline-flex", alignItems: "center", gap: 6 }}>← All articles</button>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 18 }}>
          <span className="tag tag-lab">{post.cat}</span>
          <span className="mono" style={{ fontSize: 12.5, color: "var(--ink-4)" }}>{post.date} · {post.read} read</span>
        </div>
        <h1 className="display" style={{ fontSize: "clamp(30px,3.6vw,44px)", lineHeight: 1.08, marginBottom: 18 }}>{post.title}</h1>
        <p style={{ fontSize: 19, lineHeight: 1.55, color: "var(--ink-2)", marginBottom: 28 }}>{post.excerpt}</p>
      </article>

      <div className="wrap" style={{ maxWidth: 760, padding: "0 32px" }}>
        <PH tone={post.tone} ratio="16 / 9" label="article hero" img={post.img} style={{ borderRadius: "var(--r-lg)", marginBottom: 36 }} />
      </div>

      {post.body ?
      <div className="wrap article-body" style={{ maxWidth: 680, padding: "0 32px", whiteSpace: "pre-wrap" }}>
          {post.body.trim().split(/\n\s*\n/).map((para, i) => {
          const tx = para.trim();
          if (/^##\s+/.test(tx)) return <h2 key={i}>{tx.replace(/^##\s+/, "")}</h2>;
          if (/^>\s+/.test(tx)) return <blockquote key={i}>{tx.replace(/^>\s+/, "")}</blockquote>;
          return <p key={i}>{tx}</p>;
        })}
        </div> :

      <div className="wrap article-body" style={{ maxWidth: 680, padding: "0 32px" }}>
        <p>You've probably seen "7OH" on labels and in forum threads, usually wrapped in either hype or fear. The truth is more ordinary, and more useful: <strong>7-hydroxymitragynine is one of the alkaloids that occurs naturally in the kratom leaf</strong> — present in small amounts, and considerably more active than the leaf's primary compound, mitragynine.</p>

        <h2>It's a minor alkaloid by quantity, a major one by effect</h2>
        <p>Raw kratom leaf is mostly mitragynine, with 7-hydroxymitragynine making up a fraction of a percent. But potency and quantity aren't the same thing. A little 7OH goes a long way, which is exactly why concentrated tablets deserve more respect — not less — than a scoop of powder.</p>
        <blockquote>The more potent the format, the smaller your starting step should be. Potency is a reason to slow down, never to speed up.</blockquote>

        <h2>Why we standardize and test every batch</h2>
        <p>Because 7OH is so active, small variations matter. That's the entire reason we produce in a controlled facility and put each batch through an independent lab: so the number on the label is the number in the tablet. When you can see the alkaloid content, you can make a real decision instead of a hopeful guess.</p>
        <ul>
          <li><strong>Known content</strong> — every batch is quantified before it ships.</li>
          <li><strong>No spiking</strong> — we don't lace products with mystery additives.</li>
          <li><strong>Matched paperwork</strong> — the COA you read is the batch you receive.</li>
        </ul>

        <h2>What this means for how you use it</h2>
        <p>If you're coming from raw leaf, do not assume your usual amount translates. Start at the lowest available step, wait a full 45 minutes, and judge from there. Keep rest days. Don't combine it with alcohol or other sedatives. And if any of this feels like it's slipping out of your control, that's a signal worth taking seriously — there's a support line on our contact page, no judgment attached.</p>

        <div className="callout">
          <strong>Not medical advice.</strong> This article is general information, not a recommendation. 7OH products are sold for laboratory and research use and aren't approved to treat any condition. Talk to a healthcare professional about your situation.
        </div>

        <p>The name on our door is a wink, but the way we handle the compound isn't. Potent things deserve careful hands — ours, and yours.</p>
      </div>
      }

      {/* more */}
      <section className="wrap" style={{ padding: "60px 32px 0" }}>
        <h2 className="display" style={{ fontSize: 24, marginBottom: 22 }}>Keep reading</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 22 }}>
          {more.map((p) =>
          <article key={p.id} className="card" style={{ overflow: "hidden", cursor: "pointer" }}
          onClick={() => go("article", p.id)}
          onMouseEnter={(e) => e.currentTarget.style.boxShadow = "var(--sh-2)"} onMouseLeave={(e) => e.currentTarget.style.boxShadow = "none"}>
              <PH tone={p.tone} ratio="3 / 2" label="" />
              <div style={{ padding: "18px 18px 20px" }}>
                <span className="tag tag-lab" style={{ marginBottom: 10, display: "inline-flex" }}>{p.cat}</span>
                <h3 style={{ fontSize: 16.5, lineHeight: 1.18 }}>{p.title}</h3>
              </div>
            </article>
          )}
        </div>
      </section>
    </div>);

}

/* merge saved custom posts into the live catalog */
customPosts && customPosts().forEach((p) => {if (!POSTS.some((x) => x.id === p.id)) POSTS.push({ ...p, _custom: true });});

Object.assign(window, { Blog, Article, POSTS });