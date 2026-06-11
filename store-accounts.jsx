/* ============================================================
   7OHYEA — Customer accounts, orders, reviews & inquiries store
   Front-end only: persists to localStorage so the prototype
   demonstrates the full flow. A real launch needs a server with
   proper authentication, password hashing, and a shared database.
   ============================================================ */

const ACCOUNTS_KEY  = "7oh_accounts";
const SESSION_KEY   = "7oh_user";
const ORDERS_KEY    = "7oh_orders";
const REVIEWS_KEY   = "7oh_reviews";
const INQUIRIES_KEY = "7oh_inquiries";
const REVIEW_SEED_FLAG = "7oh_reviews_seeded";

function _load(key) { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; } }
function _save(key, arr) {
  try { localStorage.setItem(key, JSON.stringify(arr)); return true; }
  catch (e) { alert("Couldn't save — the browser's storage may be full."); return false; }
}
function _uid(prefix) { return prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function notifyAuthChanged() { window.dispatchEvent(new Event("auth-changed")); }
function notifyContent() { window.dispatchEvent(new Event("content-changed")); }
function fmtDate(ts) {
  try { return new Date(ts).toLocaleDateString("en-CA", { year: "numeric", month: "short", day: "numeric" }); }
  catch { return ""; }
}

/* ----------------------- ACCOUNTS ----------------------- */
function accounts() { return _load(ACCOUNTS_KEY); }
function currentUser() {
  const e = localStorage.getItem(SESSION_KEY);
  if (!e) return null;
  return accounts().find(a => a.email === e) || null;
}
function registerAccount({ name, email, password }) {
  email = (email || "").trim().toLowerCase();
  name = (name || "").trim();
  if (!name) return { error: "Please enter your name." };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { error: "Please enter a valid email address." };
  if ((password || "").length < 6) return { error: "Password must be at least 6 characters." };
  const list = accounts();
  if (list.some(a => a.email === email)) return { error: "An account with this email already exists." };
  const acct = { name, email, password, phone: "", address: "", created: Date.now() };
  list.push(acct);
  if (!_save(ACCOUNTS_KEY, list)) return { error: "Couldn't save your account." };
  localStorage.setItem(SESSION_KEY, email);
  notifyAuthChanged();
  return { ok: true, user: acct };
}
function loginAccount({ email, password }) {
  email = (email || "").trim().toLowerCase();
  const acct = accounts().find(a => a.email === email);
  if (!acct || acct.password !== password) return { error: "Email or password is incorrect." };
  localStorage.setItem(SESSION_KEY, email);
  notifyAuthChanged();
  return { ok: true, user: acct };
}
function logoutAccount() { localStorage.removeItem(SESSION_KEY); notifyAuthChanged(); }
function resetPassword({ email, password }) {
  email = (email || "").trim().toLowerCase();
  const list = accounts();
  const i = list.findIndex(a => a.email === email);
  if (i < 0) return { error: "No account found with that email." };
  if ((password || "").length < 6) return { error: "Password must be at least 6 characters." };
  list[i].password = password;
  if (!_save(ACCOUNTS_KEY, list)) return { error: "Couldn't save." };
  return { ok: true };
}
function updateAccount(patch) {
  const u = currentUser();
  if (!u) return;
  const list = accounts();
  const i = list.findIndex(a => a.email === u.email);
  if (i >= 0) { list[i] = { ...list[i], ...patch }; _save(ACCOUNTS_KEY, list); notifyAuthChanged(); }
}

/* ----------------------- ORDERS ----------------------- */
function saveOrder(order) {
  const list = _load(ORDERS_KEY);
  const rec = {
    id: "7OH-" + Math.floor(1000 + Math.random() * 9000),
    date: Date.now(), status: "Processing",
    ...order,
  };
  list.unshift(rec);
  _save(ORDERS_KEY, list);
  return rec;
}
function ordersFor(email) { if (!email) return []; return _load(ORDERS_KEY).filter(o => o.email === email); }

/* ----------------------- REVIEWS ----------------------- */
function allReviews() { return _load(REVIEWS_KEY); }
function productReviews(pid) { return allReviews().filter(r => r.productId === pid && r.status === "published"); }
function productRating(pid) {
  const rs = productReviews(pid);
  if (!rs.length) return null;
  return Math.round((rs.reduce((s, r) => s + r.rating, 0) / rs.length) * 10) / 10;
}
function submitReview(r) {
  const list = allReviews();
  list.unshift({ id: _uid("rv-"), date: Date.now(), status: "pending", ...r });
  _save(REVIEWS_KEY, list);
  notifyContent();
}
function moderateReview(id, status) {
  const list = allReviews();
  const i = list.findIndex(r => r.id === id);
  if (i >= 0) { list[i].status = status; _save(REVIEWS_KEY, list); notifyContent(); }
}
function deleteReview(id) { _save(REVIEWS_KEY, allReviews().filter(r => r.id !== id)); notifyContent(); }

/* a small, realistic set of starter reviews so the feature reads as live.
   These are published; teammates can moderate or delete them in the admin. */
function seedReviews() {
  if (localStorage.getItem(REVIEW_SEED_FLAG)) return;
  const seed = [
    { productId: "berry-cherry-15", name: "Dr. M. Lainé", rating: 5, body: "Consistent alkaloid content batch to batch — exactly what we need for reference work. COA matched the certificate on file.", verified: true },
    { productId: "blue-razz-30", name: "Priya S.", rating: 5, body: "Fast domestic shipping and clean packaging. Purity numbers lined up with the lab report.", verified: true },
    { productId: "powder-7oh-93", name: "Coastal Analytics", rating: 4, body: "High purity and reproducible. Would appreciate larger bulk units, but quality is excellent.", verified: true },
    { productId: "orange-50", name: "J. Okafor", rating: 5, body: "Calibrated strength held up across our comparative study. Reliable supplier.", verified: true },
  ];
  const now = Date.now();
  const list = seed.map((s, i) => ({ id: _uid("rv-"), date: now - i * 86400000 * 6, status: "published", ...s }));
  _save(REVIEWS_KEY, list);
  localStorage.setItem(REVIEW_SEED_FLAG, "1");
}
seedReviews();

/* ----------------------- INQUIRIES ----------------------- */
function allInquiries() { return _load(INQUIRIES_KEY); }
function submitInquiry(q) {
  const list = allInquiries();
  list.unshift({ id: _uid("inq-"), date: Date.now(), status: "new", ...q });
  _save(INQUIRIES_KEY, list);
  notifyContent();
}
function markInquiry(id, status) {
  const list = allInquiries();
  const i = list.findIndex(q => q.id === id);
  if (i >= 0) { list[i].status = status; _save(INQUIRIES_KEY, list); notifyContent(); }
}
function deleteInquiry(id) { _save(INQUIRIES_KEY, allInquiries().filter(q => q.id !== id)); notifyContent(); }

Object.assign(window, {
  currentUser, registerAccount, loginAccount, logoutAccount, resetPassword, updateAccount, accounts,
  saveOrder, ordersFor,
  allReviews, productReviews, productRating, submitReview, moderateReview, deleteReview,
  allInquiries, submitInquiry, markInquiry, deleteInquiry,
  fmtDate,
});
