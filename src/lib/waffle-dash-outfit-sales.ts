// Who may pay for outfit packs right now. Browser-safe; the server enforces the same rule.

/** The owner's switch for real-money sales. Opened by the owner on 16 Dec 2026, after every pack became wearable. */
export const OUTFIT_PACK_SALES_OPEN = true;

/**
 * Test payments cost nothing and share the live member records, so only admins may make them.
 * Real payments are open to every member once the owner opens sales.
 */
export function outfitSalesAllowed(environment: "sandbox" | "live", isAdmin: boolean, salesOpen: boolean = OUTFIT_PACK_SALES_OPEN): boolean {
  return environment === "sandbox" ? isAdmin : salesOpen;
}
