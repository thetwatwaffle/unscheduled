import { describe, expect, it } from "vitest";
import {
  showVendorApplicationLink,
  vaultSectionHeadings,
  vaultSectionsFor,
  vaultSectionTools,
  vaultToolKeys,
  vaultToolLabels,
} from "@/lib/vault-tools";

describe("Vault tool access", () => {
  it("hides vendor applications from existing non-admin vendors", () => {
    for (const level of ["member", "staff", "moderator"] as const) {
      expect(showVendorApplicationLink(level, true)).toBe(false);
    }
  });

  it("keeps vendor applications available to admins even when they are vendors", () => {
    expect(showVendorApplicationLink("admin", true)).toBe(true);
    expect(showVendorApplicationLink("admin", false)).toBe(true);
  });

  it("keeps vendor applications available to non-vendor accounts", () => {
    for (const level of ["member", "staff", "moderator"] as const) {
      expect(showVendorApplicationLink(level, false)).toBe(true);
    }
  });

  it("shows no tools to plain members", () => {
    expect(vaultSectionsFor("member")).toEqual([]);
  });

  it("shows only staff tools to staff", () => {
    expect(vaultSectionsFor("staff")).toEqual(["staff"]);
  });

  it("shows mod and staff tools to moderators", () => {
    expect(vaultSectionsFor("moderator")).toEqual(["mod", "staff"]);
  });

  it("shows admin, mod, and staff tools to admins", () => {
    expect(vaultSectionsFor("admin")).toEqual(["admin", "mod", "staff"]);
  });

  it("lists staff tools as mute only", () => {
    expect(vaultSectionTools.staff).toEqual(["mute-members"]);
  });

  it("lists mod tools as shipping review, mute and ban", () => {
    expect(vaultSectionTools.mod).toEqual(["shipping-review", "mute-members", "ban-members"]);
  });

  it("lists admin tools including ip bans and the separate market category page", () => {
    expect(vaultSectionTools.admin).toContain("ip-bans");
    expect(vaultSectionTools.admin).toContain("manage-accounts");
    expect(vaultSectionTools.admin).toContain("market-categories");
    expect(vaultSectionTools.admin).toContain("all-orders");
    expect(vaultSectionTools.admin).toContain("shipping-review");
  });

  it("names every tool and section heading", () => {
    for (const key of vaultToolKeys) {
      expect(vaultToolLabels[key].label.length).toBeGreaterThan(0);
      expect(vaultToolLabels[key].detail.length).toBeGreaterThan(0);
    }
    expect(vaultSectionHeadings.admin).toBe("Admin Tools:");
    expect(vaultSectionHeadings.mod).toBe("Mod Tools:");
    expect(vaultSectionHeadings.staff).toBe("Staff Tools:");
  });
});
