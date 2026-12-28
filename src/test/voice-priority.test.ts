import { describe, expect, it } from "vitest";
import { listenVolume, PRIORITY_HOLD_MS, PRIORITY_QUIET_VOLUME, priorityTalking, readVoicePriority, screenShareRequest } from "@/lib/voice-priority";

describe("priority speaker", () => {
  it("turns everyone else down, and only while the priority speaker talks", () => {
    expect(listenVolume(true, false)).toBe(PRIORITY_QUIET_VOLUME);
    expect(PRIORITY_QUIET_VOLUME).toBeLessThan(1);
    expect(PRIORITY_QUIET_VOLUME).toBeGreaterThan(0);
    expect(listenVolume(true, true)).toBe(1);
    expect(listenVolume(false, false)).toBe(1);
  });

  it("keeps the others down through short pauses, then brings them back", () => {
    expect(priorityTalking(null, 5_000)).toBe(false);
    expect(priorityTalking(5_000, 5_000 + PRIORITY_HOLD_MS)).toBe(true);
    expect(priorityTalking(5_000, 5_001 + PRIORITY_HOLD_MS)).toBe(false);
  });

  it("takes who has priority only from the site's answer", () => {
    expect(readVoicePriority({ speaker: "abc", can_give: true })).toEqual({ speakerId: "abc", canGive: true });
    expect(readVoicePriority({ speaker: null, can_give: "yes" })).toEqual({ speakerId: null, canGive: false });
    expect(readVoicePriority(null)).toEqual({ speakerId: null, canGive: false });
  });
});

describe("screen sharing", () => {
  it("asks for one window or tab, without the whole screen and without computer sound", () => {
    const ask = screenShareRequest();
    expect(ask.video.displaySurface).toBe("window");
    expect(ask.monitorTypeSurfaces).toBe("exclude");
    expect(ask.audio).toBe(false);
  });
});
