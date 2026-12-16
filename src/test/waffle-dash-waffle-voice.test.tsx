import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The synth is replaced so the test can watch which character's cue its tile is allowed to raise.
vi.mock("@/games/waffle-dash/audio", () => ({ sfx: { enabled: true, voice: vi.fn() } }));

import { sfx } from "@/games/waffle-dash/audio";
import { CharacterPicker } from "@/components/games/waffle-dash/ui";

const voice = vi.mocked(sfx.voice);
const noop = () => undefined;

beforeEach(() => {
  // jsdom has no canvas, so the portraits stay blank; only the tiles' clicks matter here.
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  voice.mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const openPicker = (onPick = vi.fn()) => {
  render(
    <CharacterPicker playerName="Ann" selectedId="kryptic" racesFinished={0} onPick={onPick} onClose={noop} />,
  );
  return onPick;
};

describe("character voice clips", () => {
  it.each([
    ["Classic Waffle", "classic-waffle"],
    ["Nymphmare", "nymphmare"],
    ["Professor Provolone", "waffle-professor"],
    ["JayDaRasta", "rasta-scientist"],
    ["Thinklikeh20", "thinklikeh20"],
    ["Kryptic", "kryptic"],
    ["Pseyesjay", "masked-operative"],
    ["DerpaCheef", "tentacle-wizard"],
    ["Funky Skunky", "funky-skunky"],
    ["Joe B", "joe-b"],
    ["Syrup", "syrup"],
    ["Trom", "straw-hat"],
  ])("plays the recorded clip when %s is picked", (label, characterId) => {
    const onPick = openPicker();
    fireEvent.click(screen.getByRole("button", { name: new RegExp(label, "i") }));
    expect(voice).toHaveBeenCalledTimes(1);
    expect(voice).toHaveBeenCalledWith(characterId);
    expect(onPick).toHaveBeenCalledWith(characterId);
  });

  it("hands a character with no recorded clip to the sound module, which plays nothing", () => {
    const onPick = openPicker();
    fireEvent.click(screen.getByRole("button", { name: /Human/i }));
    expect(voice).toHaveBeenCalledTimes(1);
    expect(voice).toHaveBeenCalledWith("grey-alien");
    expect(onPick).toHaveBeenCalledWith("grey-alien");
  });
});
