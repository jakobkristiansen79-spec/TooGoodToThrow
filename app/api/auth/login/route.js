import crypto from 'node:crypto';
import { q } from '@/lib/db';
import { startSession } from '@/lib/auth';

export async function POST(req) {
  const { password } = await req.json().catch(() => ({}));
  const expected = process.env.OWNER_PASSWORD || '';
  const a = Buffer.from(String(password || ''));
  const b = Buffer.from(expected);
  const ok = expected.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) { await new Promise((r) => setTimeout(r, 800)); return Response.json({ error: 'wrong password' }, { status: 401 }); }
  let owner = (await q("SELECT id FROM users WHERE role='owner' LIMIT 1"))[0];
  if (!owner) owner = (await q("INSERT INTO users(name, role) VALUES('Owner','owner') RETURNING id"))[0];
  await startSession(owner.id, 60);
  return Response.json({ ok: true });
}
