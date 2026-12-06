// The SECOND site-wide bar: the Black Friday email-signup banner (2026-11-28).
//
// Owner approved, 2026-11-28: "Second banner on the whole site, directly BELOW
// the existing top banner … New banner text: 'Black Friday sale on now. Join our
// email list to hear about it first.' with a 'Subscribe' link/button to the
// signup. Make it dismissible like the first one, and easy to switch off from
// /admin after the sale ends."
//
// 🔴 TWO SWITCHES, and they do different jobs:
//   • `SALE_BANNER.enabled` (here, code) — the hard switch. False and the bar
//     is not in the HTML at all from the next deploy.
//   • the `site_content` row `SALE_BANNER_SETTING_KEY` (/admin → Promotions) —
//     the owner's switch, no deploy. Absent = ON.
// The bar is SERVER-RENDERED (it cannot pop in and shove the page down) and the
// admin switch is read after hydration from `/api/site-banner`. When that says
// off, the bar hides and the answer is cached in localStorage, so the pre-paint
// script in layout.tsx hides it before first paint on every later page load.
// Net cost of switching it off in /admin: one brief flash on each visitor's
// first page view afterwards. Flip `enabled` too at the next deploy to remove
// even that.
//
// ⚠️ Signing up normally buys nothing but news. The 15% here is the owner's
// one-time Black Friday exception (2026-11-28), backed by the BF15 welcome
// email in bfWelcome.ts.
//
// ⚠️ Import-free: layout.tsx interpolates the keys into a pre-paint script.

export const SALE_BANNER = {
  /** The hard switch. False = gone from every page at the next deploy. */
  // OFF 2026-12-06: Black Friday ended Dec 5 (owner: "it was supposed to stop
  // on dec 5"). The BF15 welcome email already stops on its own at endsAt.
  enabled: false,
  // Owner, 2026-11-28: changed from "…to hear about it first." once the BF15
  // welcome code was approved (bfWelcome.ts, through Dec 5). ⚠️ Switch the
  // banner OFF in /admin → Promotions when the code ends, or this line keeps
  // promising 15% off.
  text: 'Black Friday sale on now. Join our email list for 15% off.',
  cta: 'Subscribe',
} as const;

/** localStorage: the visitor closed it with ×. Bump the suffix for a new message. */
export const SALE_BANNER_DISMISS_KEY = '7oh_sale_banner_bf2026';

/** localStorage: the cached "admin switched it off" answer, read before paint. */
export const SALE_BANNER_OFF_KEY = '7oh_sale_banner_off';

/** The one site_content key /admin may write for this. */
export const SALE_BANNER_SETTING_KEY = 'sale_banner_enabled';

/** Stored value → on/off. Missing / blank → on. */
export function saleBannerEnabledFrom(value: string | null | undefined): boolean {
  if (value == null) return true;
  const v = value.trim().toLowerCase();
  if (v === '') return true;
  return !(v === '0' || v === 'false' || v === 'off' || v === 'no');
}

export const saleBannerValue = (enabled: boolean) => (enabled ? '1' : '0');

/** The pre-paint script body: hide the bar if dismissed or switched off. */
export const SALE_BANNER_PREPAINT =
  `try{if(localStorage.getItem(${JSON.stringify(SALE_BANNER_DISMISS_KEY)})==='1'||localStorage.getItem(${JSON.stringify(SALE_BANNER_OFF_KEY)})==='1')document.documentElement.setAttribute('data-sale-done','1')}catch(e){}`;
