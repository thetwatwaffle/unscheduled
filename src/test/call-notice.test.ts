import { describe, expect, it } from "vitest";
import { callNoticeWanted, quietSound } from "@/components/voice/call-notice";

describe("voice call notice", () => {
  it("is used on Android phones only", () => {
    expect(callNoticeWanted("Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131 Mobile Safari/537.36")).toBe(true);
    expect(callNoticeWanted("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1")).toBe(false);
    expect(callNoticeWanted("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131 Safari/537.36")).toBe(false);
  });

  it("plays a silent sound long enough for the phone to show it", () => {
    const bytes = quietSound();
    const view = new DataView(bytes.buffer);
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(bytes.length - 8);
    const seconds = view.getUint32(40, true) / view.getUint32(28, true);
    expect(seconds).toBeGreaterThan(5);
    expect(bytes.subarray(44).every((sample) => sample === 128)).toBe(true);
  });
});
