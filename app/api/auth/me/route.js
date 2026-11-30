import { currentUser } from '@/lib/auth';
export async function GET() {
  const u = await currentUser();
  return Response.json({ user: u });
}
