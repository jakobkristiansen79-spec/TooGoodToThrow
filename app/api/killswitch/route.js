import { q, getSetting, setSetting } from '@/lib/db';
import { requireUser } from '@/lib/auth';

export async function GET() {
  const { error } = await requireUser(true); if (error) return error;
  return Response.json({ killed: await getSetting('killed', false) });
}
export async function POST(req) {
  const { error } = await requireUser(true); if (error) return error;
  const { on } = await req.json();
  await setSetting('killed', !!on);
  if (on) {
    await q('UPDATE invites SET revoked=true WHERE used_at IS NULL');
    await q("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='member')");
  }
  return Response.json({ killed: !!on });
}
