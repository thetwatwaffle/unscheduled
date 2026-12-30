import { describe, expect, it } from "vitest";
import { pictureExtension, pictureProblem, shouldShrink, shrunkType, smallerPicture } from "@/lib/picture-shrink";

const MB = 1024 * 1024;

describe("pictures are shrunk before saving", () => {
  it("shrinks large still pictures but leaves GIFs and small pictures alone", () => {
    expect(shouldShrink({ type: "image/jpeg", size: 4 * MB })).toBe(true);
    expect(shouldShrink({ type: "image/png", size: 2 * MB })).toBe(true);
    expect(shouldShrink({ type: "image/gif", size: 4 * MB })).toBe(false);
    expect(shouldShrink({ type: "image/jpeg", size: 200 * 1024 })).toBe(false);
  });

  it("accepts camera photos larger than the 5 MB storage limit, since they are shrunk first", () => {
    expect(pictureProblem({ type: "image/jpeg", size: 12 * MB })).toBeNull();
    expect(pictureProblem({ type: "image/jpeg", size: 26 * MB })).toBe("Pictures must be 25 MB or smaller.");
    expect(pictureProblem({ type: "image/gif", size: 6 * MB })).toBe("GIFs must be 5 MB or smaller.");
    expect(pictureProblem({ type: "application/pdf", size: 1000 })).toBe("Choose a PNG, JPG, WEBP or GIF picture.");
  });

  it("keeps the original when shrinking did not help", () => {
    const original = { type: "image/jpeg", size: 2 * MB };
    expect(smallerPicture(original, { type: "image/jpeg", size: 300_000 })).toEqual({ type: "image/jpeg", size: 300_000 });
    expect(smallerPicture(original, { type: "image/png", size: 3 * MB })).toBe(original);
    expect(smallerPicture(original, { type: "", size: 100 })).toBe(original);
    expect(smallerPicture(original, null)).toBe(original);
  });

  it("keeps photos as JPG, turns the rest into WebP and names the file after what was saved", () => {
    expect(shrunkType("image/jpeg")).toBe("image/jpeg");
    expect(shrunkType("image/png")).toBe("image/webp");
    expect(pictureExtension("image/webp")).toBe("webp");
    expect(pictureExtension("image/jpeg")).toBe("jpg");
  });
});
