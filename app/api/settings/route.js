import { setSetting } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { loadSettings } from '@/lib/settings';

export async function GET() {
  const { error } = await requireUser(); if (error) return error;
  return Response.json({ settings: await loadSettings() });
}
export async function PUT(req) {
  const { error } = await requireUser(true); if (error) return error;
  const b = await req.json();
  const s = {
    costPct: Math.min(Math.max(Number(b.costPct) || 35, 1), 200),
    defaultMarkup: { type: b.defaultMarkup?.type === 'fixed' ? 'fixed' : 'percent', value: Math.max(Number(b.defaultMarkup?.value) || 0, 0) },
    tiers: (b.tiers || []).map((t) => ({ upTo: t.upTo === null || t.upTo === '' ? null : Number(t.upTo), type: t.type === 'fixed' ? 'fixed' : 'percent', value: Math.max(Number(t.value) || 0, 0) }))
      .sort((a, c) => (a.upTo ?? Infinity) - (c.upTo ?? Infinity)),
  };
  await setSetting('pricing', s);
  return Response.json({ settings: s });
}
