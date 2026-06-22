import { createHmac } from 'crypto';

function secret() {
  return process.env.ADMIN_PASSWORD || '7ohyea-admin';
}

export function isAdminKey(key: string | null): boolean {
  if (!key) return false;
  if (key === secret()) return true;
  try {
    const [payloadB64, sig] = key.split('.');
    if (!payloadB64 || !sig) return false;
    const payload = Buffer.from(payloadB64, 'base64url').toString();
    const data = JSON.parse(payload);
    if (Date.now() > data.exp) return false;
    const expected = createHmac('sha256', secret()).update(payload).digest('base64url');
    return sig === expected;
  } catch {
    return false;
  }
}

export function createResetToken(email: string): string {
  const payload = JSON.stringify({ email, exp: Date.now() + 3_600_000 });
  const sig = createHmac('sha256', secret()).update(payload).digest('base64url');
  return Buffer.from(payload).toString('base64url') + '.' + sig;
}
