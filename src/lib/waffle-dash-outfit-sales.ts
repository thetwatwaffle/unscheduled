// Who may pay for outfit packs right now. Browser-safe; the server enforces the same rule.

/** The owner's switch for real-money sales. Keep false until members can wear outfits in the game. */
export const OUTFIT_PACK_SALES_OPEN = false;

/**
 * Test payments cost nothing and share the live member records, so only admins may make them.
 * Real payments are open to every member once the owner opens sales.
 */
export function outfitSalesAllowed(environment: "sandbox" | "live", isAdmin: boolean, salesOpen: boolean = OUTFIT_PACK_SALES_OPEN): boolean {
  return environment === "sandbox" ? isAdmin : salesOpen;
}
