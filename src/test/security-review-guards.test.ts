import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canSyncMainnetOrder, viewAsActive } from "@/lib/view-as-guard";

describe("security review guards", () => {
  it("lets only the buyer, the vendor or an admin push a real-XMR order's transfers along", () => {
    expect(canSyncMainnetOrder(true, false, false)).toBe(true);
    expect(canSyncMainnetOrder(false, true, false)).toBe(true);
    expect(canSyncMainnetOrder(false, false, true)).toBe(true);
    // A moderator who can only read the order for shipping review.
    expect(canSyncMainnetOrder(false, false, false)).toBe(false);
  });
  it("treats an unreadable view-as answer as viewing as a member", () => {
    expect(viewAsActive({ active: false })).toBe(false);
    expect(viewAsActive({ active: true })).toBe(true);
    expect(viewAsActive(undefined)).toBe(true);
  });
  it("refuses message keys and vendor applications during a view-as session, before service access is used", () => {
    for (const file of ["src/lib/pgp.functions.ts", "src/lib/vendor-applications.functions.ts"]) {
      const source = readFileSync(file, "utf8");
      const guard = source.indexOf("viewAsActive(viewAs.data)");
      expect(guard).toBeGreaterThan(-1);
      expect(guard).toBeLessThan(source.indexOf("client.server"));
    }
  });
});
