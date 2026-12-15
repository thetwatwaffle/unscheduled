import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HowToPlay } from "@/components/games/waffle-dash/HowToPlay";
import { Handoff, Lobby, Podium, RunResultScreen } from "@/components/games/waffle-dash/screens";
import { WaffleDashApp } from "@/components/games/waffle-dash/WaffleDashApp";
import {
  addPlayer,
  advanceTurn,
  emptyParty,
  recordRun,
  runVerdict,
  startParty,
  type Party,
} from "@/games/waffle-dash/party";

// jsdom has no canvas, so the mascot and confetti stay blank; the screens' wording and focus are tested.
beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  vi.spyOn(window, "scrollTo").mockImplementation(() => undefined);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const partyOf = (...names: string[]): Party =>
  startParty(names.reduce((p, n, i) => addPlayer(p, `id${i}`, n), emptyParty()));
const noop = () => undefined;
const tab = (shiftKey = false) => fireEvent.keyDown(document.activeElement ?? document.body, { key: "Tab", shiftKey });

describe("run verdict", () => {
  it("knows a leading run from a slower repeat and from a run further down the table", () => {
    let p = recordRun(partyOf("Ann", "Bo"), "id0", 41000);
    expect(runVerdict(p, "id0", 41000)).toMatchObject({ place: 1, setBest: true, leads: true, behindMs: 0 });
    p = recordRun(p, "id0", 43000);
    expect(runVerdict(p, "id0", 43000)).toMatchObject({ place: 1, setBest: false, leads: false, bestMs: 41000 });
    p = recordRun(p, "id1", 41500);
    expect(runVerdict(p, "id1", 41500)).toMatchObject({ place: 2, setBest: true, leads: false, behindMs: 500 });
    p = recordRun(p, "id1", 40000);
    expect(runVerdict(p, "id1", 40000)).toMatchObject({ place: 1, leads: true });
  });
});

describe("Waffle Dash screens", () => {
  it("keeps focus in the name box and tells screen readers who was added or removed", () => {
    let party = emptyParty();
    const view = (p: Party) => (
      <Lobby
        party={p}
        memberId="member"
        soundOn={false}
        onToggleSound={noop}
        onAdd={(name) => (party = addPlayer(party, `id${party.players.length}`, name))}
        onRemove={noop}
        onMove={noop}
        onCharacter={noop}
        onStart={noop}
        onClear={noop}
        onHelp={noop}
      />
    );
    const { rerender } = render(view(party));
    const input = screen.getByLabelText("Additional player name");
    fireEvent.change(input, { target: { value: "Ann" } });
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    rerender(view(party));
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole("status").textContent).toBe("Ann added. 1 player.");
    fireEvent.click(screen.getByRole("button", { name: "Remove Ann" }));
    expect(document.activeElement).toBe(input);
    expect(screen.getByRole("status").textContent).toBe("Ann removed. 0 players.");
  });

  it("tells the next runner what to beat", () => {
    const first = partyOf("Ann", "Bo");
    const { unmount } = render(<Handoff party={first} player={{ id: "id0", name: "Ann" }} onGo={noop} onHelp={noop} onQuit={noop} />);
    expect(screen.getByTestId("handoff-target").textContent).toBe("You run first, so you set the time to beat.");
    unmount();
    const second = advanceTurn(recordRun(first, "id0", 41230));
    render(<Handoff party={second} player={{ id: "id1", name: "Bo" }} onGo={noop} onHelp={noop} onQuit={noop} />);
    expect(screen.getByTestId("handoff-target").textContent).toBe("Time to beat: 41.230s by Ann");
    expect(screen.getByTestId("run-order").children).toHaveLength(2);
  });

  it("sums a run up honestly: lead, gap to the leader, or a best that still stands", () => {
    let p = recordRun(partyOf("Ann", "Bo"), "id0", 41000);
    const show = (party: Party, id: string, name: string, timeMs: number) =>
      render(<RunResultScreen party={party} player={{ id, name }} timeMs={timeMs} next={null} onNext={noop} onRetry={noop} />);
    let r = show(p, "id0", "Ann", 41000);
    expect(screen.getByTestId("run-headline").textContent).toBe("First on the board!");
    r.unmount();
    p = recordRun(p, "id1", 41412);
    r = show(p, "id1", "Bo", 41412);
    expect(screen.getByTestId("run-detail").textContent).toBe("Place 2, 0.412s behind Ann.");
    r.unmount();
    p = recordRun(p, "id1", 45000);
    show(p, "id1", "Bo", 45000);
    expect(screen.getByTestId("run-headline").textContent).toBe("Not this time");
    expect(screen.getByTestId("run-detail").textContent).toBe("Your best still counts: 41.412s.");
  });

  it("reads the podium winner first and names the winning margin", () => {
    let p = partyOf("Ann", "Bo", "Cy");
    p = recordRun(p, "id0", 42000);
    p = recordRun(p, "id1", 41000);
    p = recordRun(p, "id2", 43000);
    render(<Podium party={{ ...p, phase: "podium" }} onRematch={noop} onNewParty={noop} />);
    const steps = within(screen.getByRole("list", { name: "Top three" })).getAllByRole("listitem");
    expect(steps.map((s) => s.getAttribute("data-testid"))).toEqual(["podium-1", "podium-2", "podium-3"]);
    expect(steps[0]?.textContent).toContain("Bo");
    expect(screen.getByTestId("podium-winner").textContent).toBe("Bo wins by 1.000s!");
  });

  it("holds keyboard focus inside How to play and gives it back on close", () => {
    const opener = document.createElement("button");
    document.body.append(opener);
    opener.focus();
    const onClose = vi.fn();
    const { unmount } = render(<HowToPlay onClose={onClose} />);
    const close = screen.getByRole("button", { name: "Got it" });
    expect(document.activeElement).toBe(close);
    tab(); // last control: wraps to the first one in the pop-up, never out to the page
    const firstStop = document.activeElement;
    expect(firstStop).not.toBe(close);
    expect(screen.getByRole("dialog").contains(firstStop)).toBe(true);
    tab(true);
    expect(document.activeElement).toBe(close);
    opener.focus(); // focus dragged outside: Tab pulls it back in
    tab();
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    unmount();
    expect(document.activeElement).toBe(opener);
    opener.remove();
  });

  it("asks in its own pop-up before ending a party, and Cancel changes nothing", () => {
    const confirm = vi.spyOn(window, "confirm");
    window.localStorage.setItem("waffle-dash:seen-how-to", "1");
    window.localStorage.setItem("waffle-dash:party:v1:id0", JSON.stringify(partyOf("Ann", "Bo")));
    render(<WaffleDashApp memberId="id0" memberName="Ann" />);
    const end = screen.getByRole("button", { name: "End party" });
    end.focus();
    fireEvent.click(end);
    const box = screen.getByRole("alertdialog", { name: "End this party?" });
    expect(document.activeElement).toBe(within(box).getByRole("button", { name: "Keep racing" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.activeElement).toBe(end);
    expect(screen.getByTestId("handoff-name").textContent).toBe("Ann");
    fireEvent.click(end);
    fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End party" }));
    expect(screen.getByRole("heading", { name: "Who's racing?" })).toBeTruthy();
    expect(screen.getByTestId("player-count").textContent).toBe("2/12");
    expect(confirm).not.toHaveBeenCalled();
  });

  it("speaks to a solo runner as a solo runner", () => {
    const solo = partyOf("Ann");
    const { unmount } = render(<Handoff party={solo} player={{ id: "id0", name: "Ann" }} onGo={noop} onHelp={noop} onQuit={noop} />);
    expect(screen.getByTestId("handoff-target").textContent).toBe("No time on the board yet. Set your best.");
    unmount();
    const done = recordRun(solo, "id0", 41000);
    render(<RunResultScreen party={done} player={{ id: "id0", name: "Ann" }} timeMs={41000} next={null} onNext={noop} onRetry={noop} />);
    expect(screen.getByTestId("run-headline").textContent).toBe("New best!");
    expect(screen.getByTestId("run-detail").textContent).toBe("That is your time to beat.");
  });
});
