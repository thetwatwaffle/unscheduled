import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc, getUser, from } = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn(), from: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
  createMiddleware: () => ({ client: () => ({}) }),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
import { getMyAccount, getMemberAccounts, createMemberAccount, setSecurityLevel } from "@/lib/accounts.functions";
import { reviewMainnetXmrShipment } from "@/lib/market-mainnet-orders.functions";
import { moderationMembers, moderateMember } from "@/lib/moderation.functions";
import { requireMemberDeviceAccess } from "@/lib/device-unlock.server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
const client = { rpc, from, auth: { getUser } };
const caller = client as unknown as SupabaseClient<Database>;
beforeEach(() => { vi.clearAllMocks(); });
describe("server device-unlock authority", () => {
  it.each([false, null, undefined])("refuses missing or locked authority (%s)", async data => {
    rpc.mockResolvedValue({ data, error: null });
    await expect(requireMemberDeviceAccess(caller)).rejects.toThrow("An active member session is required.");
  });
  it("fails closed on an access-check error", async () => {
    rpc.mockResolvedValue({ data: true, error: { message: "Unavailable" } });
    await expect(requireMemberDeviceAccess(caller)).rejects.toThrow("An active member session is required.");
  });
  it("accepts only the caller-scoped active-session result", async () => {
    rpc.mockResolvedValue({ data: true, error: null });
    await expect(requireMemberDeviceAccess(caller)).resolves.toBeUndefined();
    expect(rpc).toHaveBeenCalledWith("member_session_active");
  });
  it.each([
    ["account details", getMyAccount], ["member directory", getMemberAccounts],
    ["account creation", createMemberAccount], ["security-level changes", setSecurityLevel],
    ["moderation directory", moderationMembers], ["moderation action", moderateMember],
    ["shipping review before any wallet work", reviewMainnetXmrShipment],
  ])("refuses %s before private reads or privileged actions", async (_name, endpoint) => {
    rpc.mockResolvedValue({ data: false, error: null });
    const handler = endpoint as unknown as (input: { context: { supabase: typeof client; userId: string }; data: object }) => Promise<unknown>;
    await expect(handler({ context: { supabase: client, userId: "member" }, data: {} })).rejects.toThrow("An active member session is required.");
    expect(from).not.toHaveBeenCalled();
    expect(getUser).not.toHaveBeenCalled();
  });
});
