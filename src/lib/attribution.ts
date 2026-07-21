/**
 * Sales-source attribution — captures where a visitor came from (Google,
 * Facebook, Instagram, etc.) and preserves it through to checkout so each
 * order can be traced to its source. No cookies-consent banner needed
 * (first-party localStorage only).
 */

export interface Attribution {
  source: string;      // e.g. google, facebook, instagram, direct
  medium: string;      // e.g. cpc, social, organic, referral, (none)
  campaign: string;    // utm_campaign if present
  content: string;     // utm_content if present
  term: string;        // utm_term if present
  referrer: string;    // document.referrer host
  landing: string;     // first landing path
  clickId: string;     // gclid / fbclid if present
  ts: string;          // ISO timestamp of first touch
}

const KEY = '7oh_attr';

const EMPTY: Attribution = {
  source: 'direct', medium: '(none)', campaign: '', content: '', term: '',
  referrer: '', landing: '', clickId: '', ts: '',
};

export function hostToSource(host: string): { source: string; medium: string } {
  const h = host.toLowerCase();
  if (!h) return { source: 'direct', medium: '(none)' };
  if (h.includes('google')) return { source: 'google', medium: 'organic' };
  if (h.includes('bing')) return { source: 'bing', medium: 'organic' };
  if (h.includes('duckduckgo')) return { source: 'duckduckgo', medium: 'organic' };
  if (h.includes('facebook') || h.includes('fb.')) return { source: 'facebook', medium: 'social' };
  if (h.includes('instagram')) return { source: 'instagram', medium: 'social' };
  if (h.includes('t.co') || h.includes('twitter') || h.includes('x.com')) return { source: 'twitter', medium: 'social' };
  if (h.includes('tiktok')) return { source: 'tiktok', medium: 'social' };
  if (h.includes('reddit')) return { source: 'reddit', medium: 'social' };
  if (h.includes('youtube')) return { source: 'youtube', medium: 'social' };
  return { source: h.replace(/^www\./, ''), medium: 'referral' };
}

/**
 * Pure first-touch resolver — no DOM/window access, so it's safe to import
 * from Edge middleware as well as the browser. Given the landing URL's query
 * params and the referring host, it derives source/medium/campaign/etc.
 */
export function deriveAttribution(
  params: URLSearchParams,
  referrerHost: string,
  landing: string,
  ts: string,
): Attribution {
  const gclid = params.get('gclid') || '';
  const fbclid = params.get('fbclid') || '';

  let source = params.get('utm_source') || '';
  let medium = params.get('utm_medium') || '';

  if (!source) {
    if (gclid) { source = 'google'; medium = medium || 'cpc'; }
    else if (fbclid) { source = 'facebook'; medium = medium || 'cpc'; }
    else {
      const derived = hostToSource(referrerHost);
      source = derived.source; medium = medium || derived.medium;
    }
  }

  return {
    source: source || 'direct',
    medium: medium || '(none)',
    campaign: params.get('utm_campaign') || '',
    content: params.get('utm_content') || '',
    term: params.get('utm_term') || '',
    referrer: referrerHost,
    landing,
    clickId: gclid || fbclid || '',
    ts,
  };
}

/** Run once on first page load. Stores first-touch attribution if not already set. */
export function captureAttribution(): void {
  try {
    if (typeof window === 'undefined') return;
    if (localStorage.getItem(KEY)) return; // first-touch wins — don't overwrite

    const q = new URLSearchParams(window.location.search);
    const referrerHost = (() => {
      try {
        if (!document.referrer) return '';
        const h = new URL(document.referrer).hostname;
        // Ignore our own domain — internal navigation isn't a "referral".
        return h === window.location.hostname ? '' : h;
      } catch { return ''; }
    })();

    const attr = deriveAttribution(q, referrerHost, window.location.pathname, new Date().toISOString());
    localStorage.setItem(KEY, JSON.stringify(attr));
  } catch {
    /* storage blocked — attribution is best-effort */
  }
}

export function getAttribution(): Attribution {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(KEY) : null;
    return raw ? { ...EMPTY, ...JSON.parse(raw) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

/** Flatten to short string keys for Stripe metadata (values <500 chars). */
export function attributionToMetadata(a: Attribution): Record<string, string> {
  return {
    attr_source: a.source,
    attr_medium: a.medium,
    ...(a.campaign ? { attr_campaign: a.campaign } : {}),
    ...(a.referrer ? { attr_referrer: a.referrer } : {}),
    ...(a.landing ? { attr_landing: a.landing } : {}),
    ...(a.clickId ? { attr_click_id: a.clickId } : {}),
  };
}
