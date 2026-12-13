/** File kinds that private evidence may be shown as; anything else is refused rather than opened. */
export type PrivateFileKind = "image" | "pdf";

const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function privateFileKind(contentType: string): PrivateFileKind | null {
  const type = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
  if (IMAGE_TYPES.includes(type)) return "image";
  if (type === "application/pdf") return "pdf";
  return null;
}

/** Reviewers must be independent: nobody decides shipping proof or a dispute on an order they bought or sold. */
export function isIndependentOfOrder(isBuyer: boolean, isVendor: boolean) {
  return !isBuyer && !isVendor;
}
