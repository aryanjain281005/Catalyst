import { Refused } from "@/lib/errors";

/** The same rounding as the database's quote_by_token. */
export const advanceOf = (total: number, pct: number) => Math.round((total * pct) / 100);

/** Every amount on a quote, worked out here and nowhere else. Whole rupees. */
export function quoteTotals(lines: { qty: number; unit_price: number }[], discount = 0, advance_pct = 50) {
  const items = lines.map((l) => ({ ...l, line_total: l.qty * l.unit_price }));
  const subtotal = items.reduce((t, l) => t + l.line_total, 0);
  if (discount > subtotal) throw new Refused("The discount can't be more than the quote.");
  const total = subtotal - discount;
  return { items, subtotal, discount, total, advance_pct, advance: advanceOf(total, advance_pct) };
}
