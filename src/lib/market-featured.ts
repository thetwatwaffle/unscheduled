export const featuredSlotNumbers = [1, 2, 3, 4] as const;
export type FeaturedSlot = (typeof featuredSlotNumbers)[number];
export type PromotionKind = "paid" | "trs";

export function slotPromotionKind(slot: number, kind: PromotionKind): PromotionKind {
  return slot >= 3 ? "trs" : kind;
}

export type FeaturedVendor = {
  slot: number;
  vendor_id: string;
  vendor_name: string;
  avatar_url: string | null;
  promotion_kind: string;
  completed_sales: number;
  imageUrl: string | null;
};

export function promotionLabel(kind: string) {
  return kind === "paid" ? "*This is a paid for promotion" : "*This vendor is promoted by TRS";
}

/** Every position is admin-selected; missing rows intentionally remain empty. */
export function featuredSlotsWithEmpty(rows: FeaturedVendor[]) {
  return featuredSlotNumbers.map((slot) => ({ slot, vendor: rows.find((row) => row.slot === slot) ?? null }));
}

export function currentMonthKey(now = new Date()) {
  return now.toISOString().slice(0, 7);
}

export function monthDate(monthKey: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) throw new Error("Choose a valid month.");
  return `${monthKey}-01`;
}
