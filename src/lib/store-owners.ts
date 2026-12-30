/** Store owners shown on a store page: at most three, each with an optional picture and name. The database enforces the same limits. */
export const MAX_STORE_OWNERS = 3;
export const OWNER_NAME_LIMIT = 40;

export type StoreOwner = { position: number; name: string; imagePath: string | null; imageUrl: string | null };
type OwnerRow = { position: number; owner_name: string; image_path: string | null };
type OwnerFields = { name: string; imagePath: string | null };

export function tidyOwnerName(typed: string) {
  return Array.from(typed.replace(/\s+/g, " ").trim()).slice(0, OWNER_NAME_LIMIT).join("");
}

/** Orders the saved owners by slot and never returns more than the three allowed. */
export function listOwners(rows: readonly OwnerRow[], urls: ReadonlyMap<string, string>): StoreOwner[] {
  return rows
    .filter((row) => Number.isInteger(row.position) && row.position >= 1 && row.position <= MAX_STORE_OWNERS)
    .sort((a, b) => a.position - b.position)
    .slice(0, MAX_STORE_OWNERS)
    .map((row) => ({ position: row.position, name: row.owner_name, imagePath: row.image_path, imageUrl: row.image_path ? urls.get(row.image_path) ?? null : null }));
}

export type OwnerChange = "none" | "remove" | "insert" | "update";

/** What saving a slot has to do: an owner with neither a picture nor a name is not kept. */
export function ownerChange(saved: OwnerFields | null, next: OwnerFields): OwnerChange {
  const empty = !next.name && !next.imagePath;
  if (!saved) return empty ? "none" : "insert";
  if (empty) return "remove";
  return saved.name === next.name && saved.imagePath === next.imagePath ? "none" : "update";
}
