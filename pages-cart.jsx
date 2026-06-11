/* ============================================================
   7OHYEA — Cart + Checkout
   ============================================================ */

function Cart({ items, setQty, removeItem, go, placeOrder, user }) {
  const [step, setStep] = useState("cart"); // cart · checkout · done
  const [ship, setShip] = useState("standard");
  const [pay, setPay] = useState("etransfer");
  const [placed, setPlaced] = useState(null);
  const lines = items.map(i => ({ ...i, p: PRODUCTS.find(x => x.id === i.id) })).filter(l => l.p);
  const sub = lines.reduce((s, l) => s + l.p.price * l.qty, 0);
  const shipCost = sub > 75 || sub === 0 ? 0 : (ship === "express" ? 14 : 6);
  const total = sub + shipCost;
  const PAY_LABELS = { etransfer: "Interac e-Transfer", credit: "Credit card", debit: "Debit card" };

  const placeAndConfirm = () => {
    const rec = saveOrder({
      email: user ? user.email : "guest",
      items: lines.map(l => ({ id: l.p.id, name: l.p.name, price: l.p.price, qty: l.qty })),
      total, shipping: shipCost, payment: PAY_LABELS[pay],
    });
    setPlaced(rec);
    setStep("done");
  };

  if (step === "done") {
    return (
      <div className="rise wrap" style={{ padding: "80px 32px", maxWidth: 620, textAlign: "center" }}>
        <div style={{ width: 64, height: 64, borderRadius: "50%", background: "var(--sage-tint)", display: "grid", placeItems: "center", margin: "0 auto 24px" }}>
          <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="var(--forest)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6L9 17l-5-5"/></svg>
        </div>
        <h1 className="display" style={{ fontSize: 34, marginBottom: 12 }}>Order confirmed.</h1>
        <p style={{ fontSize: 16, color: "var(--ink-2)", lineHeight: 1.6, marginBottom: 8 }}>Thanks — order <span className="mono">#{placed ? placed.id : "7OH-0000"}</span> is on its way in discreet packaging.</p>
        {placed && placed.payment === "Interac e-Transfer" && (
          <p style={{ fontSize: 13.5, color: "var(--warn)", marginBottom: 8, lineHeight: 1.55, maxWidth: 460, margin: "0 auto 8px" }}>
            Please send your e-Transfer of ${Number(placed.total).toFixed(2)} to <strong>7ohyea@gmail.com</strong> using order #{placed.id} as the message. We ship once payment is received.
          </p>
        )}
        <p style={{ fontSize: 14, color: "var(--ink-3)", marginBottom: 28, lineHeight: 1.6, maxWidth: 440, margin: "0 auto 28px" }}>
          {user ? "You can track this order any time from your account." : "Create an account to track your orders and check out faster next time."}
        </p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button className="btn btn-primary" onClick={() => { placeOrder(); go(user ? "account" : "shop"); }}>{user ? "View my orders" : "Continue shopping"}</button>
          <button className="btn btn-ghost" onClick={() => { placeOrder(); go("shop"); }}>Continue shopping</button>
        </div>
      </div>
    );
  }

  if (!lines.length) {
    return (
      <div className="rise wrap" style={{ padding: "90px 32px", textAlign: "center" }}>
        <h1 className="display" style={{ fontSize: 32, marginBottom: 12 }}>Your cart is empty</h1>
        <p style={{ color: "var(--ink-3)", marginBottom: 26 }}>New here? The Start-Low Starter Kit is the gentlest way in.</p>
        <button className="btn btn-primary btn-lg" onClick={() => go("shop")}>Browse the shop</button>
      </div>
    );
  }

  return (
    <div className="rise wrap" style={{ padding: "34px 32px 20px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 14, marginBottom: 28 }}>
        <h1 className="display" style={{ fontSize: 34 }}>{step === "cart" ? "Your cart" : "Checkout"}</h1>
        <div style={{ flex: 1 }} />
        {["cart","checkout"].map((s,i) => (
          <span key={s} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: step === s ? "var(--forest)" : "var(--ink-4)", fontWeight: step === s ? 600 : 400 }}>
            <span style={{ width: 22, height: 22, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: 12, background: step === s ? "var(--forest)" : "var(--paper-3)", color: step === s ? "var(--paper)" : "var(--ink-3)" }}>{i+1}</span>
            {s === "cart" ? "Bag" : "Details"}
            {i === 0 && <span style={{ width: 26, height: 1, background: "var(--line)" }} />}
          </span>
        ))}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1.6fr .9fr", gap: 32, alignItems: "start" }}>
        {/* left */}
        <div>
          {step === "cart" ? (
            <div className="card" style={{ overflow: "hidden" }}>
              {lines.map((l, i) => (
                <div key={l.id} style={{ display: "flex", gap: 18, padding: 18, borderBottom: i < lines.length-1 ? "1px solid var(--line-2)" : "none", alignItems: "center" }}>
                  <PH tone={l.p.tone} label="" mark="" style={{ width: 88, height: 88, flexShrink: 0, borderRadius: "var(--r)" }} />
                  <div style={{ flex: 1 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 10 }}>
                      <div>
                        <h3 style={{ fontSize: 17 }}>{l.p.name}</h3>
                        <p style={{ fontSize: 13, color: "var(--ink-3)", margin: "2px 0 8px" }}>{l.p.count} · {l.p.purity} 7OH</p>
                      </div>
                      <span className="display" style={{ fontSize: 18, fontWeight: 600 }}>${l.p.price * l.qty}</span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                      <div style={{ display: "flex", alignItems: "center", border: "1px solid var(--line)", borderRadius: 99 }}>
                        <button onClick={() => setQty(l.id, Math.max(1, l.qty-1))} style={{ padding: "6px 13px", fontSize: 16, color: "var(--ink-2)" }}>−</button>
                        <span className="tnum" style={{ width: 24, textAlign: "center", fontSize: 14, fontWeight: 600 }}>{l.qty}</span>
                        <button onClick={() => setQty(l.id, l.qty+1)} style={{ padding: "6px 13px", fontSize: 16, color: "var(--ink-2)" }}>+</button>
                      </div>
                      <button onClick={() => removeItem(l.id)} style={{ fontSize: 13, color: "var(--ink-3)" }}>Remove</button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
              <FormCard title="Contact">
                <Field label="Email" placeholder="you@email.com" />
                <Field label="Phone" placeholder="(555) 000-0000" />
              </FormCard>
              <FormCard title="Shipping address">
                <Field label="Full name" placeholder="Alex Rivera" />
                <Field label="Street address" placeholder="123 Garden St" />
                <div style={{ display: "grid", gridTemplateColumns: "1.4fr 1fr .8fr", gap: 12 }}>
                  <Field label="City" placeholder="Nanaimo" />
                  <Field label="Province" placeholder="BC" />
                  <Field label="Postal code" placeholder="V9R 1A1" />
                </div>
                <div style={{ display: "flex", gap: 9, alignItems: "flex-start", padding: 12, background: "var(--sage-tint)", borderRadius: "var(--r-sm)", fontSize: 12.5, color: "var(--forest-deep)", lineHeight: 1.5 }}>
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ flexShrink: 0, marginTop: 1 }}><circle cx="12" cy="12" r="10"/><path d="M12 8v5M12 16h.01" strokeLinecap="round"/></svg>
                  We ship within Canada only. Orders to provinces where 7OH is restricted are declined and refunded automatically.
                </div>
              </FormCard>
              <FormCard title="Shipping method">
                {[["standard","Standard · 2–4 days", sub>75?0:6],["express","Express · 1–2 days", 14]].map(([id,label,cost]) => (
                  <button key={id} onClick={() => setShip(id)} style={{ display: "flex", alignItems: "center", gap: 12, padding: 14, border: `1px solid ${ship===id?"var(--forest)":"var(--line)"}`, borderRadius: "var(--r)", textAlign: "left", background: ship===id?"var(--sage-tint)":"transparent" }}>
                    <span style={{ width: 18, height: 18, borderRadius: "50%", border: `2px solid ${ship===id?"var(--forest)":"var(--line)"}`, display: "grid", placeItems: "center" }}>{ship===id && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--forest)" }} />}</span>
                    <span style={{ flex: 1, fontSize: 14.5, fontWeight: 500 }}>{label}</span>
                    <span style={{ fontWeight: 600, fontSize: 14 }}>{cost === 0 ? "Free" : "$"+cost}</span>
                  </button>
                ))}
              </FormCard>
              <FormCard title="Payment method">
                {[
                  ["etransfer", "Interac e-Transfer", "Pay by e-Transfer to 7ohyea@gmail.com"],
                  ["credit", "Credit card", "Visa, Mastercard, Amex"],
                  ["debit", "Debit card", "Visa Debit · Interac Online"],
                ].map(([id, label, note]) => (
                  <button key={id} onClick={() => setPay(id)} style={{ display: "flex", alignItems: "center", gap: 12, padding: 14, border: `1px solid ${pay===id?"var(--forest)":"var(--line)"}`, borderRadius: "var(--r)", textAlign: "left", background: pay===id?"var(--sage-tint)":"transparent" }}>
                    <span style={{ width: 18, height: 18, borderRadius: "50%", border: `2px solid ${pay===id?"var(--forest)":"var(--line)"}`, display: "grid", placeItems: "center", flexShrink: 0 }}>{pay===id && <span style={{ width: 8, height: 8, borderRadius: "50%", background: "var(--forest)" }} />}</span>
                    <span style={{ flex: 1 }}>
                      <span style={{ fontSize: 14.5, fontWeight: 600, display: "block" }}>{label}</span>
                      <span style={{ fontSize: 12.5, color: "var(--ink-3)" }}>{note}</span>
                    </span>
                  </button>
                ))}
                {pay === "etransfer" ? (
                  <div style={{ padding: 14, background: "var(--paper-2)", borderRadius: "var(--r-sm)", fontSize: 13, color: "var(--ink-2)", lineHeight: 1.55 }}>
                    Send your e-Transfer to <strong>7ohyea@gmail.com</strong> after placing the order. Use your order number as the message. We ship as soon as payment is received.
                  </div>
                ) : (
                  <React.Fragment>
                    <Field label="Card number" placeholder="4242 4242 4242 4242" />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                      <Field label="Expiry" placeholder="MM / YY" />
                      <Field label="CVC" placeholder="123" />
                    </div>
                  </React.Fragment>
                )}
              </FormCard>
            </div>
          )}
          {step === "cart" && (
            <button onClick={() => go("shop")} style={{ marginTop: 16, fontSize: 14, color: "var(--ink-3)" }}>← Continue shopping</button>
          )}
        </div>

        {/* summary */}
        <div className="card" style={{ padding: 24, position: "sticky", top: 92 }}>
          <h3 style={{ fontSize: 17, marginBottom: 16 }}>Order summary</h3>
          <Row k="Subtotal" v={`$${sub}`} />
          <Row k="Shipping" v={shipCost === 0 ? "Free" : `$${shipCost}`} />
          {sub < 75 && sub > 0 && <p style={{ fontSize: 12.5, color: "var(--forest)", margin: "2px 0 0" }}>Add ${75 - sub} for free shipping</p>}
          <hr className="rule" style={{ margin: "16px 0" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 18 }}>
            <span style={{ fontWeight: 600 }}>Total</span>
            <span className="display tnum" style={{ fontSize: 26, fontWeight: 700 }}>${total}</span>
          </div>
          {step === "cart" ? (
            <button className="btn btn-primary btn-block btn-lg" onClick={() => setStep("checkout")}>Checkout</button>
          ) : (
            <button className="btn btn-primary btn-block btn-lg" onClick={placeAndConfirm}>Place order · ${total}</button>
          )}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 7, marginTop: 14, fontSize: 12, color: "var(--ink-3)" }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/></svg>
            Secure checkout · 19+ verified
          </div>
        </div>
      </div>
    </div>
  );
}

function FormCard({ title, children }) {
  return (
    <div className="card" style={{ padding: 22 }}>
      <h3 style={{ fontSize: 16, marginBottom: 16 }}>{title}</h3>
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>{children}</div>
    </div>
  );
}
function Field({ label, placeholder }) {
  return (
    <label style={{ display: "block" }}>
      <span style={{ fontSize: 12.5, color: "var(--ink-3)", display: "block", marginBottom: 5 }}>{label}</span>
      <input placeholder={placeholder} style={{
        width: "100%", padding: "11px 14px", fontFamily: "var(--sans)", fontSize: 14.5,
        border: "1px solid var(--line)", borderRadius: "var(--r-sm)", background: "var(--paper)", color: "var(--ink)", outline: "none",
      }} onFocus={e => e.target.style.borderColor = "var(--forest)"} onBlur={e => e.target.style.borderColor = "var(--line)"} />
    </label>
  );
}
function Row({ k, v }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", fontSize: 14.5, padding: "4px 0", color: "var(--ink-2)" }}>
      <span>{k}</span><span className="tnum" style={{ fontWeight: 600, color: "var(--ink)" }}>{v}</span>
    </div>
  );
}

Object.assign(window, { Cart });
