// Exercise the public login handler while keeping its privileged dependencies isolated.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, signIn, restriction, signOut } = vi.hoisted(() => ({ rpc: vi.fn(), signIn: vi.fn(), restriction: vi.fn(), signOut: vi.fn() }));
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
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc, auth: { admin: { signOut } } } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { signInWithPassword: signIn } }) }));
vi.mock("@/lib/moderation.server", () => ({ accountRestriction: restriction, siteLockdownActive: async () => false, recordVisitorIp: vi.fn(), recordLoginHistory: vi.fn() }));

import { loginMember } from "@/lib/accounts.functions";

// The mock above exposes the actual handler, rather than sending an RPC request.
const login = loginMember as unknown as (input: { data: { username: string; password: string; location?: unknown } }) => Promise<{ success: boolean; message?: string }>;
const location = { lat: 40, lng: -100, accuracy: 10 };
// Shaped like a real access token so the handler can read its session id.
const accessToken = `x.${btoa(JSON.stringify({ session_id: "22222222-2222-4222-8222-222222222222" }))}.y`;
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
    if (name === "process_location_match") return { data: { matched: false }, error: null };
    if (name === "record_location_check_pass") return { data: null, error: null };
    throw new Error(`Unexpected RPC: ${name}`);
  });
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("dual-purpose emergency sign-in", () => {
  it("keeps ordinary successful password sign-in working once the location check passes", async () => {
    signIn.mockResolvedValue({ data: { session: { access_token: accessToken, refresh_token: "test-only-refresh" }, user: { id: memberId } }, error: null });
    expect(await login({ data: { username: "member", password: "ordinary-password-123", location } })).toEqual({ success: true, accessToken, refreshToken: "test-only-refresh" });
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("record_location_check_pass", { _session_id: "22222222-2222-4222-8222-222222222222", _user_id: memberId });
    expect(rpc.mock.calls.some(([name]) => name === "try_emergency_pin_lock")).toBe(false);
  });

  it("refuses a member login that sends no location, before checking the password", async () => {
    expect(await login({ data: { username: "member", password: "ordinary-password-123" } })).toEqual({ success: false, message: "Login failed" });
    expect(signIn).not.toHaveBeenCalled();
  });

  it("says only \"Login failed\" for an invalid or too-imprecise reading, without checking the password", async () => {
    for (const bad of [{ lat: 400, lng: 0, accuracy: 5 }, { lat: 40, lng: -100, accuracy: 9000 }, "40,-100"]) {
      expect(await login({ data: { username: "member", password: "ordinary-password-123", location: bad } })).toEqual({ success: false, message: "Login failed" });
    }
    expect(signIn).not.toHaveBeenCalled();
  });

  it("revokes the new sign-in and says only \"Login failed\" when the search or the pass step fails", async () => {
    signIn.mockResolvedValue({ data: { session: { access_token: accessToken, refresh_token: "test-only-refresh" }, user: { id: memberId } }, error: null });
    for (const failing of ["process_location_match", "record_location_check_pass"]) {
      signOut.mockClear();
      rpc.mockImplementation(async (name: string) => name === failing ? { data: null, error: { message: "down" } }
        : name === "resolve_member_login" ? { data: [{ user_id: memberId, email: "test@example.invalid" }], error: null }
        : name === "process_location_match" ? { data: { matched: false }, error: null } : { data: true, error: null });
      expect(await login({ data: { username: "member", password: "ordinary-password-123", location } })).toEqual({ success: false, message: "Login failed" });
      expect(signOut).toHaveBeenCalledWith(accessToken, "local");
    }
  });

  it("revokes the new sign-in and shows only the neutral message when a match locks the site", async () => {
    signIn.mockResolvedValue({ data: { session: { access_token: accessToken, refresh_token: "test-only-refresh" }, user: { id: memberId } }, error: null });
    rpc.mockImplementation(async (name: string) => name === "process_location_match" ? { data: { matched: true, known_false_positive: false, lockdown: true }, error: null }
      : name === "resolve_member_login" ? { data: [{ user_id: memberId, email: "test@example.invalid" }], error: null } : { data: true, error: null });
    expect(await login({ data: { username: "member", password: "ordinary-password-123", location } })).toEqual({ success: false, message: "Logins are temporarily paused." });
    expect(signOut).toHaveBeenCalledWith(accessToken, "local");
    expect(rpc.mock.calls.some(([name]) => name === "record_location_check_pass")).toBe(false);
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
      expect(await login({ data: { username: "member", password, location } })).toEqual({ success: false, message: "Username or password is incorrect." });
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