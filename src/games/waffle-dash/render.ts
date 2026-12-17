// Canvas 2D artwork (the second track's art lives in render-internet.ts), with a temporary preview-only Kryptic sprite experiment.
import { DEFAULT_CHARACTER_ID } from "./characters";
import { drawKrypticSprite } from "./kryptic-sprites";
import { drawCrusaderSprite, drawOutfitSprite, drawWaffleSprite } from "./waffle-sprites";
import { lookId, parseLookId } from "./outfits";
import { CHARACTER_PAINTERS } from "./painters";
import { outfitPainter } from "./outfit-painters";
import { forkExtension, forkWarning, mulberry32, type CourseObj, type ObjKind } from "./course";
import {
  invincibleLeft,
  isBlinking,
  isBoosting,
  isInvincible,
  isSlipping,
  isStunned,
  type GameState,
} from "./engine";
import { getTrack, HALF_W, newTrackPoint, sampleTrack, type Track } from "./track";
import { INTERNET_TRACK_ID } from "./tracks";
import {
  drawBinaryDrift,
  drawBolt,
  drawErrorPopup,
  drawLiveWire,
  drawNetCenter,
  drawNetDecor,
  drawNetIcon,
  drawNetLane,
  drawNetStartLine,
  drawUsb,
  drawVirus,
  makeCircuit,
  NET,
  NET_DECOR_ORDER,
  NET_DECOR_SIZE,
  type NetDecorKind,
} from "./render-internet";

const TAU = Math.PI * 2;
/** Seconds of invincibility left at which the glow starts to stutter as a warning. */
export const INV_WARNING = 0.8;
export const DISPLAY_FONT = '"Lilita One", "Nunito", system-ui, sans-serif';
/** Vertical position of the runner on screen, as a fraction of the canvas height. */
export const PLAYER_Y = 0.76;

export const viewScale = (w: number, h: number) => Math.min(w / 440, h / 700);

// ---------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------
function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}
function ell(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function fillStroke(ctx: CanvasRenderingContext2D, fill: string, stroke?: string, lw = 3) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}
const OUTLINE = "#4a2a14";

/**
 * The game is lit from the upper left of the screen. The camera turns with the track, so anything
 * drawn in table coordinates asks here where "down and to the right on screen" currently points.
 * `angle` is the track heading at the runner; (sx, sy) is the offset wanted on screen.
 */
export function lightOffset(angle: number, sx: number, sy: number, out: { x: number; y: number }) {
  const phi = Math.PI / 2 + angle;
  const c = Math.cos(phi);
  const k = Math.sin(phi);
  out.x = sx * c - sy * k;
  out.y = sx * k + sy * c;
  return out;
}

// ---------------------------------------------------------------------------------------
// The waffle runner
// ---------------------------------------------------------------------------------------
export type Mood = "happy" | "boost" | "sticky" | "dizzy" | "ouch";

export interface WaffleOpts {
  x: number;
  y: number;
  /** Half-width of the body in pixels. */
  size: number;
  /** Gait phase in radians; one full turn is two steps. */
  run: number;
  /** 0 standing still, 1 full running stride, a little over 1 when sprinting. */
  stride: number;
  sx: number;
  sy: number;
  tilt: number;
  spin: number;
  mood: Mood;
  glow: number;
  time: number;
  look: number;
  /** Screen-space heading in radians; absent = front-facing portrait. */
  facing?: number;
}

const GOLD = "#f9c357";
const GOLD_EDGE = "#a55d16";

/** Front-view running sneaker; (x, y) is the middle of the sole's underside. */
function sneaker(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s, s);
  ctx.translate(0, -7);
  ctx.beginPath();
  ctx.moveTo(-8, 3);
  ctx.quadraticCurveTo(-9.5, -9, 0, -9.5);
  ctx.quadraticCurveTo(9.5, -9, 8, 3);
  ctx.closePath();
  fillStroke(ctx, "#e5383b", OUTLINE, 2.2);
  ctx.fillStyle = "rgba(255,255,255,0.4)";
  ell(ctx, -4.6, -4.4, 2.3, 1.2, -0.7);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-6.6, 2);
  ctx.quadraticCurveTo(0, -4.5, 6.6, 2);
  ctx.closePath();
  ctx.fillStyle = "#fffdf6";
  ctx.fill();
  ctx.strokeStyle = "#ffd23f";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-3.6, -5.6);
  ctx.lineTo(3.6, -5.6);
  ctx.stroke();
  rr(ctx, -9.5, 1.5, 19, 5.5, 2.75);
  fillStroke(ctx, "#fffdf6", OUTLINE, 2.2);
  ctx.restore();
}

/** A bendy outlined arm or leg from (x0, y0) to (x1, y1), bowed through (cx, cy). */
function limb(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  width: number,
) {
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.strokeStyle = GOLD_EDGE;
  ctx.lineWidth = width + 4.6;
  ctx.stroke();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = width;
  ctx.stroke();
  // a rounded limb: shaded along its lower right, lit along its upper left
  ctx.save();
  ctx.translate(0.9, 1.1);
  ctx.strokeStyle = "rgba(190,110,20,0.35)";
  ctx.lineWidth = width * 0.55;
  ctx.stroke();
  ctx.translate(-2, -2.3);
  ctx.strokeStyle = "rgba(255,244,200,0.75)";
  ctx.lineWidth = width * 0.3;
  ctx.stroke();
  ctx.restore();
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export type RunnerPainter = (ctx: CanvasRenderingContext2D, o: WaffleOpts) => void;

/**
 * One painter per playable character id. Each takes the same pose options, so a new look plugs
 * into the race, the lobby and the results without touching the engine.
 */
const PAINTERS: Record<string, RunnerPainter> = {
  ...CHARACTER_PAINTERS,
  [DEFAULT_CHARACTER_ID]: (ctx, o) => drawWaffle(ctx, o),
  crusader: (ctx, o) => { drawCrusaderSprite(ctx, o); },
};

export const hasRunnerPainter = (characterId: string) => Object.hasOwn(PAINTERS, characterId);

/** Draws the chosen look (a character id, or "character@outfit"); an unknown id falls back to the classic waffle. */
export function drawRunner(ctx: CanvasRenderingContext2D, look: string, o: WaffleOpts) {
  const { characterId, outfitId } = parseLookId(look);
  if (outfitId && drawOutfitSprite(ctx, lookId(characterId, outfitId), o)) return;
  const dressed = outfitId ? outfitPainter(characterId, outfitId) : undefined;
  if (dressed) return dressed(ctx, o);
  if (characterId === "kryptic" && drawKrypticSprite(ctx, o)) return;
  (PAINTERS[characterId] ?? drawWaffle)(ctx, o);
}

export function drawWaffle(ctx: CanvasRenderingContext2D, o: WaffleOpts) {
  if (drawWaffleSprite(ctx, o)) return;
  ctx.save();
  ctx.translate(o.x, o.y);
  const u = o.size / 30;
  ctx.scale(u, u);

  const hit = o.mood === "ouch";
  const stride = hit ? 0 : Math.max(0, Math.min(1.25, o.stride));
  const going = Math.min(1, stride);
  const sL = Math.sin(o.run);
  const breathe = Math.sin(o.time * 2.6) * (1 - going);
  // The body rises between foot plants and settles as each foot lands.
  const hop = Math.abs(sL) * 4.5 * stride + breathe * 0.9;

  if (o.glow > 0) {
    const pulse = 0.75 + 0.25 * Math.sin(o.time * 14);
    const g = ctx.createRadialGradient(0, 4, 18, 0, 4, 78);
    g.addColorStop(0, `rgba(255,236,120,${0.95 * o.glow})`);
    g.addColorStop(0.55, `rgba(255,170,40,${0.55 * o.glow * pulse})`);
    g.addColorStop(1, "rgba(255,150,30,0)");
    ctx.fillStyle = g;
    circle(ctx, 0, 4, 78);
    ctx.fill();
    ctx.fillStyle = `rgba(255,255,255,${0.9 * o.glow})`;
    for (let i = 0; i < 6; i++) {
      const a = o.time * 3 + (i * TAU) / 6;
      const r = 54 + 6 * Math.sin(o.time * 9 + i);
      star(ctx, Math.cos(a) * r, 4 + Math.sin(a) * r, 6, 4);
      ctx.fill();
    }
  }

  // ground shadow tightens while the runner is airborne
  const sh = 1 - hop * 0.04;
  // a wide soft shadow thrown down and to the right, and a darker core where the feet touch
  ctx.fillStyle = "rgba(70,35,10,0.17)";
  ell(ctx, 5, 42, 31 * sh, 8.5 * sh);
  ctx.fill();
  ctx.fillStyle = "rgba(70,35,10,0.3)";
  ell(ctx, 1, 40.5, 20 * sh, 4.8 * sh);
  ctx.fill();

  ctx.rotate(o.tilt + o.spin + sL * 0.05 * stride);
  ctx.scale(o.sx, o.sy);

  const by = -hop;
  const hipY = by + 24;

  // legs: one foot lifts and swings through in front of the body while the other plants and pushes back
  const leg = (side: number, front: boolean) => {
    const swing = side === -1 ? sL : -sL;
    const lift = Math.max(0, swing) * stride;
    if (lift > 0.3 !== front) return;
    const back = Math.max(0, -swing) * stride;
    const footX = side * (12 + 5 * lift);
    const footY = 40 - 15 * lift - 3 * back;
    const s = 1 + 0.22 * lift - 0.1 * back;
    limb(ctx, side * 11, hipY, side * (14 + 9 * lift), (hipY + footY) / 2 - 2 * lift, footX, footY - 8 * s, 6.5);
    sneaker(ctx, footX, footY, s, side * 0.32 * lift);
  };
  leg(-1, false);
  leg(1, false);

  // arms pump opposite to the legs; a forward fist is drawn over the body
  const arm = (side: number, front: boolean) => {
    const a = (side === -1 ? -sL : sL) * stride;
    if (!hit && a > 0.05 !== front) return;
    if (hit && !front) return;
    const sx0 = side * 26;
    const sy0 = by + 7;
    let hx = side * mix(33, 37 - 8 * Math.max(0, a), going);
    let hy = by + mix(18, 8 - 16 * a, going);
    let ex = side * 43;
    let ey = (sy0 + hy) / 2 + 5;
    if (hit) {
      hx = side * 39;
      hy = by - 25 + Math.sin(o.time * 30 + side) * 1.5;
      ex = side * 45;
      ey = by - 5;
    }
    limb(ctx, sx0, sy0, ex, ey, hx, hy, 6);
    circle(ctx, hx, hy, 5.8 * (1 + 0.16 * Math.max(0, a)));
    fillStroke(ctx, "#ffd76a", GOLD_EDGE, 2.4);
    ctx.fillStyle = "rgba(255,250,225,0.7)";
    circle(ctx, hx - 1.9, hy - 2, 1.9);
    ctx.fill();
  };
  arm(-1, false);
  arm(1, false);

  // body, squashing a touch on every foot plant
  ctx.save();
  const gait = 0.035 * Math.cos(o.run * 2) * stride + 0.012 * breathe;
  ctx.translate(0, by + 28);
  ctx.scale(1 + gait, 1 - gait);
  ctx.translate(0, -28);

  // sweatband tails flutter behind the knot
  const flutter = Math.sin(o.time * 13) * (0.12 + 0.2 * going);
  for (const k of [0, 1]) {
    ctx.save();
    ctx.translate(-29, -18.5);
    ctx.rotate(-0.5 + k * 0.75 + flutter * (k === 0 ? 1 : -0.7));
    ctx.beginPath();
    ctx.moveTo(0, -2);
    ctx.lineTo(-13, -4);
    ctx.lineTo(-11, 0.5);
    ctx.lineTo(-13.5, 3.5);
    ctx.lineTo(0, 2);
    ctx.closePath();
    fillStroke(ctx, "#e5383b", OUTLINE, 2);
    ctx.restore();
  }

  // the waffle is a thick slab seen a little from above: its browned side shows below and to the right
  rr(ctx, -26.5, -23, 56, 56, 13);
  fillStroke(ctx, "#c47b1d", GOLD_EDGE, 3.5);
  const bodyFill = ctx.createLinearGradient(-26, -28, 22, 28);
  bodyFill.addColorStop(0, "#ffe391");
  bodyFill.addColorStop(0.5, "#fbc656");
  bodyFill.addColorStop(1, "#f0a334");
  rr(ctx, -28, -28, 56, 56, 13);
  ctx.fillStyle = bodyFill;
  ctx.fill();
  ctx.strokeStyle = GOLD_EDGE;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  // rounded bevel: warm light along the top and left rim, shade along the bottom and right
  ctx.lineCap = "round";
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,250,225,0.75)";
  ctx.beginPath();
  ctx.moveTo(-24.6, 16);
  ctx.lineTo(-24.6, -16);
  ctx.quadraticCurveTo(-24.6, -24.6, -16, -24.6);
  ctx.lineTo(15, -24.6);
  ctx.stroke();
  ctx.strokeStyle = "rgba(165,93,22,0.3)";
  ctx.beginPath();
  ctx.moveTo(24.6, -15);
  ctx.lineTo(24.6, 16);
  ctx.quadraticCurveTo(24.6, 24.6, 16, 24.6);
  ctx.lineTo(-15, 24.6);
  ctx.stroke();
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const px = -23.5 + i * 17;
      const py = -23.5 + j * 17;
      rr(ctx, px, py, 13, 13, 3.5);
      ctx.fillStyle = "#c57a22";
      ctx.fill();
      // the pocket's floor: in shadow under its top-left walls, lit toward the lower right
      rr(ctx, px + 3.2, py + 3.6, 9.4, 9, 2.5);
      ctx.fillStyle = "#de9a38";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#a35f18";
      ctx.beginPath();
      ctx.moveTo(px + 1.5, py + 11.5);
      ctx.lineTo(px + 1.5, py + 1.5);
      ctx.lineTo(px + 11.5, py + 1.5);
      ctx.stroke();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "#ffe69a";
      ctx.beginPath();
      ctx.moveTo(px + 3, py + 12);
      ctx.lineTo(px + 12, py + 12);
      ctx.lineTo(px + 12, py + 3);
      ctx.stroke();
    }
  }

  // sweatband
  rr(ctx, -29.5, -23, 59, 8.6, 3);
  fillStroke(ctx, "#e5383b", OUTLINE, 2);
  ctx.strokeStyle = "#fffdf6";
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(-26, -18.7);
  ctx.lineTo(26, -18.7);
  ctx.stroke();
  circle(ctx, -29, -18.5, 3.6);
  fillStroke(ctx, "#c9252b", OUTLINE, 2);

  // syrup accents: a drizzle over one corner with a drip crossing the band
  ctx.fillStyle = "#7a3409";
  ctx.beginPath();
  ctx.roundRect(1, -30.5, 28.5, 8.5, [4, 12, 4, 4]);
  ctx.fill();
  rr(ctx, 5, -27, 7, 9, 3.5);
  ctx.fill();
  rr(ctx, 19, -27, 8, 17, 4);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,214,150,0.8)";
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(6, -27.5);
  ctx.lineTo(15, -27.5);
  ctx.moveTo(21.5, -17);
  ctx.lineTo(21.5, -13.5);
  ctx.stroke();

  // face
  const lx = Math.max(-1, Math.min(1, o.look)) * 2.6;
  ctx.fillStyle = "rgba(255,105,120,0.55)";
  ell(ctx, -20.5, 12, 5, 3.4);
  ctx.fill();
  ell(ctx, 20.5, 12, 5, 3.4);
  ctx.fill();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const blinking = o.mood === "happy" && o.time % 3.4 < 0.13;
  for (const side of [-1, 1]) {
    const ex = side * 10.5;
    const ey = 2;
    if (hit) {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(ex - side * 5, ey - 5);
      ctx.lineTo(ex + side * 4, ey);
      ctx.lineTo(ex - side * 5, ey + 5);
      ctx.stroke();
      continue;
    }
    if (blinking) {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(ex, ey - 2, 6.5, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else {
      circle(ctx, ex, ey, 7.8);
      fillStroke(ctx, "#fffdf6", OUTLINE, 2);
    }
    if (o.mood === "dizzy") {
      ctx.strokeStyle = OUTLINE;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let k = 0; k <= 14; k++) {
        const a = k * 0.9 + o.time * 10 * side;
        const r = k * 0.42;
        const qx = ex + Math.cos(a) * r;
        const qy = ey + Math.sin(a) * r;
        if (k === 0) ctx.moveTo(qx, qy);
        else ctx.lineTo(qx, qy);
      }
      ctx.stroke();
      continue;
    }
    if (!blinking) {
      const pr = o.mood === "boost" ? 5.2 : 4.4;
      circle(ctx, ex + lx, ey - 0.6, pr);
      ctx.fillStyle = OUTLINE;
      ctx.fill();
      circle(ctx, ex + lx + 1.5, ey - 2.4, 1.6);
      ctx.fillStyle = "#fff";
      ctx.fill();
      if (o.mood === "boost") {
        circle(ctx, ex + lx - 1.8, ey + 1.4, 0.9);
        ctx.fill();
      }
      if (o.mood === "sticky") {
        ctx.fillStyle = GOLD;
        ctx.beginPath();
        ctx.arc(ex, ey, 8.6, Math.PI * 1.05, Math.PI * 1.95);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = OUTLINE;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(ex - 7.6, ey - 1.4);
        ctx.lineTo(ex + 7.6, ey - 1.4);
        ctx.stroke();
      }
    }
    // brows: low and angled in for the determined look, lifted when boosting, worried in syrup
    const inner = o.mood === "sticky" ? -13 : o.mood === "boost" ? -12.5 : -9.2;
    const outer = o.mood === "sticky" ? -9.8 : o.mood === "boost" ? -13.5 : -12.6;
    ctx.strokeStyle = OUTLINE;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(ex - side * 5.5, ey + inner);
    ctx.lineTo(ex + side * 6, ey + outer);
    ctx.stroke();
  }

  ctx.strokeStyle = OUTLINE;
  if (o.mood === "happy") {
    // confident, slightly lopsided open grin
    ctx.beginPath();
    ctx.moveTo(-8, 12.5);
    ctx.quadraticCurveTo(0.5, 15.5, 9.5, 11);
    ctx.quadraticCurveTo(8, 22.5, -1, 22);
    ctx.quadraticCurveTo(-7.5, 21, -8, 12.5);
    ctx.closePath();
    fillStroke(ctx, "#8f1d2c", OUTLINE, 2.2);
    ctx.beginPath();
    ctx.moveTo(-6.4, 14.1);
    ctx.quadraticCurveTo(0.5, 16.6, 8.2, 12.7);
    ctx.lineTo(7.6, 15.4);
    ctx.quadraticCurveTo(0.5, 18.8, -5.8, 16.6);
    ctx.closePath();
    ctx.fillStyle = "#fffdf6";
    ctx.fill();
  } else if (o.mood === "boost") {
    ctx.beginPath();
    ctx.arc(0, 12.5, 8.6, 0, Math.PI);
    ctx.closePath();
    fillStroke(ctx, "#8f1d2c", OUTLINE, 2.2);
    rr(ctx, -6.2, 13.4, 12.4, 2.6, 1);
    ctx.fillStyle = "#fffdf6";
    ctx.fill();
    ell(ctx, 0, 18.6, 3.8, 2.1);
    ctx.fillStyle = "#ff8fa0";
    ctx.fill();
  } else if (o.mood === "dizzy" || hit) {
    ell(ctx, 0, 16.5, hit ? 4.6 : 3.6, hit ? 5.2 : 4.4);
    fillStroke(ctx, "#8f1d2c", OUTLINE, 2.2);
  } else {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-7, 16);
    ctx.quadraticCurveTo(-3.5, 12, 0, 16);
    ctx.quadraticCurveTo(3.5, 20, 7, 16);
    ctx.stroke();
    // sweat drop
    ctx.beginPath();
    ctx.moveTo(24.5, -11);
    ctx.quadraticCurveTo(28.5, -5, 24.5, -4);
    ctx.quadraticCurveTo(20.5, -5, 24.5, -11);
    fillStroke(ctx, "#bfe8ff", "#4a90c2", 1.4);
  }
  ctx.restore();

  leg(-1, true);
  leg(1, true);
  arm(-1, true);
  arm(1, true);

  if (hit) {
    for (let i = 0; i < 3; i++) {
      const a = o.time * 7 + (i * TAU) / 3;
      star(ctx, Math.cos(a) * 20, by - 37 + Math.sin(a) * 5, 5, 5);
      fillStroke(ctx, "#ffe45c", OUTLINE, 1.6);
    }
  }
  ctx.restore();
}

function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, points: number) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const rad = i % 2 === 0 ? r : r * 0.42;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// ---------------------------------------------------------------------------------------
// Hazards and pickups (drawn in a local frame: -y = forward, +x = runner's right)
// ---------------------------------------------------------------------------------------
function drawSyrup(ctx: CanvasRenderingContext2D, o: CourseObj, time: number) {
  const rx = o.r;
  const ry = o.r * 0.75;
  const pts: [number, number][] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const k = 0.93 + 0.09 * Math.sin(o.id * 1.7 + i * 2.3) + 0.025 * Math.sin(time * 2 + i);
    pts.push([Math.cos(a) * rx * k, Math.sin(a) * ry * k]);
  }
  // a thick puddle: its shadow peeks out below and to the right
  ctx.fillStyle = "rgba(60,30,10,0.2)";
  ell(ctx, 4, 6, rx * 0.99, ry * 0.99);
  ctx.fill();
  ctx.beginPath();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (!a || !b) continue;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    if (i === 0) ctx.moveTo(mx, my);
    const c = pts[(i + 2) % pts.length];
    if (!c) continue;
    ctx.quadraticCurveTo(b[0], b[1], (b[0] + c[0]) / 2, (b[1] + c[1]) / 2);
  }
  ctx.closePath();
  fillStroke(ctx, "#9a4a10", "#5e2906", 4);
  ctx.save();
  ctx.scale(0.72, 0.68);
  ctx.fillStyle = "#c26a1c";
  ell(ctx, -4, -2, rx, ry);
  ctx.fill();
  ctx.restore();
  // domed surface: darker toward the lower right rim, one glossy streak toward the light
  ctx.strokeStyle = "rgba(70,28,4,0.35)";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.ellipse(0, 0, rx * 0.74, ry * 0.7, 0, 0.05 * Math.PI, 0.55 * Math.PI);
  ctx.stroke();
  ctx.strokeStyle = "rgba(255,224,170,0.85)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(-rx * 0.2, -ry * 0.1, rx * 0.45, Math.PI * 1.1, Math.PI * 1.5);
  ctx.stroke();
  ctx.fillStyle = "rgba(255,224,170,0.75)";
  for (let i = 0; i < 3; i++) {
    const ph = (time * 0.7 + i * 0.37 + o.id * 0.13) % 1;
    circle(ctx, (i - 1) * rx * 0.4, ry * 0.25 - i * 6, 2 + ph * 4);
    ctx.globalAlpha = 1 - ph;
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawButter(ctx: CanvasRenderingContext2D, o: CourseObj, time: number) {
  ell(ctx, 0, 2, 30, 24, 0.3);
  ctx.fillStyle = "rgba(255,226,90,0.55)";
  ctx.fill();
  ctx.save();
  ctx.rotate(0.3 + Math.sin(time * 2 + o.id) * 0.12);
  // a pat with height: shadow on the melted pool, a deeper yellow side, then the lit top
  rr(ctx, -15, -7, 38, 30, 6);
  ctx.fillStyle = "rgba(150,100,0,0.28)";
  ctx.fill();
  rr(ctx, -19, -10, 38, 30, 6);
  fillStroke(ctx, "#e2b22c", "#a87a12", 3.5);
  rr(ctx, -19, -16, 38, 30, 6);
  fillStroke(ctx, "#ffe45c", "#a87a12", 3.5);
  rr(ctx, -14, -12, 20, 8, 4);
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fill();
  ctx.restore();
}

function drawJam(ctx: CanvasRenderingContext2D, time: number, id: number) {
  const pulse = 1 + 0.07 * Math.sin(time * 6 + id);
  ctx.fillStyle = "rgba(229,56,59,0.22)";
  circle(ctx, 0, 0, 34 * pulse);
  ctx.fill();
  ctx.scale(pulse, pulse);
  rr(ctx, -17, -14, 34, 34, 9);
  fillStroke(ctx, "#d7263d", OUTLINE, 3);
  // a round glass jar: darker down its right side and along its base
  ctx.fillStyle = "rgba(110,10,30,0.32)";
  ctx.beginPath();
  ctx.roundRect(8.5, -12, 7, 30.5, [0, 7, 7, 0]);
  ctx.fill();
  ctx.beginPath();
  ctx.roundRect(-15.5, 14, 31, 4.5, [0, 0, 7, 7]);
  ctx.fill();
  rr(ctx, -12, -4, 24, 16, 4);
  fillStroke(ctx, "#fff4dc", "#c9a56a", 1.5);
  ctx.fillStyle = "#e5383b";
  ctx.beginPath();
  ctx.moveTo(0, 10);
  ctx.bezierCurveTo(-9, 4, -6, -3, 0, 0);
  ctx.bezierCurveTo(6, -3, 9, 4, 0, 10);
  ctx.fill();
  ctx.fillStyle = "#3f9b4b";
  ell(ctx, 0, -1, 4, 1.8);
  ctx.fill();
  // lid with a rim: the lower band is the side of the lid
  rr(ctx, -19, -21, 38, 12, 4);
  fillStroke(ctx, "#dcc79c", OUTLINE, 3);
  rr(ctx, -19, -25, 38, 12, 4);
  fillStroke(ctx, "#fff4dc", OUTLINE, 3);
  ctx.strokeStyle = "#e5383b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = -13; x <= 13; x += 6.5) {
    ctx.moveTo(x, -23);
    ctx.lineTo(x, -15);
  }
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.7)";
  rr(ctx, -13, -10, 4, 10, 2);
  ctx.fill();
}

function drawBacon(ctx: CanvasRenderingContext2D, time: number, id: number) {
  const pulse = 1 + 0.07 * Math.sin(time * 6 + id);
  ctx.fillStyle = "rgba(255,196,64,0.3)";
  circle(ctx, 0, 0, 34 * pulse);
  ctx.fill();
  ctx.scale(pulse, pulse);
  ctx.rotate(-0.5);
  const wave = (yOff: number) => {
    ctx.beginPath();
    for (let x = -26; x <= 26; x += 2) {
      const y = Math.sin(x * 0.24) * 5 + yOff;
      if (x === -26) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  // a thick rasher: outline and a darker cooked edge sit a little below the top face
  wave(1.6);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 26;
  ctx.stroke();
  wave(3.2);
  ctx.strokeStyle = "#8f2620";
  ctx.lineWidth = 18;
  ctx.stroke();
  wave(0);
  ctx.strokeStyle = "#c2372f";
  ctx.lineWidth = 18;
  ctx.stroke();
  wave(-3.5);
  ctx.strokeStyle = "#ffc9b0";
  ctx.lineWidth = 4;
  ctx.stroke();
  wave(4);
  ctx.strokeStyle = "#f39a82";
  ctx.lineWidth = 3;
  ctx.stroke();
}

/** Fork drawn with its tips at x = 0, pointing toward -x, handle running out toward +x. */
function forkShape(ctx: CanvasRenderingContext2D, length: number) {
  ctx.beginPath();
  // tines
  for (let i = 0; i < 4; i++) {
    const y = -15 + i * 10;
    ctx.roundRect(0, y - 2.6, 44, 5.2, 2.6);
  }
  ctx.roundRect(38, -19, 22, 38, 8);
  ctx.roundRect(54, -6.5, length - 54, 13, 6.5);
}

/** `calm` (reduced motion) keeps the warning lane and its ! badge steady instead of flashing. */
export function drawFork(ctx: CanvasRenderingContext2D, o: CourseObj, time: number, calm = false) {
  const ext = forkExtension(o, time);
  const warn = forkWarning(o, time);
  // danger lane
  if (warn || ext > 0) {
    const alpha = warn ? (calm ? 0.22 : 0.14 + 0.1 * Math.sin(time * 30)) : 0.12 * ext;
    ctx.fillStyle = `rgba(229,56,59,${Math.max(0, alpha)})`;
    const x0 = o.side === 1 ? HALF_W - o.reach : -HALF_W;
    ctx.fillRect(x0, -22, o.reach, 44);
  }
  ctx.save();
  const wiggle = warn && !calm ? Math.sin(time * 46) * 5 : 0;
  const tip = HALF_W - ext * o.reach - 8 + wiggle;
  ctx.translate(o.side * tip, 0);
  ctx.scale(o.side, 1);
  const L = o.reach + 150;
  ctx.save();
  // the fork hovers over the lane: its shadow falls down and to the right on screen for both sides
  ctx.translate(7 * o.side, 11);
  forkShape(ctx, L);
  ctx.fillStyle = "rgba(60,30,10,0.24)";
  ctx.fill();
  ctx.restore();
  forkShape(ctx, L);
  ctx.strokeStyle = "#3d4654";
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = ext > 0.1 ? "#eef2f7" : "#d5dbe4";
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.8)";
  rr(ctx, 60, -3.5, L - 70, 3, 1.5);
  ctx.fill();
  ctx.restore();
  if (warn) {
    const bx = o.side * (HALF_W - 34);
    const s = calm ? 1.1 : 1 + 0.15 * Math.sin(time * 30);
    ctx.save();
    ctx.translate(bx, 0);
    ctx.scale(s, s);
    circle(ctx, 0, 0, 15);
    fillStroke(ctx, "#e5383b", "#fff8ea", 3);
    ctx.fillStyle = "#fff8ea";
    rr(ctx, -2.5, -9, 5, 11, 2.5);
    ctx.fill();
    circle(ctx, 0, 7, 2.8);
    ctx.fill();
    ctx.restore();
  }
}

/** Standalone icon for menus and buttons. */
export function drawIcon(ctx: CanvasRenderingContext2D, kind: ObjKind, size: number, time = 0, trackId?: string) {
  ctx.save();
  ctx.translate(size / 2, size / 2);
  if (trackId === INTERNET_TRACK_ID) {
    drawNetIcon(ctx, kind, size);
    ctx.restore();
    return;
  }
  const o: CourseObj = { id: 1, kind, s: 0, d: 0, r: 60, side: 1, period: 2, phase: 0, reach: 150, taken: false };
  if (kind === "syrup") {
    ctx.scale(size / 150, size / 150);
    drawSyrup(ctx, o, time);
  } else if (kind === "butter") {
    ctx.scale(size / 66, size / 66);
    drawButter(ctx, o, time);
  } else if (kind === "jam") {
    ctx.scale(size / 62, size / 62);
    ctx.translate(0, 3);
    drawJam(ctx, 0, -1.57);
  } else if (kind === "bacon") {
    ctx.scale(size / 68, size / 68);
    drawBacon(ctx, 0, -1.57);
  } else {
    ctx.scale(size / 150, size / 150);
    ctx.rotate(-0.5);
    ctx.translate(-68, 0);
    forkShape(ctx, 140);
    ctx.strokeStyle = "#3d4654";
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.fillStyle = "#eef2f7";
    ctx.fill();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------
// Table decorations
// ---------------------------------------------------------------------------------------
type DecorKind =
  | "pancakes"
  | "eggs"
  | "toast"
  | "coffee"
  | "milk"
  | "syrupBottle"
  | "strawberry"
  | "blueberries"
  | "orange"
  | "cutlery";

const DECOR_ORDER: DecorKind[] = [
  "pancakes",
  "coffee",
  "strawberry",
  "eggs",
  "milk",
  "toast",
  "blueberries",
  "syrupBottle",
  "orange",
  "cutlery",
];
const DECOR_SIZE: Record<DecorKind, number> = {
  pancakes: 92,
  eggs: 88,
  toast: 62,
  coffee: 66,
  milk: 80,
  syrupBottle: 78,
  strawberry: 40,
  blueberries: 36,
  orange: 46,
  cutlery: 90,
};

interface Placed<K extends string> {
  kind: K;
  x: number;
  y: number;
  rot: number;
  r: number;
}
type Decor = Placed<DecorKind>;

function softShadow(ctx: CanvasRenderingContext2D, rx: number, ry: number) {
  ctx.fillStyle = "rgba(60,30,10,0.22)";
  ell(ctx, 7, 10, rx, ry);
  ctx.fill();
}

function plate(ctx: CanvasRenderingContext2D, r: number, rim = "#f3c3b5") {
  softShadow(ctx, r, r);
  circle(ctx, 0, 0, r);
  fillStroke(ctx, "#fffaf0", "#d9c8ae", 3);
  circle(ctx, 0, 0, r * 0.9);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 4;
  ctx.stroke();
  circle(ctx, 0, 0, r * 0.66);
  ctx.strokeStyle = "#eadfcb";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function bottle(ctx: CanvasRenderingContext2D, body: string, cap: string, label: string, text: string) {
  ctx.save();
  ctx.translate(8, 10);
  rr(ctx, -30, -30, 60, 108, 16);
  ctx.fillStyle = "rgba(60,30,10,0.22)";
  ctx.fill();
  ctx.restore();
  rr(ctx, -13, -78, 26, 36, 8);
  fillStroke(ctx, body, OUTLINE, 3.5);
  rr(ctx, -30, -50, 60, 128, 18);
  fillStroke(ctx, body, OUTLINE, 3.5);
  rr(ctx, -16, -92, 32, 20, 6);
  fillStroke(ctx, cap, OUTLINE, 3.5);
  rr(ctx, -24, -14, 48, 50, 8);
  fillStroke(ctx, label, OUTLINE, 2);
  ctx.fillStyle = OUTLINE;
  ctx.font = `15px ${DISPLAY_FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 12);
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  rr(ctx, -22, -42, 8, 110, 4);
  ctx.fill();
}

function drawDecor(ctx: CanvasRenderingContext2D, d: Decor) {
  switch (d.kind) {
    case "pancakes": {
      plate(ctx, 92);
      const stack: [number, number, number][] = [
        [6, 8, 62],
        [-3, 2, 58],
        [2, -5, 54],
      ];
      for (const [x, y, r] of stack) {
        circle(ctx, x, y, r);
        fillStroke(ctx, "#c98636", "#8f5a1e", 3);
        circle(ctx, x - 1, y - 2, r - 7);
        ctx.fillStyle = "#eeb964";
        ctx.fill();
      }
      ctx.fillStyle = "#8a3f0c";
      ctx.beginPath();
      ctx.moveTo(-30, -18);
      ctx.bezierCurveTo(-10, -52, 44, -40, 40, -6);
      ctx.bezierCurveTo(60, 14, 34, 40, 14, 22);
      ctx.bezierCurveTo(-4, 44, -40, 30, -28, 6);
      ctx.bezierCurveTo(-48, -2, -42, -16, -30, -18);
      ctx.fill();
      ctx.save();
      ctx.rotate(0.4);
      rr(ctx, -15, -13, 30, 24, 5);
      fillStroke(ctx, "#fff2a1", "#d4a92a", 2.5);
      ctx.restore();
      break;
    }
    case "eggs": {
      plate(ctx, 88, "#b9d7ea");
      for (const [x, y] of [
        [-22, -14],
        [26, 18],
      ] as [number, number][]) {
        ctx.beginPath();
        ctx.ellipse(x, y, 40, 32, 0.5, 0, TAU);
        ctx.ellipse(x + 16, y - 10, 24, 22, 0, 0, TAU);
        ctx.ellipse(x - 16, y + 12, 22, 20, 0, 0, TAU);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        circle(ctx, x + 2, y, 17);
        fillStroke(ctx, "#ffb81f", "#e08a00", 3);
        circle(ctx, x - 4, y - 6, 5);
        ctx.fillStyle = "rgba(255,255,255,0.8)";
        ctx.fill();
      }
      break;
    }
    case "toast": {
      softShadow(ctx, 60, 56);
      ctx.beginPath();
      ctx.roundRect(-52, -30, 104, 82, 12);
      ctx.arc(-26, -30, 27, 0, TAU);
      ctx.arc(26, -30, 27, 0, TAU);
      fillStroke(ctx, "#b9772f", "#7e4c18", 3);
      ctx.beginPath();
      ctx.roundRect(-43, -24, 86, 68, 8);
      ctx.arc(-24, -28, 20, 0, TAU);
      ctx.arc(24, -28, 20, 0, TAU);
      ctx.fillStyle = "#f3d290";
      ctx.fill();
      ctx.fillStyle = "#d7263d";
      ctx.beginPath();
      ctx.moveTo(-30, -10);
      ctx.bezierCurveTo(-8, -34, 34, -20, 30, 6);
      ctx.bezierCurveTo(40, 30, 4, 38, -12, 26);
      ctx.bezierCurveTo(-38, 30, -42, 2, -30, -10);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ell(ctx, -8, -6, 12, 5, -0.4);
      ctx.fill();
      break;
    }
    case "coffee": {
      softShadow(ctx, 66, 66);
      circle(ctx, 0, 0, 66);
      fillStroke(ctx, "#fff4dc", "#d9c8ae", 3);
      rr(ctx, 30, -10, 40, 20, 10);
      fillStroke(ctx, "#fffaf0", "#c9b89c", 3);
      circle(ctx, 0, 0, 46);
      fillStroke(ctx, "#fffaf0", "#c9b89c", 3);
      circle(ctx, 0, 0, 37);
      fillStroke(ctx, "#4a2a14", "#2e1808", 2);
      ctx.strokeStyle = "#c49a6c";
      ctx.lineWidth = 5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(-4, 2, 18, 0.4, 3.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(4, -2, 8, 3.4, 6.6);
      ctx.stroke();
      break;
    }
    case "milk":
      bottle(ctx, "#fbfdff", "#3b82c4", "#cfe6f7", "MILK");
      break;
    case "syrupBottle":
      bottle(ctx, "#a3520f", "#e5383b", "#fff4dc", "SYRUP");
      break;
    case "strawberry": {
      softShadow(ctx, 34, 36);
      ctx.beginPath();
      ctx.moveTo(0, 42);
      ctx.bezierCurveTo(-48, 10, -38, -36, 0, -24);
      ctx.bezierCurveTo(38, -36, 48, 10, 0, 42);
      fillStroke(ctx, "#e5383b", "#8f1d2c", 3);
      ctx.fillStyle = "#ffe08a";
      for (const [x, y] of [
        [-14, -6],
        [10, -8],
        [-2, 8],
        [-16, 12],
        [16, 10],
        [0, 24],
      ] as [number, number][]) {
        ell(ctx, x, y, 2, 3);
        ctx.fill();
      }
      ctx.fillStyle = "#3f9b4b";
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate(0, -24);
        ctx.rotate(-1 + i * 0.5);
        ell(ctx, 0, -10, 6, 14);
        ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "blueberries": {
      for (const [x, y, r] of [
        [-18, -10, 20],
        [16, -14, 18],
        [2, 16, 21],
      ] as [number, number, number][]) {
        ctx.fillStyle = "rgba(60,30,10,0.22)";
        circle(ctx, x + 5, y + 7, r);
        ctx.fill();
        circle(ctx, x, y, r);
        fillStroke(ctx, "#4a5bbf", "#27306e", 3);
        circle(ctx, x - r * 0.3, y - r * 0.3, r * 0.25);
        ctx.fillStyle = "rgba(255,255,255,0.7)";
        ctx.fill();
        star(ctx, x + 3, y + 2, 5, 5);
        ctx.fillStyle = "#27306e";
        ctx.fill();
      }
      break;
    }
    case "orange": {
      softShadow(ctx, 46, 46);
      circle(ctx, 0, 0, 46);
      fillStroke(ctx, "#ff9f1c", "#c96a00", 3);
      circle(ctx, 0, 0, 38);
      ctx.fillStyle = "#fff1c9";
      ctx.fill();
      ctx.fillStyle = "#ffb545";
      for (let i = 0; i < 8; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, 34, (i / 8) * TAU + 0.07, ((i + 1) / 8) * TAU - 0.07);
        ctx.closePath();
        ctx.fill();
      }
      break;
    }
    case "cutlery": {
      // knife
      ctx.save();
      ctx.translate(-20, 0);
      ctx.save();
      ctx.translate(6, 8);
      rr(ctx, -9, -90, 18, 180, 9);
      ctx.fillStyle = "rgba(60,30,10,0.22)";
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(-8, 0);
      ctx.lineTo(-8, -70);
      ctx.quadraticCurveTo(-6, -92, 8, -88);
      ctx.lineTo(8, 0);
      ctx.closePath();
      fillStroke(ctx, "#e3e8ef", "#3d4654", 3);
      rr(ctx, -9, 0, 18, 88, 8);
      fillStroke(ctx, "#8a5a2b", OUTLINE, 3);
      ctx.restore();
      // spoon
      ctx.save();
      ctx.translate(24, 0);
      ctx.save();
      ctx.translate(6, 8);
      ell(ctx, 0, -62, 20, 28);
      ctx.fillStyle = "rgba(60,30,10,0.22)";
      ctx.fill();
      ctx.restore();
      rr(ctx, -6, -40, 12, 128, 6);
      fillStroke(ctx, "#e3e8ef", "#3d4654", 3);
      ell(ctx, 0, -62, 20, 28);
      fillStroke(ctx, "#e3e8ef", "#3d4654", 3);
      ell(ctx, -3, -64, 11, 18);
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.fill();
      ctx.restore();
      break;
    }
  }
}

// ---------------------------------------------------------------------------------------
// Particles, popups and juice
// ---------------------------------------------------------------------------------------
interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
  text: string | null;
  star: boolean;
  /** An expanding outline ring: a clear "something just happened here" marker. */
  ring: boolean;
  gravity: number;
}

/** Hard cap so a busy stretch can never pile up particles and slow a phone down. */
export const MAX_PARTICLES = 220;

export class Fx {
  parts: Particle[] = [];
  shake = 0;
  flash = 0;
  flashColor = "229,56,59";
  sq = 0;
  sqV = 0;
  spin = 0;
  run = 0;
  stride = 0;
  /** Set from the player's reduced-motion preference: no shake, gentle flashes, fewer particles. */
  reduced = false;

  burst(x: number, y: number, colors: string[], n: number, speed: number, stars = false, gravity = 0) {
    const count = this.reduced ? Math.ceil(n / 3) : n;
    for (let i = 0; i < count && this.parts.length < MAX_PARTICLES; i++) {
      const a = Math.random() * TAU;
      const v = speed * (0.35 + Math.random() * 0.65);
      const max = 0.4 + Math.random() * 0.5;
      this.parts.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        life: max,
        max,
        size: 3 + Math.random() * 5,
        color: colors[i % colors.length] ?? "#fff",
        text: null,
        star: stars,
        ring: false,
        gravity,
      });
    }
  }

  popup(x: number, y: number, text: string, color: string) {
    this.parts.push({
      x,
      y,
      vx: 0,
      vy: this.reduced ? 0 : -70,
      life: 1,
      max: 1,
      size: 26,
      color,
      text,
      star: false,
      ring: false,
      gravity: 0,
    });
  }

  /** Expanding outline ring that grows to `size` pixels and fades. */
  ring(x: number, y: number, size: number, color: string) {
    if (this.reduced || this.parts.length >= MAX_PARTICLES) return;
    this.parts.push({ x, y, vx: 0, vy: 0, life: 0.32, max: 0.32, size, color, text: null, star: false, ring: true, gravity: 0 });
  }

  /** A little crumb puff kicked up where a foot lands. */
  puff(x: number, y: number, dir: number, color: string) {
    if (this.reduced) return;
    for (let i = 0; i < 2 && this.parts.length < MAX_PARTICLES; i++) {
      const max = 0.26 + i * 0.08;
      this.parts.push({
        x: x + (i - 0.5) * 5,
        y,
        vx: dir * (26 + i * 30),
        vy: -14 - i * 10,
        life: max,
        max,
        size: 3.2 + i * 1.6,
        color,
        text: null,
        star: false,
        ring: false,
        gravity: 0,
      });
    }
  }

  squash(amount: number) {
    this.sqV += amount * 22;
  }

  update(dt: number, scroll: number) {
    for (const p of this.parts) {
      p.life -= dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += (p.vy + (p.text ? 0 : scroll)) * dt;
      if (!p.text) {
        p.vx *= 1 - 2.5 * dt;
        p.vy *= 1 - 2.5 * dt;
      }
    }
    // drop dead particles in place: no new array every frame
    let keep = 0;
    for (const p of this.parts) if (p.life > 0) this.parts[keep++] = p;
    this.parts.length = keep;
    if (this.reduced) this.shake = 0;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    this.flash = Math.max(0, this.flash - dt * 2.8);
    // squash & stretch spring
    this.sqV += (-260 * this.sq - 13 * this.sqV) * dt;
    this.sq += this.sqV * dt;
  }

  draw(ctx: CanvasRenderingContext2D) {
    for (const p of this.parts) {
      const k = Math.max(0, p.life / p.max);
      if (p.text) {
        const pop = 1 + Math.max(0, k - 0.8) * 2.5;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.scale(pop, pop);
        ctx.globalAlpha = Math.min(1, k * 2.5);
        ctx.font = `${p.size}px ${DISPLAY_FONT}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineJoin = "round";
        ctx.lineWidth = 7;
        ctx.strokeStyle = OUTLINE;
        ctx.strokeText(p.text, 0, 0);
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, 0, 0);
        ctx.restore();
      } else if (p.ring) {
        ctx.globalAlpha = k;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2 + 5 * k;
        circle(ctx, p.x, p.y, p.size * (1 - k * k));
        ctx.stroke();
      } else {
        ctx.globalAlpha = k;
        ctx.fillStyle = p.color;
        if (p.star) star(ctx, p.x, p.y, p.size * 1.5, 4);
        else circle(ctx, p.x, p.y, p.size * (0.4 + 0.6 * k));
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------------------------------
// Renderer
// ---------------------------------------------------------------------------------------
function makeWood(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const rng = mulberry32(11);
  const tones = ["#b9773c", "#c4844a", "#b06f36", "#bd7d43"];
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = tones[i] ?? "#b9773c";
    ctx.fillRect(0, i * 128, 512, 128);
    ctx.strokeStyle = "rgba(90,45,15,0.22)";
    ctx.lineWidth = 2;
    for (let k = 0; k < 9; k++) {
      const y = i * 128 + 10 + rng() * 108;
      const amp = 2 + rng() * 5;
      const ph = rng() * 6;
      ctx.beginPath();
      // whole number of waves across the tile so the grain repeats seamlessly
      const waves = 1 + Math.floor(rng() * 2);
      for (let x = 0; x <= 512; x += 16) {
        const yy = y + Math.sin((x / 512) * TAU * waves + ph) * amp;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(70,35,10,0.45)";
    ctx.fillRect(0, i * 128, 512, 4);
    ctx.fillStyle = "rgba(255,220,170,0.25)";
    ctx.fillRect(0, i * 128 + 4, 512, 3);
    const seam = Math.floor(rng() * 512);
    ctx.fillStyle = "rgba(70,35,10,0.4)";
    ctx.fillRect(seam, i * 128, 4, 128);
  }
  return c;
}

function makeGingham(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  ctx.fillStyle = "#fff6e4";
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = "rgba(222,74,74,0.5)";
  ctx.fillRect(0, 0, 64, 128);
  ctx.fillRect(0, 0, 128, 64);
  return c;
}

export class Renderer {
  private track: Track;
  private net: boolean;
  private path = new Path2D();
  private wood: CanvasPattern | null = null;
  private gingham: CanvasPattern | null = null;
  private decor: Decor[] = [];
  private netDecor: Placed<NetDecorKind>[] = [];
  private tp = newTrackPoint();
  private op = newTrackPoint();
  private lo = { x: 0, y: 0 };
  private light: CanvasGradient | null = null;
  private lightW = 0;
  private lightH = 0;

  constructor(ctx: CanvasRenderingContext2D, private characterId: string = DEFAULT_CHARACTER_ID, trackId?: string) {
    this.net = trackId === INTERNET_TRACK_ID;
    this.track = getTrack(trackId);
    const t = this.track;
    for (let i = 0; i < t.n; i++) {
      const x = t.xs[i] ?? 0;
      const y = t.ys[i] ?? 0;
      if (i === 0) this.path.moveTo(x, y);
      else this.path.lineTo(x, y);
    }
    this.path.closePath();
    if (this.net) {
      this.wood = ctx.createPattern(makeCircuit(), "repeat");
      this.netDecor = this.scatter(NET_DECOR_ORDER, NET_DECOR_SIZE, 505);
    } else {
      this.wood = ctx.createPattern(makeWood(), "repeat");
      this.wood?.setTransform(new DOMMatrix().scale(0.75));
      this.gingham = ctx.createPattern(makeGingham(), "repeat");
      this.gingham?.setTransform(new DOMMatrix().scale(0.9));
      this.decor = this.scatter(DECOR_ORDER, DECOR_SIZE, 404);
    }
  }

  /** Lays decorations out along both sides of the lane, the same way on every visit. */
  private scatter<K extends string>(order: K[], size: Record<K, number>, seed: number): Placed<K>[] {
    const t = this.track;
    const out: Placed<K>[] = [];
    const rng = mulberry32(seed);
    const count = 46;
    for (let i = 0; i < count; i++) {
      const kind = order[i % order.length];
      if (kind === undefined) continue;
      const r = size[kind];
      const s = ((i + rng() * 0.5) / count) * t.length;
      const side = i % 2 === 0 ? 1 : -1;
      // retry a few spots so plates and bottles do not pile on top of each other
      for (let attempt = 0; attempt < 6; attempt++) {
        const off = HALF_W + 46 + r + rng() * 190;
        const along = s + (attempt === 0 ? 0 : (rng() - 0.5) * 220);
        sampleTrack(t, along, this.op);
        const x = this.op.x - this.op.ty * off * side;
        const y = this.op.y + this.op.tx * off * side;
        if (out.some((d) => Math.hypot(d.x - x, d.y - y) < d.r - 40 + r + 14)) continue;
        out.push({ kind, x, y, rot: rng() * TAU, r: r + 40 });
        break;
      }
    }
    return out;
  }

  draw(ctx: CanvasRenderingContext2D, w: number, h: number, g: GameState, fx: Fx, time: number) {
    const sc = viewScale(w, h);
    const p = g.p;
    const tp = sampleTrack(this.track, p.dist, this.tp);
    const shake = fx.reduced ? 0 : fx.shake * fx.shake * 16;
    const cx = w / 2 + (Math.random() - 0.5) * shake;
    const cy = h * PLAYER_Y + (Math.random() - 0.5) * shake;
    const viewR = Math.hypot(w, h) / sc;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(sc, sc);
    ctx.rotate(-Math.PI / 2 - tp.angle);
    ctx.translate(-tp.x, -tp.y);

    // table top
    ctx.fillStyle = this.wood ?? (this.net ? NET.board : "#b9773c");
    ctx.fillRect(tp.x - viewR, tp.y - viewR, viewR * 2, viewR * 2);

    const lo = lightOffset(tp.angle, 1, 1.7, this.lo);
    const calmBoard = fx.reduced;
    if (this.net) drawNetCenter(ctx, time, calmBoard);
    else {
      // gingham cloth in the middle of the table
      ctx.save();
      ctx.translate(lo.x * 11, lo.y * 11);
      ctx.rotate(-0.07);
      rr(ctx, -770, -530, 1520, 1040, 30);
      ctx.fillStyle = "rgba(60,30,10,0.25)";
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.rotate(-0.07);
      rr(ctx, -770, -530, 1520, 1040, 30);
      ctx.fillStyle = this.gingham ?? "#fff6e4";
      ctx.fill();
      ctx.strokeStyle = "#fff6e4";
      ctx.lineWidth = 10;
      ctx.stroke();
      ctx.restore();
    }

    // race lane (butt caps: round ones left over from other drawing would smear the kerb stripes together)
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    if (this.net) drawNetLane(ctx, this.path, lo, time, calmBoard);
    else {
      // The course is a raised slab: a soft shadow on the table, then its side wall, both pushed
      // down and to the right on screen whichever way the track is heading.
      ctx.save();
      ctx.translate(lo.x * 13, lo.y * 13);
      ctx.strokeStyle = "rgba(60,30,10,0.26)";
      ctx.lineWidth = HALF_W * 2 + 42;
      ctx.stroke(this.path);
      ctx.restore();
      ctx.save();
      ctx.translate(lo.x * 5, lo.y * 5);
      ctx.strokeStyle = "#b78a55";
      ctx.lineWidth = HALF_W * 2 + 36;
      ctx.stroke(this.path);
      ctx.restore();
      ctx.strokeStyle = "#fff8ea";
      ctx.lineWidth = HALF_W * 2 + 36;
      ctx.stroke(this.path);
      ctx.strokeStyle = "#e5383b";
      ctx.setLineDash([46, 46]);
      ctx.stroke(this.path);
      ctx.setLineDash([]);
      ctx.strokeStyle = "#4a2a14";
      ctx.lineWidth = HALF_W * 2 + 6;
      ctx.stroke(this.path);
      // the lane sits a little below its kerbs: shaded at the edges, lit along the middle
      ctx.strokeStyle = "#efd6a6";
      ctx.lineWidth = HALF_W * 2;
      ctx.stroke(this.path);
      ctx.strokeStyle = "#f8e3b8";
      ctx.lineWidth = HALF_W * 2 - 14;
      ctx.stroke(this.path);
      ctx.strokeStyle = "#fdecc8";
      ctx.lineWidth = HALF_W * 2 - 34;
      ctx.stroke(this.path);
      ctx.strokeStyle = "#f3d7a0";
      ctx.lineWidth = 8;
      ctx.setLineDash([36, 54]);
      ctx.stroke(this.path);
      ctx.setLineDash([]);
    }

    // start / finish line
    const sp = sampleTrack(this.track, 0, this.op);
    ctx.save();
    ctx.translate(sp.x, sp.y);
    ctx.rotate(sp.angle + Math.PI / 2);
    if (this.net) drawNetStartLine(ctx);
    else {
      for (let i = 0; i < 12; i++) {
        for (let j = 0; j < 2; j++) {
          ctx.fillStyle = (i + j) % 2 === 0 ? "#4a2a14" : "#fff8ea";
          ctx.fillRect(-HALF_W + i * 25, -25 + j * 25, 25, 25);
        }
      }
    }
    ctx.restore();

    // decorations
    for (const d of this.decor) {
      if (Math.hypot(d.x - tp.x, d.y - tp.y) > viewR + d.r) continue;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      drawDecor(ctx, d);
      ctx.restore();
    }
    for (let i = 0; i < this.netDecor.length; i++) {
      const d = this.netDecor[i];
      if (!d || Math.hypot(d.x - tp.x, d.y - tp.y) > viewR + d.r) continue;
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.rot);
      drawNetDecor(ctx, d.kind, i, time, fx.reduced);
      ctx.restore();
    }

    // hazards and pickups for this stretch of the race
    const ahead = (h * PLAYER_Y) / sc + 260;
    for (let pass = 0; pass < 2; pass++) {
      for (const o of g.objs) {
        const ds = o.s - p.dist;
        if (ds < -420) continue;
        if (ds > ahead) break;
        const flat = o.kind === "syrup";
        if ((pass === 0) !== flat) continue;
        if (o.taken && o.kind !== "fork") continue;
        const q = sampleTrack(this.track, o.s, this.op);
        ctx.save();
        ctx.translate(q.x, q.y);
        ctx.rotate(q.angle + Math.PI / 2);
        if (o.kind === "fork") {
          if (this.net) drawLiveWire(ctx, o, g.elapsed, fx.reduced);
          else drawFork(ctx, o, g.elapsed, fx.reduced);
        } else {
          ctx.translate(o.d, 0);
          if (o.kind === "syrup") {
            if (this.net) drawVirus(ctx, o, fx.reduced ? 0 : time);
            else drawSyrup(ctx, o, time);
          } else if (o.kind === "butter") {
            if (this.net) drawErrorPopup(ctx, o, time, fx.reduced);
            else drawButter(ctx, o, time);
          } else {
            // pickups float just off the lane; the shadow stays on it and tightens as they rise
            const lift = fx.reduced ? 4 : 4.5 + 2.5 * Math.sin(time * 3.2 + o.id);
            ctx.fillStyle = this.net ? NET.pickupGlow : "rgba(60,30,10,0.24)";
            ell(ctx, this.net ? 0 : 5, 14, 22 - lift * 0.6, 9.5 - lift * 0.3);
            ctx.fill();
            ctx.translate(0, -lift);
            const t = fx.reduced ? 0 : time;
            if (o.kind === "jam") {
              if (this.net) drawBolt(ctx, t, o.id);
              else drawJam(ctx, t, o.id);
            } else if (this.net) drawUsb(ctx, t, o.id);
            else drawBacon(ctx, t, o.id);
          }
        }
        ctx.restore();
      }
    }
    ctx.restore();

    // --- screen space ---------------------------------------------------------------
    const px = cx + p.d * sc;
    const py = cy;
    const boosting = isBoosting(g);
    const inv = isInvincible(g);
    const stunned = isStunned(g);
    const slipping = isSlipping(g);

    // morning light: warm at the top of the table, falling off toward the edges of the screen
    if (this.lightW !== w || this.lightH !== h) {
      this.lightW = w;
      this.lightH = h;
      const light = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.3, w / 2, h * 0.55, Math.hypot(w, h) * 0.62);
      const tint = this.net ? NET.vignette : "60,28,8";
      light.addColorStop(0, `rgba(${tint},0)`);
      light.addColorStop(1, `rgba(${tint},${this.net ? 0.55 : 0.3})`);
      this.light = light;
    }
    if (this.light) {
      ctx.fillStyle = this.light;
      ctx.fillRect(0, 0, w, h);
    }

    const calm = fx.reduced;
    if (this.net && !calm) drawBinaryDrift(ctx, w, h, time);
    if (boosting) {
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineCap = "round";
      for (let i = 0; i < (calm ? 0 : 14); i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const len = 40 + Math.random() * 90;
        ctx.lineWidth = 2 + Math.random() * 3;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + len);
        ctx.stroke();
      }
      const grad = ctx.createLinearGradient(0, py, 0, py + 150 * sc);
      grad.addColorStop(0, this.net ? NET.flameTop : "rgba(229,56,59,0.75)");
      grad.addColorStop(1, this.net ? NET.flameEnd : "rgba(255,160,60,0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(px - 20 * sc, py + 10 * sc);
      ctx.lineTo(px + 20 * sc, py + 10 * sc);
      ctx.lineTo(px + (calm ? 0 : (Math.random() - 0.5) * 10), py + (calm ? 130 : 110 + Math.random() * 40) * sc);
      ctx.closePath();
      ctx.fill();
      // speed echoes: fading body shapes left behind the sprinting runner
      const b = 29 * sc;
      for (let k = 3; k >= 1; k--) {
        ctx.fillStyle = `rgba(249,195,87,${0.3 - k * 0.07})`;
        rr(ctx, px - b, py - b + k * 15 * sc, b * 2, b * 2, 13 * sc);
        ctx.fill();
      }
    }

    fx.draw(ctx);

    const mood: Mood = stunned ? "ouch" : slipping ? "dizzy" : p.sticky ? "sticky" : boosting ? "boost" : "happy";
    const safe = isBlinking(g);
    const blink = safe && !calm && Math.floor(time * 16) % 2 === 0;
    // The glow stutters in the last moments of invincibility so its end never comes as a surprise.
    const invLeft = invincibleLeft(g);
    const glow = !inv ? 0 : invLeft > INV_WARNING || calm ? 1 : Math.floor(invLeft * 10) % 2 === 0 ? 1 : 0.35;
    if (!blink) {
      if (safe && calm) ctx.globalAlpha = 0.55;
      const sq = Math.max(-0.22, Math.min(0.22, fx.sq));
      drawRunner(ctx, this.characterId, {
        x: px,
        y: py,
        size: 31 * sc,
        run: fx.run,
        stride: fx.stride,
        sx: 1 + sq,
        sy: 1 - sq + (boosting ? 0.1 : 0),
        tilt: Math.max(-0.45, Math.min(0.45, p.vd / 900)),
        spin: fx.spin,
        mood,
        glow,
        time,
        look: p.vd / 300,
        facing: Math.atan2(-Math.max(1, p.speed), p.vd),
      });
      ctx.globalAlpha = 1;
    }

    if (inv) {
      const edge = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) * 0.6);
      edge.addColorStop(0, "rgba(255,200,40,0)");
      edge.addColorStop(1, `rgba(255,200,40,${(0.3 + (calm ? 0 : 0.12 * Math.sin(time * 14))) * glow})`);
      ctx.fillStyle = edge;
      ctx.fillRect(0, 0, w, h);
    }
    if (p.sticky) {
      ctx.fillStyle = this.net ? NET.stickyTint : "rgba(122,52,9,0.14)";
      ctx.fillRect(0, 0, w, h);
    }
    if (fx.flash > 0) {
      ctx.fillStyle = `rgba(${fx.flashColor},${Math.min(calm ? 0.16 : 0.5, fx.flash * 0.5)})`;
      ctx.fillRect(0, 0, w, h);
    }

    if (g.status === "countdown") {
      const n = Math.ceil(g.countdown);
      const f = g.countdown - Math.floor(g.countdown);
      const s = calm ? 1 : 1 + f * 0.6;
      ctx.save();
      ctx.translate(w / 2, h * 0.4);
      ctx.scale(s, s);
      ctx.font = `${Math.min(w, h) * 0.3}px ${DISPLAY_FONT}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineJoin = "round";
      ctx.lineWidth = 16;
      ctx.strokeStyle = OUTLINE;
      // extruded numeral: two stacked copies of the outline give it a thick base
      ctx.strokeText(String(n), 0, 12);
      ctx.strokeText(String(n), 0, 6);
      ctx.strokeText(String(n), 0, 0);
      ctx.fillStyle = "#ffe45c";
      ctx.fillText(String(n), 0, 0);
      ctx.restore();
    }
  }
}
