import { describe, expect, it } from "vitest";
import { CUSTOMER_LINK_MAX_JOINS, VENDOR_INVITE_GRANT_LIMIT, INVITE_TTL_HOURS, STAFF_INVITES_ENABLED, STAFF_OPEN_INVITE_LIMIT, canCreateAnotherInvite, canCreateMultiUseInvite, hashInviteToken, inviteAllowance, inviteStatus, inviteTokenSchema, newInviteToken } from "@/lib/invite-rules";

describe("invite link rules", () => {
  it("lets owners create unlimited links", () => {
    const allowance = inviteAllowance(true, "admin");
    expect(allowance).toEqual({ allowed: true, maxOpen: null });
    expect(canCreateAnotherInvite(allowance, 500)).toBe(true);
  });
  it("is owners-only for now: other admins, mods, staff and members cannot create links", () => {
    expect(STAFF_INVITES_ENABLED).toBe(false);
    for (const level of ["admin", "moderator", "staff", "member"] as const) expect(inviteAllowance(false, level).allowed).toBe(false);
  });
  it("caps other staff at 3 unused links once opened to staff, and never allows plain members", () => {
    expect(STAFF_OPEN_INVITE_LIMIT).toBe(3);
    const allowance = inviteAllowance(false, "staff", true);
    expect(allowance).toEqual({ allowed: true, maxOpen: 3 });
    expect(canCreateAnotherInvite(allowance, 2)).toBe(true);
    expect(canCreateAnotherInvite(allowance, 3)).toBe(false);
    expect(inviteAllowance(false, "member", true).allowed).toBe(false);
  });
  it("allows an individually approved member without granting owner privileges", () => {
    const allowance = inviteAllowance(false, "member", false, true);
    expect(allowance).toEqual({ allowed: true, maxOpen: 3 });
    expect(canCreateAnotherInvite(allowance, 2)).toBe(true);
    expect(canCreateAnotherInvite(allowance, 3)).toBe(false);
    expect(inviteAllowance(false, "member", false, false)).toEqual({ allowed: false });
    expect(inviteAllowance(true, "admin", false, true)).toEqual({ allowed: true, maxOpen: null });
  });
  it("lets a vendor's customer make unlimited links that each take 5 people, and never the uncapped 24-hour link", () => {
    expect(CUSTOMER_LINK_MAX_JOINS).toBe(5);
    expect(VENDOR_INVITE_GRANT_LIMIT).toBe(5);
    const allowance = inviteAllowance(false, "member", false, false, true);
    expect(allowance).toEqual({ allowed: true, maxOpen: null, linkJoins: 5 });
    expect(canCreateAnotherInvite(allowance, 500)).toBe(true);
    expect(canCreateMultiUseInvite(allowance)).toBe(false);
    expect(canCreateMultiUseInvite(inviteAllowance(false, "member", false, true, true))).toBe(true);
  });
  it("counts a 5-person link as used up once 5 people have joined", () => {
    const row = { used_at: null, revoked_at: null, expires_at: "2026-12-26T00:00:00Z", max_uses: 5 };
    const now = Date.parse("2026-12-25T12:00:00Z");
    expect(inviteStatus(row, now, 4)).toBe("open");
    expect(inviteStatus(row, now, 5)).toBe("used");
    expect(inviteStatus({ ...row, max_uses: null }, now, 500)).toBe("open");
  });
  it("expires an unused link after 24 hours", () => {
    expect(INVITE_TTL_HOURS).toBe(24);
    const created = Date.parse("2026-12-09T00:00:00Z");
    const row = { used_at: null, revoked_at: null, expires_at: new Date(created + INVITE_TTL_HOURS * 3_600_000).toISOString() };
    expect(inviteStatus(row, created + 23 * 3_600_000)).toBe("open");
    expect(inviteStatus(row, created + 24 * 3_600_000)).toBe("expired");
  });
  it("treats a used or cancelled link as dead even before it expires", () => {
    const expires_at = "2026-12-10T00:00:00Z"; const now = Date.parse("2026-12-09T01:00:00Z");
    expect(inviteStatus({ used_at: "2026-12-09T00:30:00Z", revoked_at: null, expires_at }, now)).toBe("used");
    expect(inviteStatus({ used_at: null, revoked_at: "2026-12-09T00:30:00Z", expires_at }, now)).toBe("cancelled");
  });
  it("keeps a 24-hour multi-use link open after people join, until it is shut down or 24 hours pass", () => {
    const created = Date.parse("2026-12-22T00:00:00Z");
    const expires_at = new Date(created + INVITE_TTL_HOURS * 3_600_000).toISOString();
    // Joins never set used_at on a multi-use link.
    expect(inviteStatus({ used_at: null, revoked_at: null, expires_at }, created + 23 * 3_600_000)).toBe("open");
    expect(inviteStatus({ used_at: null, revoked_at: "2026-12-22T02:00:00Z", expires_at }, created + 3 * 3_600_000)).toBe("cancelled");
    expect(inviteStatus({ used_at: null, revoked_at: null, expires_at }, created + 24 * 3_600_000)).toBe("expired");
    expect(canCreateMultiUseInvite(inviteAllowance(true, "admin"))).toBe(true);
    expect(canCreateMultiUseInvite(inviteAllowance(false, "member", false, true))).toBe(true);
    expect(canCreateMultiUseInvite(inviteAllowance(false, "member"))).toBe(false);
  });
  it("makes unguessable, well-formed tokens and stores only a fingerprint", async () => {
    const a = newInviteToken(); const b = newInviteToken();
    expect(a).not.toBe(b);
    expect(inviteTokenSchema.safeParse(a).success).toBe(true);
    expect(inviteTokenSchema.safeParse("short").success).toBe(false);
    const hash = await hashInviteToken(a);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(a);
  });
});
