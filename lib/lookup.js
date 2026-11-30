// Price lookup against Danish wine shops. Each adapter returns [{shop, title, price, url, onSale}].
// Prices are single-bottle prices in DKK. Failures are swallowed per shop so one broken shop never blocks the rest.
const UA = { 'user-agent': 'Mozilla/5.0 (compatible; VinkaelderBot/0.1)' };
const withTimeout = (p, ms = 6000) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

const num = (s) => {
  if (s == null) return null;
  const m = String(s).replace(/\./g, '').replace(',', '.').match(/\d+(\.\d+)?/);
  return m ? Number(m[0]) : null;
};

// Shopify stores (Den Sidste Flaske): predictive search JSON.
async function shopify(shop, base, query) {
  const r = await withTimeout(fetch(`${base}/search/suggest.json?q=${encodeURIComponent(query)}&resources[type]=product&resources[limit]=5`, { headers: UA }));
  if (!r.ok) throw new Error(`${shop} ${r.status}`);
  const j = await r.json();
  return (j.resources?.results?.products || []).map((p) => ({
    shop, title: p.title, price: num(p.price), url: base + p.url,
    onSale: p.compare_at_price_max && Number(p.compare_at_price_max) > Number(p.price),
  }));
}

// Generic: fetch the shop's search page and read schema.org Product JSON-LD, falling back to price meta tags.
async function generic(shop, searchUrl, query) {
  const r = await withTimeout(fetch(searchUrl.replace('{q}', encodeURIComponent(query)), { headers: UA }));
  if (!r.ok) throw new Error(`${shop} ${r.status}`);
  const html = await r.text();
  const out = [];
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const walk = (n) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) return n.forEach(walk);
        if (n['@type'] === 'Product' && n.offers) {
          const o = Array.isArray(n.offers) ? n.offers[0] : n.offers;
          const price = num(o.price ?? o.lowPrice);
          if (price) out.push({ shop, title: n.name, price, url: n.url || o.url || searchUrl, onSale: false });
        }
        Object.values(n).forEach(walk);
      };
      walk(JSON.parse(m[1]));
    } catch {}
  }
  return out.slice(0, 5);
}

const SHOPS = [
  (q) => shopify('Den Sidste Flaske', 'https://densidsteflaske.dk', q),
  (q) => generic('Jysk Vin', 'https://www.jyskvin.dk/search?search={q}', q),
  (q) => generic('Philipsen Wine', 'https://philipsonwine.com/search?q={q}', q),
  (q) => generic('Supervin', 'https://www.supervin.dk/search?q={q}', q),
  (q) => generic('Theis Vine', 'https://www.theis-vine.dk/search?q={q}', q),
  (q) => generic('Laudrup Vin', 'https://laudrup.dk/search?q={q}', q),
];

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
function score(query, title) {
  const qt = norm(query), tt = new Set(norm(title));
  if (!qt.length) return 0;
  return qt.filter((w) => tt.has(w)).length / qt.length;
}

export async function lookupPrices(query) {
  const settled = await Promise.allSettled(SHOPS.map((f) => f(query)));
  const hits = settled.filter((s) => s.status === 'fulfilled').flatMap((s) => s.value)
    .map((h) => ({ ...h, match: score(query, h.title) }))
    .filter((h) => h.price && h.match >= 0.6)
    .sort((a, b) => b.match - a.match || a.price - b.price);
  const shopsFailed = settled.filter((s) => s.status === 'rejected').length;
  // Reference = lowest NON-sale single-bottle price among good matches; fall back to sale price if that is all there is.
  const regular = hits.filter((h) => !h.onSale);
  const pick = (regular.length ? regular : hits).slice().sort((a, b) => a.price - b.price)[0] || null;
  return { hits, reference: pick, shopsFailed };
}

export async function nameFromBarcode(barcode) {
  try {
    const r = await withTimeout(fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json?fields=product_name,brands,quantity`, { headers: UA }));
    const j = await r.json();
    if (j.status === 1 && j.product?.product_name) return [j.product.brands, j.product.product_name].filter(Boolean).join(' ');
  } catch {}
  return null;
}
