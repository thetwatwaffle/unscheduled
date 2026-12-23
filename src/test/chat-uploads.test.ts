import { describe, expect, it } from "vitest";
import { chatMessageSchema } from "@/lib/chat-schema";
import { parseChatBody, chatPlainText } from "@/lib/chat-format";
import { memberFeatureForPath } from "@/lib/membership-tiers";
import { chatImageLayout, chatImageProblem, emojiNameFromFile, emojiPlan, tidyEmojiName, EMOJI_NAME, MAX_CHAT_EMOJIS, takeChatImages } from "@/lib/chat-uploads";

const ROOM = "11111111-1111-4111-8111-111111111111";
const ME = "22222222-2222-4222-8222-222222222222";
const picture = (n: number, kind = "webp") => `${ME}/33333333-3333-4333-8333-${String(n).padStart(12, "0")}.${kind}`;
const MB = 1024 * 1024;

describe("chat pictures", () => {
  it("accepts only JPG, PNG, WebP and GIF", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/gif"]) expect(chatImageProblem({ type, size: MB })).toBeNull();
    for (const type of ["image/svg+xml", "application/pdf", "video/mp4", ""]) expect(chatImageProblem({ type, size: MB })).toMatch(/Only JPG, PNG, WebP and GIF/);
  });
  it("limits GIFs to 8 MB and still pictures to 20 MB", () => {
    expect(chatImageProblem({ type: "image/gif", size: 8 * MB })).toBeNull();
    expect(chatImageProblem({ type: "image/gif", size: 8 * MB + 1 })).toMatch(/8 MB/);
    expect(chatImageProblem({ type: "image/png", size: 20 * MB })).toBeNull();
    expect(chatImageProblem({ type: "image/png", size: 20 * MB + 1 })).toMatch(/20 MB/);
  });
  it("keeps the first ten pictures of a message", () => {
    expect(takeChatImages(0, Array.from({ length: 12 }, (_, i) => i))).toEqual({ accepted: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], leftOut: 2 });
    expect(takeChatImages(8, [1, 2, 3])).toEqual({ accepted: [1, 2], leftOut: 1 });
    expect(takeChatImages(10, [1])).toEqual({ accepted: [], leftOut: 1 });
  });
  it("shows up to four tiles with the rest counted on the last", () => {
    expect([1, 2, 3, 4].map((n) => chatImageLayout(n))).toEqual([{ shown: 1, extra: 0 }, { shown: 2, extra: 0 }, { shown: 3, extra: 0 }, { shown: 4, extra: 0 }]);
    expect(chatImageLayout(10)).toEqual({ shown: 4, extra: 6 });
  });
  it("lets a message be pictures only, but never empty", () => {
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "", attachments: [picture(1)] }).success).toBe(true);
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "  ", attachments: [] }).success).toBe(false);
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "" }).success).toBe(false);
  });
  it("refuses an eleventh picture and anything that is not a stored chat picture", () => {
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "hi", attachments: Array.from({ length: 10 }, (_, i) => picture(i)) }).success).toBe(true);
    expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "hi", attachments: Array.from({ length: 11 }, (_, i) => picture(i)) }).success).toBe(false);
    for (const bad of ["https://example.com/a.png", picture(1, "svg"), `../${picture(1)}`, `${ME}/a.png`]) expect(chatMessageSchema.safeParse({ roomId: ROOM, body: "hi", attachments: [bad] }).success).toBe(false);
  });
});

describe("custom emojis", () => {
  it("allows 250 in total", () => expect(MAX_CHAT_EMOJIS).toBe(250));
  it("keeps files that are already 64, 128 or 256 square", () => {
    for (const size of [64, 128, 256]) for (const type of ["image/png", "image/webp", "image/gif"]) expect(emojiPlan({ type, width: size, height: size })).toBe("keep");
  });
  it("resizes other still pictures and refuses other animated sizes", () => {
    expect(emojiPlan({ type: "image/png", width: 500, height: 300 })).toBe("resize");
    expect(emojiPlan({ type: "image/jpeg", width: 128, height: 128 })).toBe("resize");
    expect(emojiPlan({ type: "image/gif", width: 100, height: 100 })).toBe("reject");
    expect(emojiPlan({ type: "image/gif", width: 128, height: 64 })).toBe("reject");
  });
  it("needs names of at least two letters, numbers or underscores", () => {
    for (const name of ["t_", "TRS2", "Santa", "pumpkinpie"]) expect(EMOJI_NAME.test(name)).toBe(true);
    for (const name of ["a", "two words", "smile!", "a".repeat(33)]) expect(EMOJI_NAME.test(name)).toBe(false);
  });
  it("suggests a valid name from the file name", () => {
    expect(emojiNameFromFile("Pumpkin Pie (1).png")).toBe("Pumpkin_Pie_1");
    expect(emojiNameFromFile("!.gif")).toBe("emoji");
    // A phone keyboard adds a space after the word; that must not refuse the name.
    expect(EMOJI_NAME.test(tidyEmojiName("Spooky "))).toBe(true);
    expect(tidyEmojiName(" Party hat ")).toBe("Party_hat");
    expect(EMOJI_NAME.test(tidyEmojiName("no!"))).toBe(false);
    expect(EMOJI_NAME.test(emojiNameFromFile(`${"x".repeat(60)}.png`))).toBe(true);
  });
  it("reads :name: as an emoji and leaves ordinary colons readable", () => {
    expect(parseChatBody("hi :Santa: there")[0]?.c).toEqual([{ t: "text", v: "hi " }, { t: "emoji", name: "Santa" }, { t: "text", v: " there" }]);
    expect(parseChatBody("a: b :x: c")[0]?.c).toEqual([{ t: "text", v: "a: b :x: c" }]);
    expect(chatPlainText("meet at 10:30:45 :Santa:")).toBe("meet at 10:30:45 :Santa:");
  });
  it("puts the emoji page behind the chat permission", () => expect(memberFeatureForPath("/chat-emojis")).toBe("chat"));
});
