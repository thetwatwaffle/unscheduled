import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WaffleDashApp } from "@/components/games/waffle-dash/WaffleDashApp";

vi.mock("@/games/waffle-dash/audio", () => ({ sfx: { enabled: true, unlock: vi.fn(), click: vi.fn(), pause: vi.fn(), best: vi.fn(), podium: vi.fn() } }));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  window.localStorage.clear();
  window.localStorage.setItem("waffle-dash:seen-how-to", "1");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("member game identity", () => {
  it("can start immediately with the TRS username and keeps it after clearing the party", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<WaffleDashApp memberId="member-1" memberName="HURRICANESMOKEZ" />);
    const start = await screen.findByRole("button", { name: "Start race" });
    expect(start).toBeEnabled();
    expect(screen.getByRole("button", { name: "Remove HURRICANESMOKEZ" })).toBeDisabled();
    expect(screen.getByLabelText("Additional player name")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: "New party" }));
    // the game now asks in its own pop-up instead of the browser's
    fireEvent.click(screen.getByRole("button", { name: "Clear the table" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(start).toBeEnabled();
    fireEvent.click(start);
    expect(await screen.findByTestId("handoff-name")).toHaveTextContent("HURRICANESMOKEZ");
    expect(screen.getByRole("button", { name: "I'm HURRICANESMOKEZ — Go!" })).toBeVisible();
  });

  it("does not load another account's saved party", async () => {
    const first = render(<WaffleDashApp memberId="member-1" memberName="FirstMember" />);
    await screen.findByRole("button", { name: "Start race" });
    fireEvent.change(screen.getByLabelText("Additional player name"), { target: { value: "Guest" } });
    fireEvent.click(screen.getByRole("button", { name: /^Add$/ }));
    expect(screen.getByRole("button", { name: "Remove Guest" })).toBeVisible();
    first.unmount();
    render(<WaffleDashApp memberId="member-2" memberName="SecondMember" />);
    expect(await screen.findByRole("button", { name: "Start race" })).toBeEnabled();
    expect(screen.queryByText("FirstMember")).toBeNull();
    expect(screen.queryByText("Guest", { exact: true })).toBeNull();
    expect(screen.getByRole("button", { name: "Remove SecondMember" })).toBeDisabled();
  });
});