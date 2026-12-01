import { describe,expect,it } from "vitest";
import { canAddFriend,isMemberOnline,memberProfileSchema } from "@/lib/member-profile-schema";
describe("member profile rules",()=>{
 it("allows a favorite vendor and product with a bio",()=>{expect(memberProfileSchema.safeParse({bio:"Hello",favoriteVendor:"",favoriteProduct:""}).success).toBe(true);expect(memberProfileSchema.safeParse({bio:"Hello",favoriteVendor:"not-a-vendor",favoriteProduct:""}).success).toBe(false);});
 it("cannot add yourself to friends",()=>{expect(canAddFriend("a","a")).toBe(false);expect(canAddFriend("a","b")).toBe(true);});
 it("only shows active visible sessions with a heartbeat in the last minute",()=>{const seen="2026-12-01T21:15:00Z";expect(isMemberOnline(seen,true,Date.parse(seen)+59999)).toBe(true);expect(isMemberOnline(seen,true,Date.parse(seen)+60000)).toBe(false);expect(isMemberOnline(seen,false,Date.parse(seen))).toBe(false);});
});