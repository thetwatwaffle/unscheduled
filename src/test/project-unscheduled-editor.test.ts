import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { TILE } from "@/games/project-unscheduled/config";
import { Cell } from "@/games/project-unscheduled/dungeon/generator";
import { buildTileLayers } from "@/games/project-unscheduled/dungeon/autotile";
import { THEMES, type TilesetData } from "@/games/project-unscheduled/themes";
import {
  commit, draftWarning, fillRegion, newDraft, paintLine, parseDraft, previewDungeon, redo,
  resizeDraft, startHistory, undo,
} from "@/games/project-unscheduled/editor/roomDraft";

describe("Map Studio room drafts", () => {
  it("round-trips the 64px room schema", () => {
    const room = newDraft();
    expect(room.tileSize).toBe(TILE);
    expect(parseDraft(JSON.parse(JSON.stringify(room)))).toEqual(room);
    expect(draftWarning(room)).toBeNull();
  });
  it("rejects malformed, unsupported and unsafe imports", () => {
    const room = newDraft();
    for (const invalid of [{ ...room, version: 99 }, { ...room, width: 1000 }, { ...room, tileSize: 32 },
      { ...room, theme: "constructor" }, { ...room, cells: [[1]] }, { ...room, seed: -1 }]) {
      expect(() => parseDraft(invalid)).toThrow();
    }
    const cells = room.cells.map(row => [...row]); cells[0]![0] = Cell.Floor;
    expect(() => parseDraft({ ...room, cells })).toThrow();
  });
  it("paints continuous lines without mutating or erasing the outer border", () => {
    const room = newDraft(11, 11);
    const next = paintLine(room, { x: 3, y: 2 }, { x: 3, y: 8 }, Cell.Wall);
    expect(next.cells.slice(2, 9).every(row => row[3] === Cell.Wall)).toBe(true);
    expect(room.cells[3]![3]).toBe(Cell.Floor);
    expect(paintLine(next, { x: 0, y: 0 }, { x: 1, y: 1 }, Cell.Floor)).toBe(next);
    expect(draftWarning(next)).toMatch(/disconnected/);
  });
  it("flood fills only the connected interior", () => {
    const room = paintLine(newDraft(11, 11), { x: 5, y: 2 }, { x: 5, y: 8 }, Cell.Wall);
    const changed = fillRegion(room, { x: 3, y: 4 }, Cell.Wall);
    expect(changed.cells[4]![3]).toBe(Cell.Wall);
    expect(changed.cells[4]![6]).toBe(Cell.Floor);
    expect(fillRegion(changed, { x: 0, y: 0 }, Cell.Floor)).toBe(changed);
  });
  it("preserves compatible cells on resize and maintains the border", () => {
    const room = paintLine(newDraft(), { x: 3, y: 3 }, { x: 3, y: 3 }, Cell.Wall);
    const next = resizeDraft(room, 21, 23);
    expect(next.cells[3]![3]).toBe(Cell.Wall);
    expect(next.cells[20]![18]).toBe(Cell.Floor);
    expect(next.cells[22]![18]).toBe(Cell.Wall);
    expect(parseDraft(next)).toEqual(next);
  });
  it("supports undo, redo and clears redo after a new edit", () => {
    const a = newDraft(), b = { ...a, name: "B" }, c = { ...a, name: "C" };
    const h = commit(startHistory(a), b);
    expect(undo(h).current).toBe(a);
    expect(redo(undo(h)).current).toBe(b);
    expect(commit(undo(h), c).future).toEqual([]);
  });
  it("uses production autotiling and marks walls but not floor as solid", () => {
    const data = (JSON.parse(readFileSync("src/test/fixtures" + THEMES.city.json, "utf8")) as { tileset: TilesetData }).tileset;
    const ids = Object.fromEntries(Object.entries(data.tiles).map(([name, t]) => [name, t.gridIndex]));
    const room = newDraft(11, 11), dungeon = previewDungeon(room);
    const layers = buildTileLayers(dungeon, ids, data.floorVariants, room.seed);
    expect(layers.solid).toContain(layers.base[0]![0]);
    expect(layers.solid).not.toContain(layers.base[5]![5]);
    expect(layers.overlays.some(layer => layer[2]![5] === ids["floor_shadow_N"])).toBe(true);
    expect(buildTileLayers(dungeon, ids, data.floorVariants, room.seed)).toEqual(layers);
  });
});
