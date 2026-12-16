import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Handoff, Lobby, RunResultScreen } from "@/components/games/waffle-dash/screens";
import { addPlayer, emptyParty, recordRun, startParty, withMemberPlayer } from "@/games/waffle-dash/party";
import { fasterOf, isRecordableTime, parseSaveReply, type AccountRecord, type SaveState } from "@/games/waffle-dash/records";

afterEach(cleanup);

const account = (over: Partial<AccountRecord> = {}): AccountRecord => ({ load: "ready", bestMs: null, save: { status: "idle" }, begin: vi.fn(), submit: vi.fn(), retryLoad: vi.fn(), retrySave: vi.fn(), ...over });
const member = { id: "member-1", name: "Member" };
const party = () => startParty(addPlayer(withMemberPlayer(emptyParty(), member), "guest-1", "Guest"));

describe("account record rules", () => {
  it("accepts only whole finished-run times inside the game's limit", () => {
    expect(isRecordableTime(43210)).toBe(true);
    expect(isRecordableTime(0)).toBe(false);
    expect(isRecordableTime(43210.5)).toBe(false);
    expect(isRecordableTime(60001)).toBe(false);
    expect(isRecordableTime(Number.NaN)).toBe(false);
  });

  it("keeps the faster of an unsaved time and a new run", () => {
    expect(fasterOf(null, 45000)).toBe(45000);
    expect(fasterOf(45000, 47000)).toBe(45000);
    expect(fasterOf(45000, 44000)).toBe(44000);
  });

  it("treats anything but a confirmed reply as not saved", () => {
    expect(parseSaveReply({ status: "saved", best_time_ms: 43210 })).toEqual({ status: "saved", bestMs: 43210 });
    expect(parseSaveReply({ status: "kept", best_time_ms: 41000 })).toEqual({ status: "kept", bestMs: 41000 });
    expect(parseSaveReply({ status: "view_as" })).toEqual({ status: "view-as" });
    expect(parseSaveReply(null)).toBeNull();
    expect(parseSaveReply({ status: "saved" })).toBeNull();
    expect(parseSaveReply({ status: "ok", best_time_ms: 43210 })).toBeNull();
  });
});

describe("account best on the game screens", () => {
  const lobby = (a: AccountRecord) => render(<Lobby party={withMemberPlayer(emptyParty(), member)} memberId={member.id} account={a} soundOn onToggleSound={vi.fn()} onAdd={vi.fn()} onRemove={vi.fn()} onMove={vi.fn()} onCharacter={vi.fn()} onStart={vi.fn()} onClear={vi.fn()} onHelp={vi.fn()} />);

  it("shows loading, empty and stored states", () => {
    lobby(account({ load: "loading" }));
    expect(screen.getByTestId("account-best")).toHaveTextContent("Loading your best time…");
    cleanup();
    lobby(account());
    expect(screen.getByTestId("account-best")).toHaveTextContent("No account best yet.");
    cleanup();
    lobby(account({ bestMs: 43210 }));
    expect(screen.getByTestId("account-best")).toHaveTextContent("Your account best: 43.210s");
  });

  it("offers a retry when the best time cannot load and keeps the game startable", () => {
    const a = account({ load: "error" });
    lobby(a);
    expect(screen.getByTestId("account-best")).toHaveTextContent("Couldn't load your account best.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(a.retryLoad).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Start race" })).toBeEnabled();
  });

  it("shows the account best only to the signed-in member on the handoff screen", () => {
    const p = party();
    render(<Handoff party={p} player={member} account={account({ bestMs: 43210 })} onGo={vi.fn()} onHelp={vi.fn()} onQuit={vi.fn()} />);
    expect(screen.getByTestId("account-best")).toBeVisible();
    cleanup();
    render(<Handoff party={{ ...p, turn: 1 }} player={{ id: "guest-1", name: "Guest" }} onGo={vi.fn()} onHelp={vi.fn()} onQuit={vi.fn()} />);
    expect(screen.queryByTestId("account-best")).toBeNull();
  });

  const result = (save: SaveState, a = account({ save })) => {
    render(<RunResultScreen party={recordRun(party(), member.id, 45000)} player={member} timeMs={45000} account={a} next={null} onNext={vi.fn()} onRetry={vi.fn()} />);
    return a;
  };

  it("says saved only after the database confirmed it", () => {
    result({ status: "saving", timeMs: 45000 });
    expect(screen.getByTestId("account-save")).toHaveTextContent("Saving to your TRS account…");
    expect(screen.getByTestId("account-save")).not.toHaveTextContent("saved to your TRS account");
    cleanup();
    result({ status: "saved", bestMs: 45000 });
    expect(screen.getByTestId("account-save")).toHaveTextContent("New account best — saved to your TRS account.");
  });

  it("keeps the faster stored time after a slower run", () => {
    result({ status: "kept", bestMs: 43210 });
    expect(screen.getByTestId("account-save")).toHaveTextContent("Your account best still stands: 43.210s.");
  });

  it("never claims a save when the write failed, and lets the member retry", () => {
    const a = result({ status: "failed", timeMs: 45000 });
    expect(screen.getByTestId("account-save")).toHaveTextContent("Not saved to your account.");
    expect(screen.getByTestId("account-save")).not.toHaveTextContent("saved to your TRS account");
    fireEvent.click(screen.getByRole("button", { name: "Try saving again" }));
    expect(a.retrySave).toHaveBeenCalledOnce();
  });

  it("shows no account wording for a guest's result", () => {
    render(<RunResultScreen party={recordRun(party(), "guest-1", 45000)} player={{ id: "guest-1", name: "Guest" }} timeMs={45000} next={null} onNext={vi.fn()} onRetry={vi.fn()} />);
    expect(screen.queryByTestId("account-save")).toBeNull();
  });
});
