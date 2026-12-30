import { describe, expect, it } from "vitest";
import { CAPTION_EXPORT_PAGE, captionDays, captionDocument, captionFileName, captionText, collectCaptionLog, WORD_TYPE } from "@/lib/voice-caption-export";
import type { CaptionLine } from "@/lib/voice-captions";

const line = (n: number): CaptionLine => ({ id: `id-${String(n).padStart(5, "0")}`, name: n % 2 ? "Alice" : "Zed", text: `idea ${n}`, at: new Date(Date.UTC(2026, 11, 28, 18, 0, n)).toISOString() });

describe("voice chat text download", () => {
  it("puts every saved line in the file, oldest first and each once, however many there are", async () => {
    const saved = Array.from({ length: CAPTION_EXPORT_PAGE * 2 + 37 }, (_, n) => line(n));
    const asked: (string | null)[] = [];
    const all = await collectCaptionLog(async (before) => {
      asked.push(before);
      // The site answers newest first, and (as a real overlap would) repeats the line on the edge.
      return saved.filter((row) => before === null || row.at <= before).reverse().slice(0, CAPTION_EXPORT_PAGE);
    });
    expect(all).toHaveLength(saved.length);
    expect(all.map((row) => row.id)).toEqual(saved.map((row) => row.id));
    expect(asked[0]).toBeNull();
    expect(asked.length).toBeGreaterThan(2);
  });

  it("stops asking once a room has nothing older", async () => {
    let calls = 0;
    const all = await collectCaptionLog(async () => { calls += 1; return [line(2), line(1)]; });
    expect(calls).toBe(1);
    expect(all.map((row) => row.text)).toEqual(["idea 1", "idea 2"]);
  });

  it("groups lines under the day they were said, with the time and who said them", () => {
    const days = captionDays([
      { id: "a", name: "Alice", text: "first", at: "2026-12-28T18:05:00Z" },
      { id: "b", name: "Zed", text: "second", at: "2026-12-28T18:06:00Z" },
      { id: "c", name: "Alice", text: "next day", at: "2026-12-29T02:00:00Z" },
    ], "UTC");
    expect(days).toEqual([
      { day: "Monday, December 28, 2026", lines: [{ time: "6:05 PM", name: "Alice", text: "first" }, { time: "6:06 PM", name: "Zed", text: "second" }] },
      { day: "Tuesday, December 29, 2026", lines: [{ time: "2:00 AM", name: "Alice", text: "next day" }] },
    ]);
  });

  it("names the file after the room and the day, with nothing a device would refuse", () => {
    expect(captionFileName("Tournament: Dec/Raffle #3!", new Date(2026, 11, 28))).toBe("Tournament-Dec-Raffle-3-2026-12-28.docx");
    expect(captionFileName("🎙️", new Date(2026, 0, 5))).toBe("voice-chat-2026-01-05.docx");
  });

  it("makes a real Word file", async () => {
    const blob = await captionDocument("Voice Chat", [line(1), line(2)], new Date(2026, 11, 28));
    expect(blob.type).toBe(WORD_TYPE);
    expect(blob.size).toBeGreaterThan(1000);
  });

  it("gives the same lines as plain text for pasting when a device will not save a file", () => {
    const text = captionText("Voice Chat", [line(1), line(2)], "UTC");
    expect(text.split("\n")[0]).toBe("Voice Chat");
    expect(text).toContain("Monday, December 28, 2026");
    expect(text).toContain("6:00 PM  Alice: idea 1");
    expect(text).toContain("6:00 PM  Zed: idea 2");
  });
});
