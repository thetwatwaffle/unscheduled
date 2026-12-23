/** Draws a biome atlas frame onto a canvas, scaled to the dungeon tile grid. */
import { TILE } from "../config";
import type { AtlasFrame, BiomeAtlasDef } from "../biomeAtlas";
import { cellHash } from "./autotile";
import { Cell, type Dungeon } from "./generator";

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  frame: AtlasFrame,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, dx, dy, dw, dh);
}

const wallAt = (d: Dungeon, x: number, y: number): boolean =>
  x < 0 || y < 0 || x >= d.width || y >= d.height || d.cells[y]?.[x] === Cell.Wall;

/** Paint floors, 2.5D walls, sconces and gates from a loaded biome atlas. */
export function drawAtlasDungeon(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  atlas: BiomeAtlasDef,
  dungeon: Dungeon,
  seed: number,
  closedDoors: ReadonlySet<string> = new Set(),
): void {
  const frame = (name: string): AtlasFrame | undefined => atlas.frames[name];
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < dungeon.height; y++) for (let x = 0; x < dungeon.width; x++) {
    const cell = dungeon.cells[y]?.[x];
    const px = x * TILE, py = y * TILE;
    if (cell === Cell.Wall) {
      const southOpen = !wallAt(dungeon, x, y + 1);
      const name = southOpen ? `wall_${Math.floor(cellHash(x, y, seed) * 3)}` : `wall_${Math.floor(cellHash(x, y, seed + 3) * 3)}`;
      const wall = frame(name) ?? frame("wall_0");
      if (wall) {
        if (southOpen) drawFrame(ctx, image, wall, px, py - 8, TILE, TILE + 8);
        else {
          // Side and back walls reuse the wall cap so the room reads as one bevelled block.
          ctx.drawImage(image, wall.x, wall.y, wall.w, Math.max(8, Math.floor(wall.h * 0.38)), px, py, TILE, TILE);
        }
      }
    } else {
      const floor = frame(`floor_${Math.floor(cellHash(x, y, seed) * 4)}`) ?? frame("floor_0");
      if (floor) drawFrame(ctx, image, floor, px, py, TILE, TILE);
      if (wallAt(dungeon, x, y - 1)) {
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(px, py, TILE, 14);
      }
    }
  }
  const sconce = frame("sconce");
  if (sconce) {
    for (const room of dungeon.rooms) {
      for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
        if (!wallAt(dungeon, x, room.y - 1) || Math.abs(x - room.cx) <= 2) continue;
        const cx = x * TILE + TILE / 2, cy = (room.y - 1) * TILE + 28;
        const glow = ctx.createRadialGradient(cx, cy + 10, 0, cx, cy + 10, 52);
        glow.addColorStop(0, "rgba(255,180,80,0.45)");
        glow.addColorStop(1, "rgba(255,180,80,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(cx, cy + 10, 52, 0, Math.PI * 2);
        ctx.fill();
        drawFrame(ctx, image, sconce, cx - 18, cy - 28, 36, 44);
      }
    }
  }
  const gate = frame("gate");
  if (gate) {
    for (const d of dungeon.doors) {
      if (!closedDoors.has(`${d.x},${d.y}`)) continue;
      drawFrame(ctx, image, gate, d.x * TILE - 8, d.y * TILE - 16, TILE + 16, TILE + 20);
    }
  }
}

export function drawAtlasProp(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  atlas: BiomeAtlasDef,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const frame = atlas.frames[name];
  if (!frame) return;
  drawFrame(ctx, image, frame, x, y, w, h);
}
