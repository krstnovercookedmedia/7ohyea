// Normalize an email so address tricks (dots and +tags on Gmail, plus-tags
// elsewhere) can't be used to dodge one-per-account coupon limits.
export function normalizeEmail(email: string): string {
  const e = (email || '').trim().toLowerCase();
  const at = e.indexOf('@');
  if (at < 0) return e;
  let local = e.slice(0, at);
  const domain = e.slice(at + 1);
  local = local.split('+')[0];
  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    return local.replace(/\./g, '') + '@gmail.com';
  }
  return local + '@' + domain;
}
