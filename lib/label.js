// Reads a label photo (data URL) with Claude vision. Returns {name, vintage}. Throws Error with .code = 'no_key' | 'api' | 'unreadable'.
const fail = (code, msg) => Object.assign(new Error(msg), { code });

export async function readLabel(image) {
  if (!process.env.ANTHROPIC_API_KEY) throw fail('no_key', 'Label reading is not configured (ANTHROPIC_API_KEY missing).');
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(image || '');
  if (!m) throw fail('unreadable', 'bad image');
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
    throw fail('api', `Label reading failed (${r.status})${msg ? ': ' + msg : ''}`);
  }
  let text = '';
  try { text = (JSON.parse(raw).content || []).filter((b) => b.type === 'text').map((b) => b.text).join('\n'); } catch {}
  const jm = /\{[\s\S]*\}/.exec(text);
  if (jm) { try { const o = JSON.parse(jm[0]); if (o.name) return { name: String(o.name), vintage: o.vintage == null || o.vintage === 'null' ? null : String(o.vintage) }; } catch {} }
  const nm = /"name"\s*:\s*"([^"]+)"/.exec(text), vm = /"vintage"\s*:\s*"?(\d{4})/.exec(text);
  if (nm) return { name: nm[1], vintage: vm ? vm[1] : null };
  console.error('label unparsable', model, text.slice(0, 300));
  throw fail('unreadable', `Could not read label. Model said: ${text.slice(0, 120) || '(nothing)'}`);
}
