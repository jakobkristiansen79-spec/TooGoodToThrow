// Wine rows without the (large) stored label photo; has_label tells the UI whether one exists.
export const COLS = `id, barcode, name, vintage, reference_price, reference_source, claim_price, quantity, created_at, updated_at,
  image_url, lookup_state, name_pending, lookup_note, (label_image IS NOT NULL) AS has_label`;
export const slim = (w) => { if (!w) return w; const { label_image, ...rest } = w; return { ...rest, has_label: rest.has_label ?? Boolean(label_image) }; };
