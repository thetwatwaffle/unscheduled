import { beforeEach, describe, expect, it, vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
beforeEach(() => {
  vi.resetModules(); rpc.mockReset();
  rpc.mockImplementation(async (name: string) => ({ error: null, data: name === "privacy_unlock_status" ? { hasPin: true, unlocked: false, remainingMs: 0 } : null }));
});
describe("device opening and server status", () => {
  it("revokes once on a new page lifetime before reading unlock status", async () => {
    const { openDeviceForNavigation } = await import("@/lib/device-unlock");
    expect(await openDeviceForNavigation("member")).toEqual({ hasPin: true, unlocked: false, remainingMs: 0 });
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["lock_privacy_session", "privacy_unlock_status"]);
    await openDeviceForNavigation("member");
    expect(rpc.mock.calls.filter(([name]) => name === "lock_privacy_session")).toHaveLength(1);
  });
  it("revokes when an account changes instead of inheriting the previous account's state", async () => {
    const { openDeviceForNavigation } = await import("@/lib/device-unlock");
    await openDeviceForNavigation("first"); await openDeviceForNavigation("second");
    expect(rpc.mock.calls.filter(([name]) => name === "lock_privacy_session")).toHaveLength(2);
  });
  it("fails closed and can retry an unsuccessful reopening lock", async () => {
    const { openDeviceForNavigation } = await import("@/lib/device-unlock");
    rpc.mockResolvedValueOnce({ data: null, error: { message: "Offline" } });
    await expect(openDeviceForNavigation("member")).rejects.toThrow("Unlock code status unavailable.");
    expect(rpc).toHaveBeenCalledTimes(1);
    await expect(openDeviceForNavigation("member")).resolves.toEqual({ hasPin: true, unlocked: false, remainingMs: 0 });
  });
  it.each([null, { hasPin: true, unlocked: true, remainingMs: 999999999 }, { hasPin: false }])("refuses invalid server status instead of showing private pages", async data => {
    const { readDeviceUnlockStatus } = await import("@/lib/device-unlock");
    rpc.mockResolvedValue({ data, error: null });
    await expect(readDeviceUnlockStatus()).rejects.toThrow();
  });
});
