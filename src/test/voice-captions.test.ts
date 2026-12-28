import { describe, expect, it } from "vitest";
import { CAPTION_DAYS, CAPTION_MAX_CHARS, CAPTION_NOTICE, CAPTION_WS_ORIGIN, captionSampleRate, captionSessionRequest, cleanCaption, readCaptionSessionUrl, readCaptionState, readCaptionText, toPcm16 } from "@/lib/voice-captions";

describe("voice captions", () => {
  it("keeps saved text for 30 days and tells everyone in the room so", () => {
    expect(CAPTION_DAYS).toBe(30);
    expect(CAPTION_NOTICE).toContain("saved for the site owners for 30 days");
  });

  it("takes whether captions are on, and who may switch them, only from the site's answer", () => {
    expect(readCaptionState({ on: true, can_switch: true })).toEqual({ on: true, canSwitch: true });
    expect(readCaptionState({ on: "yes", can_switch: 1 })).toEqual({ on: false, canSwitch: false });
    expect(readCaptionState(null)).toEqual({ on: false, canSwitch: false });
  });

  it("sends a member's voice only to the captioning service's own address", () => {
    expect(readCaptionSessionUrl({ url: `${CAPTION_WS_ORIGIN}/v2/live?token=abc` })).toBe(`${CAPTION_WS_ORIGIN}/v2/live?token=abc`);
    expect(readCaptionSessionUrl({ url: "wss://us.api.gladia.io.evil.example/v2/live?token=abc" })).toBeNull();
    expect(readCaptionSessionUrl({ url: "wss://evil.example/v2/live" })).toBeNull();
    expect(readCaptionSessionUrl({ url: "ws://us.api.gladia.io/v2/live" })).toBeNull();
    expect(readCaptionSessionUrl({})).toBeNull();
  });

  it("asks only for finished sentences, in the sound format the browser sends", () => {
    const ask = captionSessionRequest(48000, "chat-x");
    expect(ask).toMatchObject({ encoding: "wav/pcm", bit_depth: 16, sample_rate: 48000, channels: 1 });
    expect(ask.messages_config.receive_partial_transcripts).toBe(false);
    expect(captionSampleRate(44100)).toBe(44100);
    expect(captionSampleRate(22050)).toBeNull();
  });

  it("reads a finished sentence and ignores everything else", () => {
    const line = (data: unknown, type = "transcript") => JSON.stringify({ type, data });
    expect(readCaptionText(line({ is_final: true, utterance: { text: "  Hello   world. " } }))).toBe("Hello world.");
    expect(readCaptionText(line({ is_final: false, utterance: { text: "Hel" } }))).toBe("");
    expect(readCaptionText(line({ is_final: true, utterance: { text: "x" } }, "speech_start"))).toBe("");
    expect(readCaptionText("not json")).toBe("");
    expect(cleanCaption("a".repeat(CAPTION_MAX_CHARS + 50))).toHaveLength(CAPTION_MAX_CHARS);
    expect(cleanCaption(42)).toBe("");
  });

  it("turns browser sound into 16-bit numbers without overflowing", () => {
    expect(Array.from(toPcm16(new Float32Array([0, 1, -1, 2, -2, 0.5])))).toEqual([0, 32767, -32768, 32767, -32768, 16384]);
  });
});
