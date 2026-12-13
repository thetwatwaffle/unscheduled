import { beforeEach, describe, expect, it, vi } from "vitest";
import { passkeyOrigin, passkeyAuthenticationSchema, PASSKEY_ERROR } from "@/lib/unlock-passkeys";
import type { AuthenticationResponseJSON } from "@simplewebauthn/server";
const { rpc, from, memberRpc, verifyAuthentication, verifyRegistration, generateRegistration } = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), memberRpc: vi.fn(), verifyAuthentication: vi.fn(), verifyRegistration: vi.fn(), generateRegistration: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { rpc, from } }));
vi.mock("@simplewebauthn/server", () => ({ verifyAuthenticationResponse: verifyAuthentication, verifyRegistrationResponse: verifyRegistration, generateRegistrationOptions: generateRegistration, generateAuthenticationOptions: vi.fn() }));
import { beginPasskeyRegistration, finishPasskeyAuthentication, requirePasskeySession, removePasskeys, type PasskeyCaller } from "@/lib/unlock-passkeys.server";
const caller = { supabase: { rpc: memberRpc }, userId: "member", claims: { sub: "member", session_id: "session" } } as unknown as PasskeyCaller;
const input = { id: "75f8fb0b-048c-47c6-a5ec-9d7de998d6b0", origin: "https://trshub.info", response: { id: "key", rawId: "key", type: "public-key", clientExtensionResults: {}, response: { clientDataJSON: "data", authenticatorData: "auth", signature: "signature" } } as AuthenticationResponseJSON };
beforeEach(() => {
  vi.clearAllMocks(); memberRpc.mockImplementation(async (name: string) => ({ data: name !== "view_as_session_active", error: null }));
  rpc.mockImplementation(async (name: string) => name === "consume_passkey_unlock" ? { data: { challenge: "fresh-challenge", rp_id: "trshub.info" }, error: null } : { data: null, error: null });
  const builder = { select: () => builder, eq: () => builder, limit: async () => ({ data: [{ credential_id: "key", public_key: "AQID", counter: 3 }], error: null }) };
  from.mockReturnValue(builder);
  verifyAuthentication.mockResolvedValue({ verified: true, authenticationInfo: { userVerified: true, newCounter: 4 } });
});
describe("optional server-verified device unlock", () => {
  it.each(["https://evil.example", "https://trshub.info.evil.example", "http://trshub.info", "https://trshub.info/path", "https://other.lovable.app"])("rejects untrusted origin %s", origin => expect(() => passkeyOrigin(origin)).toThrow(PASSKEY_ERROR));
  it("uses exact known origins, not a client-selected relying party", () => expect(passkeyOrigin(input.origin)).toEqual({ origin: input.origin, rpID: "trshub.info" }));
  it("rejects malformed and oversized proof before verification", () => {
    expect(passkeyAuthenticationSchema.safeParse({ ...input, response: {} }).success).toBe(false);
    expect(passkeyAuthenticationSchema.safeParse({ ...input, response: { ...input.response, id: "x".repeat(40_000) } }).success).toBe(false);
  });
  it("refuses every passkey step during a view-as session", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: true, error: null, name }));
    await expect(finishPasskeyAuthentication(caller, input)).rejects.toThrow(PASSKEY_ERROR); expect(from).not.toHaveBeenCalled();
  });
  it.each([false, null])("refuses ineligible sessions before private credential reads (%s)", async data => {
    memberRpc.mockResolvedValue({ data, error: null });
    await expect(finishPasskeyAuthentication(caller, input)).rejects.toThrow(PASSKEY_ERROR); expect(from).not.toHaveBeenCalled();
  });
  it("requires a real verified Auth session id", async () => {
    await expect(requirePasskeySession({ ...caller, claims: {} })).rejects.toThrow(PASSKEY_ERROR);
  });
  it("requires the current code for enrollment and preserves wrong/emergency code refusal", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: name === "verify_privacy_pin" ? "wrong" : name !== "view_as_session_active", error: null }));
    await expect(beginPasskeyRegistration(caller, input.origin, "123456")).rejects.toThrow(PASSKEY_ERROR);
    expect(generateRegistration).not.toHaveBeenCalled(); expect(rpc).not.toHaveBeenCalled();
  });
  it("requires a configured unlock code even if the session is eligible", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: name === "privacy_pin_status" ? false : name !== "view_as_session_active", error: null }));
    await expect(beginPasskeyRegistration(caller, input.origin, "123456")).rejects.toThrow(PASSKEY_ERROR);
    expect(memberRpc).not.toHaveBeenCalledWith("verify_privacy_pin", expect.anything());
  });
  it.each(["expired", "replayed", "another session", "locked during verification"])("refuses %s challenges", async () => {
    rpc.mockResolvedValue({ error: { message: "Refused" }, data: null });
    await expect(finishPasskeyAuthentication(caller, input)).rejects.toThrow(PASSKEY_ERROR); expect(verifyAuthentication).not.toHaveBeenCalled();
  });
  it.each([{ verified: false, authenticationInfo: { userVerified: true } }, { verified: true, authenticationInfo: { userVerified: false } }])("never grants on a failed signature or absent device verification", async result => {
    verifyAuthentication.mockResolvedValue(result);
    await expect(finishPasskeyAuthentication(caller, input)).rejects.toThrow(PASSKEY_ERROR);
    expect(rpc).not.toHaveBeenCalledWith("finish_passkey_unlock", expect.anything());
  });
  it("verifies challenge, origin, relying party, public key and user verification before the session grant", async () => {
    await expect(finishPasskeyAuthentication(caller, input)).resolves.toEqual({ success: true });
    expect(verifyAuthentication).toHaveBeenCalledWith(expect.objectContaining({ expectedChallenge: "fresh-challenge", expectedOrigin: input.origin, expectedRPID: "trshub.info", requireUserVerification: true, credential: { id: "key", publicKey: new Uint8Array([1, 2, 3]), counter: 3 } }));
    expect(rpc).toHaveBeenCalledWith("finish_passkey_unlock", expect.objectContaining({ _claims: caller.claims, _id: input.id, _old_counter: 3, _counter: 4 }));
  });
  it("fails closed if the final atomic session grant refuses a concurrent lock", async () => {
    rpc.mockImplementation(async (name: string) => name === "consume_passkey_unlock" ? { data: { challenge: "fresh-challenge", rp_id: "trshub.info" } } : { error: { message: "Locked" } });
    await expect(finishPasskeyAuthentication(caller, input)).rejects.toThrow(PASSKEY_ERROR);
  });
  it("requires the code for removal, without removing the code itself", async () => {
    memberRpc.mockImplementation(async (name: string) => ({ data: name === "verify_privacy_pin" ? "ok" : name !== "view_as_session_active", error: null }));
    await expect(removePasskeys(caller, input.origin, "123456")).resolves.toEqual({ success: true });
    expect(memberRpc).toHaveBeenCalledWith("verify_privacy_pin", { _pin: "123456" });
    expect(rpc).toHaveBeenCalledWith("remove_unlock_passkeys", { _claims: caller.claims, _rp_id: "trshub.info" });
    expect(memberRpc).not.toHaveBeenCalledWith("set_privacy_pin", expect.anything());
  });
});