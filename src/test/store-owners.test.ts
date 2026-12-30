import { describe, expect, it } from "vitest";
import { MAX_STORE_OWNERS, listOwners, ownerChange, tidyOwnerName } from "@/lib/store-owners";

describe("store owners", () => {
  it("allows up to three owners", () => {
    expect(MAX_STORE_OWNERS).toBe(3);
    const rows = [4, 3, 1, 2, 0].map((position) => ({ position, owner_name: `Owner ${position}`, image_path: null }));
    expect(listOwners(rows, new Map()).map((o) => o.position)).toEqual([1, 2, 3]);
  });

  it("attaches the picture address to the owner it belongs to", () => {
    const owners = listOwners([{ position: 2, owner_name: "Sam", image_path: "u/a.png" }, { position: 1, owner_name: "Alex", image_path: null }], new Map([["u/a.png", "https://x/a"]]));
    expect(owners).toEqual([
      { position: 1, name: "Alex", imagePath: null, imageUrl: null },
      { position: 2, name: "Sam", imagePath: "u/a.png", imageUrl: "https://x/a" },
    ]);
  });

  it("tidies typed names", () => {
    expect(tidyOwnerName("  Twat   Waffler ")).toBe("Twat Waffler");
    expect(Array.from(tidyOwnerName("x".repeat(80)))).toHaveLength(40);
  });

  it("keeps the section optional: an owner with no picture and no name is not saved", () => {
    expect(ownerChange(null, { name: "", imagePath: null })).toBe("none");
    expect(ownerChange({ name: "Sam", imagePath: null }, { name: "", imagePath: null })).toBe("remove");
  });

  it("saves a picture or a name on its own, and only real changes", () => {
    expect(ownerChange(null, { name: "", imagePath: "u/a.png" })).toBe("insert");
    expect(ownerChange(null, { name: "Sam", imagePath: null })).toBe("insert");
    expect(ownerChange({ name: "Sam", imagePath: "u/a.png" }, { name: "Sam", imagePath: "u/a.png" })).toBe("none");
    expect(ownerChange({ name: "Sam", imagePath: "u/a.png" }, { name: "Sammy", imagePath: "u/a.png" })).toBe("update");
  });
});
