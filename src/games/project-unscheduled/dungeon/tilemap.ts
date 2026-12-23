/** Draws a generated map with a theme's tile atlas and makes walls, water and closed gates solid. */
import * as Phaser from "phaser";
import { TILE } from "../config";
import { BIOME_PROP_DEFS } from "../biomeAtlas";
import { COVER_PILLAR, COVER_PILLAR_DEF, biomeForTheme } from "../levelTheme";
import type { ThemeDef, TilesetData, TilesetProp } from "../themes";
import { ANIMATED_ATLAS, withAnimatedProps, type AnimatedInfo } from "./animatedProps";
import { buildTileLayers, type TileIds } from "./autotile";
import { Cell, type DoorCell, type Dungeon } from "./generator";

/** The atlas JSON's "tileset" block (Phaser keeps extra JSON keys on the texture). */
export function tilesetData(scene: Phaser.Scene, theme: ThemeDef): TilesetData {
  const data = (scene.textures.get(theme.atlasKey).customData as { tileset?: TilesetData }).tileset;
  if (!data) throw new Error(`Atlas "${theme.atlasKey}" has no tileset data`);
  const animated = scene.textures.exists(ANIMATED_ATLAS)
    ? (scene.textures.get(ANIMATED_ATLAS).customData as { animationInfo?: Record<string, AnimatedInfo> }).animationInfo
    : undefined;
  const withAnim = withAnimatedProps(theme.id, data, animated);
  const props = { ...withAnim.props, ...(biomeForTheme(theme.id).atlas ? BIOME_PROP_DEFS : {}), ...(withAnim.props[COVER_PILLAR] ? {} : { [COVER_PILLAR]: COVER_PILLAR_DEF as TilesetProp }) };
  return { ...withAnim, props };
}

/** Border copied around every tile of the grid texture, so smooth filtering never pulls in the tile next door (no seams). */
const TILE_PAD = 2;

/**
 * The tile grid at the top of a theme atlas, redrawn with each tile's edge pixels repeated around it.
 * Built once per theme; the tilemap draws from this copy.
 */
function gridTexture(scene: Phaser.Scene, theme: ThemeDef, data: TilesetData): string {
  const key = `${theme.atlasKey}.grid`;
  if (scene.textures.exists(key)) return key;
  const src = scene.textures.get(theme.atlasKey).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
  const count = Math.max(...Object.values(data.tiles).map((t) => t.gridIndex)) + 1;
  const cols = Math.floor(src.width / TILE);
  const step = TILE + TILE_PAD * 2;
  const canvas = scene.textures.createCanvas(key, cols * step, Math.ceil(count / cols) * step);
  if (!canvas) throw new Error("Could not build the tile texture");
  const ctx = canvas.context;
  const P = TILE_PAD, T = TILE;
  for (let i = 0; i < count; i++) {
    const sx = (i % cols) * T, sy = Math.floor(i / cols) * T;
    const dx = (i % cols) * step + P, dy = Math.floor(i / cols) * step + P;
    ctx.drawImage(src, sx, sy, T, T, dx, dy, T, T);
    // Edges, then corners: one row or column of pixels stretched across the border.
    ctx.drawImage(src, sx, sy, 1, T, dx - P, dy, P, T);
    ctx.drawImage(src, sx + T - 1, sy, 1, T, dx + T, dy, P, T);
    ctx.drawImage(src, sx, sy, T, 1, dx, dy - P, T, P);
    ctx.drawImage(src, sx, sy + T - 1, T, 1, dx, dy + T, T, P);
    ctx.drawImage(src, sx, sy, 1, 1, dx - P, dy - P, P, P);
    ctx.drawImage(src, sx + T - 1, sy, 1, 1, dx + T, dy - P, P, P);
    ctx.drawImage(src, sx, sy + T - 1, 1, 1, dx - P, dy + T, P, P);
    ctx.drawImage(src, sx + T - 1, sy + T - 1, 1, 1, dx + T, dy + T, P, P);
  }
  canvas.refresh();
  return key;
}

export function tileIds(data: TilesetData): TileIds {
  return Object.fromEntries(Object.entries(data.tiles).map(([name, t]) => [name, t.gridIndex]));
}

export class DungeonMap {
  /** Floor, walls, water and gates. Collide with this. */
  readonly ground: Phaser.Tilemaps.TilemapLayer;
  private readonly ids: TileIds;
  private readonly closed = new Set<string>();
  private readonly layers: Phaser.Tilemaps.TilemapLayer[] = [];
  /** Looks-only biome painter; gates animate here when a room locks. */
  dressing: { setRoomLocked(roomId: number, locked: boolean): void } | null = null;

  constructor(scene: Phaser.Scene, private readonly dungeon: Dungeon, theme: ThemeDef, seed: number) {
    const data = tilesetData(scene, theme);
    this.ids = tileIds(data);
    const layers = buildTileLayers(dungeon, this.ids, data.floorVariants, seed, { rareFloorRate: theme.rareFloorRate, ...(data.mixableFloors ? { mixable: data.mixableFloors } : {}) });
    const grid = gridTexture(scene, theme, data);

    // The atlas's top rows are an exact 64px grid; the map draws from a padded copy of it.
    const make = (cells: number[][], depth: number) => {
      const map = scene.make.tilemap({ data: cells, tileWidth: TILE, tileHeight: TILE });
      const tileset = map.addTilesetImage(grid, grid, TILE, TILE, TILE_PAD, TILE_PAD * 2);
      const layer = tileset && map.createLayer(0, tileset, 0, 0);
      if (!layer) throw new Error("Could not build the map layer");
      // Below every sprite: sprites use their bottom edge (always positive) as depth.
      return layer.setDepth(depth);
    };
    this.ground = make(layers.base, -10);
    this.layers.push(this.ground);
    layers.overlays.forEach((cells, i) => {
      if (cells.some((row) => row.some((id) => id !== -1))) this.layers.push(make(cells, -9 + i * 0.1));
    });
    this.ground.setCollision(layers.solid);
    // The biome painter covers the atlas tiles; collision stays on this layer.
    for (const layer of this.layers) layer.setVisible(false);

    // Water shimmer: swap the two water frames.
    const w0 = this.ids["water_0"], w1 = this.ids["water_1"];
    if (w0 !== undefined && w1 !== undefined) {
      scene.time.addEvent({ delay: 550, loop: true, callback: () => this.ground.swapByIndex(w0, w1) });
    }
  }

  /** Closes or opens every gate of a room. Closed gates block movement. */
  setRoomLocked(roomId: number, locked: boolean): void {
    for (const d of this.dungeon.doors) if (d.roomId === roomId) this.setDoor(d, locked);
    this.dressing?.setRoomLocked(roomId, locked);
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
