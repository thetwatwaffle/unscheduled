import { describe, expect, it } from "vitest";
import { CHAT_FONT_SIZES, DEFAULT_CHAT_PREFS, MAX_VOICE_SHARE, MIN_VOICE_SHARE, chatFontSize, clampFontStep, clampVoiceShare, enterShouldSend, parseChatPrefs } from "@/lib/chat-prefs";
import { CHAT_FORMAT_EXAMPLES } from "@/components/chat-help";
import { parseChatBody } from "@/lib/chat-format";

describe("chat preferences", () => {
  it("does not send on Enter unless the member switched it on", () => {
    expect(DEFAULT_CHAT_PREFS.enterSends).toBe(false);
    expect(enterShouldSend(DEFAULT_CHAT_PREFS, { key: "Enter", shiftKey: false })).toBe(false);
    const on = { ...DEFAULT_CHAT_PREFS, enterSends: true };
    expect(enterShouldSend(on, { key: "Enter", shiftKey: false })).toBe(true);
    expect(enterShouldSend(on, { key: "Enter", shiftKey: true })).toBe(false);
    expect(enterShouldSend(on, { key: "a", shiftKey: false })).toBe(false);
  });

  it("keeps the text size inside its steps", () => {
    expect(chatFontSize(DEFAULT_CHAT_PREFS.fontStep)).toBe(16);
    expect(clampFontStep(-3)).toBe(0);
    expect(clampFontStep(99)).toBe(CHAT_FONT_SIZES.length - 1);
    expect(chatFontSize(DEFAULT_CHAT_PREFS.fontStep + 1)).toBeGreaterThan(16);
    expect(chatFontSize(DEFAULT_CHAT_PREFS.fontStep - 1)).toBeLessThan(16);
  });

  it("falls back to defaults for missing or broken saved settings", () => {
    expect(parseChatPrefs(null)).toEqual(DEFAULT_CHAT_PREFS);
    expect(parseChatPrefs("{nope")).toEqual(DEFAULT_CHAT_PREFS);
    expect(parseChatPrefs(JSON.stringify({ enterSends: true, fontStep: 50 }))).toEqual({ enterSends: true, fontStep: CHAT_FONT_SIZES.length - 1, voiceShare: DEFAULT_CHAT_PREFS.voiceShare });
  });

  it("starts the voice window at a sixth of the room and keeps a resized one within limits", () => {
    expect(DEFAULT_CHAT_PREFS.voiceShare).toBeCloseTo(100 / 6);
    expect(clampVoiceShare(40)).toBe(40);
    expect(clampVoiceShare(0)).toBe(MIN_VOICE_SHARE);
    expect(clampVoiceShare(100)).toBe(MAX_VOICE_SHARE);
    expect(clampVoiceShare("big")).toBeCloseTo(100 / 6);
    expect(parseChatPrefs(JSON.stringify({ voiceShare: 33 })).voiceShare).toBe(33);
  });

  it("lists only formatting commands the chat really applies", () => {
    for (const example of CHAT_FORMAT_EXAMPLES) {
      const [block] = parseChatBody(example.code);
      const formatted = block !== undefined && (block.t !== "p" || block.c.some((node) => node.t !== "text"));
      expect(formatted, example.code).toBe(true);
    }
  });
});
