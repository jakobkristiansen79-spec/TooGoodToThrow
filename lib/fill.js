// Background fill for a freshly captured wine: identify it, find Danish shop prices and a photo.
// Never throws: any failure leaves the wine on the "needs price" list with a note.
import { q } from './db';
import { lookupPrices, nameFromBarcode } from './lookup';
import { readLabel } from './label';
import { googleShopping, shoppingConfigured } from './shopping';

async function identify(w) {
  if (w.barcode) { const n = await nameFromBarcode(w.barcode); if (n) return { name: n }; }
  if (w.label_image) {
    try { const r = await readLabel(w.label_image); return { name: r.name, vintage: r.vintage }; }
    catch (e) { if (e.code === 'no_key') return { note: 'Label reading is not switched on - type the name.' }; if (!w.barcode) return { note: e.message }; }
  }
  if (w.barcode && shoppingConfigured()) {
    const hit = (await googleShopping(w.barcode).catch(() => []))[0];
    if (hit) return { name: hit.title };
  }
  return { note: w.barcode ? 'Barcode not recognised - type the wine name.' : 'Could not identify the bottle.' };
}

export async function fillWine(id) {
  try {
    const w = (await q('SELECT * FROM wines WHERE id=$1', [id]))[0];
    if (!w || w.lookup_state !== 'pending') return;
    let { name, vintage, name_pending: np } = w, note = null;
    if (np) {
      const r = await identify(w);
      if (r.name) { name = r.name; vintage = vintage || r.vintage || null; np = false; } else note = r.note;
    }
    let ref = null, image = null;
    if (!np) {
      const r = await lookupPrices(name);
      ref = r.reference; image = r.image;
      if (!ref) note = r.shopsFailed === r.shops.length ? 'Shops could not be reached - try again.' : 'No Danish shop price found.';
    }
    await q(`UPDATE wines SET name=$1, vintage=$2, name_pending=$3, reference_price=$4, reference_source=$5, image_url=COALESCE($6, image_url),
      lookup_state=$7, lookup_note=$8, updated_at=now() WHERE id=$9`,
      [name, vintage, np, ref ? ref.price : null, ref ? `${ref.shop}${ref.onSale ? ' (sale price!)' : ''}` : null, image,
       ref ? 'done' : 'needs_price', ref ? null : note, id]);
  } catch (e) {
    console.error('fill failed', id, e);
    await q("UPDATE wines SET lookup_state='needs_price', lookup_note=$1, updated_at=now() WHERE id=$2 AND lookup_state='pending'", [`Lookup failed: ${String(e.message || e).slice(0, 120)}`, id]).catch(() => {});
  }
}
