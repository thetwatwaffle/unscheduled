import { beforeEach, describe, expect, it, vi } from "vitest";

const { adminRpc, memberRpc, roles } = vi.hoisted(() => ({ adminRpc: vi.fn(), memberRpc: vi.fn(), roles: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn() }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc: adminRpc } }));
import { createInviteLink } from "@/lib/invites.functions";

const userId = "b8d6df75-0b64-459a-9356-380a4cf6245b";
const context = {
  userId,
  supabase: { rpc: memberRpc, from: () => ({ select: () => ({ eq: roles }) }) },
};
const create = createInviteLink as unknown as (input: { context: typeof context }) => Promise<{ success: boolean; token?: string; message?: string }>;

beforeEach(() => {
  vi.clearAllMocks();
  roles.mockResolvedValue({ data: [{ role: "member" }], error: null });
  memberRpc.mockImplementation(async (name: string) => ({ data: name !== "is_site_owner", error: null }));
  adminRpc.mockResolvedValue({ data: "test-invite", error: null });
});

describe("individual invitation authorization", () => {
  it("lets the approved member generate an invite with the existing three-link cap", async () => {
    const result = await create({ context });
    expect(result.success).toBe(true);
    expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(adminRpc).toHaveBeenCalledWith("create_account_invite", {
      _actor: userId, _max_open: 3, _ttl_hours: 24, _token_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });
  it("refuses a non-owner choosing a vendor for the new member", async () => {
    const pick = create as unknown as (input: { context: typeof context; data: { vendorId: string } }) => Promise<unknown>;
    await expect(pick({ context, data: { vendorId: "0f0e6f1a-4b2b-4a57-9d0e-2f3a0a3c1b11" } })).rejects.toThrow("Only owners can choose a vendor for an invite link.");
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("lets the approved member make a 24-hour link for many people, but never for a chosen vendor", async () => {
    const many = create as unknown as (input: { context: typeof context; data: { multiUse: boolean; vendorId?: string } }) => Promise<{ success: boolean }>;
    expect((await many({ context, data: { multiUse: true } })).success).toBe(true);
    expect(adminRpc).toHaveBeenCalledWith("create_multi_use_account_invite", {
      _actor: userId, _ttl_hours: 24, _vendor_id: null, _token_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
    adminRpc.mockClear();
    await expect(many({ context, data: { multiUse: true, vendorId: "0f0e6f1a-4b2b-4a57-9d0e-2f3a0a3c1b11" } })).rejects.toThrow("Only owners can choose a vendor for an invite link.");
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("refuses a 24-hour link from an account that may not generate invites", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: name === "member_session_active", error: null }));
    const many = create as unknown as (input: { context: typeof context; data: { multiUse: boolean } }) => Promise<unknown>;
    await expect(many({ context, data: { multiUse: true } })).rejects.toThrow("Invite links are not available for this account.");
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("lets an owner make a 24-hour link for many people, tied to the chosen vendor", async () => {
    memberRpc.mockResolvedValue({ data: true, error: null });
    const vendorId = "0f0e6f1a-4b2b-4a57-9d0e-2f3a0a3c1b11";
    const many = create as unknown as (input: { context: typeof context; data: { multiUse: boolean; vendorId: string } }) => Promise<{ success: boolean }>;
    expect((await many({ context, data: { multiUse: true, vendorId } })).success).toBe(true);
    expect(adminRpc).toHaveBeenCalledTimes(1);
    expect(adminRpc).toHaveBeenCalledWith("create_multi_use_account_invite", {
      _actor: userId, _ttl_hours: 24, _vendor_id: vendorId, _token_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
    });
  });
  it("gives a vendor's customer a 24-hour link for 5 people even when they ask for the uncapped one", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: name === "member_session_active" ? true : name === "my_vendor_invite_store" ? "Test store" : false, error: null }));
    const many = create as unknown as (input: { context: typeof context; data?: { multiUse: boolean } }) => Promise<{ success: boolean }>;
    for (const data of [undefined, { multiUse: true }]) {
      adminRpc.mockClear();
      expect((await many({ context, ...(data ? { data } : {}) })).success).toBe(true);
      expect(adminRpc).toHaveBeenCalledTimes(1);
      expect(adminRpc).toHaveBeenCalledWith("create_customer_invite_link", {
        _actor: userId, _max_uses: 5, _ttl_hours: 24, _token_hash: expect.stringMatching(/^[0-9a-f]{64}$/),
      });
    }
  });
  it("refuses a member without individual approval before any privileged write", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: name === "member_session_active", error: null }));
    await expect(create({ context })).rejects.toThrow("Invite links are not available for this account.");
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("refuses an approved account with an inactive session", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: name === "has_account_invite_permission", error: null }));
    await expect(create({ context })).rejects.toThrow("An active member session is required.");
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("fails closed if the permission lookup fails", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: true, error: name === "has_account_invite_permission" ? { message: "unavailable" } : null }));
    await expect(create({ context })).rejects.toThrow("Account access unavailable.");
    expect(adminRpc).not.toHaveBeenCalled();
  });
  it("keeps owner invites unlimited", async () => {
    memberRpc.mockResolvedValue({ data: true, error: null });
    expect((await create({ context })).success).toBe(true);
    expect(adminRpc).toHaveBeenCalledWith("create_account_invite", expect.objectContaining({ _max_open: null }));
  });
  it("returns the existing limit refusal when the database rejects a fourth unused link", async () => {
    adminRpc.mockResolvedValue({ data: null, error: { message: "invite limit reached" } });
    expect(await create({ context })).toEqual({ success: false, message: "You already have 3 unused links. Cancel one or wait for it to be used or expire." });
  });
});