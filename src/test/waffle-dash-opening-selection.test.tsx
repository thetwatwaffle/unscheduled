import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OpeningSelectionOverlay } from "@/components/games/waffle-dash/OpeningSelectionOverlay";
import { WaffleDashApp } from "@/components/games/waffle-dash/WaffleDashApp";

vi.mock("@/games/waffle-dash/audio", () => ({
  sfx: { enabled: true, unlock: vi.fn(), click: vi.fn(), pause: vi.fn(), best: vi.fn(), podium: vi.fn(), voice: vi.fn() },
}));

import { sfx } from "@/games/waffle-dash/audio";

const noop = () => undefined;

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  window.localStorage.clear();
  vi.mocked(sfx.voice).mockClear();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function renderOverlay(overrides: { onCharacter?: () => void; onTrack?: () => void; onClose?: () => void } = {}) {
  const onCharacter = overrides.onCharacter ?? vi.fn();
  const onTrack = overrides.onTrack ?? vi.fn();
  const onClose = overrides.onClose ?? vi.fn();
  render(
    <OpeningSelectionOverlay
      playerName="Ann"
      selectedCharacterId="classic-waffle"
      selectedTrackId="breakfast-table"
      soundOn
      onToggleSound={noop}
      onCharacter={onCharacter}
      onTrack={onTrack}
      onClose={onClose}
    />,
  );
  return { onCharacter, onTrack, onClose };
}

describe("temporary opening selection", () => {
  it("previews a character without choosing it, then puts track selection second", () => {
    const onCharacter = vi.fn();
    const onTrack = vi.fn();
    const onClose = vi.fn();
    renderOverlay({ onCharacter, onTrack, onClose });

    const characterDialog = screen.getByRole("dialog", { name: "Runner select" });
    expect(within(characterDialog).queryByRole("group", { name: "Tracks" })).toBeNull();
    fireEvent.click(within(characterDialog).getByRole("button", { name: /Syrup/i }));
    expect(sfx.voice).toHaveBeenCalledExactlyOnceWith("syrup");
    expect(onCharacter).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(within(characterDialog).getByRole("button", { name: "Done" }));
    expect(onCharacter).toHaveBeenCalledExactlyOnceWith("syrup");
    expect(onTrack).not.toHaveBeenCalled();
    const trackDialog = screen.getByRole("dialog", { name: "Track select" });
    fireEvent.click(within(trackDialog).getByRole("button", { name: /The Internet/i }));
    expect(onTrack).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(within(trackDialog).getByRole("button", { name: "Done" }));
    expect(onTrack).toHaveBeenCalledExactlyOnceWith("the-internet");
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("closes before Done without changing the character or track", () => {
    const onCharacter = vi.fn();
    const onTrack = vi.fn();
    const onClose = vi.fn();
    renderOverlay({ onCharacter, onTrack, onClose });
    fireEvent.click(screen.getByRole("button", { name: /Kryptic/i }));
    fireEvent.click(screen.getByRole("button", { name: "Close selection" }));
    expect(onCharacter).not.toHaveBeenCalled();
    expect(onTrack).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("opens the real game with character selection first and reveals the lobby after track selection", async () => {
    render(<WaffleDashApp memberId="member-1" memberName="Ann" openingSelection />);
    const characterDialog = await screen.findByRole("dialog", { name: "Runner select" });
    expect(screen.queryByRole("button", { name: "Start race" })).toBeNull();
    fireEvent.click(within(characterDialog).getByRole("button", { name: "Done" }));
    const trackDialog = screen.getByRole("dialog", { name: "Track select" });
    fireEvent.click(within(trackDialog).getByRole("button", { name: "Done" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await screen.findByRole("button", { name: "Start race" })).toBeEnabled();
  });
});
