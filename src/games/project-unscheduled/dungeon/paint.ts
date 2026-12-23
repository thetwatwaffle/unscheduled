/**
 * Canvas painters for the biome look: floors, 2.5D walls, cover, shop dressing
 * and neon FX samples. Phaser-free so the same drawing can bake a map texture
 * and a preview screenshot.
 */
import { TILE } from "../config";
import type { LevelTheme } from "../levelTheme";
import { cellHash } from "./autotile";
import { Cell, isWalkable, type Dungeon, type Room } from "./generator";

export interface Brush {
  fill(color: number, alpha?: number): void;
  rect(x: number, y: number, w: number, h: number): void;
  circle(x: number, y: number, r: number): void;
  ellipse(x: number, y: number, w: number, h: number): void;
  line(x1: number, y1: number, x2: number, y2: number, color: number, width: number, alpha?: number): void;
  glow(x: number, y: number, r: number, color: number, alpha: number): void;
}

const hex = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;

export function canvasBrush(ctx: CanvasRenderingContext2D): Brush {
  return {
    fill(color, alpha = 1) {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = hex(color);
    },
    rect(x, y, w, h) { ctx.fillRect(x, y, w, h); ctx.globalAlpha = 1; },
    circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; },
    ellipse(x, y, w, h) { ctx.beginPath(); ctx.ellipse(x, y, w / 2, h / 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1; },
    line(x1, y1, x2, y2, color, width, alpha = 1) {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = hex(color);
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
    glow(x, y, r, color, alpha) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, hex(color));
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalAlpha = alpha;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    },
  };
}

const wallAt = (d: Dungeon, x: number, y: number): boolean =>
  x < 0 || y < 0 || x >= d.width || y >= d.height || d.cells[y]?.[x] === Cell.Wall;

export function paintFloorTile(b: Brush, theme: LevelTheme, x: number, y: number, seed: number, water: boolean): void {
  const px = x * TILE, py = y * TILE;
  if (water) {
    b.fill(theme.water.deep); b.rect(px, py, TILE, TILE);
    b.fill(theme.water.mid, 0.55); b.rect(px + 4, py + 6, TILE - 8, TILE - 12);
    b.fill(theme.water.foam, 0.25); b.rect(px + 10, py + 14, 18, 3);
    return;
  }
  const h = cellHash(x, y, seed);
  const tone = h < 0.34 ? theme.floor.base : h < 0.72 ? theme.floor.alt : theme.floor.accent;
  b.fill(tone); b.rect(px, py, TILE, TILE);
  b.fill(theme.floor.grout, 0.85);
  b.rect(px, py, TILE, 1);
  b.rect(px, py, 1, TILE);
  if (h > 0.88) {
    b.fill(theme.floor.crack, 0.7);
    b.rect(px + 12, py + 18, 22, 2);
    b.rect(px + 30, py + 18, 2, 16);
  } else if (h > 0.8) {
    b.fill(theme.floor.border, 0.45);
    b.rect(px + 8, py + 8, 6, 6);
  }
}

export function paintWallTop(b: Brush, theme: LevelTheme, x: number, y: number, seed: number): void {
  const px = x * TILE, py = y * TILE;
  const h = cellHash(x, y, seed);
  b.fill(h > 0.5 ? theme.wall.top : theme.wall.mortar); b.rect(px, py, TILE, TILE);
  b.fill(theme.wall.topHi, 0.55); b.rect(px + 2, py + 2, TILE - 4, 8);
  b.fill(theme.wall.trim, 0.7); b.rect(px, py + TILE - 4, TILE, 4);
  b.fill(theme.wall.mortar, 0.5); b.rect(px + TILE / 2, py + 12, 1, TILE - 20);
}

export function paintWallFace(b: Brush, theme: LevelTheme, x: number, y: number): void {
  const px = x * TILE, py = y * TILE;
  b.fill(theme.wall.top); b.rect(px, py, TILE, 22);
  b.fill(theme.wall.topHi, 0.8); b.rect(px + 2, py + 2, TILE - 4, 7);
  b.fill(theme.wall.face); b.rect(px, py + 22, TILE, TILE - 32);
  b.fill(theme.wall.faceShade, 0.9); b.rect(px, py + 22, 8, TILE - 32);
  b.fill(theme.wall.topHi, 0.18); b.rect(px + TILE - 6, py + 22, 6, TILE - 32);
  b.fill(theme.wall.mortar, 0.55); b.rect(px + 10, py + 34, TILE - 20, 2);
  b.fill(theme.wall.mortar, 0.4); b.rect(px + 10, py + 46, TILE - 20, 2);
  b.fill(theme.wall.trim); b.rect(px, py + TILE - 10, TILE, 10);
}

export function paintDropShadow(b: Brush, theme: LevelTheme, x: number, y: number, north: boolean, west: boolean): void {
  const px = x * TILE, py = y * TILE;
  if (north) { b.fill(theme.wall.shadow, 0.55); b.rect(px, py, TILE, 16); }
  if (west) { b.fill(theme.wall.shadow, 0.4); b.rect(px, py, 12, TILE); }
}

export function paintSconce(b: Brush, theme: LevelTheme, x: number, y: number): void {
  const cx = x * TILE + TILE / 2, cy = y * TILE + 22;
  b.glow(cx, cy + 18, 54, theme.light.glow, 0.38);
  b.fill(theme.wall.trim); b.rect(cx - 5, cy - 8, 10, 16);
  b.fill(theme.light.sconce); b.circle(cx, cy - 10, 7);
  b.fill(theme.fx.core, 0.85); b.circle(cx, cy - 11, 3);
}

export function paintChevron(b: Brush, theme: LevelTheme, x: number, y: number, orient: "h" | "v"): void {
  const cx = x * TILE + TILE / 2, cy = y * TILE + TILE / 2;
  b.fill(theme.light.sconce, 0.35);
  if (orient === "h") {
    b.rect(cx - 8, cy - 2, 12, 4);
    b.rect(cx + 2, cy - 6, 4, 12);
  } else {
    b.rect(cx - 2, cy - 8, 4, 12);
    b.rect(cx - 6, cy + 2, 12, 4);
  }
}

export function paintGate(b: Brush, theme: LevelTheme, x: number, y: number, orient: "h" | "v", closed: boolean): void {
  const px = x * TILE, py = y * TILE;
  b.fill(theme.gate.frame); 
  if (orient === "h") b.rect(px, py + 22, TILE, 20);
  else b.rect(px + 22, py, 20, TILE);
  if (!closed) return;
  b.fill(theme.gate.energy, 0.85);
  if (orient === "h") {
    for (let i = 0; i < 4; i++) b.rect(px + 8 + i * 14, py + 18, 6, 28);
  } else {
    for (let i = 0; i < 4; i++) b.rect(px + 18, py + 8 + i * 14, 28, 6);
  }
  b.fill(theme.gate.spike);
  if (orient === "h") b.rect(px + 4, py + 30, TILE - 8, 4);
  else b.rect(px + 30, py + 4, 4, TILE - 8);
}

export function paintAftermath(b: Brush, theme: LevelTheme, x: number, y: number, kind: number): void {
  const cx = x, cy = y;
  if (kind % 3 === 0) {
    b.fill(theme.floor.crack, 0.55); b.ellipse(cx, cy, 28, 16);
    b.fill(theme.fx.enemy, 0.18); b.ellipse(cx + 4, cy + 2, 16, 10);
  } else if (kind % 3 === 1) {
    b.fill(0x1a1010, 0.45); b.ellipse(cx, cy, 22, 12);
    b.fill(theme.cover.crateBand, 0.5); b.rect(cx - 6, cy - 2, 5, 4); b.rect(cx + 3, cy + 1, 4, 3);
  } else {
    b.fill(theme.floor.shade, 0.5); b.ellipse(cx, cy, 18, 10);
  }
}

export function paintCrate(b: Brush, theme: LevelTheme, x: number, y: number): void {
  b.fill(theme.wall.shadow, 0.4); b.ellipse(x, y + 4, 40, 14);
  b.fill(theme.cover.crate); b.rect(x - 20, y - 36, 40, 36);
  b.fill(theme.cover.crateHi, 0.7); b.rect(x - 20, y - 36, 40, 6);
  b.fill(theme.cover.crateBand); b.rect(x - 20, y - 20, 40, 4); b.rect(x - 3, y - 36, 6, 36);
}

export function paintBarrel(b: Brush, theme: LevelTheme, x: number, y: number): void {
  b.fill(theme.wall.shadow, 0.4); b.ellipse(x, y + 4, 34, 12);
  b.fill(theme.cover.barrel); b.rect(x - 14, y - 38, 28, 38);
  b.fill(theme.cover.barrelBand); b.rect(x - 14, y - 28, 28, 4); b.rect(x - 14, y - 14, 28, 4);
}

export function paintPillar(b: Brush, theme: LevelTheme, x: number, y: number): void {
  b.fill(theme.wall.shadow, 0.45); b.ellipse(x, y + 6, 36, 14);
  b.fill(theme.cover.pillarFace); b.rect(x - 16, y - 52, 32, 52);
  b.fill(theme.cover.pillarTop); b.rect(x - 18, y - 60, 36, 12);
  b.fill(theme.wall.topHi, 0.5); b.rect(x - 16, y - 58, 32, 4);
  b.fill(theme.cover.pillarTrim); b.rect(x - 16, y - 8, 32, 8);
}

export function paintShop(b: Brush, theme: LevelTheme, room: Room): void {
  const left = (room.cx - 4) * TILE, top = room.y * TILE + 10;
  b.fill(theme.shop.shelf); b.rect(left, top, TILE * 8, 78);
  b.fill(theme.wall.topHi, 0.25); b.rect(left + 10, top + 10, TILE * 8 - 20, 18);
  b.fill(theme.shop.counter); b.rect(left + 12, top + 40, TILE * 8 - 24, 48);
  b.fill(theme.shop.counterTop); b.rect(left + 12, top + 34, TILE * 8 - 24, 12);
  b.glow(left + TILE * 4, top + 16, 56, theme.shop.lamp, 0.5);
  b.fill(theme.shop.lamp); b.circle(left + 36, top + 22, 8); b.circle(left + TILE * 8 - 36, top + 22, 8);
  b.fill(theme.fx.core, 0.8); b.circle(left + 36, top + 20, 3); b.circle(left + TILE * 8 - 36, top + 20, 3);
  for (let i = 0; i < 4; i++) {
    const px = (room.cx - 2 + i) * TILE + TILE / 2;
    const py = (room.cy + 1) * TILE + 8;
    b.glow(px, py, 36, theme.shop.glow, 0.55);
    b.fill(theme.shop.pedestal); b.rect(px - 20, py - 10, 40, 24);
    b.fill(theme.shop.counterTop); b.rect(px - 22, py - 16, 44, 8);
    b.fill(theme.shop.glow, 0.85); b.circle(px, py - 22, 7);
  }
}

export function paintNeonShot(b: Brush, color: number, core: number, x: number, y: number, angle: number, scale = 1): void {
  const tx = Math.cos(angle), ty = Math.sin(angle);
  b.glow(x, y, 20 * scale, color, 0.55);
  b.line(x - tx * 22 * scale, y - ty * 22 * scale, x, y, 0x0b1220, 10 * scale, 0.9);
  b.line(x - tx * 22 * scale, y - ty * 22 * scale, x, y, color, 6 * scale, 0.95);
  b.fill(0x0b1220); b.circle(x, y, 10 * scale);
  b.fill(color); b.circle(x, y, 8 * scale);
  b.fill(core); b.circle(x - 2 * scale, y - 2 * scale, 3.2 * scale);
}

export function paintSlash(b: Brush, color: number, core: number, x: number, y: number, aim: number, reach: number): void {
  const half = 1.05;
  const steps = 48;
  for (let i = 0; i <= steps; i++) {
    const a = aim - half + (i / steps) * half * 2;
    for (let r = reach * 0.58; r <= reach * 0.98; r += 3) {
      const px = x + Math.cos(a) * r;
      const py = y + Math.sin(a) * r;
      b.glow(px, py, 12, color, 0.16);
      b.fill(0x0b1220, 0.9); b.circle(px, py, 7);
      b.fill(color, 0.92); b.circle(px, py, 5.4);
    }
    const edge = reach * 0.99;
    b.fill(core, 1); b.circle(x + Math.cos(a) * edge, y + Math.sin(a) * edge, 2.6);
  }
}

/** Paint every cell of a dungeon onto a brush. Used by the game bake and the preview. */
export function paintDungeon(b: Brush, dungeon: Dungeon, theme: LevelTheme, seed: number, closedDoors: ReadonlySet<string> = new Set(), includeGates = true): void {
  const { width, height, cells } = dungeon;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const cell = cells[y]?.[x];
    if (cell === Cell.Wall) {
      if (!wallAt(dungeon, x, y + 1)) paintWallFace(b, theme, x, y);
      else paintWallTop(b, theme, x, y, seed);
    } else {
      paintFloorTile(b, theme, x, y, seed, cell === Cell.Water);
      paintDropShadow(b, theme, x, y, wallAt(dungeon, x, y - 1), wallAt(dungeon, x - 1, y));
    }
  }
  for (const room of dungeon.rooms) {
    for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
      if (!wallAt(dungeon, x, room.y - 1)) continue;
      if (Math.abs(x - room.cx) <= 2) continue;
      paintSconce(b, theme, x, room.y - 1);
    }
  }
  if (includeGates) for (const d of dungeon.doors) paintGate(b, theme, d.x, d.y, d.orient, closedDoors.has(`${d.x},${d.y}`));
  // Corridor chevrons: floor cells that sit outside every room.
  const inRoom = (x: number, y: number) => dungeon.rooms.some((r) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!isWalkable(cells[y]?.[x]) || inRoom(x, y)) continue;
    const h = isWalkable(cells[y]?.[x - 1]) || isWalkable(cells[y]?.[x + 1]);
    if (cellHash(x, y, seed) > 0.55) paintChevron(b, theme, x, y, h ? "h" : "v");
  }
}
