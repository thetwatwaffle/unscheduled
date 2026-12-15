// Landing-page Log in: a once-per-device vague notice, then discarded background GPS.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { MouseEventHandler, ReactNode } from "react";

const { navigate } = vi.hoisted(() => ({ navigate: vi.fn() }));
vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, onClick }: { children: ReactNode; onClick?: MouseEventHandler<HTMLAnchorElement> }) => (
    <a href="/auth" onClick={(event) => { onClick?.(event); if (!event.defaultPrevented) navigate({ to: "/auth" }); event.preventDefault(); }}>{children}</a>
  ),
  useNavigate: () => navigate,
}));

const { paused } = vi.hoisted(() => ({ paused: vi.fn(() => false) }));
vi.mock("@/lib/location-failsafe", async (original) => ({ ...(await original<typeof import("@/lib/location-failsafe")>()), locationCheckPaused: paused }));

import { LoginNoticeLink } from "@/components/login-notice-link";
import { stopLoginLocationWatch } from "@/lib/login-location-warmup";

const original = Object.getOwnPropertyDescriptor(navigator, "geolocation");
const watchPosition = vi.fn(() => 7);
const clearWatch = vi.fn();
beforeEach(() => {
  vi.clearAllMocks();
  paused.mockReturnValue(false);
  window.localStorage.clear();
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: { watchPosition, clearWatch } });
});
afterEach(() => {
  stopLoginLocationWatch();
  cleanup();
  vi.useRealTimers();
  if (original) Object.defineProperty(navigator, "geolocation", original);
  else Reflect.deleteProperty(navigator, "geolocation");
});
const clickLogin = () => fireEvent.click(screen.getByRole("link", { name: "Log in" }));
const callbacks = () => (watchPosition.mock.calls as unknown as [[() => void, (error: { code: number }) => void, unknown]])[0];

describe("landing Log in notice", () => {
  it("paused check: Log in goes straight to the login page with no notice and no location request", () => {
    paused.mockReturnValue(true);
    render(<LoginNoticeLink />);
    clickLogin();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(navigate).toHaveBeenCalledWith({ to: "/auth" });
    expect(watchPosition).not.toHaveBeenCalled();
  });
  it("shows the vague notice on the first click without navigating or asking for location", () => {
    render(<LoginNoticeLink />);
    clickLogin();
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).toContain("This site needs access to your precise location to continue.");
    expect(dialog.textContent ?? "").not.toMatch(/500|feet|\bft\b|police|station|check|verif|unauthori|lockdown|near|within/i);
    expect(watchPosition).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });
  it("starts high-accuracy background GPS inside the Allow click and opens login after the first answer", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const log = vi.spyOn(console, "log");
    render(<LoginNoticeLink />);
    clickLogin();
    fireEvent.click(screen.getByRole("button", { name: "Allow & Continue" }));
    expect(watchPosition).toHaveBeenCalledTimes(1);
    expect(watchPosition).toHaveBeenCalledWith(expect.any(Function), expect.any(Function), { enableHighAccuracy: true, maximumAge: 0 });
    expect(navigate).not.toHaveBeenCalled();
    act(() => { (callbacks()[0] as (p: unknown) => void)({ coords: { latitude: 40, longitude: -100, accuracy: 8 } }); });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({ to: "/auth" });
    expect(clearWatch).not.toHaveBeenCalled(); // keeps running in the background
    expect(setItem.mock.calls).toEqual([["trs-login-notice-seen", "1"]]); // no reading is stored
    expect(log).not.toHaveBeenCalled();
    setItem.mockRestore(); log.mockRestore();
  });
  it("still opens login when permission is denied, and stops the GPS", () => {
    render(<LoginNoticeLink />);
    clickLogin();
    fireEvent.click(screen.getByRole("button", { name: "Allow & Continue" }));
    act(() => { callbacks()[1]({ code: 1 }); });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(clearWatch).toHaveBeenCalledWith(7);
  });
  it("opens login anyway when the browser never answers or cannot locate", () => {
    vi.useFakeTimers();
    render(<LoginNoticeLink />);
    clickLogin();
    fireEvent.click(screen.getByRole("button", { name: "Allow & Continue" }));
    act(() => { vi.advanceTimersByTime(15000); });
    expect(navigate).toHaveBeenCalledTimes(1);
    cleanup(); vi.clearAllMocks(); window.localStorage.clear();
    Reflect.deleteProperty(navigator, "geolocation");
    render(<LoginNoticeLink />);
    clickLogin();
    fireEvent.click(screen.getByRole("button", { name: "Allow & Continue" }));
    expect(navigate).toHaveBeenCalledTimes(1);
  });
  it("shows the notice only once per device; later clicks go straight to login with background GPS", () => {
    window.localStorage.setItem("trs-login-notice-seen", "1");
    render(<LoginNoticeLink />);
    clickLogin();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(watchPosition).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith({ to: "/auth" });
  });
  it("Cancel starts nothing and the notice appears again next time", () => {
    render(<LoginNoticeLink />);
    clickLogin();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(watchPosition).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("trs-login-notice-seen")).toBeNull();
  });
  it("stops the background GPS on request and after five minutes", () => {
    vi.useFakeTimers();
    window.localStorage.setItem("trs-login-notice-seen", "1");
    render(<LoginNoticeLink />);
    clickLogin();
    stopLoginLocationWatch();
    expect(clearWatch).toHaveBeenCalledTimes(1);
    clickLogin();
    act(() => { vi.advanceTimersByTime(5 * 60 * 1000); });
    expect(clearWatch).toHaveBeenCalledTimes(2);
  });
});
