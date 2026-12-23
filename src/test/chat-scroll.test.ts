import { describe, expect, it } from "vitest";
import { isNearBottom } from "@/lib/chat-scroll";

describe("chat room scrolling", () => {
  it("counts a reader at the newest message as following the chat", () => {
    expect(isNearBottom(1400, 2000, 600)).toBe(true);
    expect(isNearBottom(1350, 2000, 600)).toBe(true);
  });
  it("leaves a reader who scrolled up where they are", () => {
    expect(isNearBottom(0, 2000, 600)).toBe(false);
    expect(isNearBottom(1000, 2000, 600)).toBe(false);
  });
  it("treats a room that is hidden or shorter than the screen as at the newest message", () => {
    expect(isNearBottom(0, 0, 0)).toBe(true);
    expect(isNearBottom(0, 300, 600)).toBe(true);
  });
});
