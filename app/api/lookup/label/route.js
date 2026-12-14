import { requireUser } from '@/lib/auth';
import { readLabel } from '@/lib/label';

export const maxDuration = 30;

// Reads a label photo with Claude vision and returns {name, vintage}. Needs ANTHROPIC_API_KEY.
export async function POST(req) {
  const { error } = await requireUser(); if (error) return error;
  const { image } = await req.json();
  try { return Response.json(await readLabel(image)); }
  catch (e) {
    const status = { no_key: 501, api: 502, unreadable: 422 }[e.code] || 500;
    return Response.json({ error: e.message }, { status });
  }
}
