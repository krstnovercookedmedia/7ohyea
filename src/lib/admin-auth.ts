import { createHmac, scryptSync, randomBytes, timingSafeEqual } from 'crypto';

function secret(): string {
  return process.env.ADMIN_PASSWORD ?? '';
}

export const ALL_SECTIONS = ['overview', 'orders', 'messages', 'customers', 'products', 'promotions', 'reviews', 'blog', 'content', 'emails', 'campaigns', 'reports', 'subscribers', 'users'];
export const GRANTABLE_SECTIONS = ALL_SECTIONS.filter(s => s !== 'users');

export interface AdminSession { uid: string; email: string; name: string; perms: string[]; owner: boolean; }

function sign(payloadObj: Record<string, unknown>): string {
  const payload = JSON.stringify(payloadObj);
  const sig = createHmac('sha256', secret()).update(payload).digest('base64url');
  return Buffer.from(payload).toString('base64url') + '.' + sig;
}
function readSigned(token: string): Record<string, unknown> | null {
  try {
    const [b64, sig] = token.split('.');
    if (!b64 || !sig) return null;
    const payload = Buffer.from(b64, 'base64url').toString();
    const expected = createHmac('sha256', secret()).update(payload).digest('base64url');
    if (sig !== expected) return null;
    const data = JSON.parse(payload);
    if (data.exp && Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

export function issueToken(s: AdminSession, ttlMs = 7 * 24 * 60 * 60 * 1000): string {
  return sign({ uid: s.uid, email: s.email, name: s.name, perms: s.perms, owner: s.owner, exp: Date.now() + ttlMs });
}

export function getSession(key: string | null): AdminSession | null {
  if (!key) return null;
  if (secret() && key === secret()) {
    return { uid: 'owner', email: 'owner', name: 'Owner', perms: ALL_SECTIONS, owner: true };
  }
  const data = readSigned(key);
  if (!data) return null;
  return {
    uid: String(data.uid ?? ''), email: String(data.email ?? ''), name: String(data.name ?? ''),
    perms: Array.isArray(data.perms) ? data.perms as string[] : [], owner: !!data.owner,
  };
}

export function isAdminKey(key: string | null): boolean {
  return getSession(key) !== null;
}
export function hasPerm(key: string | null, section: string): boolean {
  const s = getSession(key);
  return !!s && (s.owner || s.perms.includes(section));
}
export function requirePerm(req: { headers: { get(name: string): string | null } }, section: string): boolean {
  return hasPerm(req.headers.get('x-admin-key'), section);
}
export function isOwner(req: { headers: { get(name: string): string | null } }): boolean {
  return getSession(req.headers.get('x-admin-key'))?.owner === true;
}

export function hashPassword(pw: string): string {
  const salt = randomBytes(16).toString('hex');
  const dk = scryptSync(pw, salt, 32).toString('hex');
  return `${salt}:${dk}`;
}
export function verifyPassword(pw: string, stored: string): boolean {
  try {
    const [salt, dk] = (stored || '').split(':');
    if (!salt || !dk) return false;
    const test = scryptSync(pw, salt, 32);
    const a = Buffer.from(dk, 'hex');
    return a.length === test.length && timingSafeEqual(a, test);
  } catch {
    return false;
  }
}

export function createResetToken(email: string): string {
  const payload = JSON.stringify({ email, exp: Date.now() + 3_600_000 });
  const sig = createHmac('sha256', secret()).update(payload).digest('base64url');
  return Buffer.from(payload).toString('base64url') + '.' + sig;
}
