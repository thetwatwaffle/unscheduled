/** Draws a biome atlas frame onto a canvas, scaled to the dungeon tile grid. */
import { TILE } from "../config";
import type { AtlasFrame, BiomeAtlasDef } from "../biomeAtlas";
import type { LevelTheme } from "../levelTheme";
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

const hex = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;

/**
 * Straight orthogonal 2.5D wall: top cap, vertical face, base trim.
 * Office window tiles are never used as wall blocks.
 */
function drawStraightWall(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  atlas: BiomeAtlasDef,
  theme: LevelTheme | undefined,
  x: number,
  y: number,
  face: boolean,
): void {
  const px = x * TILE, py = y * TILE;
  const block = atlas.frames["wall_0"];
  if (face) {
    // Cap
    ctx.fillStyle = hex(theme?.wall.top ?? 0xc8cdd6);
    ctx.fillRect(px, py, TILE, 18);
    ctx.fillStyle = hex(theme?.wall.topHi ?? 0xe8ecf2);
    ctx.fillRect(px + 2, py + 2, TILE - 4, 5);
    if (block) {
      // Sample a straight centre strip of the structural block, never a window tile.
      const sx = block.x + Math.floor(block.w * 0.28);
      const sw = Math.max(8, Math.floor(block.w * 0.44));
      ctx.drawImage(image, sx, block.y + Math.floor(block.h * 0.42), sw, Math.floor(block.h * 0.4), px, py + 18, TILE, TILE - 28);
    } else {
      ctx.fillStyle = hex(theme?.wall.face ?? 0x3a4254);
      ctx.fillRect(px, py + 18, TILE, TILE - 28);
    }
    ctx.fillStyle = hex(theme?.wall.trim ?? 0x1a1e28);
    ctx.fillRect(px, py + TILE - 10, TILE, 10);
  } else {
    ctx.fillStyle = hex(theme?.wall.top ?? 0xb8bec8);
    ctx.fillRect(px, py, TILE, TILE);
    if (block) {
      const sx = block.x + Math.floor(block.w * 0.3);
      const sw = Math.max(8, Math.floor(block.w * 0.4));
      ctx.drawImage(image, sx, block.y + 4, sw, Math.floor(block.h * 0.28), px + 1, py + 1, TILE - 2, TILE - 2);
    }
    ctx.fillStyle = hex(theme?.wall.topHi ?? 0xe8ecf2);
    ctx.fillRect(px + 2, py + 2, TILE - 4, 4);
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(px, py + TILE - 5, TILE, 5);
  }
}

/** Paint floors, straight 2.5D walls, sconces and gates from a loaded biome atlas. */
export function drawAtlasDungeon(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  atlas: BiomeAtlasDef,
  dungeon: Dungeon,
  seed: number,
  closedDoors: ReadonlySet<string> = new Set(),
  theme?: LevelTheme,
): void {
  const frame = (name: string): AtlasFrame | undefined => atlas.frames[name];
  ctx.imageSmoothingEnabled = false;
  for (let y = 0; y < dungeon.height; y++) for (let x = 0; x < dungeon.width; x++) {
    const cell = dungeon.cells[y]?.[x];
    const px = x * TILE, py = y * TILE;
    if (cell === Cell.Wall) {
      drawStraightWall(ctx, image, atlas, theme, x, y, !wallAt(dungeon, x, y + 1));
    } else {
      const floor = frame(`floor_${Math.floor(cellHash(x, y, seed) * 4)}`) ?? frame("floor_0");
      if (floor) drawFrame(ctx, image, floor, px, py, TILE, TILE);
      if (wallAt(dungeon, x, y - 1)) {
        ctx.fillStyle = "rgba(0,0,0,0.38)";
        ctx.fillRect(px, py, TILE, 12);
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
