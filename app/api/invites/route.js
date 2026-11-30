import { q } from '@/lib/db';
import { requireUser, newToken, sha } from '@/lib/auth';

export async function GET() {
  const { error } = await requireUser(true); if (error) return error;
  const rows = await q(`SELECT id, name, expires_at, used_at, revoked, created_at,
    (used_at IS NULL AND NOT revoked AND expires_at > now()) AS open FROM invites ORDER BY id DESC LIMIT 50`);
  return Response.json({ invites: rows });
}

export async function POST(req) {
  const { error } = await requireUser(true); if (error) return error;
  const { name, hours } = await req.json();
  const h = Math.min(Math.max(Number(hours) || 24, 1), 24 * 14);
  if (!name || !String(name).trim()) return Response.json({ error: 'name required' }, { status: 400 });
  const token = newToken();
  await q("INSERT INTO invites(token_hash, name, expires_at) VALUES($1,$2, now() + ($3 || ' hours')::interval)", [sha(token), String(name).trim().slice(0, 60), String(h)]);
  const origin = new URL(req.url).origin;
  return Response.json({ link: `${origin}/invite/${token}`, hours: h }); // shown once; only the hash is stored
}

export async function DELETE(req) {
  const { error } = await requireUser(true); if (error) return error;
  const id = new URL(req.url).searchParams.get('id');
  await q('UPDATE invites SET revoked=true WHERE id=$1', [id]);
  return Response.json({ ok: true });
}
