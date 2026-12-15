import type { Product, ProductRow } from "./types";

/** Active products in their order, as the rest of the app reads them. */
export const productList = (rows: Pick<ProductRow, "id" | "name" | "unit" | "unit_price" | "active" | "position">[]): Product[] =>
  rows.filter((r) => r.active).toSorted((a, b) => a.position - b.position).map((r) => ({ id: r.id, name: r.name, price: r.unit_price, unit: r.unit }));

/**
 * What saving a product list changes. A product is found by its id, or else by its name, so
 * a quote line keeps pointing at it. One that is left out is switched off, never deleted.
 */
export function planProducts(rows: ProductRow[], wanted: Product[]) {
  const used = new Set<string>();
  const find = (p: Product) =>
    rows.find((r) => !used.has(r.id) && r.id === p.id) ?? rows.find((r) => !used.has(r.id) && r.name.toLowerCase() === p.name.trim().toLowerCase());
  const update: { id: string; patch: Partial<ProductRow> }[] = [];
  const insert: Partial<ProductRow>[] = [];
  wanted.forEach((p, position) => {
    const values = { name: p.name.trim(), unit: p.unit.trim(), unit_price: Math.round(p.price), active: true, position };
    const row = find(p);
    if (row) {
      used.add(row.id);
      if (Object.entries(values).some(([k, v]) => row[k as keyof ProductRow] !== v)) update.push({ id: row.id, patch: values });
    } else insert.push(values);
  });
  for (const row of rows) if (!used.has(row.id) && row.active) update.push({ id: row.id, patch: { active: false } });
  // Switch off first, so a name can move to another row without two active rows sharing it.
  update.sort((a, b) => Number(a.patch.active !== false) - Number(b.patch.active !== false));
  return { update, insert };
}
