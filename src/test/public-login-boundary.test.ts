import { describe, expect, it, vi } from "vitest";

type Next = (input: { headers: Record<string, string> }) => unknown;
type ClientMiddleware = (input: { next: Next }) => unknown;
type Boundary = { middleware: unknown[] };
vi.mock("@tanstack/react-start", () => ({
  createMiddleware: () => ({ client: (callback: ClientMiddleware) => ({ callback }) }),
  createServerFn: () => {
    const boundary: Boundary = { middleware: [] };
    const builder = {
      middleware: (items: unknown[]) => { boundary.middleware = items; return builder; },
      inputValidator: () => builder,
      handler: () => boundary,
    };
    return builder;
  },
}));
const { protectedAuth } = vi.hoisted(() => ({ protectedAuth: { protected: true } }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: protectedAuth }));
import { getMyAccount, loginMember, verifyMemberCredentials } from "@/lib/accounts.functions";

describe("reauthentication without a previous session", () => {
  it.each([
    ["password verification", verifyMemberCredentials],
    ["final login", loginMember],
  ])("clears a stale bearer for %s before sending the request", (_name, fn) => {
    const boundary = fn as unknown as Boundary;
    expect(boundary.middleware).toHaveLength(1);
    const middleware = boundary.middleware[0] as { callback: ClientMiddleware };
    const headers = new Headers({ Authorization: "Bearer previous-ineligible-session" });
    middleware.callback({ next: ({ headers: outgoing }) => {
      new Headers(outgoing).forEach((value, key) => headers.set(key, value));
    } });
    expect(headers.get("Authorization")).toBe("");
  });
  it("keeps account data behind authenticated middleware", () => {
    expect((getMyAccount as unknown as Boundary).middleware).toEqual([protectedAuth]);
  });
});