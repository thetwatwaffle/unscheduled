import { describe, expect, it } from "vitest";
import { aloneTooLong, chatVoiceRoomName, VOICE_ALONE_MINUTES, voiceNames } from "@/lib/chat-voice";
import { voiceRoomName } from "@/lib/waffle-dash-voice";

describe("group chat voice channels", () => {
  it("names each channel's voice room by the channel id, apart from tournament rooms", () => {
    expect(chatVoiceRoomName("6F1A2B3C-4D5E-4F60-8A71-8293A4B5C6D7")).toBe("chat-6f1a2b3c-4d5e-4f60-8a71-8293a4b5c6d7");
    expect(chatVoiceRoomName("abc")).not.toBe(voiceRoomName("abc"));
  });

  it("takes a member out only after ten whole minutes alone", () => {
    expect(VOICE_ALONE_MINUTES).toBe(10);
    expect(aloneTooLong(null, 10_000_000)).toBe(false);
    expect(aloneTooLong(0, 10 * 60_000 - 1)).toBe(false);
    expect(aloneTooLong(0, 10 * 60_000)).toBe(true);
  });

  it("lists who is in voice by username, without blanks or repeats", () => {
    expect(voiceNames([{ userName: "Zed" }, { userName: " Abe " }, { userName: "" }, { userName: "Zed" }, { id: "x" }, null])).toEqual(["Abe", "Zed"]);
    expect(voiceNames({ userName: "Zed" })).toEqual([]);
    expect(voiceNames(undefined)).toEqual([]);
  });
});
