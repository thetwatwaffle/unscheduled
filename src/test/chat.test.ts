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
import { parseChatBody } from "@/lib/chat-format";
import { applyMention, decodeMentions, encodeMentions, mentionMatches, mentionQuery, mentionsMember } from "@/lib/chat-mentions";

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

describe("chat mentions", () => {
  const A = "0b1c2d3e-4f50-4a61-9b72-8c93a4b5c6d7";
  const B = "1c2d3e4f-5061-4b72-8c83-9da4b5c6d7e8";
  const members = [{ user_id: A, display_name: "The Crusader" }, { user_id: B, display_name: "KrappyKreation" }, { user_id: "c", display_name: "KrappyKreations" }];

  it("offers members while a name is typed after @, and not inside an email", () => {
    expect(mentionQuery("hi @kra", 7)).toEqual({ start: 3, query: "kra" });
    expect(mentionQuery("mail me@kra", 11)).toBeNull();
    expect(mentionMatches("kra", members).map((m) => m.display_name)).toEqual(["KrappyKreation", "KrappyKreations"]);
    expect(mentionMatches("crus", members).map((m) => m.user_id)).toEqual([A]);
    expect(mentionMatches("The Crusader ", members)).toEqual([]);
  });

  it("puts the chosen member in place of the half-typed name", () => {
    expect(applyMention("hi @cru there", 3, 7, "The Crusader")).toEqual({ text: "hi @The Crusader  there", caret: 17 });
  });

  it("stores a tag by member id and shows it again by name", () => {
    const stored = encodeMentions("hey @The Crusader and @KrappyKreation!", members);
    expect(stored).toBe(`hey <@${A}> and <@${B}>!`);
    expect(encodeMentions("@KrappyKreations", members)).toBe("<@c>");
    expect(encodeMentions("@Nobody here", members)).toBe("@Nobody here");
    expect(encodeMentions("hi @miles.christi-x (ok)", [{ user_id: "d", display_name: "miles.christi-x" }])).toBe("hi <@d> (ok)");
    const nameOf = (id: string) => members.find((m) => m.user_id === id)?.display_name;
    expect(decodeMentions(stored, nameOf)).toBe("hey @The Crusader and @KrappyKreation!");
    expect(decodeMentions(`<@${A}>`, () => undefined)).toBe(`<@${A}>`);
  });

  it("recognises a stored tag as a mention of that member only", () => {
    expect(parseChatBody(`yo <@${A}>`)[0]?.c).toEqual([{ t: "text", v: "yo " }, { t: "mention", id: A }]);
    expect(parseChatBody("<@not-a-member>")[0]?.c).toEqual([{ t: "text", v: "<@not-a-member>" }]);
    expect(mentionsMember(`yo <@${A}>`, A)).toBe(true);
    expect(mentionsMember(`yo <@${A}>`, B)).toBe(false);
    expect(mentionsMember("yo", "")).toBe(false);
  });
});

import { isChatRoomLocked } from "@/lib/chat-queries";

describe("chat room lock mark", () => {
  const open = { id: "a", minimum_tier: "disciple", parent_id: null };
  const gated = { id: "b", minimum_tier: "honored", parent_id: null };
  const rooms = [open, gated];
  it("marks only rooms that are not open to every member", () => {
    expect(isChatRoomLocked(open, rooms)).toBe(false);
    expect(isChatRoomLocked(gated, rooms)).toBe(true);
  });
  it("marks a thread inside a restricted channel", () => {
    expect(isChatRoomLocked({ minimum_tier: "disciple", parent_id: "b" }, rooms)).toBe(true);
    expect(isChatRoomLocked({ minimum_tier: "disciple", parent_id: "a" }, rooms)).toBe(false);
  });
});
