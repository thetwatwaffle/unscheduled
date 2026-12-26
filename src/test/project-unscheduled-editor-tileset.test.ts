import { describe, expect, it } from "vitest";
import { parseTilesetPack } from "@/games/project-unscheduled/editor/tilesetPack";
import { newDraft, parseDraft, previewDungeon, paintLine } from "@/games/project-unscheduled/editor/roomDraft";
import { Cell } from "@/games/project-unscheduled/dungeon/generator";
import { buildTileLayers } from "@/games/project-unscheduled/dungeon/autotile";

// Synthetic blank PNG: test only, no game artwork committed.
const imagePngBase64 = "iVBORw0KGgoAAAANSUhEUgAAAgAAAAFAAQAAAADis/mmAAAAK0lEQVR4nO3BMQEAAADCoPVPbQ0PoAAAAAAAAAAAAAAAAAAAAAAAAAAAvg1RQAABNP1nJgAAAABJRU5ErkJggg==";
const names = ["floor_0", "wall_face_0", "wall_face_edge_W", "wall_face_edge_E",
  "floor_shadow_N", "floor_shadow_W", ...["NW","NE","SW","SE"].map(n => "wall_top_inner_" + n),
  ...Array.from({length:16}, (_, i) => "wall_top_" + String(i).padStart(2,"0")),
  ...["h_open","h_closed","v_open","v_closed"].map(n => "door_" + n)];
const makePack = () => ({
  format:"unscheduled-tileset", version:1, theme:"industrial", name:"Test", width:512, height:320, imagePngBase64,
  tileset:{tileSize:64, floorVariants:["floor_0"], mixableFloors:["floor_0"],
    tiles:Object.fromEntries(names.map((name, gridIndex) => [name, { gridIndex }])), props:{}},
});
describe("Local Industrial tilesets", () => {
  it("round-trips and preserves existing room themes", () => {
    const pack = parseTilesetPack(makePack());
    expect(parseTilesetPack(pack)).toEqual(pack);
    for (const theme of ["city","swamp","office","industrial"] as const)
      expect(parseDraft(newDraft(19,19,theme)).theme).toBe(theme);
  });
  it("rejects malformed image, dimensions, floor variants, missing tiles, duplicate and out-of-bounds indices", () => {
    const p = makePack();
    expect(() => parseTilesetPack({...p, width:64})).toThrow();
    expect(() => parseTilesetPack({...p, imagePngBase64:"invalid"})).toThrow();
    expect(() => parseTilesetPack({...p, tileset:{...p.tileset, mixableFloors:["wall_top_15"]}})).toThrow();
    for (const i of [1, 999]) {
      const bad = makePack(); bad.tileset.tiles["floor_0"] = {gridIndex:i};
      expect(() => parseTilesetPack(bad)).toThrow();
    }
    delete p.tileset.tiles["wall_top_15"];
    expect(() => parseTilesetPack(p)).toThrow();
  });
  it("uses wall footprints for collision in 100 seeded rooms", () => {
    const {tileset} = parseTilesetPack(makePack());
    const ids = Object.fromEntries(Object.entries(tileset.tiles).map(([name,t]) => [name,t.gridIndex]));
    for (let seed=0;seed<100;seed++) {
      let room = {...newDraft(19,19,"industrial"),seed};
      for (let y=2;y<17;y++) for(let x=2;x<17;x++) if ((x*13+y*17+seed*7)%19<5)
        room = paintLine(room,{x,y},{x,y},Cell.Wall);
      const layers = buildTileLayers(previewDungeon(room),ids,tileset.floorVariants,seed,tileset.mixableFloors ? {mixable:tileset.mixableFloors} : {});
      for (let y=0;y<room.height;y++) for(let x=0;x<room.width;x++) {
        expect(layers.solid.includes(layers.base[y]![x]!)).toBe(room.cells[y]![x]===Cell.Wall);
      }
    }
  });
});
