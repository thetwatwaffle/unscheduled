import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { GameParts } from "@/games/breakfast-club/createGame";
import { BreakfastClubPage } from "./BreakfastClubPage";

const game = { start: vi.fn(), next: vi.fn(), pause: vi.fn(), resume: vi.fn(), destroy: vi.fn() };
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
  const run = {
    level: 1,
    score: 900,
    coins: 4,
    defeated: 3,
    timeMs: 1000,
    heroId: "waffler",
  } as const;
  it("goes on to the next level, and reports the run once when the player stops", async () => {
    const { view, onExit, onRunFinished } = await playing();
    const won = { ...run, won: true };
    parts?.host.onFinished(won);
    const done = await screen.findByRole("dialog", { name: "Level 1 complete" });
    expect(done).toHaveTextContent("900");
    fireEvent.click(screen.getByRole("button", { name: "Next level" }));
    expect(game.next).toHaveBeenCalledOnce();
    expect(onRunFinished).not.toHaveBeenCalled();
    parts?.host.onFinished({ ...won, level: 2 });
    fireEvent.click(await screen.findByRole("button", { name: "Back to games" }));
    expect(onRunFinished).toHaveBeenCalledExactlyOnceWith({ ...won, level: 2 });
    expect(onExit).toHaveBeenCalledOnce();
    view.unmount();
    expect(game.destroy).toHaveBeenCalled();
  });
  it("reports a lost run once", async () => {
    const { onRunFinished } = await playing();
    parts?.host.onFinished({ ...run, won: false });
    fireEvent.click(await screen.findByRole("button", { name: "Change hero" }));
    expect(onRunFinished).toHaveBeenCalledExactlyOnceWith({ ...run, won: false });
  });
  it("stops the game for the cereal box, names the toy, and carries on", async () => {
    await playing();
    parts?.host.onToy("double");
    const box = await screen.findByRole("dialog", { name: "You got the Space Ship Toy!" });
    expect(box).toHaveTextContent("Double Bullets");
    expect(game.pause).toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Let's go!" }));
    expect(game.resume).toHaveBeenCalled();
  });
});
