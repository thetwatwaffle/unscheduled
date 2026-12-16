/** Draws a generated map with a theme's tile atlas and makes walls, water and closed gates solid. */
import * as Phaser from "phaser";
import { TILE } from "../config";
import type { ThemeDef, TilesetData } from "../themes";
import { buildTileLayers, type TileIds } from "./autotile";
import { Cell, type DoorCell, type Dungeon } from "./generator";

/** The atlas JSON's "tileset" block (Phaser keeps extra JSON keys on the texture). */
export function tilesetData(scene: Phaser.Scene, theme: ThemeDef): TilesetData {
  const data = (scene.textures.get(theme.atlasKey).customData as { tileset?: TilesetData }).tileset;
  if (!data) throw new Error(`Atlas "${theme.atlasKey}" has no tileset data`);
  return data;
}

export function tileIds(data: TilesetData): TileIds {
  return Object.fromEntries(Object.entries(data.tiles).map(([name, t]) => [name, t.gridIndex]));
}

export class DungeonMap {
  /** Floor, walls, water and gates. Collide with this. */
  readonly ground: Phaser.Tilemaps.TilemapLayer;
  private readonly ids: TileIds;
  private readonly closed = new Set<string>();

  constructor(scene: Phaser.Scene, private readonly dungeon: Dungeon, theme: ThemeDef, seed: number) {
    const data = tilesetData(scene, theme);
    this.ids = tileIds(data);
    const layers = buildTileLayers(dungeon, this.ids, data.floorVariants, seed);

    // The atlas's top rows are an exact 64px grid, so the same image works as a tileset.
    const make = (grid: number[][], depth: number) => {
      const map = scene.make.tilemap({ data: grid, tileWidth: TILE, tileHeight: TILE });
      const tileset = map.addTilesetImage(theme.atlasKey, theme.atlasKey, TILE, TILE, 0, 0);
      const layer = tileset && map.createLayer(0, tileset, 0, 0);
      if (!layer) throw new Error("Could not build the map layer");
      // Below every sprite: sprites use their bottom edge (always positive) as depth.
      return layer.setDepth(depth);
    };
    this.ground = make(layers.base, -10);
    layers.overlays.forEach((grid, i) => {
      if (grid.some((row) => row.some((id) => id !== -1))) make(grid, -9 + i * 0.1);
    });
    this.ground.setCollision(layers.solid);

    // Water shimmer: swap the two water frames.
    const w0 = this.ids["water_0"], w1 = this.ids["water_1"];
    if (w0 !== undefined && w1 !== undefined) {
      scene.time.addEvent({ delay: 550, loop: true, callback: () => this.ground.swapByIndex(w0, w1) });
    }
  }

  /** Closes or opens every gate of a room. Closed gates block movement. */
  setRoomLocked(roomId: number, locked: boolean): void {
    for (const d of this.dungeon.doors) if (d.roomId === roomId) this.setDoor(d, locked);
  }

  /** True where a bullet stops: walls and closed gates. Water does not stop bullets. (World pixels, at ground level.) */
  blocksBullets = (x: number, y: number): boolean => {
    const cx = Math.floor(x / TILE), cy = Math.floor(y / TILE);
    const cell = this.dungeon.cells[cy]?.[cx];
    return cell === undefined || cell === Cell.Wall || this.closed.has(`${cx},${cy}`);
  };

  private setDoor(d: DoorCell, closed: boolean): void {
    if (closed) this.closed.add(`${d.x},${d.y}`);
    else this.closed.delete(`${d.x},${d.y}`);
    const id = this.ids[`door_${d.orient}_${closed ? "closed" : "open"}`];
    if (id !== undefined) this.ground.putTileAt(id, d.x, d.y);
  }
}
