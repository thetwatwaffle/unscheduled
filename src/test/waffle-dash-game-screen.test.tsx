import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameScreen } from "@/components/games/waffle-dash/GameScreen";

// jsdom has no canvas: the race loop stays off, which leaves the controls and the pause menu to test.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const mount = () =>
  render(
    <GameScreen
      playerName="Ann"
      turnLabel="Runner 1 of 2"
      soundOn={false}
      onToggleSound={() => undefined}
      onFinish={() => undefined}
      onQuit={() => undefined}
    />,
  );

const key = (code: string, init: KeyboardEventInit = {}) => {
  const e = new KeyboardEvent("keydown", { code, bubbles: true, cancelable: true, ...init });
  window.dispatchEvent(e);
  return e;
};

describe("Waffle Dash race screen", () => {
  it("pauses and resumes from the keyboard", () => {
    mount();
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.keyDown(window, { code: "Escape" });
    expect(screen.getByRole("dialog", { name: "Paused" })).toBeTruthy();
    fireEvent.keyDown(window, { code: "KeyP" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps race keys to itself while racing, but not browser shortcuts", () => {
    mount();
    expect(key("Space").defaultPrevented).toBe(true);
    expect(key("ArrowLeft").defaultPrevented).toBe(true);
    expect(key("KeyD", { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(key("KeyA", { metaKey: true }).defaultPrevented).toBe(false);
    expect(key("Tab").defaultPrevented).toBe(false);
  });

  it("lets Space and the arrows reach the pause menu", () => {
    mount();
    fireEvent.keyDown(window, { code: "Escape" });
    expect(key("Space").defaultPrevented).toBe(false);
    expect(key("ArrowDown").defaultPrevented).toBe(false);
    expect(screen.getByRole("button", { name: "Resume" })).toBeTruthy();
  });

  it("stops the clock when the player leaves the window or the tab", () => {
    mount();
    fireEvent.blur(window);
    expect(screen.getByRole("dialog", { name: "Paused" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Resume" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    expect(screen.getByRole("dialog", { name: "Paused" })).toBeTruthy();
  });

  it("switches the race controls off behind the pause menu", () => {
    mount();
    const zone = screen.getByTestId("joystick-zone");
    expect(zone.hasAttribute("inert")).toBe(false);
    fireEvent.keyDown(window, { code: "Escape" });
    expect(zone.hasAttribute("inert")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Restart run" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(zone.hasAttribute("inert")).toBe(false);
  });

  it("returns the joystick to rest when a touch is cancelled", () => {
    mount();
    const zone = screen.getByTestId("joystick-zone");
    const knob = zone.firstElementChild?.firstElementChild as HTMLElement;
    // jsdom has no PointerEvent, so a mouse event carries the coordinates and a pointer id is added
    const pointer = (type: string, pointerId: number, clientX = 0, clientY = 0) => {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX, clientY });
      Object.defineProperty(e, "pointerId", { value: pointerId });
      fireEvent(zone, e);
    };
    pointer("pointerdown", 7, 100, 600);
    pointer("pointermove", 7, 400, 600);
    expect(knob.style.transform).toBe("translate(52px, 0px)");
    pointer("pointercancel", 7);
    expect(knob.style.transform).toBe("");
    // a new touch works straight away: the stick is not left holding the old finger
    pointer("pointerdown", 8, 100, 600);
    pointer("pointermove", 8, 74, 600);
    expect(knob.style.transform).toBe("translate(-26px, 0px)");
  });

  it("accepts Boost and Bacon taps before the item is ready", () => {
    mount();
    for (const name of [/^Boost/, /^Bacon/]) {
      const button = screen.getByRole("button", { name }) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      expect(button.getAttribute("aria-disabled")).toBe("true");
    }
  });

  it("labels the progress bar for screen readers", () => {
    mount();
    const bar = screen.getByRole("progressbar", { name: "Race progress" });
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
  });

  it("gives page scrolling back when the race screen closes", () => {
    document.body.style.overflow = "auto";
    const view = mount();
    expect(document.body.style.overflow).toBe("hidden");
    const move = new Event("touchmove", { cancelable: true });
    document.dispatchEvent(move);
    expect(move.defaultPrevented).toBe(true);
    view.unmount();
    expect(document.body.style.overflow).toBe("auto");
    const after = new Event("touchmove", { cancelable: true });
    document.dispatchEvent(after);
    expect(after.defaultPrevented).toBe(false);
    document.body.style.overflow = "";
  });

  it("moves focus into the pause menu, keeps Tab inside it and returns focus on resume", () => {
    mount();
    const pause = screen.getByRole("button", { name: "Pause" });
    pause.focus();
    fireEvent.click(pause);
    const menu = screen.getByRole("dialog", { name: "Paused" });
    const resume = screen.getByRole("button", { name: "Resume" });
    const quit = screen.getByRole("button", { name: "Quit run" });
    expect(document.activeElement).toBe(resume);
    fireEvent.keyDown(resume, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(quit);
    fireEvent.keyDown(quit, { key: "Tab" });
    expect(document.activeElement).toBe(resume);
    (document.activeElement as HTMLElement).blur(); // focus lost to the page: Tab comes back in
    fireEvent.keyDown(document.body, { key: "Tab" });
    expect(menu.contains(document.activeElement)).toBe(true);
    fireEvent.click(resume);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(pause);
  });

  it("shows who is up during the countdown and speaks it to screen readers", () => {
    mount();
    expect(screen.getByTestId("get-ready").textContent).toBe("Get ready, Ann!");
    expect(document.querySelector('[aria-live="assertive"]')).toBeTruthy();
  });
});
