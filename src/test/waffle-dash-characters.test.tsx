import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { Lobby } from "@/components/games/waffle-dash/screens";
import { CHARACTERS, DEFAULT_CHARACTER_ID, getCharacter, isPlayableCharacter, resolveCharacterId } from "@/games/waffle-dash/characters";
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
    expect(CHARACTERS).toHaveLength(14);
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(14);
    for (const c of CHARACTERS) expect(c.id).toMatch(/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/);
  });

  it("has artwork for every playable character and falls back to the waffle otherwise", () => {
    for (const c of CHARACTERS) if (c.status === "ready") expect(hasRunnerPainter(c.id)).toBe(true);
    for (const id of ["classic-waffle", "kryptic", "rasta-scientist", "funky-skunky", "tentacle-wizard", "masked-operative", "straw-hat", "thinklikeh20", "syrup", "joe-b", "nymphmare"]) expect(isPlayableCharacter(id)).toBe(true);
    for (const id of ["waffle-professor", "grey-alien", "dj-speaker"]) {
      expect(isPlayableCharacter(id)).toBe(false);
      expect(hasRunnerPainter(id)).toBe(false);
      expect(resolveCharacterId(id)).toBe("classic-waffle");
    }
    expect(getCharacter("nope").id).toBe("classic-waffle");
  });

  it("gives every character the same race: the engine never reads the roster and characters carry no stats", () => {
    for (const file of ["engine", "course", "track", "controls"]) expect(readFileSync(`src/games/waffle-dash/${file}.ts`, "utf8")).not.toMatch(/character/i);
    for (const c of CHARACTERS) expect(Object.keys(c).sort()).toEqual(["blurb", "id", "name", "status"]);
  });
});

describe("a player's character", () => {
  const member = { id: "member-1", name: "Member" };
  const table = () => addPlayer(withMemberPlayer(emptyParty(), member), "guest-1", "Guest");

  it("defaults to the classic waffle and refuses characters without finished art", () => {
    const p = table();
    expect(p.players.map(characterIdOf)).toEqual(["classic-waffle", "classic-waffle"]);
    expect(setCharacter(p, "guest-1", "grey-alien")).toBe(p);
    expect(setCharacter(p, "guest-1", "made-up")).toBe(p);
    expect(setCharacter(p, "guest-1", "joe-b").players.map(characterIdOf)).toEqual(["classic-waffle", "joe-b"]);
  });

  it("cannot change once the round has started", () => {
    const p = startParty(table());
    expect(setCharacter(p, "guest-1", "classic-waffle")).toBe(p);
  });

  it("drops an unknown or unfinished character from a saved party", () => {
    const saved = JSON.stringify({ ...table(), players: [{ ...member, characterId: "dj-speaker" }, { id: "guest-1", name: "Guest", characterId: 7 }] });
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
    expect(tiles).toHaveLength(14);
    expect(tiles.filter((t) => !(t as HTMLButtonElement).disabled)).toHaveLength(11);
    expect(within(dialog).getByRole("button", { name: /Grey Alien/ })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: /Nymphmare/ }));
    expect(onCharacter).toHaveBeenCalledWith("m", "nymphmare");
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
