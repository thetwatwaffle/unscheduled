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

const floorAt = (d: Dungeon, x: number, y: number): boolean =>
  x >= 0 && y >= 0 && x < d.width && y < d.height && d.cells[y]?.[x] !== Cell.Wall;

const hex = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;

/** North-facing wall: floor sits directly south, and the cell is not a side wall beside a doorway. */
function northFace(d: Dungeon, x: number, y: number): boolean {
  if (!floorAt(d, x, y + 1)) return false;
  return !(floorAt(d, x - 1, y) || floorAt(d, x + 1, y));
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function inkRound(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 7): void {
  ctx.strokeStyle = "#0b1220";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  roundRect(ctx, x + 1.5, y + 1.5, w - 3, h - 3, r);
  ctx.stroke();
}

function gloss(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.fillStyle = "rgba(255,255,255,0.62)";
  ctx.beginPath();
  ctx.ellipse(x + w * 0.28, y + h * 0.22, Math.max(5, w * 0.16), Math.max(2.5, h * 0.08), -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.9)";
  ctx.beginPath();
  ctx.arc(x + w * 0.2, y + h * 0.16, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawNorthWall(
  ctx: CanvasRenderingContext2D,
  theme: LevelTheme | undefined,
  x: number,
  y: number,
): void {
  const px = x * TILE, py = y * TILE;
  ctx.fillStyle = hex(theme?.wall.top ?? 0xc8cdd6);
  roundRect(ctx, px + 1, py + 1, TILE - 2, 18, 6);
  ctx.fill();
  ctx.fillStyle = hex(theme?.wall.topHi ?? 0xe8ecf2);
  roundRect(ctx, px + 4, py + 3, TILE - 8, 6, 3);
  ctx.fill();
  ctx.fillStyle = hex(theme?.wall.face ?? 0x3a4254);
  ctx.fillRect(px + 1, py + 16, TILE - 2, TILE - 26);
  ctx.fillStyle = hex(theme?.wall.faceShade ?? 0x242a38);
  ctx.fillRect(px + 1, py + 16, 6, TILE - 26);
  ctx.fillStyle = hex(theme?.wall.mortar ?? 0x2c3344);
  ctx.fillRect(px + 8, py + 32, TILE - 16, 2);
  ctx.fillRect(px + 8, py + 44, TILE - 16, 2);
  ctx.fillStyle = hex(theme?.wall.trim ?? 0x1a1e28);
  roundRect(ctx, px + 1, py + TILE - 12, TILE - 2, 10, 4);
  ctx.fill();
  gloss(ctx, px, py, TILE, 22);
  inkRound(ctx, px, py, TILE, TILE, 8);
}

function drawSideWall(
  ctx: CanvasRenderingContext2D,
  theme: LevelTheme | undefined,
  x: number,
  y: number,
  west: boolean,
): void {
  const px = x * TILE, py = y * TILE;
  ctx.fillStyle = hex(theme?.wall.top ?? 0xb8bec8);
  roundRect(ctx, px + 1, py + 1, TILE - 2, TILE - 2, 8);
  ctx.fill();
  ctx.fillStyle = hex(theme?.wall.topHi ?? 0xe8ecf2);
  roundRect(ctx, px + 5, py + 4, TILE - 10, 7, 3);
  ctx.fill();
  ctx.fillStyle = hex(theme?.wall.face ?? 0x3a4254);
  if (west) ctx.fillRect(px + TILE - 15, py + 2, 13, TILE - 4);
  else ctx.fillRect(px + 2, py + 2, 13, TILE - 4);
  ctx.fillStyle = hex(theme?.wall.trim ?? 0x1a1e28);
  roundRect(ctx, px + 2, py + TILE - 8, TILE - 4, 6, 3);
  ctx.fill();
  gloss(ctx, px, py, TILE, TILE);
  inkRound(ctx, px, py, TILE, TILE, 8);
}

function drawSouthWall(
  ctx: CanvasRenderingContext2D,
  theme: LevelTheme | undefined,
  x: number,
  y: number,
): void {
  const px = x * TILE, py = y * TILE;
  ctx.fillStyle = hex(theme?.wall.top ?? 0xb8bec8);
  roundRect(ctx, px + 1, py + 1, TILE - 2, TILE - 2, 8);
  ctx.fill();
  ctx.fillStyle = hex(theme?.wall.topHi ?? 0xe8ecf2);
  roundRect(ctx, px + 4, py + 3, TILE - 8, 6, 3);
  ctx.fill();
  ctx.fillStyle = hex(theme?.wall.trim ?? 0x1a1e28);
  roundRect(ctx, px + 2, py + 2, TILE - 4, 6, 3);
  ctx.fill();
  gloss(ctx, px, py, TILE, TILE);
  inkRound(ctx, px, py, TILE, TILE, 8);
}

function drawBrightFloor(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  floor: AtlasFrame | undefined,
  theme: LevelTheme | undefined,
  x: number,
  y: number,
): void {
  const px = x * TILE, py = y * TILE;
  const checker = (x + y) % 2 === 0;
  ctx.fillStyle = hex(checker ? (theme?.floor.base ?? 0x2eb8b0) : (theme?.floor.alt ?? 0x3ecfc4));
  roundRect(ctx, px + 1, py + 1, TILE - 2, TILE - 2, 7);
  ctx.fill();
  if (floor) {
    ctx.save();
    roundRect(ctx, px + 2, py + 2, TILE - 4, TILE - 4, 6);
    ctx.clip();
    ctx.globalAlpha = 0.22;
    ctx.filter = "saturate(1.6) brightness(1.45)";
    drawFrame(ctx, image, floor, px, py, TILE, TILE);
    ctx.restore();
  }
  ctx.fillStyle = hex(theme?.floor.accent ?? 0xf3e2b0);
  ctx.globalAlpha = 0.34;
  roundRect(ctx, px + 7, py + 6, 12, 5, 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  gloss(ctx, px, py, TILE, TILE);
  ctx.strokeStyle = hex(theme?.floor.grout ?? 0x1a7d86);
  ctx.lineWidth = 2;
  roundRect(ctx, px + 2, py + 2, TILE - 4, TILE - 4, 6);
  ctx.stroke();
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
      if (northFace(dungeon, x, y)) drawNorthWall(ctx, theme, x, y);
      else if (floorAt(dungeon, x + 1, y)) drawSideWall(ctx, theme, x, y, true);
      else if (floorAt(dungeon, x - 1, y)) drawSideWall(ctx, theme, x, y, false);
      else drawSouthWall(ctx, theme, x, y);
    } else {
      const floor = frame(`floor_${Math.floor(cellHash(x, y, seed) * 4)}`) ?? frame("floor_0");
      drawBrightFloor(ctx, image, floor, theme, x, y);
    }
  }

  // Continuous drop shadows: north band stops at doorways; west/east get even inner contact shade.
  for (const room of dungeon.rooms) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (!wallAt(dungeon, x, room.y - 1)) continue;
      const px = x * TILE, py = room.y * TILE;
      const shade = ctx.createLinearGradient(px, py, px, py + 18);
      shade.addColorStop(0, "rgba(0,0,0,0.42)");
      shade.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = shade;
      ctx.fillRect(px, py, TILE, 18);
    }
    for (let y = room.y; y < room.y + room.h; y++) {
      if (wallAt(dungeon, room.x - 1, y)) {
        const px = room.x * TILE, py = y * TILE;
        const shade = ctx.createLinearGradient(px, py, px + 12, py);
        shade.addColorStop(0, "rgba(0,0,0,0.28)");
        shade.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = shade;
        ctx.fillRect(px, py, 12, TILE);
      }
      if (wallAt(dungeon, room.x + room.w, y)) {
        const px = (room.x + room.w) * TILE, py = y * TILE;
        const shade = ctx.createLinearGradient(px, py, px - 12, py);
        shade.addColorStop(0, "rgba(0,0,0,0.28)");
        shade.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = shade;
        ctx.fillRect(px - 12, py, 12, TILE);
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
        const warm = (theme?.light.glow ?? 0xffb03a) === 0x3ad4ff ? "rgba(80,220,255,0.5)" : "rgba(255,190,70,0.55)";
        glow.addColorStop(0, warm);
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
    const drawn = new Set<string>();
    for (const d of dungeon.doors) {
      if (!closedDoors.has(`${d.x},${d.y}`)) continue;
      if (d.orient === "v") {
        const top = dungeon.doors.find((o) => o.roomId === d.roomId && o.x === d.x && o.orient === "v" && o.y === d.y - 1);
        const y0 = top ? d.y - 1 : d.y;
        const key = `${d.x},${y0},v`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        drawFrame(ctx, image, gate, d.x * TILE - 6, y0 * TILE - 4, TILE + 12, TILE * 2 + 8);
        inkRound(ctx, d.x * TILE - 6, y0 * TILE - 4, TILE + 12, TILE * 2 + 8, 10);
        gloss(ctx, d.x * TILE - 6, y0 * TILE - 4, TILE + 12, 28);
      } else {
        const left = dungeon.doors.find((o) => o.roomId === d.roomId && o.y === d.y && o.orient === "h" && o.x === d.x - 1);
        const x0 = left ? d.x - 1 : d.x;
        const key = `${x0},${d.y},h`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        drawFrame(ctx, image, gate, x0 * TILE - 6, d.y * TILE - 10, TILE * 2 + 12, TILE + 16);
        inkRound(ctx, x0 * TILE - 6, d.y * TILE - 10, TILE * 2 + 12, TILE + 16, 10);
        gloss(ctx, x0 * TILE - 6, d.y * TILE - 10, TILE * 2 + 12, 24);
      }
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
  ctx.fillStyle = "rgba(11,18,32,0.28)";
  ctx.beginPath();
  ctx.ellipse(x + w / 2, y + h - 3, Math.max(10, w * 0.36), Math.max(4, h * 0.08), 0, 0, Math.PI * 2);
  ctx.fill();
  const pad = 3;
  const stamp = document.createElement("canvas");
  stamp.width = Math.ceil(w) + pad * 2;
  stamp.height = Math.ceil(h) + pad * 2;
  const sctx = stamp.getContext("2d");
  if (!sctx) {
    drawFrame(ctx, image, frame, x, y, w, h);
    return;
  }
  sctx.imageSmoothingEnabled = false;
  sctx.filter = "saturate(1.45) brightness(1.16) contrast(1.08)";
  drawFrame(sctx, image, frame, pad, pad, w, h);
  sctx.filter = "none";
  const ink = document.createElement("canvas");
  ink.width = stamp.width;
  ink.height = stamp.height;
  const ictx = ink.getContext("2d");
  if (ictx) {
    ictx.drawImage(stamp, 0, 0);
    ictx.globalCompositeOperation = "source-in";
    ictx.fillStyle = "#0b1220";
    ictx.fillRect(0, 0, ink.width, ink.height);
    for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
      ctx.drawImage(ink, x - pad + dx, y - pad + dy);
    }
  }
  ctx.drawImage(stamp, x - pad, y - pad);
  if (w >= 48) gloss(ctx, x, y, w, h);
}
