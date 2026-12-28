import { describe, expect, it } from "vitest";
import { sortVoicePeople, voicePassSettings, voiceRoomName, voiceRoomSettings } from "@/lib/waffle-dash-voice";

describe("tournament voice chat", () => {
  it("opens a private room for voice and optional camera that removes itself", () => {
    const room = voiceRoomSettings(1_000);
    expect(room.privacy).toBe("private");
    expect(room.properties.permissions.canSend).toEqual(["audio", "video"]);
    expect(room.properties.enable_screenshare).toBe(false);
    expect(room.properties.exp).toBeGreaterThan(1_000);
    expect(room.properties.eject_at_room_exp).toBe(true);
  });

  it("gives a member a pass with the microphone on, the camera off and no host powers", () => {
    const pass = voicePassSettings(voiceRoomName("ABC"), "TheTwatWaffler", 1_000).properties;
    expect(pass.room_name).toBe("wd-abc");
    expect(pass.user_name).toBe("TheTwatWaffler");
    expect(pass.is_owner).toBe(false);
    expect(pass.start_audio_off).toBe(false);
    expect(pass.start_video_off).toBe(true);
    expect(pass.enable_screenshare).toBe(false);
    expect(pass.permissions.canSend).toEqual(["audio", "video"]);
    expect(pass.eject_at_token_exp).toBe(true);
  });

  it("lists me first, then everyone by name", () => {
    const names = sortVoicePeople([
      { id: "1", name: "Zed", me: false, muted: true, camera: false }, { id: "2", name: "Me", me: true, muted: true, camera: false }, { id: "3", name: "Abe", me: false, muted: false, camera: false },
    ]).map((p) => p.name);
    expect(names).toEqual(["Me", "Abe", "Zed"]);
  });
});
