import { describe, expect, it } from "vitest";
import { canViewAsTarget, setViewAsEnabledSchema, startViewAsSchema } from "@/lib/view-as";

describe("view as member rules", () => {
  it("never allows viewing as an admin or as yourself", () => {
    expect(canViewAsTarget("admin", false)).toBe(false);
    expect(canViewAsTarget("member", true)).toBe(false);
  });
  it("allows viewing as members, staff and moderators", () => {
    for (const level of ["member", "staff", "moderator"]) expect(canViewAsTarget(level, false)).toBe(true);
  });
  it("accepts only a member id and an explicit on/off value", () => {
    expect(startViewAsSchema.safeParse({ targetUserId: "not-an-id" }).success).toBe(false);
    expect(startViewAsSchema.safeParse({ targetUserId: crypto.randomUUID() }).success).toBe(true);
    expect(setViewAsEnabledSchema.safeParse({ enabled: "yes" }).success).toBe(false);
  });
});
