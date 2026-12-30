import { describe, expect, it } from "vitest";
import { withNameCards } from "@/lib/member-name-cards";

const full = { user_id: "me", display_name: "Mango", avatar_path: "me/a.webp", banner_path: "me/b.webp", bio: "Hello", favorite_product_id: null, favorite_vendor_id: null, discord_name: "mango", discord_user_id: null, discord_verified_at: null, discord_verified_by: null };

describe("names for members without the member directory", () => {
  it("adds other members with a name and picture only", () => {
    const merged = withNameCards([full], [{ user_id: "other", display_name: "Apple", avatar_path: "other/a.webp" }]);
    expect(merged.map((profile) => profile.display_name)).toEqual(["Apple", "Mango"]);
    expect(merged[0]).toMatchObject({ bio: "", banner_path: null, discord_name: null, favorite_vendor_id: null, avatar_path: "other/a.webp" });
  });
  it("never replaces a profile the member can already read", () => {
    const merged = withNameCards([full], [{ user_id: "me", display_name: "Changed", avatar_path: null }]);
    expect(merged).toEqual([full]);
  });
});
