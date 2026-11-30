import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function GET() {
  const { error } = await requireUser(true); if (error) return error;
  return Response.json({ users: await q("SELECT id, name, revoked, created_at FROM users WHERE role='member' ORDER BY id DESC") });
}
export async function DELETE(req) {
  const { error } = await requireUser(true); if (error) return error;
  const id = new URL(req.url).searchParams.get('id');
  await q("UPDATE users SET revoked=true WHERE id=$1 AND role='member'", [id]);
  await q('DELETE FROM sessions WHERE user_id=$1', [id]);
  return Response.json({ ok: true });
}
