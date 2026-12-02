import { webcrypto } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deactivatePrivateChat } from "@/lib/chat-ban.server";

const target = "@test_member:chat.trshub.info";
function mockServer(revoked = true) {
  vi.stubGlobal("crypto", webcrypto);
  const fetchMock = vi.fn().mockImplementation(async (url: string) => {
    if (url.endsWith("/login")) return Response.json({ access_token: "test-member-token", user_id: target });
    if (url.endsWith("/whoami")) return revoked ? Response.json({ errcode: "M_UNKNOWN_TOKEN" }, { status: 401 }) : Response.json({ user_id: target });
    return Response.json({});
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
afterEach(() => vi.unstubAllGlobals());

describe("Private chat ban", () => {
  it("falls back to member credentials when the saved session has expired", async () => {
    const fetchMock = mockServer();
    await deactivatePrivateChat(target, "test-password", "expired-token");
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/login'))).toBe(true);
  });
  it("uses the private saved session without a rate-limited login", async () => {
    const fetchMock = mockServer();
    let checks = 0;
    fetchMock.mockImplementation(async (url: string) => {
      if (url.endsWith('/whoami')) {
        checks += 1;
        return checks === 1 ? Response.json({ user_id: target }) : Response.json({ errcode: 'M_UNKNOWN_TOKEN' }, { status: 401 });
      }
      return Response.json({});
    });
    await deactivatePrivateChat(target, "test-password", "existing-token");
    expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith('/login'))).toBe(false);
  });
  it("deactivates the stored member account using password confirmation and verifies session revocation", async () => {
    const fetchMock = mockServer();
    await deactivatePrivateChat(target, "test-password");
    expect(fetchMock).toHaveBeenCalledWith("https://chat.trshub.info/_matrix/client/v3/account/deactivate", expect.objectContaining({ method: "POST", body: JSON.stringify({ erase: false, auth: { type: "m.login.password", identifier: { type: "m.id.user", user: target }, password: "test-password" } }) }));
    expect(fetchMock).toHaveBeenCalledWith("https://chat.trshub.info/_matrix/client/v3/account/whoami", expect.anything());
  });
  it("does not report success when the session remains active", async () => {
    mockServer(false);
    await expect(deactivatePrivateChat(target, "test-password")).rejects.toThrow("could not be verified");
  });
  it("fails closed if deactivation fails", async () => {
    const fetchMock = mockServer();
    fetchMock.mockImplementation(async (url: string) => url.endsWith('/login') ? Response.json({ access_token: "test-token", user_id: target }) : Response.json({}, { status: 503 }));
    await expect(deactivatePrivateChat(target, "test-password")).rejects.toThrow("could not be completed");
  });
  it("allows retry only when the server confirms the account was already deactivated", async () => {
    const fetchMock = mockServer();
    fetchMock.mockResolvedValue(Response.json({ errcode: "M_USER_DEACTIVATED" }, { status: 403 }));
    await expect(deactivatePrivateChat(target, "test-password")).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("does not mistake a sign-in rate limit for completed deactivation", async () => {
    const fetchMock = mockServer();
    fetchMock.mockResolvedValue(Response.json({ errcode: "M_LIMIT_EXCEEDED" }, { status: 429 }));
    await expect(deactivatePrivateChat(target, "test-password")).rejects.toThrow();
  });
  it("rejects a session belonging to a different identity", async () => {
    const fetchMock = mockServer();
    fetchMock.mockResolvedValue(Response.json({ access_token: "test-token", user_id: "@other:chat.trshub.info" }));
    await expect(deactivatePrivateChat(target, "test-password")).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("cannot deactivate foreign identities or use missing credentials", async () => {
    const fetchMock = mockServer();
    await expect(deactivatePrivateChat("@member:other.example", "test-password")).rejects.toThrow("identity is invalid");
    await expect(deactivatePrivateChat(target, "")).rejects.toThrow("identity is invalid");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
