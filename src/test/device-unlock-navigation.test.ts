import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const { rpc } = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc } }));
beforeEach(() => {
  vi.resetModules(); rpc.mockReset(); sessionStorage.clear();
  // Each test is its own browser: no other tab answers unless the test opens one.
  vi.stubGlobal("BroadcastChannel", undefined);
  rpc.mockImplementation(async (name: string) => ({ error: null, data: name === "privacy_unlock_status" ? { hasPin: true, unlocked: false, remainingMs: 0 } : null }));
});
afterEach(() => { vi.unstubAllGlobals(); });
describe("device opening and server status", () => {
  it("does not revoke the freshly password-verified login on first navigation", async () => {
    const { rememberPasswordLogin, openDeviceForNavigation } = await import("@/lib/device-unlock");
    rpc.mockResolvedValue({ data: { hasPin: true, unlocked: true, remainingMs: 20 * 60_000 }, error: null });
    rememberPasswordLogin("member");
    expect(await openDeviceForNavigation("member")).toEqual({ hasPin: true, unlocked: true, remainingMs: 20 * 60_000 });
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["privacy_unlock_status"]);
  });
  it("a claimed fresh login still cannot bypass a locked server status", async () => {
    const { rememberPasswordLogin, openDeviceForNavigation } = await import("@/lib/device-unlock");
    rememberPasswordLogin("member");
    expect(await openDeviceForNavigation("member")).toEqual({ hasPin: true, unlocked: false, remainingMs: 0 });
  });
  it("keeps the unlock across a reload of a tab that stayed open", async () => {
    const first = await import("@/lib/device-unlock");
    await first.openDeviceForNavigation("member");
    vi.resetModules(); rpc.mockClear();
    const reloaded = await import("@/lib/device-unlock");
    await reloaded.openDeviceForNavigation("member");
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["privacy_unlock_status"]);
  });
  it("keeps the unlock when a second tab opens beside one that is still open", async () => {
    vi.unstubAllGlobals();
    const firstTab = await import("@/lib/device-unlock");
    await firstTab.openDeviceForNavigation("member");
    vi.resetModules(); rpc.mockClear(); sessionStorage.clear();
    const secondTab = await import("@/lib/device-unlock");
    await secondTab.openDeviceForNavigation("member");
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["privacy_unlock_status"]);
  });
  it("revokes for a different account even in a tab that stayed open", async () => {
    const first = await import("@/lib/device-unlock");
    await first.openDeviceForNavigation("first");
    vi.resetModules(); rpc.mockClear();
    const reloaded = await import("@/lib/device-unlock");
    await reloaded.openDeviceForNavigation("second");
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["lock_privacy_session", "privacy_unlock_status"]);
  });
  it("revokes once in a reopened browser before reading unlock status", async () => {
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
