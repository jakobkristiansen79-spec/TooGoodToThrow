import { after } from 'next/server';
import { q } from '@/lib/db';
import { requireUser } from '@/lib/auth';
import { fillWine } from '@/lib/fill';

export const maxDuration = 60;

// "Try again": re-run the background lookup for a wine that ended up on the needs-price list.
export async function POST(_req, { params }) {
  const { error } = await requireUser(); if (error) return error;
  const { id } = await params;
  const r = await q("UPDATE wines SET lookup_state='pending', lookup_note=NULL, updated_at=now() WHERE id=$1 AND lookup_state<>'pending' RETURNING id", [id]);
  if (r.length) after(() => fillWine(Number(id)));
  return Response.json({ ok: true });
}
