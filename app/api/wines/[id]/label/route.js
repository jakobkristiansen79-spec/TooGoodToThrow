import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';

// Serves the stored label photo (shown on the needs-price list so you can see which bottle it is).
export async function GET(_req, { params }) {
  const { error } = await requireUser(); if (error) return error;
  const { id } = await params;
  const img = (await q('SELECT label_image FROM wines WHERE id=$1', [id]))[0]?.label_image;
  const m = /^data:(image\/[a-z]+);base64,(.+)$/.exec(img || '');
  if (!m) return new Response('no image', { status: 404 });
  return new Response(Buffer.from(m[2], 'base64'), { headers: { 'content-type': m[1], 'cache-control': 'private, max-age=86400' } });
}
