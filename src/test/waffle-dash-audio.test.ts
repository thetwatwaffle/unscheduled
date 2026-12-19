import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SoundGate } from "@/games/waffle-dash/audio";

const param = () => ({ value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined });
const node = () => ({ gain: param(), frequency: param(), type: "", buffer: null, loop: false, connect: <T>(n: T) => n });

class FakeAudio {
  static made: FakeAudio[] = [];
  state = "running";
  currentTime = 0;
  sampleRate = 8000;
  destination = node();
  voices = 0;
  suspend = vi.fn(async () => {
    this.state = "suspended";
  });
  resume = vi.fn(async () => {
    this.state = "running";
  });
  constructor() {
    FakeAudio.made.push(this);
  }
  createGain = () => node();
  createBiquadFilter = () => node();
  createDynamicsCompressor = () => ({
    ...node(),
    threshold: param(),
    knee: param(),
    ratio: param(),
    attack: param(),
    release: param(),
  });
  createBuffer = () => ({ getChannelData: () => new Float32Array(4000) });
  private voice = () => {
    this.voices++;
    return { ...node(), start: () => undefined, stop: () => undefined };
  };
  createOscillator = () => this.voice();
  createBufferSource = () => this.voice();
}

/** Stands in for the browser's audio element so the recorded character voices can be watched. */
class FakeClip {
  static made: FakeClip[] = [];
  src = "";
  preload = "";
  volume = 1;
  currentTime = 0;
  play = vi.fn(() => Promise.resolve());
  pause = vi.fn();
  constructor(src: string) {
    this.src = src;
    FakeClip.made.push(this);
  }
}

/** The game with a signed-in member's private addresses in place, as the Waffle Dash page sets them. */
const load = async () => {
  const { setWaffleAssetUrls, WAFFLE_DASH_FILES } = await import("@/games/waffle-dash/assetUrls");
  setWaffleAssetUrls(new Map(WAFFLE_DASH_FILES.map((file) => [file, `https://private.example/${file}?token=t`])));
  return (await import("@/games/waffle-dash/audio")).sfx;
};

beforeEach(() => {
  FakeAudio.made = [];
  FakeClip.made = [];
  vi.resetModules();
  vi.stubGlobal("AudioContext", FakeAudio);
  vi.stubGlobal("Audio", FakeClip);
});
afterEach(() => vi.unstubAllGlobals());

describe("Waffle Dash sound", () => {
  it("lets a cue through once, then holds repeats until its gap has passed", () => {
    const gate = new SoundGate();
    expect(gate.allow("syrup", 10, 0.6)).toBe(true);
    expect(gate.allow("syrup", 10.3, 0.6)).toBe(false);
    expect(gate.allow("fork", 10.3, 0.6)).toBe(true); // other cues are not held back
    expect(gate.allow("syrup", 10.7, 0.6)).toBe(true);
  });

  it("makes no audio at all while sound is off", async () => {
    const sfx = await load();
    sfx.enabled = false;
    sfx.unlock();
    sfx.finish();
    sfx.fork();
    expect(FakeAudio.made).toHaveLength(0);
  });

  it("stays silent until a tap has unlocked audio", async () => {
    const sfx = await load();
    sfx.go();
    expect(FakeAudio.made).toHaveLength(0);
  });

  it("does not stack the same cue on itself", async () => {
    const sfx = await load();
    sfx.unlock();
    const ctx = FakeAudio.made[0];
    expect(ctx).toBeDefined();
    if (!ctx) return;
    sfx.syrup();
    const once = ctx.voices;
    expect(once).toBeGreaterThan(0);
    sfx.syrup();
    sfx.syrup();
    expect(ctx.voices).toBe(once);
    ctx.currentTime = 1;
    sfx.syrup();
    expect(ctx.voices).toBe(once * 2);
  });

  it("stops making sound the moment it is switched off mid-game", async () => {
    const sfx = await load();
    sfx.unlock();
    const ctx = FakeAudio.made[0];
    if (!ctx) throw new Error("no audio");
    sfx.enabled = false;
    sfx.boost();
    sfx.podium();
    expect(ctx.voices).toBe(0);
  });

  it("suspends while paused and wakes on resume", async () => {
    const sfx = await load();
    sfx.unlock();
    const ctx = FakeAudio.made[0];
    if (!ctx) throw new Error("no audio");
    sfx.pause();
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    sfx.pause(); // already suspended: nothing more to do
    expect(ctx.suspend).toHaveBeenCalledTimes(1);
    sfx.resume();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it("plays the recorded waffle voice from its stored address", async () => {
    const sfx = await load();
    sfx.voice("classic-waffle");
    const clip = FakeClip.made[0];
    expect(clip).toBeDefined();
    expect(clip?.src).toContain("/the-twat-waffler.mp3");
    expect(clip?.play).toHaveBeenCalledTimes(1);
  });

  it("plays Nymphmare's recorded voice from its stored address", async () => {
    const sfx = await load();
    sfx.voice("nymphmare");
    const clip = FakeClip.made[0];
    expect(clip).toBeDefined();
    expect(clip?.src).toContain("nymphmare.mp3");
    expect(clip?.play).toHaveBeenCalledTimes(1);
  });

  it("plays Professor Provolone's recorded voice from its stored address", async () => {
    const sfx = await load();
    sfx.voice("waffle-professor");
    const clip = FakeClip.made[0];
    expect(clip).toBeDefined();
    expect(clip?.src).toContain("/professor-provolone.mp3");
    expect(clip?.play).toHaveBeenCalledTimes(1);
  });

  it("plays no recorded voice until the member's private addresses arrive", async () => {
    const sfx = (await import("@/games/waffle-dash/audio")).sfx;
    sfx.voice("classic-waffle");
    expect(FakeClip.made).toHaveLength(0);
  });

  it("stays silent for a character with no recorded voice", async () => {
    const sfx = await load();
    sfx.voice("nobody");
    expect(FakeClip.made).toHaveLength(0);
  });

  it.each([
    ["rasta-scientist", "jay-da-rasta.mp3"],
    ["thinklikeh20", "thinklikeh20.mp3"],
    ["kryptic", "kryptic.mp3"],
    ["masked-operative", "pseyesjay.mp3"],
    ["tentacle-wizard", "derpa-cheef.mp3"],
    ["funky-skunky", "funky-skunky.mp3"],
    ["joe-b", "joe-b.mp3"],
    ["syrup", "syrup.mp3"],
    ["straw-hat", "trom.mp3"],
    ["grey-alien", "human_the_alien_voice.mp3"],
    ["dj-speaker", "teejmo_voice.mp3"],
    ["crusader", "crusader_voice.mp3"],
    ["santa-waffle", "waffle-santa.mp3"],
  ])("plays %s's recorded voice from its stored address", async (characterId, filename) => {
    const sfx = await load();
    sfx.voice(characterId);
    const clip = FakeClip.made[0];
    expect(clip?.src).toContain(filename);
    expect(clip?.play).toHaveBeenCalledTimes(1);
  });

  it("keeps the additional voices silent when sound is off", async () => {
    const sfx = await load();
    sfx.enabled = false;
    sfx.voice("rasta-scientist");
    sfx.voice("thinklikeh20");
    sfx.voice("kryptic");
    sfx.voice("masked-operative");
    expect(FakeClip.made).toHaveLength(0);
  });

  it("readies every recorded voice when a tap unlocks audio", async () => {
    const sfx = await load();
    sfx.unlock();
    const sources = FakeClip.made.map((clip) => clip.src).join(" ");
    expect(sources).toContain("/the-twat-waffler.mp3");
    expect(sources).toContain("nymphmare.mp3");
    expect(sources).toContain("/professor-provolone.mp3");
    expect(sources).toContain("jay-da-rasta.mp3");
    expect(sources).toContain("thinklikeh20.mp3");
    expect(sources).toContain("kryptic.mp3");
    expect(sources).toContain("pseyesjay.mp3");
    expect(sources).toContain("human_the_alien_voice.mp3");
    expect(sources).toContain("teejmo_voice.mp3");
    expect(sources).toContain("crusader_voice.mp3");
  });

  it("cuts a voice that is still playing the moment sound is switched off", async () => {
    const sfx = await load();
    sfx.voice("syrup");
    const clip = FakeClip.made[0];
    clip?.pause.mockClear();
    if (clip) clip.currentTime = 4;
    sfx.enabled = false;
    expect(clip?.pause).toHaveBeenCalledTimes(1);
    expect(clip?.currentTime).toBe(0);
  });

  it("stops the previous character's voice when another one starts", async () => {
    const sfx = await load();
    sfx.voice("syrup");
    sfx.voice("kryptic");
    expect(FakeClip.made[0]?.pause).toHaveBeenCalled();
    expect(FakeClip.made[1]?.play).toHaveBeenCalledTimes(1);
  });

  it("never plays a recorded voice while sound is off", async () => {
    const sfx = await load();
    sfx.enabled = false;
    sfx.voice("classic-waffle");
    sfx.voice("nymphmare");
    sfx.voice("waffle-professor");
    expect(FakeClip.made).toHaveLength(0);
  });
});
