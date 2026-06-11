/* ============================================================
   7OHYEA — App shell: routing, cart state, age gate
   ============================================================ */

/* curated accent options (Kristine: "can we change color?") */
const ACCENTS = {
  "#4f7cf0": "Electric blue",
  "#2f6b4f": "Forest green",
  "#1f8a7a": "Teal",
  "#b65a39": "Terracotta",
  "#7a5ad0": "Plum",
};

const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "theme": "Restraint",
  "accent": "#4f7cf0"
}/*EDITMODE-END*/;

function applyTheme(theme, accent) {
  const root = document.documentElement;
  const dark = theme === "Restraint";
  root.setAttribute("data-theme", dark ? "restraint" : "");
  root.style.setProperty("--forest", accent);
  root.style.setProperty("--forest-deep",
    `color-mix(in oklab, ${accent}, ${dark ? "white 22%" : "black 14%"})`);
  root.style.setProperty("--ph-glow", `color-mix(in oklab, ${accent}, transparent 62%)`);
}
/* apply at eval time, before React mounts, so there's no flash of the wrong theme */
applyTheme(TWEAK_DEFAULTS.theme, TWEAK_DEFAULTS.accent);

function App() {
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);
  useEffect(() => { applyTheme(t.theme, t.accent); }, [t.theme, t.accent]);

  const [route, setRoute] = useState(() => {
    try { return JSON.parse(localStorage.getItem("7oh_route")) || { name: "home", param: null }; }
    catch { return { name: "home", param: null }; }
  });
  const [cart, setCart] = useState(() => {
    try { return JSON.parse(localStorage.getItem("7oh_cart")) || []; } catch { return []; }
  });
  const [verified, setVerified] = useState(() => localStorage.getItem("7oh_age") === "1");
  const [user, setUser] = useState(() => currentUser());
  const [, forceContent] = useState(0);

  const scrollRef = useRef(null);

  /* re-render the site when a teammate adds/edits/removes content in the admin */
  useEffect(() => {
    const h = () => forceContent(n => n + 1);
    window.addEventListener("content-changed", h);
    return () => window.removeEventListener("content-changed", h);
  }, []);

  /* keep the signed-in customer in sync across sign in / out / profile edits */
  useEffect(() => {
    const h = () => setUser(currentUser());
    window.addEventListener("auth-changed", h);
    return () => window.removeEventListener("auth-changed", h);
  }, []);

  /* hidden back-office entry: visiting the site with #admin opens the (passcode-gated) admin */
  useEffect(() => {
    const checkHash = () => {
      if ((location.hash || "").replace("#", "") === "admin") setRoute({ name: "admin", param: null });
    };
    checkHash();
    window.addEventListener("hashchange", checkHash);
    return () => window.removeEventListener("hashchange", checkHash);
  }, []);

  useEffect(() => { localStorage.setItem("7oh_route", JSON.stringify(route)); }, [route]);
  useEffect(() => { localStorage.setItem("7oh_cart", JSON.stringify(cart)); }, [cart]);
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTo({ top: 0, behavior: "instant" });
  }, [route.name, route.param]);

  const go = (name, param = null) => setRoute({ name, param });

  const addToCart = (id, qty = 1) => setCart(c => {
    const ex = c.find(i => i.id === id);
    if (ex) return c.map(i => i.id === id ? { ...i, qty: i.qty + qty } : i);
    return [...c, { id, qty }];
  });
  const setQty = (id, qty) => setCart(c => c.map(i => i.id === id ? { ...i, qty } : i));
  const removeItem = id => setCart(c => c.filter(i => i.id !== id));
  const placeOrder = () => setCart([]);
  const cartCount = cart.reduce((s, i) => s + i.qty, 0);

  const panel = (
    <TweaksPanel title="Tweaks">
      <TweakSection label="Theme" />
      <TweakRadio label="Look" value={t.theme} options={["Forest", "Restraint"]}
                  onChange={v => setTweak("theme", v)} />
      <TweakColor label="Accent color" value={t.accent} options={Object.keys(ACCENTS)}
                  onChange={v => setTweak("accent", v)} />
    </TweaksPanel>
  );

  if (!verified) return (<React.Fragment>
    <AgeGate onPass={() => { setVerified(true); localStorage.setItem("7oh_age", "1"); }} />
    {panel}
  </React.Fragment>);

  let page;
  switch (route.name) {
    case "shop":    page = <Shop go={go} addToCart={addToCart} />; break;
    case "product": page = <Product id={route.param} go={go} addToCart={addToCart} user={user} />; break;
    case "cart":    page = <Cart items={cart} setQty={setQty} removeItem={removeItem} go={go} placeOrder={placeOrder} user={user} />; break;
    case "learn":   page = <Learn go={go} />; break;
    case "about":    page = <About go={go} />; break;
    case "shipping": page = <Shipping go={go} />; break;
    case "contact":  page = <Contact go={go} />; break;
    case "wholesale": page = <Wholesale go={go} />; break;
    case "terms":    page = <Terms go={go} />; break;
    case "partner":  page = <Partner go={go} />; break;
    case "blog":     page = <Blog go={go} />; break;
    case "article":  page = <Article id={route.param} go={go} />; break;
    case "login":    page = <Login go={go} />; break;
    case "register": page = <Register go={go} />; break;
    case "reset":    page = <ResetPwd go={go} />; break;
    case "account":  page = <Account go={go} />; break;
    case "admin":    page = <Admin go={go} />; break;
    default:        page = <Home go={go} addToCart={addToCart} />;
  }

  return (
    <div id="scrollroot" ref={scrollRef} style={{ height: "100vh", overflowY: "auto", overflowX: "hidden" }}>
      <Banner />
      <Header route={route.name} go={go} cartCount={cartCount} onCart={() => go("cart")} user={user} />
      <main key={route.name + (route.param || "")}>{page}</main>
      <Footer go={go} />
      {panel}
    </div>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(<App />);
