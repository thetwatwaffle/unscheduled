import { describe, expect, it } from "vitest";
import { readdirSync } from "node:fs";
import { chatEditSchema, chatMessageSchema, chatRemovalSchema, chatRoomClearSchema, MAX_CHAT_BODY } from "@/lib/chat-schema";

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

import { chatStaffLevel } from "@/lib/chat-queries";

describe("staff-only chat rooms", () => {
  const categories = [{ id: "c-open", minimum_role: "member" }, { id: "c-mods", minimum_role: "moderator" }];
  const rooms = [
    { id: "general", minimum_role: "member", parent_id: null, category_id: "c-open", minimum_tier: "disciple" },
    { id: "staff", minimum_role: "staff", parent_id: null, category_id: "c-open", minimum_tier: "disciple" },
    { id: "in-mods", minimum_role: "staff", parent_id: null, category_id: "c-mods", minimum_tier: "disciple" },
    { id: "admins", minimum_role: "admin", parent_id: null, category_id: "c-mods", minimum_tier: "disciple" },
  ];
  it("uses the strictest of the room, its category and its channel", () => {
    expect(chatStaffLevel(rooms[0]!, rooms, categories)).toBe("member");
    expect(chatStaffLevel(rooms[1]!, rooms, categories)).toBe("staff");
    expect(chatStaffLevel(rooms[2]!, rooms, categories)).toBe("moderator");
    expect(chatStaffLevel(rooms[3]!, rooms, categories)).toBe("admin");
    expect(chatStaffLevel({ minimum_role: "member", parent_id: "staff", category_id: "c-open" }, rooms, categories)).toBe("staff");
  });
  it("marks staff rooms as restricted", () => {
    expect(isChatRoomLocked(rooms[1]!, rooms, categories)).toBe(true);
    expect(isChatRoomLocked(rooms[0]!, rooms, categories)).toBe(false);
  });
  it("hides staff rooms and categories in the database, not just on the page", () => {
    const sql = readFileSync("drizzle/migrations/0141_staff_only_chat_rooms.sql", "utf8");
    expect(sql).toContain("IF _mine < _needed THEN RETURN false; END IF;");
    expect(sql.indexOf("IF _mine < _needed")).toBeLessThan(sql.indexOf("a.access INTO _override"));
    expect(sql).toContain('"Staff categories stay hidden" ON public.chat_categories AS RESTRICTIVE');
    expect(sql).toContain("BEFORE DELETE ON public.chat_categories");
  });
});

describe("clearing a whole chat room", () => {
  const newest = readdirSync("drizzle/migrations").filter((file) => file.includes("clear_chat_room")).sort().at(-1) ?? "";
  const sql = readFileSync(`drizzle/migrations/${newest}`, "utf8");

  it("is for admins only, with an unlocked session and never while viewing as a member", () => {
    expect(sql).toContain("NOT public.has_role(auth.uid(), 'admin'::public.app_role)");
    expect(sql).toContain("NOT public.member_session_active()");
    expect(sql).toContain("NOT public.member_device_access()");
    expect(sql).toContain("OR public.current_session_is_view_as()");
    expect(sql).toContain("NOT public.can_access_chat_room(_room)");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.clear_chat_room(uuid) FROM PUBLIC, anon");
  });

  it("deletes the messages of the one room named, not the room", () => {
    expect(sql).toContain("DELETE FROM public.chat_messages m WHERE m.room_id = _room");
    expect(sql).not.toMatch(/DELETE FROM public\.chat_rooms/);
    expect(chatRoomClearSchema.safeParse({ roomId: "5d0a7d5e-2f0b-4c0f-9a53-0d6c0c5b8a11" }).success).toBe(true);
    expect(chatRoomClearSchema.safeParse({ roomId: "nope" }).success).toBe(false);
  });
});
