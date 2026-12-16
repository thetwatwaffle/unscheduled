import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The synth is replaced so the test can watch for the one cue the waffle tile is allowed to raise.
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

describe("waffle voice clip", () => {
  it("plays the recorded clip when the classic waffle is picked", () => {
    const onPick = openPicker();
    fireEvent.click(screen.getByRole("button", { name: /Classic Waffle/i }));
    expect(voice).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith("classic-waffle");
  });

  it("stays silent when any other character is picked", () => {
    const onPick = openPicker();
    fireEvent.click(screen.getByRole("button", { name: /Kryptic/i }));
    expect(voice).not.toHaveBeenCalled();
    expect(onPick).toHaveBeenCalledWith("kryptic");
  });
});
