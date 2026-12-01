import { describe, expect, it } from "vitest";
import { canModerate, isMuted, landingOnlyPath, muteExpiry, normalizedVisitorIp } from "@/lib/moderation-schema";
describe("moderation role abilities", () => {
 it("staff can mute regular members but cannot ban or IP ban", () => { expect(canModerate("staff","member","mute")).toBe(true); expect(canModerate("staff","member","ban")).toBe(false); expect(canModerate("staff","member","ip-ban")).toBe(false); });
 it("mods can mute and ban, not IP ban", () => { expect(canModerate("moderator","member","mute")).toBe(true); expect(canModerate("moderator","staff","ban")).toBe(true); expect(canModerate("moderator","member","ip-ban")).toBe(false); });
 it("admins can mute, ban and IP ban lower roles", () => { for (const action of ["mute","ban","ip-ban"] as const) expect(canModerate("admin","moderator",action)).toBe(true); });
 it("regular members cannot moderate", () => { for (const action of ["mute","ban","ip-ban"] as const) expect(canModerate("member","member",action)).toBe(false); });
 it("never allows self, peer or upward actions", () => { expect(canModerate("staff","admin","mute")).toBe(false); expect(canModerate("moderator","moderator","ban")).toBe(false); expect(canModerate("admin","member","mute",true)).toBe(false); });
});
describe("restriction enforcement", () => {
 it("mutes for exactly 24 hours and restores eligibility at expiry", () => { const start=Date.parse("2026-12-01T20:38:00Z"); const expiry=muteExpiry(start); expect(expiry).toBe("2026-12-02T20:38:00.000Z"); expect(isMuted(expiry,start+86400000-1)).toBe(true); expect(isMuted(expiry,start+86400000)).toBe(false); });
 it("only permits the landing path for an IP ban", () => { expect(landingOnlyPath("/")).toBe(true); for (const path of ["/auth","/apply","/contact","/market","/terms"]) expect(landingOnlyPath(path)).toBe(false); });
 it("never trusts a visitor supplied forwarding chain", () => { expect(normalizedVisitorIp(new Headers({"x-forwarded-for":"203.0.113.3"}))).toBeNull(); expect(normalizedVisitorIp(new Headers({"cf-connecting-ip":"203.0.113.3"}))).toBe("203.0.113.3"); expect(normalizedVisitorIp(new Headers({"cf-connecting-ip":"invalid"}))).toBeNull(); });
 it("canonicalizes equivalent IPv6 addresses", () => { expect(normalizedVisitorIp(new Headers({"cf-connecting-ip":"2001:db8:0:0:0:0:0:1"}))).toBe("2001:db8::1"); });
});
