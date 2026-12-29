// Stock comes from the server as one row per size. The screens show it the way a shop thinks:
// one product (per colour) with a row of sizes, each size with its own quantity.

export const LOW_STOCK = 2; // a size with this many pairs or fewer is flagged "low"
export const COMMON_SIZES = ['36', '37', '38', '39', '40', '41', '42', '43', '44', '45', '46', '47'];

export const bySize = (a, b) => Number(a) - Number(b);
export const isShoeSize = (text) => /^\d{1,2}([.,]5)?$/.test(String(text).trim()) && Number(String(text).replace(',', '.')) >= 10;

export function groupStock(rows) {
  const groups = new Map();
  for (const row of rows) {
    const key = `${row.product_id}|${row.color.toLowerCase()}`;
    if (!groups.has(key)) {
      groups.set(key, {
        key, product_id: row.product_id, product_name: row.product_name, brand: row.brand, category: row.category, selling_price: row.selling_price, image: row.image,
        color: row.color, variants: [], pairs: 0, value: 0,
      });
    }
    const group = groups.get(key);
    group.variants.push(row);
    group.pairs += row.quantity;
    group.value += row.quantity * (row.unit_cost || 0);
  }
  for (const group of groups.values()) group.variants.sort((a, b) => bySize(a.size, b.size));
  return [...groups.values()];
}

export function matches(group, search) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const text = `${group.product_name} ${group.brand} ${group.category} ${group.color} ${group.variants.map((v) => v.size).join(' ')}`.toLowerCase();
  return words.every((w) => text.includes(w));
}

export const sizeState = (quantity) => (quantity === 0 ? 'out' : quantity <= LOW_STOCK ? 'low' : 'ok');
