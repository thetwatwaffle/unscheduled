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

const VOID = "#0d111a";
const VOID_ALT = "#10131e";
const CAP = "#2a3140";
const CAP_HI = "#4a5568";
const CAP_SHADE = "#1a2030";

function drawVoid(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  const px = x * TILE, py = y * TILE;
  ctx.fillStyle = (x + y) % 2 === 0 ? VOID : VOID_ALT;
  ctx.fillRect(px, py, TILE, TILE);
}

const CAP_H = 22;
const FACE_DROP = 28;
export const LOW_COVER_H = Math.round(TILE * 1.35);
export const HIGH_COVER_H = Math.round(TILE * 1.48);
export const HIGH_COVER = new Set(["counter_block", "cubicle_block", "stove", "printer", "espresso"]);

function wallMass(d: Dungeon, x: number, y: number): boolean {
  return wallAt(d, x, y) && rimWall(d, x, y);
}

function faceColors(theme: LevelTheme | undefined): { face: string; shade: string; grout: string; trim: string; neon: string } {
  const office = theme?.atlas === "office";
  const trim = theme?.palette ? hex(theme.palette.secondaryTrimColor) : office ? "#9eb4d4" : "#f0c36a";
  const neon = theme?.palette ? hex(theme.palette.neonEmissiveColor) : office ? "#3ad4ff" : "#ffb03a";
  return office
    ? { face: "#3d649e", shade: "#2a4674", grout: "#1a2c4c", trim, neon }
    : { face: "#3a8eaa", shade: "#2a6d86", grout: "#163848", trim, neon };
}

/** Connected 2.5D wall blocks: shared caps, south faces, and outlines only on exposed edges. */
function drawModularWalls(ctx: CanvasRenderingContext2D, dungeon: Dungeon, theme: LevelTheme | undefined): void {
  const colors = faceColors(theme);
  for (let y = 0; y < dungeon.height; y++) for (let x = 0; x < dungeon.width; x++) {
    if (!wallMass(dungeon, x, y)) continue;
    const px = x * TILE, py = y * TILE;
    const north = wallMass(dungeon, x, y - 1);
    const south = wallMass(dungeon, x, y + 1);
    const west = wallMass(dungeon, x - 1, y);
    const east = wallMass(dungeon, x + 1, y);
    ctx.fillStyle = CAP;
    ctx.fillRect(px, py, TILE, TILE);
    ctx.fillStyle = CAP_HI;
    ctx.fillRect(px + (west ? 0 : 3), py + (north ? 0 : 3), TILE - (west ? 0 : 3) - (east ? 0 : 3), 3);
    ctx.fillStyle = "rgba(255,255,255,0.05)";
    if (!west) ctx.fillRect(px + 8, py + 10, 1, TILE - 16);
    ctx.fillRect(px + 4, py + 16, TILE - 8, 1);
    ctx.strokeStyle = "#0b1220";
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (!north) { ctx.moveTo(px, py + 1); ctx.lineTo(px + TILE, py + 1); }
    if (!south) { ctx.moveTo(px, py + TILE - 1); ctx.lineTo(px + TILE, py + TILE - 1); }
    if (!west) { ctx.moveTo(px + 1, py); ctx.lineTo(px + 1, py + TILE); }
    if (!east) { ctx.moveTo(px + TILE - 1, py); ctx.lineTo(px + TILE - 1, py + TILE); }
    ctx.stroke();
  }

  for (let y = 0; y < dungeon.height; y++) for (let x = 0; x < dungeon.width; x++) {
    if (!wallMass(dungeon, x, y) || !floorAt(dungeon, x, y + 1)) continue;
    const px = x * TILE, py = y * TILE;
    const faceTop = py + CAP_H;
    const faceBot = py + TILE + FACE_DROP;
    ctx.fillStyle = colors.face;
    ctx.fillRect(px, faceTop, TILE, faceBot - faceTop);
    ctx.fillStyle = colors.shade;
    ctx.fillRect(px, faceTop, 5, faceBot - faceTop);
    ctx.fillStyle = colors.grout;
    for (let row = faceTop + 8; row < faceBot - 8; row += 8) ctx.fillRect(px + 6, row, TILE - 10, 1);
    ctx.fillStyle = colors.trim;
    ctx.fillRect(px, faceBot - 6, TILE, 4);
    ctx.fillStyle = "#0b1220";
    ctx.fillRect(px, faceBot - 2, TILE, 2);
    const shade = ctx.createLinearGradient(px, faceBot, px, faceBot + 14);
    shade.addColorStop(0, "rgba(0,0,0,0.38)");
    shade.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = shade;
    ctx.fillRect(px, faceBot, TILE, 14);
  }

  // Door jambs: wall tiles beside a doorway get a recessed steel edge.
  for (const door of dungeon.doors) {
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]] as const) {
      const x = door.x + dx, y = door.y + dy;
      if (!wallMass(dungeon, x, y)) continue;
      const px = x * TILE, py = y * TILE;
      ctx.fillStyle = "rgba(8,10,16,0.45)";
      if (dx !== 0) ctx.fillRect(dx < 0 ? px + TILE - 8 : px, py + 6, 8, TILE - 8);
      else ctx.fillRect(px + 6, dy < 0 ? py + TILE - 8 : py, TILE - 12, 8);
    }
  }
}

export const MODULAR_COVER = new Set(["island_block", "counter_block", "cubicle_desk", "cubicle_block"]);

function coverCells(dungeon: Dungeon): Set<string> {
  const cells = new Set<string>();
  for (const p of dungeon.props) {
    if (!MODULAR_COVER.has(p.name)) continue;
    const w = p.name === "island_block" || p.name === "cubicle_desk" ? 2 : 1;
    for (let i = 0; i < w; i++) cells.add(`${p.x + i},${p.y}`);
  }
  return cells;
}

/** One extruded cover tile. Shared edges stay open so neighbouring cover reads as one block. */
export function drawCoverTile(
  ctx: CanvasRenderingContext2D,
  cells: ReadonlySet<string>,
  x: number,
  y: number,
  theme: LevelTheme | undefined,
  ox = 0,
  oy = 0,
  high = false,
): void {
  const colors = faceColors(theme);
  const tall = high ? HIGH_COVER_H : LOW_COVER_H;
  const px = ox, py = oy + TILE - tall;
  const west = cells.has(`${x - 1},${y}`);
  const east = cells.has(`${x + 1},${y}`);
  const north = cells.has(`${x},${y - 1}`);
  const south = cells.has(`${x},${y + 1}`);
  ctx.fillStyle = "rgba(0,0,0,0.36)";
  ctx.fillRect(px + 3, oy + TILE - 2, TILE - 4, 12);
  const capTop = py + 2;
  const faceTop = py + Math.round(tall * 0.38);
  const bot = oy + TILE;
  const left = px + (west ? 0 : 1);
  const right = px + TILE - (east ? 0 : 1);
  ctx.fillStyle = CAP;
  ctx.fillRect(left, capTop, right - left, faceTop - capTop);
  ctx.fillStyle = CAP_HI;
  ctx.fillRect(left + 3, capTop + 3, right - left - 6, 3);
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.fillRect(left + 4, capTop + 12, right - left - 8, 1);
  ctx.fillStyle = colors.face;
  ctx.fillRect(left, faceTop, right - left, bot - faceTop - 6);
  ctx.fillStyle = colors.shade;
  if (!west) ctx.fillRect(left, faceTop, 5, bot - faceTop - 6);
  ctx.fillStyle = colors.grout;
  ctx.fillRect(left + 6, faceTop + 8, right - left - 10, 1);
  ctx.fillStyle = colors.trim;
  ctx.fillRect(left, bot - 8, right - left, 4);
  ctx.fillStyle = colors.neon;
  ctx.globalAlpha = 0.55;
  ctx.fillRect(left + 2, bot - 3, right - left - 4, 2);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = "#0b1220";
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (!north) { ctx.moveTo(left, capTop); ctx.lineTo(right, capTop); }
  if (!south) { ctx.moveTo(left, bot - 2); ctx.lineTo(right, bot - 2); }
  if (!west) { ctx.moveTo(left, capTop); ctx.lineTo(left, bot - 2); }
  if (!east) { ctx.moveTo(right, capTop); ctx.lineTo(right, bot - 2); }
  ctx.stroke();
}

export function drawModularCover(ctx: CanvasRenderingContext2D, dungeon: Dungeon, theme: LevelTheme | undefined): void {
  const cells = coverCells(dungeon);
  const ordered = [...cells].map((key) => key.split(",").map(Number) as [number, number]).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [x, y] of ordered) {
    const high = dungeon.props.some((p) => (p.name === "counter_block" || p.name === "cubicle_block") && p.y === y && x >= p.x && x < p.x + 1);
    drawCoverTile(ctx, cells, x, y, theme, x * TILE, y * TILE, high);
  }
}

/** South rim caps drawn after actors so a foreground wall can overlap whoever stands behind it. */
export function drawSouthCaps(ctx: CanvasRenderingContext2D, dungeon: Dungeon): void {
  for (const room of dungeon.rooms) {
    const y = room.y + room.h;
    for (let x = room.x - 1; x <= room.x + room.w; x++) {
      if (!wallMass(dungeon, x, y)) continue;
      const px = x * TILE, py = y * TILE - 10;
      ctx.fillStyle = CAP;
      ctx.fillRect(px, py, TILE, 22);
      ctx.fillStyle = CAP_HI;
      ctx.fillRect(px + 3, py + 3, TILE - 6, 3);
      ctx.strokeStyle = "#0b1220";
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, TILE - 2, 20);
    }
  }
}

/** A wall tile frames a room when any neighbour, including a corner, is floor. */
function rimWall(d: Dungeon, x: number, y: number): boolean {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    if (dx === 0 && dy === 0) continue;
    if (floorAt(d, x + dx, y + dy)) return true;
  }
  return false;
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
  ctx.fillRect(px, py, TILE, TILE);
  if (floor) {
    ctx.save();
    ctx.globalAlpha = 0.22;
    drawFrame(ctx, image, floor, px, py, TILE, TILE);
    ctx.restore();
  }
  ctx.fillStyle = hex(theme?.floor.accent ?? 0xf3e2b0);
  ctx.globalAlpha = 0.28;
  ctx.fillRect(px + 6, py + 6, 10, 4);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = hex(theme?.floor.grout ?? 0x1a7d86);
  ctx.lineWidth = 2;
  ctx.strokeRect(px + 1, py + 1, TILE - 2, TILE - 2);
}

function occupied(dungeon: Dungeon): Set<string> {
  const taken = new Set<string>();
  for (const p of dungeon.props) {
    if (p.layer !== "object") continue;
    taken.add(`${p.x},${p.y}`);
    taken.add(`${p.x + 1},${p.y}`);
  }
  return taken;
}

function drawFloorDecals(ctx: CanvasRenderingContext2D, dungeon: Dungeon, seed: number, theme: LevelTheme | undefined): void {
  const kitchen = theme?.atlas !== "office";
  const taken = occupied(dungeon);
  const open = (x: number, y: number) => floorAt(dungeon, x, y) && !taken.has(`${x},${y}`);

  for (const room of dungeon.rooms) {
    if (room.type === "boss" && room.w === 14 && room.h === 16) {
      const x0 = (room.x + 5) * TILE;
      const y0 = (room.y + 1) * TILE;
      const w = 4 * TILE;
      const h = (room.h - 3) * TILE;
      ctx.fillStyle = kitchen ? "rgba(122, 36, 48, 0.42)" : "rgba(28, 42, 74, 0.46)";
      ctx.fillRect(x0 + 6, y0, w - 12, h);
      ctx.strokeStyle = kitchen ? "rgba(212, 168, 74, 0.7)" : "rgba(154, 196, 220, 0.55)";
      ctx.lineWidth = 3;
      ctx.strokeRect(x0 + 8, y0 + 2, w - 16, h - 4);
      ctx.fillStyle = kitchen ? "rgba(212, 168, 74, 0.28)" : "rgba(180, 210, 230, 0.22)";
      for (let y = y0 + 16; y < y0 + h - 12; y += 28) ctx.fillRect(x0 + w / 2 - 3, y, 6, 10);
    }

    for (const door of dungeon.doors.filter((d) => d.roomId === room.id)) {
      const ix = door.orient === "v" ? (door.x < room.x ? room.x : room.x + room.w - 1) : door.x;
      const iy = door.orient === "h" ? (door.y < room.y ? room.y : room.y + room.h - 1) : door.y;
      if (!open(ix, iy)) continue;
      ctx.fillStyle = kitchen ? "rgba(90, 48, 36, 0.28)" : "rgba(36, 52, 78, 0.32)";
      ctx.fillRect(ix * TILE + 10, iy * TILE + 14, TILE - 20, TILE - 24);
    }

    for (const p of dungeon.props) {
      if (p.roomId !== room.id) continue;
      if (p.name !== "stove" && p.name !== "espresso" && p.name !== "island_block" && p.name !== "printer" && p.name !== "cubicle_desk") continue;
      const fx = p.x, fy = p.y + 1;
      if (!open(fx, fy)) continue;
      ctx.fillStyle = kitchen ? "rgba(48, 56, 64, 0.28)" : "rgba(32, 44, 68, 0.3)";
      ctx.fillRect(fx * TILE + 8, fy * TILE + 18, TILE - 16, 22);
    }

    for (let y = room.y + 1; y < room.y + room.h - 1; y++) for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
      if (!open(x, y)) continue;
      const h = cellHash(x, y, seed + room.id * 17);
      const px = x * TILE, py = y * TILE;
      if (h > 0.93) {
        ctx.strokeStyle = kitchen ? "rgba(20, 70, 74, 0.45)" : "rgba(24, 48, 78, 0.4)";
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 18, py + 18, 28, 22);
        ctx.beginPath();
        ctx.moveTo(px + 22, py + 24);
        ctx.lineTo(px + 42, py + 24);
        ctx.moveTo(px + 22, py + 30);
        ctx.lineTo(px + 42, py + 30);
        ctx.stroke();
      } else if (h > 0.88) {
        ctx.strokeStyle = "rgba(16, 40, 48, 0.28)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(px + 12, py + 40);
        ctx.lineTo(px + 28, py + 22);
        ctx.lineTo(px + 36, py + 34);
        ctx.stroke();
      } else if (h > 0.84) {
        ctx.fillStyle = kitchen ? "rgba(120, 62, 28, 0.22)" : "rgba(70, 48, 32, 0.2)";
        ctx.beginPath();
        ctx.ellipse(px + 32, py + 36, 10, 6, 0.4, 0, Math.PI * 2);
        ctx.fill();
      } else if (!kitchen && h > 0.8) {
        ctx.fillStyle = "rgba(230, 236, 242, 0.28)";
        ctx.fillRect(px + 20, py + 28, 16, 12);
        ctx.fillStyle = "rgba(40, 52, 70, 0.25)";
        ctx.fillRect(px + 23, py + 32, 10, 1);
      }
    }
  }
}

function drawDoorRecesses(ctx: CanvasRenderingContext2D, dungeon: Dungeon): void {
  for (const door of dungeon.doors) {
    const px = door.x * TILE, py = door.y * TILE;
    ctx.fillStyle = "rgba(8, 10, 16, 0.35)";
    ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = "#0b1220";
    ctx.lineWidth = 2;
    ctx.strokeRect(px + 2, py + 2, TILE - 4, TILE - 4);
  }
}

function drawWallFaces(ctx: CanvasRenderingContext2D, dungeon: Dungeon, seed: number, theme: LevelTheme | undefined): void {
  const kitchen = theme?.atlas !== "office";
  for (const room of dungeon.rooms) {
    const sconces = new Set<number>();
    for (const p of dungeon.props) if (p.roomId === room.id && p.name === "sconce") sconces.add(p.x);
    for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
      if (!wallAt(dungeon, x, room.y - 1) || Math.abs(x - room.cx) <= 2) continue;
      sconces.add(x);
    }
    const spots = [room.x + 1, room.x + 3, room.x + room.w - 4, room.x + room.w - 2];
    spots.forEach((x, i) => {
      if (!northFace(dungeon, x, room.y - 1) || sconces.has(x)) return;
      if (cellHash(x, room.y, seed) < 0.15 && i > 1) return;
      const px = x * TILE, py = (room.y - 1) * TILE;
      const kind = (i + room.id) % 3;
      if (kind === 0) {
        ctx.fillStyle = "#d8dee8";
        ctx.beginPath();
        ctx.arc(px + 32, py + 36, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#0b1220";
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(px + 32, py + 36);
        ctx.lineTo(px + 32, py + 30);
        ctx.moveTo(px + 32, py + 36);
        ctx.lineTo(px + 37, py + 38);
        ctx.stroke();
      } else if (kind === 1) {
        ctx.fillStyle = "#1a2230";
        ctx.fillRect(px + 16, py + 28, 32, 16);
        ctx.strokeStyle = "#8aa0b4";
        ctx.lineWidth = 1;
        for (let s = 0; s < 3; s++) {
          ctx.beginPath();
          ctx.moveTo(px + 20, py + 32 + s * 4);
          ctx.lineTo(px + 44, py + 32 + s * 4);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = kitchen ? "#3a2a22" : "#e8eef6";
        ctx.fillRect(px + 14, py + 26, 36, 22);
        ctx.strokeStyle = "#0b1220";
        ctx.lineWidth = 2;
        ctx.strokeRect(px + 14, py + 26, 36, 22);
        ctx.fillStyle = kitchen ? "#f3e2b0" : "#3a4a64";
        ctx.fillRect(px + 18, py + 32, 28, 2);
        ctx.fillRect(px + 18, py + 38, 20, 2);
      }
    });
  }
}

function drawVignette(ctx: CanvasRenderingContext2D, dungeon: Dungeon): void {
  for (const room of dungeon.rooms) {
    const corners: [number, number][] = [
      [room.x, room.y],
      [room.x + room.w - 1, room.y],
      [room.x, room.y + room.h - 1],
      [room.x + room.w - 1, room.y + room.h - 1],
    ];
    for (const [x, y] of corners) {
      const cx = x * TILE + TILE / 2, cy = y * TILE + TILE / 2;
      const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, TILE * 2.2);
      g.addColorStop(0, "rgba(6, 8, 14, 0.28)");
      g.addColorStop(1, "rgba(6, 8, 14, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(cx - TILE * 2.2, cy - TILE * 2.2, TILE * 4.4, TILE * 4.4);
    }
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
  /** World-pixel area this canvas shows: floor tiles outside it are skipped. Left out = the whole map. */
  view?: { x: number; y: number; w: number; h: number },
  /** Blend pixels when the map is painted smaller than drawn (phones). */
  smooth = false,
): void {
  const frame = (name: string): AtlasFrame | undefined => atlas.frames[name];
  ctx.imageSmoothingEnabled = smooth;
  const x0 = view ? Math.max(0, Math.floor(view.x / TILE) - 1) : 0;
  const y0 = view ? Math.max(0, Math.floor(view.y / TILE) - 1) : 0;
  const x1 = view ? Math.min(dungeon.width, Math.ceil((view.x + view.w) / TILE) + 1) : dungeon.width;
  const y1 = view ? Math.min(dungeon.height, Math.ceil((view.y + view.h) / TILE) + 1) : dungeon.height;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
    const cell = dungeon.cells[y]?.[x];
    const px = x * TILE, py = y * TILE;
    if (cell === Cell.Wall) {
      drawVoid(ctx, x, y);
    } else {
      const floor = frame(`floor_${Math.floor(cellHash(x, y, seed) * 4)}`) ?? frame("floor_0");
      drawBrightFloor(ctx, image, floor, theme, x, y);
    }
  }

  drawModularWalls(ctx, dungeon, theme);
  drawFloorDecals(ctx, dungeon, seed, theme);
  drawDoorRecesses(ctx, dungeon);

  // Continuous drop shadows: north band stops at doorways; west/east get even inner contact shade.
  for (const room of dungeon.rooms) {
    for (let x = room.x; x < room.x + room.w; x++) {
      if (!wallAt(dungeon, x, room.y - 1)) continue;
      const px = x * TILE, py = room.y * TILE;
      const shade = ctx.createLinearGradient(px, py, px, py + 22);
      shade.addColorStop(0, "rgba(0,0,0,0.5)");
      shade.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = shade;
      ctx.fillRect(px, py, TILE, 22);
    }
    for (let y = room.y; y < room.y + room.h; y++) {
      if (wallAt(dungeon, room.x - 1, y)) {
        const px = room.x * TILE, py = y * TILE;
        const shade = ctx.createLinearGradient(px, py, px + 12, py);
        shade.addColorStop(0, "rgba(0,0,0,0.28)");
        shade.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = shade;
        ctx.fillRect(px, py, 16, TILE);
      }
      if (wallAt(dungeon, room.x + room.w, y)) {
        const px = (room.x + room.w) * TILE, py = y * TILE;
        const shade = ctx.createLinearGradient(px, py, px - 12, py);
        shade.addColorStop(0, "rgba(0,0,0,0.28)");
        shade.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = shade;
        ctx.fillRect(px - 16, py, 16, TILE);
      }
    }
  }

  const sconce = frame("sconce");
  if (sconce) {
    const paintSconce = (x: number, wallY: number) => {
      const cx = x * TILE + TILE / 2, cy = wallY * TILE + 28;
      const glow = ctx.createRadialGradient(cx, cy + 10, 0, cx, cy + 10, 52);
      const warm = (theme?.light.glow ?? 0xffb03a) === 0x3ad4ff ? "rgba(80,220,255,0.5)" : "rgba(255,190,70,0.55)";
      glow.addColorStop(0, warm);
      glow.addColorStop(1, "rgba(255,180,80,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy + 10, 52, 0, Math.PI * 2);
      ctx.fill();
      drawFrame(ctx, image, sconce, cx - 18, cy - 28, 36, 44);
      // Light pool on the floor tile just south of the sconce.
      const pool = ctx.createRadialGradient(cx, (wallY + 1) * TILE + 18, 4, cx, (wallY + 1) * TILE + 18, 46);
      pool.addColorStop(0, warm);
      pool.addColorStop(1, "rgba(255,180,80,0)");
      ctx.fillStyle = pool;
      ctx.beginPath();
      ctx.ellipse(cx, (wallY + 1) * TILE + 22, 40, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    };
    for (const room of dungeon.rooms) {
      const authored = dungeon.props.filter((p) => p.roomId === room.id && p.name === "sconce");
      if (authored.length > 0) {
        for (const lamp of authored) paintSconce(lamp.x, lamp.y);
        continue;
      }
      for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
        if (!wallAt(dungeon, x, room.y - 1) || Math.abs(x - room.cx) <= 2) continue;
        paintSconce(x, room.y - 1);
      }
    }
  }

  drawWallFaces(ctx, dungeon, seed, theme);
  drawVignette(ctx, dungeon);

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
      } else {
        const left = dungeon.doors.find((o) => o.roomId === d.roomId && o.y === d.y && o.orient === "h" && o.x === d.x - 1);
        const x0 = left ? d.x - 1 : d.x;
        const key = `${x0},${d.y},h`;
        if (drawn.has(key)) continue;
        drawn.add(key);
        drawFrame(ctx, image, gate, x0 * TILE - 6, d.y * TILE - 10, TILE * 2 + 12, TILE + 16);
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
  drawFrame(sctx, image, frame, pad, pad, w, h);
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
}
