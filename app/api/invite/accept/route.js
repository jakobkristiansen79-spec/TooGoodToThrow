import { q, getSetting } from '@/lib/db';
import { sha, startSession } from '@/lib/auth';

export async function POST(req) {
  const { token } = await req.json().catch(() => ({}));
  if (await getSetting('killed', false)) return Response.json({ error: 'Invitations are switched off.' }, { status: 403 });
  if (!token) return Response.json({ error: 'invalid' }, { status: 400 });
  // Atomic single use: only one request can flip used_at from NULL.
  const claimed = await q(
    `UPDATE invites SET used_at=now() WHERE token_hash=$1 AND used_at IS NULL AND revoked=false AND expires_at > now() RETURNING name`, [sha(token)]);
  if (!claimed.length) return Response.json({ error: 'This link has expired or was already used.' }, { status: 410 });
  const user = (await q("INSERT INTO users(name, role) VALUES($1,'member') RETURNING id", [claimed[0].name]))[0];
  await startSession(user.id, 30);
  return Response.json({ ok: true });
}
