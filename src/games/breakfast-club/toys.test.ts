import { describe, expect, it } from "vitest";
import { pickToy, TOYS } from "./toys";
import type { ToyId } from "./toys";

describe("the cereal box", () => {
  it("gives all ten toys once each, then nothing", () => {
    const owned: ToyId[] = [];
    for (let i = 0; i < TOYS.length; i++) {
      const toy = pickToy(owned);
      if (!toy) throw new Error("ran out early");
      expect(owned).not.toContain(toy.id);
      owned.push(toy.id);
    }
    expect(owned).toHaveLength(10);
    expect(pickToy(owned)).toBeNull();
  });
});
