import { requireUser } from '@/lib/auth';

// Reads a label photo with Claude vision and returns {name, vintage}. Needs ANTHROPIC_API_KEY.
export async function POST(req) {
  const { error } = await requireUser(); if (error) return error;
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: 'Label reading is not configured (ANTHROPIC_API_KEY missing).' }, { status: 501 });
  const { image } = await req.json(); // data URL
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image || '');
  if (!m) return Response.json({ error: 'bad image' }, { status: 400 });
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: process.env.LABEL_MODEL || 'claude-haiku-5-5', max_tokens: 200,
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
        { type: 'text', text: 'This is a wine label. Reply with ONLY JSON: {"name":"producer + wine name as it would appear in a shop","vintage":"year or null"}' },
      ] }],
    }),
  });
  if (!r.ok) return Response.json({ error: 'label reading failed' }, { status: 502 });
  const j = await r.json();
  try {
    const t = j.content?.[0]?.text || '';
    return Response.json(JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)));
  } catch { return Response.json({ error: 'could not read label' }, { status: 422 }); }
}
