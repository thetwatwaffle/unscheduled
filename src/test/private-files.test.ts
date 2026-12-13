import { describe, expect, it } from "vitest";
import { isIndependentOfOrder, privateFileKind } from "@/lib/private-files";

describe("independent order review", () => {
  it("lets only someone outside the order review it", () => {
    expect(isIndependentOfOrder(false, false)).toBe(true);
  });
  it("refuses the seller, the buyer, and someone who is both", () => {
    expect(isIndependentOfOrder(false, true)).toBe(false);
    expect(isIndependentOfOrder(true, false)).toBe(false);
    expect(isIndependentOfOrder(true, true)).toBe(false);
  });
});

describe("private evidence file kinds", () => {
  it("shows the accepted image types and PDF", () => {
    expect(privateFileKind("image/png")).toBe("image");
    expect(privateFileKind("IMAGE/JPEG; charset=binary")).toBe("image");
    expect(privateFileKind("image/webp")).toBe("image");
    expect(privateFileKind("application/pdf")).toBe("pdf");
  });
  it("refuses anything that could run as a page", () => {
    expect(privateFileKind("text/html")).toBeNull();
    expect(privateFileKind("image/svg+xml")).toBeNull();
    expect(privateFileKind("")).toBeNull();
  });
});
