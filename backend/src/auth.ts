import { createCipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { AppError } from './policy.ts';
export function hashPassword(password: string, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function verifyPassword(password: string, stored: string) {
  const [salt] = stored.split(':');
  const supplied = Buffer.from(hashPassword(password, salt));
  const expected = Buffer.from(stored);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
export function signSession(subject: string, session: string, key: string) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ sub: subject, sid: session, exp: Math.floor(Date.now()/1000) + 3600 })).toString('base64url');
  const message = header + '.' + body;
  return message + '.' + createHmac('sha256', key).update(message).digest('base64url');
}
export function verifySession(token: string, key: string) {
  const parts = token.split('.');
  if (parts.length !== 3 || token.length > 2048) throw new AppError(401, 'Invalid session');
  const [header, body, signature] = parts;
  const expected = createHmac('sha256', key).update(header + '.' + body).digest();
  const supplied = Buffer.from(signature, 'base64url');
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) throw new AppError(401, 'Invalid session');
  try {
    const claims = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (typeof claims.sub !== 'string' || typeof claims.sid !== 'string' ||
        !Number.isInteger(claims.exp) || claims.exp <= Date.now()/1000) throw new Error();
    return claims as { sub: string; sid: string; exp: number };
  } catch {
    throw new AppError(401, 'Invalid session');
  }
}
export function encryptSecret(value: string, key: Buffer, tenant: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(tenant));
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url');
}
