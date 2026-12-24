/**
 * 2.5D pixel-art painters for Breakfast Kitchen hazards and their floor FX.
 * Phaser-free so the preview and the live game share the same sprites.
 */
import { TILE } from "../config";
import { FLOOR_TRAPS, type WafflePhase } from "../breakfastHazards";
import { hazardFrame, hazardIdleFrame } from "../hazardAtlas";

/** Standing hazards match a 1-tile barrel: no taller than this, no wider than a tile. */
export const STANDING_HAZARD_H = 86;

let hazardAtlasImage: CanvasImageSource | null = null;

/** Preview and tests hand the decoded atlas here so hazards draw D2's sprites. */
export function bindHazardAtlas(image: CanvasImageSource | null): void {
  hazardAtlasImage = image;
}

const INK = "#0b1220";

function px(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function outline(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.strokeRect(Math.round(x) + 1, Math.round(y) + 1, Math.round(w) - 2, Math.round(h) - 2);
}

function shadow(ctx: CanvasRenderingContext2D, cx: number, foot: number, w: number): void {
  ctx.fillStyle = "rgba(0,0,0,0.34)";
  ctx.beginPath();
  ctx.ellipse(cx, foot - 3, w * 0.38, 6, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Standing hazards sit on the foot line and rise past the tile, matching low-cover overhang. */
export function paintBreakfastHazard(
  ctx: CanvasRenderingContext2D,
  name: string,
  left: number,
  foot: number,
  waffle: WafflePhase = "cool",
  time = 0,
  frameName = hazardIdleFrame(name),
): void {
  const cx = left + TILE / 2;
  const frame = hazardFrame(frameName) ?? hazardFrame(name);
  if (hazardAtlasImage && frame) {
    drawHazardSprite(ctx, hazardAtlasImage, frame, left, foot, name);
    if (frameName === hazardIdleFrame(name)) {
      paintHazardOverlay(ctx, name, left, foot, hazardDrawSize(name, frame), waffle, time);
    }
    return;
  }
  switch (name) {
    case "syrup_barrel_explosive":
      paintExplosiveBarrel(ctx, left, foot);
      return;
    case "syrup_barrel":
    case "syrup_barrel_regular":
      paintRegularBarrel(ctx, left, foot);
      return;
    case "espresso_tank":
      paintEspressoTank(ctx, left, foot, time);
      return;
    case "grease_fryer":
      paintFryer(ctx, left, foot, time);
      return;
    case "waffle_griddle_trap":
      paintWaffle(ctx, left, foot, waffle, time);
      return;
    case "toaster_mine":
      paintToaster(ctx, left, foot, time);
      return;
    case "whipped_cream_canister":
      paintCream(ctx, left, foot);
      return;
    default:
      shadow(ctx, cx, foot, TILE);
  }
}

function paintRegularBarrel(ctx: CanvasRenderingContext2D, left: number, foot: number): void {
  const tall = Math.round(TILE * 1.28);
  const top = foot - tall;
  shadow(ctx, left + TILE / 2, foot, TILE);
  px(ctx, left + 16, top + 16, 32, tall - 20, "#8a4a18");
  px(ctx, left + 18, top + 18, 28, 10, "#c4782a");
  px(ctx, left + 16, top + 36, 32, 5, "#6a3410");
  px(ctx, left + 16, top + 52, 32, 5, "#6a3410");
  px(ctx, left + 16, top + 66, 32, 5, "#6a3410");
  outline(ctx, left + 16, top + 16, 32, tall - 20);
}

function paintExplosiveBarrel(ctx: CanvasRenderingContext2D, left: number, foot: number): void {
  const tall = Math.round(TILE * 1.35);
  const top = foot - tall;
  shadow(ctx, left + TILE / 2, foot, TILE);
  px(ctx, left + 16, top + 18, 32, tall - 22, "#8a4a18");
  px(ctx, left + 18, top + 20, 28, 10, "#c4782a");
  px(ctx, left + 16, top + 34, 32, 8, "#ffb03a");
  px(ctx, left + 16, top + 36, 32, 3, "#fff1c2");
  px(ctx, left + 16, top + 50, 32, 5, "#6a3410");
  px(ctx, left + 16, top + 64, 32, 5, "#6a3410");
  px(ctx, left + 22, top + 44, 20, 4, "#ff7a1a");
  px(ctx, left + 28, top + 10, 8, 10, "#d9a15a");
  outline(ctx, left + 16, top + 18, 32, tall - 22);
}

function paintEspressoTank(ctx: CanvasRenderingContext2D, left: number, foot: number, time: number): void {
  const tall = Math.round(TILE * 1.35);
  const top = foot - tall;
  shadow(ctx, left + TILE / 2, foot, TILE);
  px(ctx, left + 18, top + 22, 28, tall - 28, "#c9a15a");
  px(ctx, left + 20, top + 24, 10, tall - 32, "#efe0b0");
  px(ctx, left + 18, top + 48, 28, 6, "#8a6a32");
  px(ctx, left + 28, top + 12, 8, 12, "#d8dde6");
  px(ctx, left + 26, top + 8, 12, 6, "#9aa3b2");
  const glow = 0.55 + Math.sin(time / 180) * 0.35;
  ctx.fillStyle = `rgba(255,48,48,${glow})`;
  ctx.beginPath();
  ctx.arc(left + 40, top + 34, 5, 0, Math.PI * 2);
  ctx.fill();
  px(ctx, left + 38, top + 32, 4, 4, "#ffefef");
  outline(ctx, left + 18, top + 22, 28, tall - 28);
}

function paintFryer(ctx: CanvasRenderingContext2D, left: number, foot: number, time: number): void {
  const tall = Math.round(TILE * 1.28);
  const top = foot - tall;
  shadow(ctx, left + TILE / 2, foot, TILE);
  px(ctx, left + 12, top + 28, 40, tall - 32, "#8b95a3");
  px(ctx, left + 14, top + 30, 36, 8, "#d5dde6");
  px(ctx, left + 16, top + 40, 32, 18, "#e0b03a");
  const bubble = Math.floor(time / 140) % 3;
  px(ctx, left + 20 + bubble * 6, top + 44, 4, 4, "#fff1a8");
  px(ctx, left + 30, top + 48, 3, 3, "#fff6c8");
  px(ctx, left + 12, foot - 10, 40, 6, "#5c6570");
  outline(ctx, left + 12, top + 28, 40, tall - 32);
}

function paintWaffle(ctx: CanvasRenderingContext2D, left: number, foot: number, phase: WafflePhase, time: number): void {
  const top = foot - TILE;
  const iron = phase === "cool" ? "#3a404c" : phase === "warn" ? "#8a5a22" : "#e07020";
  const glow = phase === "active" ? 0.55 + Math.sin(time / 90) * 0.25 : phase === "warn" ? 0.28 + Math.sin(time / 140) * 0.18 : 0.08;
  ctx.fillStyle = `rgba(255,140,40,${glow})`;
  ctx.beginPath();
  ctx.ellipse(left + TILE / 2, top + TILE / 2 + 4, 30, 18, 0, 0, Math.PI * 2);
  ctx.fill();
  px(ctx, left + 8, top + 14, 48, 40, iron);
  px(ctx, left + 10, top + 16, 44, 6, phase === "cool" ? "#5a6270" : "#ffd08a");
  ctx.strokeStyle = phase === "cool" ? "#1c212b" : "#ffb03a";
  ctx.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.moveTo(left + 12, top + 22 + i * 8);
    ctx.lineTo(left + 52, top + 22 + i * 8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(left + 16 + i * 10, top + 18);
    ctx.lineTo(left + 16 + i * 10, top + 50);
    ctx.stroke();
  }
  outline(ctx, left + 8, top + 14, 48, 40);
}

function paintToaster(ctx: CanvasRenderingContext2D, left: number, foot: number, time: number): void {
  const tall = 46;
  const top = foot - tall;
  shadow(ctx, left + TILE / 2, foot, 40);
  px(ctx, left + 14, top + 12, 36, 30, "#d5dde6");
  px(ctx, left + 16, top + 14, 32, 6, "#f4f7fb");
  px(ctx, left + 20, top + 22, 8, 12, "#2a3140");
  px(ctx, left + 36, top + 22, 8, 12, "#2a3140");
  const coil = 0.55 + Math.sin(time / 120) * 0.4;
  ctx.fillStyle = `rgba(255,60,40,${coil})`;
  ctx.fillRect(left + 21, top + 24, 6, 8);
  ctx.fillRect(left + 37, top + 24, 6, 8);
  px(ctx, left + 46, top + 20, 4, 10, "#9aa3b2");
  outline(ctx, left + 14, top + 12, 36, 30);
}

function paintCream(ctx: CanvasRenderingContext2D, left: number, foot: number): void {
  const tall = Math.round(TILE * 1.32);
  const top = foot - tall;
  shadow(ctx, left + TILE / 2, foot, 36);
  px(ctx, left + 22, top + 20, 20, tall - 26, "#f4f0ea");
  px(ctx, left + 22, top + 28, 20, 18, "#d62828");
  px(ctx, left + 24, top + 32, 16, 4, "#fff6f0");
  px(ctx, left + 28, top + 10, 8, 12, "#ece7df");
  px(ctx, left + 34, top + 8, 10, 5, "#c9c2b8");
  outline(ctx, left + 22, top + 20, 20, tall - 26);
}

/** Display size: floor traps fill one tile; standing hazards fit a barrel. Anim frames keep the idle scale so blasts overhang. */
export function hazardDrawSize(name: string, frame: { w: number; h: number }): { w: number; h: number } {
  if (FLOOR_TRAPS.has(name)) return { w: TILE, h: TILE };
  const idle = hazardFrame(hazardIdleFrame(name)) ?? frame;
  const scale = Math.min(TILE / idle.w, STANDING_HAZARD_H / idle.h);
  return { w: Math.round(frame.w * scale), h: Math.round(frame.h * scale) };
}

function drawHazardSprite(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  frame: { x: number; y: number; w: number; h: number },
  left: number,
  foot: number,
  name: string,
): void {
  const size = hazardDrawSize(name, frame);
  const dx = Math.round(left + (TILE - size.w) / 2);
  const floor = FLOOR_TRAPS.has(name);
  const dy = floor ? Math.round(foot - TILE) : Math.round(foot - size.h);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (!floor) {
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.ellipse(left + TILE / 2, foot - 3, Math.max(16, size.w * 0.32), 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.drawImage(image, frame.x, frame.y, frame.w, frame.h, dx, dy, size.w, size.h);
  ctx.restore();
}

/** Telegraph pulse, waffle heat glow, and a hit flash sit on top of the sprite. */
function paintHazardOverlay(
  ctx: CanvasRenderingContext2D,
  name: string,
  left: number,
  foot: number,
  frame: { w: number; h: number },
  waffle: WafflePhase,
  time: number,
): void {
  const dx = left + (TILE - frame.w) / 2;
  const dy = foot - frame.h;
  if (name === "waffle_griddle_trap" && waffle !== "cool") {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.fillStyle = waffle === "active" ? "rgba(255,120,32,0.38)" : "rgba(255,196,80,0.28)";
    ctx.fillRect(dx + 8, dy + 10, frame.w - 16, frame.h - 18);
    ctx.restore();
  }
  if (name === "espresso_tank" || name === "toaster_mine" || name === "syrup_barrel_explosive") {
    const pulse = 0.25 + Math.sin(time / 90) * 0.2;
    ctx.save();
    ctx.strokeStyle = `rgba(255,230,160,${pulse})`;
    ctx.lineWidth = 2;
    ctx.strokeRect(dx + 2, dy + 2, frame.w - 4, frame.h - 4);
    ctx.restore();
  }
}

export function paintHazardPatch(
  ctx: CanvasRenderingContext2D,
  kind: "maple" | "grease" | "fire" | "foam" | "steam",
  x: number,
  y: number,
  r: number,
  time = 0,
): void {
  ctx.save();
  if (kind === "maple") {
    ctx.fillStyle = "rgba(196,110,24,0.72)";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,176,58,0.55)";
    ctx.beginPath();
    ctx.ellipse(x - 8, y - 4, r * 0.45, r * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "grease") {
    ctx.fillStyle = "rgba(214,168,48,0.62)";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,230,140,0.4)";
    ctx.beginPath();
    ctx.ellipse(x + 6, y + 2, r * 0.35, r * 0.2, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "fire") {
    ctx.fillStyle = "rgba(255,90,24,0.55)";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    for (let i = 0; i < 5; i++) {
      const fx = x - r * 0.5 + i * (r * 0.25);
      const fy = y - 10 - Math.sin(time / 80 + i) * 8;
      ctx.fillStyle = i % 2 === 0 ? "#ffb03a" : "#ff5a18";
      ctx.fillRect(fx, fy, 6, 14);
    }
  } else if (kind === "foam") {
    ctx.fillStyle = "rgba(244,246,250,0.78)";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.64, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.arc(x - 10, y - 4, 10, 0, Math.PI * 2);
    ctx.arc(x + 8, y + 2, 12, 0, Math.PI * 2);
    ctx.arc(x, y - 8, 9, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.fillStyle = "rgba(230,236,242,0.35)";
    for (let i = 0; i < 6; i++) {
      const sy = y - 8 - ((time / 8 + i * 10) % 36);
      ctx.beginPath();
      ctx.ellipse(x - 16 + i * 7, sy, 7, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(255,90,70,0.7)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}
