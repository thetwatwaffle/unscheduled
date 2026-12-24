/**
 * How a biome map's floor picture is cut up and kept in memory. Phaser-free.
 * The picture is painted straight into each piece (never onto one map-sized canvas), at half size on
 * phones, and a door opening or closing repaints only the patch around that door.
 */
import type { DoorCell } from "./generator";

/** Largest piece, in painted pixels: under common GPU texture limits. */
export const BAKE_TILE = 2048;

export interface Rect { x: number; y: number; w: number; h: number }

/** Phones show a tile at about half its drawn size, so half-size pieces look the same and hold a quarter of the memory. */
export function bakeScale(lowPower: boolean): number {
  return lowPower ? 0.5 : 1;
}

/** The pieces covering the map, in painted pixels (world pixels x scale). */
export function bakeTiles(worldW: number, worldH: number, scale: number, max = BAKE_TILE): Rect[] {
  const w = Math.ceil(worldW * scale), h = Math.ceil(worldH * scale);
  const tiles: Rect[] = [];
  for (let y = 0; y < h; y += max) for (let x = 0; x < w; x += max) tiles.push({ x, y, w: Math.min(max, w - x), h: Math.min(max, h - y) });
  return tiles;
}

/** Memory the pieces hold as canvases (the graphics card holds about the same again). */
export function bakeBytes(tiles: readonly Rect[]): number {
  return tiles.reduce((sum, t) => sum + t.w * t.h * 4, 0);
}

/** A piece's area in world pixels. */
export function worldRect(tile: Rect, scale: number): Rect {
  return { x: tile.x / scale, y: tile.y / scale, w: tile.w / scale, h: tile.h / scale };
}

/** World-pixel patches to repaint when these doors change: each door's tile plus one tile around it, which covers the two-tile gate picture. */
export function doorPatches(doors: readonly Pick<DoorCell, "x" | "y">[], tile: number): Rect[] {
  const pad = 16;
  return doors.map((d) => ({ x: (d.x - 1) * tile - pad, y: (d.y - 1) * tile - pad, w: tile * 3 + pad * 2, h: tile * 3 + pad * 2 }));
}

export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
