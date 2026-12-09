// Exercise the public login handler while keeping its privileged dependencies isolated.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, signIn, restriction } = vi.hoisted(() => ({ rpc: vi.fn(), signIn: vi.fn(), restriction: vi.fn() }));
vi.mock("@tanstack/react-start", () => ({
  createServerFn: () => {
    const builder = { inputValidator: () => builder, middleware: () => builder, handler: (fn: unknown) => fn };
    return builder;
  },
}));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("http://localhost:8080/auth"),
  getRequestIP: () => "127.0.0.1",
  setResponseHeader: vi.fn(),
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { signInWithPassword: signIn } }) }));
vi.mock("@/lib/moderation.server", () => ({ accountRestriction: restriction, siteLockdownActive: async () => false, recordVisitorIp: vi.fn(), recordLoginHistory: vi.fn() }));

import { loginMember } from "@/lib/accounts.functions";

// The mock above exposes the actual handler, rather than sending an RPC request.
const login = loginMember as unknown as (input: { data: { username: string; password: string } }) => Promise<{ success: boolean; message?: string }>;
const memberId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SUPABASE_URL", "https://example.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "test-only-not-a-real-key");
  signIn.mockResolvedValue({ data: { session: null }, error: { code: "invalid_credentials" } });
  restriction.mockResolvedValue(null);
  rpc.mockImplementation(async (name: string) => {
    if (name === "allow_account_login") return { data: true, error: null };
    if (name === "resolve_member_login") return { data: [{ user_id: memberId, email: "test@example.invalid" }], error: null };
    if (name === "try_emergency_pin_lock") return { data: null, error: null };
    throw new Error(`Unexpected RPC: ${name}`);
  });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("dual-purpose emergency sign-in", () => {
  it("keeps ordinary successful password sign-in unchanged", async () => {
    signIn.mockResolvedValue({ data: { session: { access_token: "test-only-access", refresh_token: "test-only-refresh" }, user: { id: memberId } }, error: null });
    expect(await login({ data: { username: "member", password: "ordinary-password-123" } })).toEqual({ success: true, accessToken: "test-only-access", refreshToken: "test-only-refresh" });
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls.some(([name]) => name === "try_emergency_pin_lock")).toBe(false);
  });

  it("verifies a six-to-eight-digit candidate through the private verifier and never signs in", async () => {
    const result = await login({ data: { username: "member", password: "01234567" } });
    expect(rpc).toHaveBeenCalledWith("try_emergency_pin_lock", { _user_id: memberId, _pin: "01234567", _ip: null });
    expect(signIn).not.toHaveBeenCalled();
    expect(result).toEqual({ success: false, message: "Username or password is incorrect." });
    expect(rpc.mock.calls.some(([name]) => name === "panic_lock_account")).toBe(false);
  });

  it("does not lock on help, a short PIN, or a normal wrong password", async () => {
    for (const password of ["help", "HELP", "1234", "12345", "not-the-password"]) {
      expect(await login({ data: { username: "member", password } })).toEqual({ success: false, message: "Username or password is incorrect." });
    }
    expect(signIn).toHaveBeenCalledTimes(5);
    expect(rpc.mock.calls.some(([name]) => name === "try_emergency_pin_lock" || name === "panic_lock_account")).toBe(false);
  });

  it("returns the same ordinary failure for an unknown member", async () => {
    rpc.mockImplementation(async (name: string) => ({ data: name === "allow_account_login" ? true : [], error: null }));
    expect(await login({ data: { username: "unknown", password: "123456" } })).toEqual({ success: false, message: "Username or password is incorrect." });
    expect(rpc.mock.calls.some(([name]) => name === "try_emergency_pin_lock")).toBe(false);
    expect(signIn).not.toHaveBeenCalled();
  });

  it("honors the existing sign-in attempt gate before checking emergency candidates", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect((await login({ data: { username: "member", password: "123456" } })).message).toBe("Too many login attempts. Please try again in 10 minutes.");
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(signIn).not.toHaveBeenCalled();
  });
});