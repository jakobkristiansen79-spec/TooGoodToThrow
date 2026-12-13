import { requireUser } from '@/lib/auth';

export const maxDuration = 30;

// Reads a label photo with Claude vision and returns {name, vintage}. Needs ANTHROPIC_API_KEY.
export async function POST(req) {
  const { error } = await requireUser(); if (error) return error;
  if (!process.env.ANTHROPIC_API_KEY) return Response.json({ error: 'Label reading is not configured (ANTHROPIC_API_KEY missing).' }, { status: 501 });
  const { image } = await req.json(); // data URL
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image || '');
  if (!m) return Response.json({ error: 'bad image' }, { status: 400 });
  const model = process.env.LABEL_MODEL || 'claude-sonnet-5-5';
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model, max_tokens: 400,
      system: 'You read wine bottle labels. Answer with one JSON object and nothing else.',
      messages: [{ role: 'user', content: [
        { type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } },
        { type: 'text', text: 'Read this wine label. Return ONLY JSON like {"name":"producer + cuvee/wine name + appellation if prominent, as a Danish wine shop would list it","vintage":"2019 or null"}. Do not include the vintage in name.' },
      ] }],
    }),
  });
  const raw = await r.text();
  if (!r.ok) {
    console.error('label api error', r.status, raw.slice(0, 500));
    let msg = ''; try { msg = JSON.parse(raw).error?.message || ''; } catch {}
    return Response.json({ error: `Label reading failed (${r.status})${msg ? ': ' + msg : ''}` }, { status: 502 });
  }
  let text = '';
  try { text = (JSON.parse(raw).content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'); } catch {}
  const jm = /\{[\s\S]*\}/.exec(text);
  if (jm) { try { const o = JSON.parse(jm[0]); if (o.name) return Response.json({ name: String(o.name), vintage: o.vintage == null ? null : String(o.vintage) }); } catch {} }
  const nm = /"name"\s*:\s*"([^"]+)"/.exec(text), vm = /"vintage"\s*:\s*"?(\d{4})/.exec(text);
  if (nm) return Response.json({ name: nm[1], vintage: vm ? vm[1] : null });
  console.error('label unparsable', model, text.slice(0, 300));
  return Response.json({ error: `Could not read label. Model said: ${text.slice(0, 120) || '(nothing)'}` }, { status: 422 });
}
