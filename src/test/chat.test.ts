import { describe, expect, it } from "vitest";
import { chatMessageSchema, chatRemovalSchema, MAX_CHAT_BODY } from "@/lib/chat-schema";

const ROOM = "6f1a2b3c-4d5e-4f60-8a71-8293a4b5c6d7";

describe("community chat message rules", () => {
  it("accepts a normal message in a real room", () => {
    const result = chatMessageSchema.safeParse({ roomId: ROOM, body: "Hello from TRS" });
    expect(result.success).toBe(true);
  });

  it("rejects an empty or whitespace-only message", () => {
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "   " }).success).toBe(false);
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "" }).success).toBe(false);
  });

  it("allows exactly 2000 characters and rejects one more", () => {
    expect(MAX_CHAT_BODY).toBe(2000);
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "a".repeat(2000) }).success).toBe(true);
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "a".repeat(2001) }).success).toBe(false);
  });

  it("trims surrounding spaces before storing", () => {
    const result = chatMessageSchema.safeParse({ roomId: ROOM, body: "  hi  " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.body).toBe("hi");
  });

  it("requires a real room id", () => {
    expect(chatMessageSchema.safeParse({ roomId: "not-a-uuid", body: "hi" }).success).toBe(false);
    expect(chatRemovalSchema.safeParse({ messageId: ROOM }).success).toBe(true);
    expect(chatRemovalSchema.safeParse({ messageId: "nope" }).success).toBe(false);
  });
});
