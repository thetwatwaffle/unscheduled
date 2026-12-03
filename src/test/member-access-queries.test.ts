import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ from: vi.fn(), getUser: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: client.from, auth: { getUser: client.getUser } } }));
import { memberAccessOptions } from "@/lib/member-access-queries";

type Row = Record<string, string>;
const rows: Record<string, Row[]> = {
  member_tiers: [{ user_id: "admin-self", tier: "disciple" }, { user_id: "another-member", tier: "exalted" }],
  member_feature_policies: [{ feature: "escrow", minimum_tier: "exalted" }],
  member_feature_overrides: [{ user_id: "admin-self", feature: "escrow", access: "allow" }, { user_id: "another-member", feature: "escrow", access: "deny" }],
};

beforeEach(() => {
  client.getUser.mockResolvedValue({ data: { user: { id: "admin-self" } }, error: null });
  client.from.mockImplementation((table: string) => {
    let selected = rows[table] ?? [];
    const result = () => ({ data: selected, error: null });
    const query = {
      select: () => query,
      eq: (column: string, value: string) => { selected = selected.filter(row => row[column] === value); return query; },
      maybeSingle: async () => selected.length > 1
        ? { data: null, error: { code: "PGRST116" } }
        : { data: selected[0] ?? null, error: null },
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
    };
    return query;
  });
});

describe("current-member access queries with admin-visible rows", () => {
  it("reads the signed-in account's tier even when admins can read other tiers", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const access = await queryClient.fetchQuery(memberAccessOptions);
    expect(access.tier).toBe("disciple");
  });

  it("uses only the current account's individual permission, not another member's denial", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const access = await queryClient.fetchQuery(memberAccessOptions);
    expect(access.overrides).toEqual({ escrow: "allow" });
    expect(access.minimums).toEqual({ escrow: "exalted" });
  });
});