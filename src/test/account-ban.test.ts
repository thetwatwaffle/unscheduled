import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  unsettled: [] as { id: string }[],
  upsert: vi.fn(), updateUserById: vi.fn(), deleteUser: vi.fn(), removeImages: vi.fn(), deleteEq: vi.fn(),
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    auth: { admin: { updateUserById: h.updateUserById, deleteUser: h.deleteUser } },
    from: (table: string) => {
      if (table === "account_restrictions") return { upsert: h.upsert };
      if (table === "vendors") return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "vendor-1" }, error: null }) }) }),
        delete: () => ({ eq: h.deleteEq }),
      };
      if (table === "market_orders") return { select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data: h.unsettled, error: null }) }) }) }) };
      return { delete: () => ({ eq: h.deleteEq }) };
    },
  },
}));
vi.mock("@/lib/moderation.server", () => ({ removeAccountImages: h.removeImages }));

import { permanentlyBanMember } from "@/lib/account-ban.server";

describe("permanent bans with unsettled orders", () => {
  beforeEach(() => {
    h.unsettled = [];
    for (const mock of [h.upsert, h.updateUserById, h.deleteUser, h.removeImages, h.deleteEq]) mock.mockReset().mockResolvedValue({ error: null });
    h.updateUserById.mockResolvedValue({ error: null });
    h.deleteUser.mockResolvedValue({ error: null });
  });

  it("blocks website access but preserves a vendor with an unsettled order", async () => {
    h.unsettled = [{ id: "order-1" }];
    const result = await permanentlyBanMember("member-1", "admin-1");
    expect(result.success).toBe(false);
    expect(result.message).toContain("unsettled orders");
    expect(h.deleteUser).not.toHaveBeenCalled();
    expect(h.deleteEq).not.toHaveBeenCalled();
  });

  it("completes deletion after no unsettled orders remain", async () => {
    const result = await permanentlyBanMember("member-1", "admin-1");
    expect(result.success).toBe(true);
    expect(h.deleteUser).toHaveBeenCalledWith("member-1", false);
  });
});
