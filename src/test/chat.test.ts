import { describe, expect, it } from "vitest";
import { chatEditSchema, chatMessageSchema, chatRemovalSchema, MAX_CHAT_BODY } from "@/lib/chat-schema";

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

import { chatPlainText } from "@/lib/chat-format";
import { missingReplyIds } from "@/lib/chat-queries";

describe("chat replies", () => {
  const TARGET = "0b1c2d3e-4f50-4a61-9b72-8c93a4b5c6d7";

  it("accepts a reply to a real message id and refuses a made-up one", () => {
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "hi", replyToId: TARGET }).success).toBe(true);
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "hi", replyToId: "nope" }).success).toBe(false);
  });

  it("shows the replied-to wording on one line without formatting marks", () => {
    expect(chatPlainText("**Looks** like !blue!you!! live\n> next to me")).toBe("Looks like you live next to me");
    expect(chatPlainText("a".repeat(200))).toBe(`${"a".repeat(140)}…`);
  });

  it("looks up only reply targets outside the loaded messages, once each", () => {
    const rows = [
      { id: "a", reply_to_id: null },
      { id: "b", reply_to_id: "a" },
      { id: "c", reply_to_id: "old" },
      { id: "d", reply_to_id: "old" },
    ];
    expect(missingReplyIds(rows)).toEqual(["old"]);
  });
});

import { readFileSync } from "node:fs";

describe("chat message editing", () => {
  const MESSAGE = "0b1c2d3e-4f50-4a61-9b72-8c93a4b5c6d7";

  it("accepts an edit of a real message and applies the same length limits as sending", () => {
    expect(chatEditSchema.safeParse({ messageId: MESSAGE, body: "fixed typo" }).success).toBe(true);
    expect(chatEditSchema.safeParse({ messageId: "nope", body: "fixed typo" }).success).toBe(false);
    expect(chatEditSchema.safeParse({ messageId: MESSAGE, body: "   " }).success).toBe(false);
    expect(chatEditSchema.safeParse({ messageId: MESSAGE, body: "a".repeat(2001) }).success).toBe(false);
  });

  it("only lets the author change the wording, enforced in the database", () => {
    const sql = readFileSync("drizzle/migrations/0113_chat_message_edits.sql", "utf8");
    expect(sql).toContain("auth.uid() IS DISTINCT FROM OLD.author_id");
    expect(sql).toContain("Only the author can edit a message");
    expect(sql).toContain("A removed message cannot be edited");
    const fn = readFileSync("src/lib/chat.functions.ts", "utf8");
    expect(fn).toMatch(/update\(\{ body: data\.body \}\)\s*\.eq\("id", data\.messageId\)\.eq\("author_id", context\.userId\)/);
  });
});
