import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
const { paused } = vi.hoisted(() => ({ paused: vi.fn(() => false) }));
vi.mock("@/lib/location-failsafe", async (original) => ({ ...(await original<typeof import("@/lib/location-failsafe")>()), locationCheckPaused: paused }));
import { warmUpLoginLocation } from "@/lib/login-location-warmup";

const original = Object.getOwnPropertyDescriptor(navigator, "geolocation");
const getCurrentPosition = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  paused.mockReturnValue(false);
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });
});
afterEach(() => {
  cleanup();
  if (original) Object.defineProperty(navigator, "geolocation", original);
  else Reflect.deleteProperty(navigator, "geolocation");
});
function link(target?: string) {
  render(<a href="/auth" target={target} onClick={(event) => {
    warmUpLoginLocation(event);
    event.preventDefault(); // Prevent jsdom navigation only after the real handler.
  }}>Log in</a>);
  return screen.getByRole("link", { name: "Log in" });
}

describe("login link location warm-up", () => {
  it("paused check: clicking a login link asks for no location", () => {
    paused.mockReturnValue(true);
    fireEvent.click(link());
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
  it("starts synchronously on click, never on render, with a fresh high-accuracy request", () => {
    const element = link();
    expect(getCurrentPosition).not.toHaveBeenCalled();
    fireEvent.click(element);
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(getCurrentPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), {
      enableHighAccuracy: true, timeout: 15000, maximumAge: 0,
    });
  });
  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])(
    "does not request location for modified/new-tab clicks: %j", (options) => {
      fireEvent.click(link(), options);
      expect(getCurrentPosition).not.toHaveBeenCalled();
    },
  );
  it("does not request location for an explicit new-tab link", () => {
    fireEvent.click(link("_blank"));
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
  it("does not interfere with a cancelled click", () => {
    render(<a href="/auth" onClick={(event) => { event.preventDefault(); warmUpLoginLocation(event); }}>Log in</a>);
    fireEvent.click(screen.getByRole("link", { name: "Log in" }));
    expect(getCurrentPosition).not.toHaveBeenCalled();
  });
  it("discards the reading and displays nothing for denied/unavailable/timed-out requests", () => {
    const local = vi.spyOn(Storage.prototype, "setItem");
    const log = vi.spyOn(console, "log");
    fireEvent.click(link());
    const [success, failure] = getCurrentPosition.mock.calls[0]!;
    success({ coords: { latitude: 40, longitude: -100, accuracy: 10 } });
    for (const code of [1, 2, 3]) failure({ code });
    expect(local).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    local.mockRestore(); log.mockRestore();
  });
  it("tolerates missing support and synchronous browser errors", () => {
    Reflect.deleteProperty(navigator, "geolocation");
    const element = link();
    fireEvent.click(element);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition } });
    getCurrentPosition.mockImplementationOnce(() => { throw new Error("denied"); });
    expect(() => fireEvent.click(element)).not.toThrow();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});