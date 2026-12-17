import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Lobby } from "@/components/games/waffle-dash/screens";
import { CHARACTERS, DEFAULT_CHARACTER_ID, getCharacter, isCharacterUnlocked, isPlayableCharacter, justUnlockedSecret, resolveCharacterId, visibleCharacters } from "@/games/waffle-dash/characters";
import { addPlayer, characterIdOf, emptyParty, parseParty, setCharacter, startParty, withMemberPlayer } from "@/games/waffle-dash/party";
import { hasRunnerPainter } from "@/games/waffle-dash/render";

beforeAll(() => {
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement["getContext"];
});
afterEach(cleanup);

describe("character roster", () => {
  it("keeps the classic waffle as the default and lists the owner's characters", () => {
    expect(DEFAULT_CHARACTER_ID).toBe("classic-waffle");
    expect(CHARACTERS[0]?.id).toBe("classic-waffle");
    expect(CHARACTERS).toHaveLength(16);
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(16);
    for (const c of CHARACTERS) expect(c.id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
  });

  it("has artwork for every playable character and falls back to the waffle otherwise", () => {
    for (const c of CHARACTERS) if (c.status === "ready") expect(hasRunnerPainter(c.id)).toBe(true);
    for (const id of ["classic-waffle", "kryptic", "rasta-scientist", "funky-skunky", "tentacle-wizard", "masked-operative", "straw-hat", "thinklikeh20", "syrup", "joe-b", "nymphmare", "waffle-professor", "grey-alien", "dj-speaker", "crusader", "santa-waffle"]) expect(isPlayableCharacter(id)).toBe(true);
    for (const id of ["made-up", "reindeer"]) {
      expect(isPlayableCharacter(id)).toBe(false);
      expect(hasRunnerPainter(id)).toBe(false);
      expect(resolveCharacterId(id)).toBe("classic-waffle");
    }
    expect(getCharacter("nope").id).toBe("classic-waffle");
  });

  it("gives every character the same race: the engine never reads the roster and characters carry no stats", () => {
    for (const file of ["engine", "course", "track", "controls"]) expect(readFileSync(`src/games/waffle-dash/${file}.ts`, "utf8")).not.toMatch(/character/i);
    for (const c of CHARACTERS) expect(Object.keys(c).filter((k) => k !== "unlockRaces").sort()).toEqual(["blurb", "id", "name", "status"]);
  });
});

describe("a player's character", () => {
  const member = { id: "member-1", name: "Member" };
  const table = () => addPlayer(withMemberPlayer(emptyParty(), member), "guest-1", "Guest");

  it("defaults to the classic waffle and refuses characters without finished art", () => {
    const p = table();
    expect(p.players.map(characterIdOf)).toEqual(["classic-waffle", "classic-waffle"]);
    expect(setCharacter(p, "guest-1", "made-up")).toBe(p);
    expect(setCharacter(p, "guest-1", "joe-b").players.map(characterIdOf)).toEqual(["classic-waffle", "joe-b"]);
  });

  it("cannot change once the round has started", () => {
    const p = startParty(table());
    expect(setCharacter(p, "guest-1", "classic-waffle")).toBe(p);
  });

  it("drops an unknown or unfinished character from a saved party", () => {
    const saved = JSON.stringify({ ...table(), players: [{ ...member, characterId: "reindeer" }, { id: "guest-1", name: "Guest", characterId: 7 }] });
    expect(parseParty(saved).players).toEqual([member, { id: "guest-1", name: "Guest" }]);
  });
});

describe("character picker", () => {
  it("opens from a player's row, offers the finished characters and shows the rest as not ready", () => {
    const onCharacter = vi.fn();
    render(<Lobby party={withMemberPlayer(emptyParty(), { id: "m", name: "Ann" })} memberId="m" soundOn onToggleSound={vi.fn()} onAdd={vi.fn()} onRemove={vi.fn()} onMove={vi.fn()} onCharacter={onCharacter} onStart={vi.fn()} onClear={vi.fn()} onHelp={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Character for Ann: Classic Waffle. Change" }));
    const dialog = screen.getByRole("dialog", { name: "Character for Ann" });
    const tiles = within(within(dialog).getByRole("list", { name: "Characters" })).getAllByRole("button");
    expect(tiles).toHaveLength(15);
    expect(tiles.filter((t) => !(t as HTMLButtonElement).disabled)).toHaveLength(15);
    expect(within(dialog).queryByRole("button", { name: /Santa TwatWaffler/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /Nymphmare/ }));
    expect(onCharacter).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Done" }));
    expect(onCharacter).toHaveBeenCalledWith("m", "nymphmare");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("Santa TwatWaffler, the secret character", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date(2026, 11, 16, 12));
  });
  afterEach(() => vi.useRealTimers());

  it("is the only secret and unlocks after 5 finished races", () => {
    expect(CHARACTERS.filter((c) => c.unlockRaces !== undefined).map((c) => [c.id, c.unlockRaces])).toEqual([["santa-waffle", 5]]);
    expect(isCharacterUnlocked("santa-waffle", 4)).toBe(false);
    expect(isCharacterUnlocked("santa-waffle", 5)).toBe(true);
    expect(isCharacterUnlocked("classic-waffle", 0)).toBe(true);
    expect(visibleCharacters(4).some((c) => c.id === "santa-waffle")).toBe(false);
    expect(visibleCharacters(5).some((c) => c.id === "santa-waffle")).toBe(true);
  });

  it("is available only in December and January, even after 5 races", () => {
    for (const date of [new Date(2026, 11, 1), new Date(2027, 0, 31)]) {
      expect(isCharacterUnlocked("santa-waffle", 5, date)).toBe(true);
      expect(visibleCharacters(5, date).some((c) => c.id === "santa-waffle")).toBe(true);
    }
    for (const date of [new Date(2026, 10, 30), new Date(2027, 1, 1)]) {
      expect(isCharacterUnlocked("santa-waffle", 5, date)).toBe(false);
      expect(visibleCharacters(5, date).some((c) => c.id === "santa-waffle")).toBe(false);
      expect(justUnlockedSecret(4, 5, date)).toBe(false);
    }
  });

  it("drops a saved Santa selection outside the season", () => {
    vi.setSystemTime(new Date(2027, 1, 1, 12));
    const member = { id: "member-1", name: "Member" };
    const party = addPlayer(withMemberPlayer(emptyParty(), member), "guest-1", "Guest");
    const saved = JSON.stringify({ ...party, players: [{ ...member, characterId: "santa-waffle" }, { id: "guest-1", name: "Guest" }] });
    expect(parseParty(saved).players).toEqual([member, { id: "guest-1", name: "Guest" }]);
    expect(characterIdOf({ ...member, characterId: "santa-waffle" })).toBe("classic-waffle");
    expect(setCharacter(party, "member-1", "santa-waffle")).toEqual(party);
  });

  it("celebrates only on the race that crosses the line", () => {
    expect(justUnlockedSecret(3, 4)).toBe(false);
    expect(justUnlockedSecret(4, 5)).toBe(true);
    expect(justUnlockedSecret(5, 6)).toBe(false);
    expect(justUnlockedSecret(undefined, 5)).toBe(true);
    expect(justUnlockedSecret(undefined, 9)).toBe(false);
  });

  it("appears in the picker once unlocked", () => {
    render(<Lobby party={withMemberPlayer(emptyParty(), { id: "m", name: "Ann" })} memberId="m" racesFinished={5} soundOn onToggleSound={vi.fn()} onAdd={vi.fn()} onRemove={vi.fn()} onMove={vi.fn()} onCharacter={vi.fn()} onStart={vi.fn()} onClear={vi.fn()} onHelp={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Character for Ann: Classic Waffle. Change" }));
    expect(within(screen.getByRole("dialog", { name: "Character for Ann" })).getByRole("button", { name: /Santa TwatWaffler/ })).toBeEnabled();
  });
});
