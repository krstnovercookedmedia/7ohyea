/* ============================================================
   7OHYEA — Customer accounts: Sign in · Register · Reset ·
   Account dashboard (orders + profile)
   ============================================================ */

const acctInput = {
  width: "100%", padding: "12px 14px", fontFamily: "var(--sans)", fontSize: 15,
  border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)",
  color: "var(--ink)", outline: "none", boxSizing: "border-box",
};
function AField({ label, type = "text", value, onChange, placeholder, autoFocus }) {
  return (
    <label style={{ display: "block" }}>
      <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 6 }}>{label}</span>
      <input type={type} value={value} placeholder={placeholder} autoFocus={autoFocus}
        onChange={e => onChange(e.target.value)} style={acctInput}
        onFocus={e => e.target.style.borderColor = "var(--forest)"}
        onBlur={e => e.target.style.borderColor = "var(--line)"} />
    </label>
  );
}
function AuthError({ msg }) {
  if (!msg) return null;
  return (
    <div style={{ display: "flex", gap: 9, alignItems: "flex-start", padding: "10px 13px", background: "var(--warn-bg)", borderRadius: "var(--r-sm)", fontSize: 13, color: "var(--warn)", lineHeight: 1.45 }}>
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}><circle cx="12" cy="12" r="10"/><path d="M12 8v5M12 16h.01" strokeLinecap="round"/></svg>
      {msg}
    </div>
  );
}
function AuthShell({ eyebrow, title, sub, children }) {
  return (
    <div className="rise" style={{ minHeight: "74vh", display: "grid", placeItems: "center", padding: "56px 24px" }}>
      <div style={{ width: "100%", maxWidth: 430 }}>
        <div className="card" style={{ padding: 34 }}>
          <span className="mono" style={{ fontSize: 12, letterSpacing: ".12em", textTransform: "uppercase", color: "var(--forest)" }}>{eyebrow}</span>
          <h1 className="display" style={{ fontSize: 28, margin: "12px 0 6px" }}>{title}</h1>
          {sub && <p style={{ fontSize: 14, color: "var(--ink-3)", marginBottom: 22, lineHeight: 1.5 }}>{sub}</p>}
          {children}
        </div>
      </div>
    </div>
  );
}

/* ----------------------- SIGN IN ----------------------- */
function Login({ go }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const submit = () => {
    const r = loginAccount({ email, password });
    if (r.error) return setErr(r.error);
    go("account");
  };
  return (
    <AuthShell eyebrow="Welcome back" title="Sign in" sub="Access your orders, addresses, and account details.">
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}
        onKeyDown={e => { if (e.key === "Enter") submit(); }}>
        <AField label="Email" type="email" value={email} onChange={v => { setEmail(v); setErr(""); }} placeholder="you@email.com" autoFocus />
        <AField label="Password" type="password" value={password} onChange={v => { setPassword(v); setErr(""); }} placeholder="••••••••" />
        <AuthError msg={err} />
        <button className="btn btn-primary btn-block" onClick={submit}>Sign in</button>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5 }}>
          <button onClick={() => go("reset")} style={{ color: "var(--ink-3)" }}>Forgot password?</button>
          <button onClick={() => go("register")} style={{ color: "var(--forest)", fontWeight: 600 }}>Create account</button>
        </div>
      </div>
    </AuthShell>
  );
}

/* ----------------------- REGISTER ----------------------- */
function Register({ go }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const submit = () => {
    const r = registerAccount({ name, email, password });
    if (r.error) return setErr(r.error);
    go("account");
  };
  return (
    <AuthShell eyebrow="Join 7OHYEA" title="Create your account" sub="Track orders, save your details, and check out faster.">
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}
        onKeyDown={e => { if (e.key === "Enter") submit(); }}>
        <AField label="Full name" value={name} onChange={v => { setName(v); setErr(""); }} placeholder="Alex Rivera" autoFocus />
        <AField label="Email" type="email" value={email} onChange={v => { setEmail(v); setErr(""); }} placeholder="you@email.com" />
        <AField label="Password" type="password" value={password} onChange={v => { setPassword(v); setErr(""); }} placeholder="At least 6 characters" />
        <AuthError msg={err} />
        <p style={{ fontSize: 12, color: "var(--ink-4)", lineHeight: 1.5 }}>
          By creating an account you confirm you are 19+ and that 7OH is legal to purchase where you live. Products are for research use only.
        </p>
        <button className="btn btn-primary btn-block" onClick={submit}>Create account</button>
        <div style={{ textAlign: "center", fontSize: 13.5 }}>
          <span style={{ color: "var(--ink-3)" }}>Already have an account? </span>
          <button onClick={() => go("login")} style={{ color: "var(--forest)", fontWeight: 600 }}>Sign in</button>
        </div>
      </div>
    </AuthShell>
  );
}

/* ----------------------- RESET PASSWORD ----------------------- */
function ResetPwd({ go }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [done, setDone] = useState(false);
  const submit = () => {
    const r = resetPassword({ email, password });
    if (r.error) return setErr(r.error);
    setDone(true);
  };
  if (done) {
    return (
      <AuthShell eyebrow="All set" title="Password updated">
        <p style={{ fontSize: 14.5, color: "var(--ink-2)", lineHeight: 1.6, marginBottom: 20 }}>
          Your password has been changed. You can now sign in with your new password.
        </p>
        <button className="btn btn-primary btn-block" onClick={() => go("login")}>Back to sign in</button>
      </AuthShell>
    );
  }
  return (
    <AuthShell eyebrow="Account recovery" title="Reset your password" sub="Enter your account email and choose a new password.">
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}
        onKeyDown={e => { if (e.key === "Enter") submit(); }}>
        <AField label="Email" type="email" value={email} onChange={v => { setEmail(v); setErr(""); }} placeholder="you@email.com" autoFocus />
        <AField label="New password" type="password" value={password} onChange={v => { setPassword(v); setErr(""); }} placeholder="At least 6 characters" />
        <AuthError msg={err} />
        <button className="btn btn-primary btn-block" onClick={submit}>Update password</button>
        <div style={{ textAlign: "center", fontSize: 13.5 }}>
          <button onClick={() => go("login")} style={{ color: "var(--ink-3)" }}>← Back to sign in</button>
        </div>
      </div>
    </AuthShell>
  );
}

/* ----------------------- ACCOUNT DASHBOARD ----------------------- */
function Account({ go }) {
  const user = currentUser();
  const [tab, setTab] = useState("orders");
  const [, force] = useState(0);
  useEffect(() => {
    const h = () => force(n => n + 1);
    window.addEventListener("auth-changed", h);
    return () => window.removeEventListener("auth-changed", h);
  }, []);

  if (!user) {
    return (
      <AuthShell eyebrow="Account" title="You're signed out" sub="Sign in to view your orders and account details.">
        <div style={{ display: "flex", gap: 10 }}>
          <button className="btn btn-primary btn-block" onClick={() => go("login")}>Sign in</button>
          <button className="btn btn-ghost btn-block" onClick={() => go("register")}>Register</button>
        </div>
      </AuthShell>
    );
  }

  const orders = ordersFor(user.email);

  return (
    <div className="rise">
      <PageHero eyebrow={`Signed in as ${user.email}`} title={`Hello, ${user.name.split(" ")[0]}.`}
        sub="Your orders, addresses, and account details — all in one place." />
      <section className="wrap" style={{ padding: "36px 32px 96px", maxWidth: 980 }}>
        <div style={{ display: "grid", gridTemplateColumns: "200px 1fr", gap: 36, alignItems: "start" }}>
          {/* side nav */}
          <div style={{ display: "flex", flexDirection: "column", gap: 4, position: "sticky", top: 92 }}>
            {[["orders", "Orders"], ["profile", "Profile"], ["security", "Security"]].map(([id, label]) => (
              <button key={id} onClick={() => setTab(id)} style={{
                textAlign: "left", padding: "11px 14px", borderRadius: "var(--r-sm)", fontSize: 14.5, fontWeight: 600,
                background: tab === id ? "var(--sage-tint)" : "transparent",
                color: tab === id ? "var(--forest-deep)" : "var(--ink-2)",
              }}>{label}</button>
            ))}
            <hr className="rule" style={{ margin: "8px 0" }} />
            <button onClick={() => { logoutAccount(); go("home"); }} style={{ textAlign: "left", padding: "11px 14px", fontSize: 14.5, color: "var(--warn)" }}>Sign out</button>
          </div>

          {/* panel */}
          <div>
            {tab === "orders" && <AccountOrders orders={orders} go={go} />}
            {tab === "profile" && <AccountProfile user={user} />}
            {tab === "security" && <AccountSecurity user={user} go={go} />}
          </div>
        </div>
      </section>
    </div>
  );
}

function AccountOrders({ orders, go }) {
  if (!orders.length) {
    return (
      <div className="card" style={{ padding: 40, textAlign: "center" }}>
        <h3 className="display" style={{ fontSize: 22, marginBottom: 8 }}>No orders yet</h3>
        <p style={{ fontSize: 14.5, color: "var(--ink-3)", marginBottom: 22 }}>When you place an order, it'll show up here with its status and contents.</p>
        <button className="btn btn-primary" onClick={() => go("shop")}>Browse the shop</button>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {orders.map(o => (
        <div key={o.id} className="card" style={{ padding: 22 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
            <div>
              <span className="mono" style={{ fontSize: 14, fontWeight: 700 }}>#{o.id}</span>
              <span style={{ fontSize: 13, color: "var(--ink-3)", marginLeft: 12 }}>{fmtDate(o.date)}</span>
            </div>
            <span className="tag tag-lab">{o.status}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, borderTop: "1px solid var(--line-2)", paddingTop: 14 }}>
            {(o.items || []).map((it, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 14, color: "var(--ink-2)" }}>
                <span>{it.qty} × {it.name}</span>
                <span className="tnum">${(it.price * it.qty).toFixed(2)}</span>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", borderTop: "1px solid var(--line-2)", marginTop: 14, paddingTop: 14 }}>
            <span style={{ fontSize: 13, color: "var(--ink-3)" }}>Paid via {o.payment || "card"}</span>
            <span className="display" style={{ fontSize: 18, fontWeight: 700 }}>${Number(o.total).toFixed(2)}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function AccountProfile({ user }) {
  const [name, setName] = useState(user.name);
  const [phone, setPhone] = useState(user.phone || "");
  const [address, setAddress] = useState(user.address || "");
  const [saved, setSaved] = useState(false);
  const save = () => { updateAccount({ name, phone, address }); setSaved(true); setTimeout(() => setSaved(false), 1800); };
  return (
    <div className="card" style={{ padding: 28 }}>
      <h3 style={{ fontSize: 19, marginBottom: 18 }}>Profile</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <AField label="Full name" value={name} onChange={setName} />
        <AField label="Email" value={user.email} onChange={() => {}} />
        <AField label="Phone" value={phone} onChange={setPhone} placeholder="(555) 000-0000" />
        <label style={{ display: "block" }}>
          <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 6 }}>Default shipping address</span>
          <textarea value={address} onChange={e => setAddress(e.target.value)} rows={3} placeholder="Street, city, province, postal code"
            style={{ ...acctInput, resize: "vertical", lineHeight: 1.5 }}
            onFocus={e => e.target.style.borderColor = "var(--forest)"} onBlur={e => e.target.style.borderColor = "var(--line)"} />
        </label>
        <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={save}>{saved ? "Saved ✓" : "Save changes"}</button>
      </div>
    </div>
  );
}

function AccountSecurity({ user, go }) {
  const [password, setPassword] = useState("");
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);
  const save = () => {
    const r = resetPassword({ email: user.email, password });
    if (r.error) return setErr(r.error);
    setSaved(true); setPassword(""); setTimeout(() => setSaved(false), 1800);
  };
  return (
    <div className="card" style={{ padding: 28 }}>
      <h3 style={{ fontSize: 19, marginBottom: 18 }}>Security</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 360 }}>
        <AField label="New password" type="password" value={password} onChange={v => { setPassword(v); setErr(""); }} placeholder="At least 6 characters" />
        <AuthError msg={err} />
        <button className="btn btn-primary" style={{ alignSelf: "flex-start" }} onClick={save}>{saved ? "Updated ✓" : "Change password"}</button>
      </div>
    </div>
  );
}

Object.assign(window, { Login, Register, ResetPwd, Account });
