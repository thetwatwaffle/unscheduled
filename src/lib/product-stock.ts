// Quantity in stock on a listing: an optional number the vendor types in.
// Empty means "not tracked": the item can always be ordered. Once set, the database lowers it
// with each order, refuses orders for more than is left and gives it back when an order is
// cancelled or rejected (take_order_stock / return_order_stock). The range matches the
// products_stock_quantity_range check.
export const STOCK_MAX = 999_999;

export type StockEntry = { ok: true; value: number | null } | { ok: false; message: string };

/** Reads what the vendor typed: empty clears it, otherwise a whole number from 0 to STOCK_MAX. */
export function readStock(typed: string): StockEntry {
  const text = typed.trim().replace(/,/g, "");
  if (!text) return { ok: true, value: null };
  if (!/^\d+$/.test(text)) return { ok: false, message: "Enter a whole number, or leave it empty." };
  const value = Number(text);
  if (value > STOCK_MAX) return { ok: false, message: `Enter ${STOCK_MAX.toLocaleString("en-US")} or less.` };
  return { ok: true, value };
}

/** What customers read on the item page; null when the vendor has not stated a quantity. */
export function stockLabel(quantity: number | null | undefined): string | null {
  if (quantity === null || quantity === undefined) return null;
  return quantity <= 0 ? "Out of stock" : `${quantity.toLocaleString("en-US")} in stock`;
}

/** True when the vendor tracks stock and none is left; an untracked item is never sold out. */
export function isSoldOut(quantity: number | null | undefined): boolean {
  return quantity !== null && quantity !== undefined && quantity <= 0;
}
