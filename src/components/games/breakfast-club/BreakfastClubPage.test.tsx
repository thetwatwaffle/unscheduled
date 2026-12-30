import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameParts } from "@/games/breakfast-club/createGame";
import { BreakfastClubPage } from "./BreakfastClubPage";

const game = { start: vi.fn(), pause: vi.fn(), resume: vi.fn(), destroy: vi.fn() };
let parts: GameParts | null = null;
vi.mock("@/games/breakfast-club/createGame", () => ({
  createGame: (_: HTMLElement, given: GameParts) => {
    parts = given;
    return game;
  },
}));

const files = new Map([
  ["portraits.webp", "blob:faces"],
  ["items.webp", "blob:items"],
]);
beforeEach(() => {
  vi.clearAllMocks();
  parts = null;
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
});
async function playing() {
  const onExit = vi.fn();
  const onRunFinished = vi.fn();
  const view = render(
    <BreakfastClubPage files={files} onExit={onExit} onRunFinished={onRunFinished} />,
  );
  await vi.waitFor(() => expect(parts).not.toBeNull());
  return { view, onExit, onRunFinished };
}

describe("Breakfast Club page", () => {
  it("waits for the private files, then shows the hero pictures straight away", async () => {
    const view = render(<BreakfastClubPage files={undefined} onExit={vi.fn()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Heating up");
    view.rerender(<BreakfastClubPage files={files} onExit={vi.fn()} />);
    const waffler = await screen.findByRole("button", { name: "The Waffler" });
    expect(waffler.querySelector("i")?.style.backgroundImage).toContain("blob:faces");
  });
  it("says so when the files could not be fetched", () => {
    render(<BreakfastClubPage files={null} onExit={vi.fn()} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("could not load");
  });
  it("offers a weapon only to heroes without one, and starts with that choice", async () => {
    await playing();
    expect(screen.queryByRole("group", { name: "Weapons" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Officer Orange" }));
    fireEvent.click(screen.getByRole("button", { name: "Egg Katana" }));
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(game.start).toHaveBeenCalledWith("orange", "egg_katana");
  });
  it("pauses when the window loses focus and carries on when asked", async () => {
    await playing();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    parts?.host.onReady();
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    fireEvent.blur(window);
    expect(game.pause).toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Paused" })).toBeInTheDocument();
    const keepGoing = screen.getByRole("button", { name: "Keep going" });
    expect(keepGoing).toHaveFocus();
    fireEvent.click(keepGoing);
    expect(game.resume).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
  it("reports each finished run once and cleans up on leaving", async () => {
    const { view, onRunFinished } = await playing();
    const run = {
      won: true,
      score: 900,
      coins: 4,
      defeated: 3,
      timeMs: 1000,
      heroId: "waffler",
    } as const;
    parts?.host.onFinished(run);
    expect(await screen.findByRole("dialog", { name: "Level complete" })).toHaveTextContent("900");
    expect(onRunFinished).toHaveBeenCalledExactlyOnceWith(run);
    view.unmount();
    expect(game.destroy).toHaveBeenCalled();
  });
});
