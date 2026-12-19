import { beforeEach, describe, expect, it, vi } from "vitest";
const { precheck, signIn, revoke, sessionId, grant, paused, pass, match } = vi.hoisted(() => ({
  precheck: vi.fn(), signIn: vi.fn(), revoke: vi.fn(), sessionId: vi.fn(), grant: vi.fn(), paused: vi.fn(), pass: vi.fn(), match: vi.fn(),
}));
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({ client: () => ({}) }),
  createServerFn: () => {
    const builder = { middleware: () => builder, inputValidator: () => builder, handler: (handler: unknown) => handler };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({ setResponseHeader: vi.fn(), getRequest: () => new Request("https://trshub.info/auth") }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/member-login.server", () => ({ precheckMemberLogin: precheck, signInMember: signIn, revokeNewSession: revoke, sessionIdFromAccessToken: sessionId, grantPasswordLoginUnlock: grant }));
vi.mock("@/lib/moderation.server", () => ({ recordVisitorIp: vi.fn(), recordLoginHistory: vi.fn() }));
vi.mock("@/lib/location-failsafe", async original => ({ ...await original<typeof import("@/lib/location-failsafe")>(), locationCheckPaused: paused }));
vi.mock("@/lib/location-failsafe.server", () => ({ recordLocationPass: pass, checkLoginLocationMatch: match }));
import { loginMember, verifyMemberCredentials } from "@/lib/accounts.functions";
type LoginInput = { data: { username: string; password: string; location?: { lat: number; lng: number; accuracy: number } } };
const login = loginMember as unknown as (input: LoginInput) => Promise<{ success: boolean; message?: string }>;
const verify = verifyMemberCredentials as unknown as typeof login;
const input = { data: { username: "member", password: "correct-password" } };
beforeEach(() => {
  vi.resetAllMocks();
  precheck.mockResolvedValue({ ok: true, identity: { user_id: "member", email: "member@example.invalid" }, exempt: false });
  signIn.mockResolvedValue({ ok: true, userId: "member", accessToken: "new-auth-token", refreshToken: "refresh" });
  sessionId.mockReturnValue("new-session"); paused.mockReturnValue(true); pass.mockResolvedValue(true); match.mockResolvedValue("allow"); grant.mockResolvedValue(true);
});
describe("password login opens only the fully verified new device session", () => {
  it("grants the unlock before returning successful login", async () => {
    expect((await login(input)).success).toBe(true);
    expect(grant).toHaveBeenCalledWith("member", "new-auth-token");
    expect(pass.mock.invocationCallOrder[0]).toBeLessThan(grant.mock.invocationCallOrder[0] ?? 0);
    expect(revoke).not.toHaveBeenCalled();
  });
  it("never grants at the preliminary password verification step", async () => {
    expect((await verify(input)).success).toBe(true);
    expect(grant).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith("new-auth-token");
  });
  it("does not grant on an incorrect password", async () => {
    signIn.mockResolvedValue({ ok: false, message: "Username or password is incorrect." });
    expect((await login(input)).success).toBe(false);
    expect(grant).not.toHaveBeenCalled();
  });
  it("does not grant when emergency, lockdown or attempt checks refuse login", async () => {
    precheck.mockResolvedValue({ ok: false, message: "Username or password is incorrect." });
    expect((await login(input)).success).toBe(false);
    expect(grant).not.toHaveBeenCalled(); expect(signIn).not.toHaveBeenCalled();
  });
  it("does not grant when the location pass cannot be recorded", async () => {
    pass.mockResolvedValue(false);
    expect((await login(input)).success).toBe(false);
    expect(grant).not.toHaveBeenCalled(); expect(revoke).toHaveBeenCalled();
  });
  it("does not grant after a location match or missing required reading", async () => {
    paused.mockReturnValue(false);
    expect((await login(input)).success).toBe(false);
    match.mockResolvedValue("lockdown");
    expect((await login({ data: { ...input.data, location: { lat: 40, lng: -100, accuracy: 10 } } })).success).toBe(false);
    expect(grant).not.toHaveBeenCalled(); expect(revoke).toHaveBeenCalled();
  });
  it.each([false, new Error("Unavailable")])("revokes the new login if its unlock cannot be granted (%s)", async result => {
    if (result instanceof Error) grant.mockRejectedValue(result); else grant.mockResolvedValue(result);
    expect(await login(input)).toEqual({ success: false, message: "Could not sign in. Please try again." });
    expect(revoke).toHaveBeenCalledWith("new-auth-token");
  });
});
