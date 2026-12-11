import { describe, expect, it } from "vitest";
import { isMemberRoute, splitRoute } from "@/route-splitting";

describe("route loading policy", () => {
  it.each(["/", "/auth", "/apply", "/contact", "/terms", "/policies/", "/policies/community-standards", "/policies/governance", "/policies/event-prize", "/forgot-password", "/reset-password", "/invite"] as const)("keeps public page %s eager", (routeId) => {
    expect(splitRoute({ routeId })).toEqual([]);
    expect(isMemberRoute(routeId)).toBe(false);
  });
  it.each(["/_authenticated", "/_authenticated/vault", "/_authenticated/chat", "/_authenticated/pgp-messages", "/_authenticated/market/", "/_authenticated/cart", "/_authenticated/admin/accounts"] as const)("splits member page %s without moving access checks or loaders", (routeId) => {
    expect(splitRoute({ routeId })).toEqual([["component"], ["pendingComponent"], ["errorComponent"], ["notFoundComponent"]]);
    expect(isMemberRoute(routeId)).toBe(true);
  });
  it("does not treat a similarly named public route as a member route", () => {
    expect(isMemberRoute("/_authenticated-other")).toBe(false);
  });
});