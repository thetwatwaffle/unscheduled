import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CharacterAvatar } from "@/components/games/waffle-dash/ui";
import { drawRunner } from "@/games/waffle-dash/render";

vi.mock("@/games/waffle-dash/render", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/games/waffle-dash/render")>()),
  drawRunner: vi.fn(),
}));

describe("character portraits", () => {
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;

  beforeEach(() => {
    frames = new Map();
    nextFrame = 0;
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      setTransform: vi.fn(),
      clearRect: vi.fn(),
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
      frames.delete(id);
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.mocked(drawRunner).mockClear();
  });

  it("redraws the main-screen portrait when the selected character changes", () => {
    const view = render(<CharacterAvatar characterId="classic-waffle" />);
    expect(frames.size).toBe(1);
    const first = frames.get(1);
    expect(first).toBeDefined();
    frames.delete(1);
    first?.(0);
    expect(vi.mocked(drawRunner).mock.calls.at(-1)?.[1]).toBe("classic-waffle");

    view.rerender(<CharacterAvatar characterId="syrup" />);
    expect(frames.size).toBe(1);
    const second = frames.get(2);
    expect(second).toBeDefined();
    frames.delete(2);
    second?.(16);
    expect(vi.mocked(drawRunner).mock.calls.at(-1)?.[1]).toBe("syrup");
  });
});
