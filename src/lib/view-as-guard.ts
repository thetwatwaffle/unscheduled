/** view_as_current answers { active: boolean }; anything else is treated as "viewing as", so nothing is ever done in the wrong account's name. */
export function viewAsActive(value: unknown): boolean {
  if (value && typeof value === "object" && "active" in value) return value.active !== false;
  return true;
}

/** Real-XMR transfers of an order may be pushed along only by its buyer, its vendor or an admin; reading the order is not enough. */
export function canSyncMainnetOrder(isBuyer: boolean, isVendor: boolean, isAdmin: boolean): boolean {
  return isBuyer || isVendor || isAdmin;
}
