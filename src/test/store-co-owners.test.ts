import { describe, expect, it } from "vitest";
import { sharedWith } from "@/lib/store-co-owners";

describe("a store with two owners", () => {
  const first = { userId: "a", username: "waffle", isFirstOwner: true };
  const second = { userId: "b", username: "syrup", isFirstOwner: false };

  it("tells each owner who the other one is", () => {
    expect(sharedWith([first, second], "a")).toBe("syrup");
    expect(sharedWith([first, second], "b")).toBe("waffle");
  });

  it("says nothing for a store with one owner", () => {
    expect(sharedWith([first], "a")).toBeNull();
    expect(sharedWith([], "a")).toBeNull();
  });
});
