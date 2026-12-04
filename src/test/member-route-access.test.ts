import { QueryClient, queryOptions } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { MembershipTierId } from "@/lib/membership-tiers";

const state = vi.hoisted(() => ({ tier: "disciple", level: "member", reads: vi.fn() }));
vi.mock("@/lib/account-queries", () => ({
  myAccountOptions: queryOptions({ queryKey: ["my-account"], queryFn: async () => ({ level: state.level }) }),
}));
vi.mock("@/lib/member-access-queries", () => ({
  memberAccessOptions: queryOptions({
    queryKey: ["member-access"], staleTime: 30_000,
    queryFn: async () => {
      state.reads();
      return { tier: state.tier, minimums: { orders: "exalted" }, overrides: {} };
    },
  }),
}));
import { guardMemberFeatureAccess } from "@/lib/member-route-access";

beforeEach(() => { state.tier = "disciple"; state.level = "member"; state.reads.mockClear(); });

function cachedClient(tier: MembershipTierId) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(["member-access"], { tier, minimums: { orders: "exalted" }, overrides: {} });
  return client;
}

describe("membership changes before protected page loaders", () => {
  it("allows an Exalted upgrade immediately despite a cached Disciple tier", async () => {
    const client = cachedClient("disciple");
    state.tier = "exalted";
    await expect(guardMemberFeatureAccess(client, "/orders")).resolves.toBeUndefined();
    expect(state.reads).toHaveBeenCalledOnce();
    expect(client.getQueryData(["member-access"])).toMatchObject({ tier: "exalted" });
  });
  it("blocks a Disciple downgrade before loading Exalted-only order data", async () => {
    const client = cachedClient("exalted");
    await expect(guardMemberFeatureAccess(client, "/orders")).rejects.toMatchObject({ options: { to: "/access-denied", search: { feature: "orders" } } });
    expect(state.reads).toHaveBeenCalledOnce();
  });
  it.each(["disciple", "privileged", "honored", "exalted"] as const)("keeps Vault and account recovery open for %s", async (tier) => {
    state.tier = tier;
    const client = cachedClient(tier);
    for (const path of ["/vault", "/account", "/membership", "/support", "/admin/access"]) {
      await expect(guardMemberFeatureAccess(client, path)).resolves.toBeUndefined();
    }
    expect(state.reads).not.toHaveBeenCalled();
  });
  it.each(["admin", "moderator", "staff"])("does not restrict %s work after a tier downgrade", async (level) => {
    state.level = level;
    await expect(guardMemberFeatureAccess(cachedClient("exalted"), "/orders")).resolves.toBeUndefined();
  });
});