import { cookies } from 'next/headers';
import crypto from 'node:crypto';
import { q, getSetting } from './db';

export const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const newToken = () => crypto.randomBytes(24).toString('base64url');
const COOKIE = 'vk_session';

export async function startSession(userId, days = 30) {
  const token = newToken();
  await q("INSERT INTO sessions(user_id, token_hash, expires_at) VALUES($1,$2, now() + ($3 || ' days')::interval)", [userId, sha(token), String(days)]);
  (await cookies()).set(COOKIE, token, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: days * 86400 });
}

export async function endSession() {
  const c = await cookies();
  const t = c.get(COOKIE)?.value;
  if (t) await q('DELETE FROM sessions WHERE token_hash=$1', [sha(t)]);
  c.delete(COOKIE);
}

export async function currentUser() {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  const r = await q(
    `SELECT u.id, u.name, u.role FROM sessions s JOIN users u ON u.id=s.user_id
     WHERE s.token_hash=$1 AND s.expires_at > now() AND u.revoked=false`, [sha(t)]);
  if (!r.length) return null;
  if (r[0].role !== 'owner' && (await getSetting('killed', false))) return null;
  return r[0];
}

export async function requireUser(ownerOnly = false) {
  const u = await currentUser();
  if (!u) return { error: Response.json({ error: 'unauthorized' }, { status: 401 }) };
  if (ownerOnly && u.role !== 'owner') return { error: Response.json({ error: 'forbidden' }, { status: 403 }) };
  return { user: u };
}
