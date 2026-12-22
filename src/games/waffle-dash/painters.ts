// The owner's characters, drawn in the game's own Canvas 2D style from their reference art.
// Every painter poses the same shared figure, so a look never changes size, stride or timing.
import type { RunnerPainter, WaffleOpts } from "./render";

export const TAU = Math.PI * 2;
export const INK = "#1b1020";

export function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}
export function ell(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
}
export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
export function paint(ctx: CanvasRenderingContext2D, fill: string | CanvasGradient, stroke?: string, lw = 2.2) {
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}
/** Traces a closed outline from flat x, y pairs. */
export function poly(ctx: CanvasRenderingContext2D, pts: readonly number[]) {
  ctx.beginPath();
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const x = pts[i] ?? 0;
    const y = pts[i + 1] ?? 0;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}
export function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, points: number) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i * Math.PI) / points - Math.PI / 2;
    const q = i % 2 === 0 ? r : r * 0.45;
    if (i === 0) ctx.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
    else ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  ctx.closePath();
}
/** A rounded outlined tube: limbs, tentacles, locks of hair. */
export function tube(ctx: CanvasRenderingContext2D, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, width: number, fill: string, edge: string) {
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.strokeStyle = edge;
  ctx.lineWidth = width + 4;
  ctx.stroke();
  ctx.strokeStyle = fill;
  ctx.lineWidth = width;
  ctx.stroke();
}
/** Dashed bands across a tube drawn with the same points. */
function stripe(ctx: CanvasRenderingContext2D, x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, width: number, color: string) {
  ctx.save();
  ctx.lineCap = "butt";
  ctx.setLineDash([2.6, 3.4]);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(cx, cy, x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.restore();
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export interface Pose {
  o: WaffleOpts;
  going: number;
  hit: boolean;
  blink: boolean;
  /** Where the eyes are looking, in figure units. */
  lx: number;
  /** Cloth and hair swing, roughly -0.3 to 0.3. */
  sway: number;
}
export interface Shoe {
  upper: string;
  toe: string;
  sole: string;
  trim: string;
}
export interface Look {
  edge: string;
  pants: string;
  sleeve: string;
  hand: string;
  shoe: Shoe;
  /** Optional dashed stripe along the sleeves or trouser legs. */
  sleeveStripe?: string;
  pantsStripe?: string;
  /** Drawn over each hand (side -1 left, 1 right): something held, or an effect around the fist. */
  fist?: (ctx: CanvasRenderingContext2D, side: number, x: number, y: number, p: Pose) => void;
  behind?: (ctx: CanvasRenderingContext2D, p: Pose) => void;
  torso: (ctx: CanvasRenderingContext2D, p: Pose) => void;
  head: (ctx: CanvasRenderingContext2D, p: Pose) => void;
}

export function shoe(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, c: Shoe, edge: string) {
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
  paint(ctx, c.upper, edge, 2.2);
  ctx.beginPath();
  ctx.moveTo(-6.6, 2);
  ctx.quadraticCurveTo(0, -4.5, 6.6, 2);
  ctx.closePath();
  ctx.fillStyle = c.toe;
  ctx.fill();
  ctx.strokeStyle = c.trim;
  ctx.lineWidth = 2;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-3.6, -5.6);
  ctx.lineTo(3.6, -5.6);
  ctx.stroke();
  rr(ctx, -9.5, 1.5, 19, 5.5, 2.75);
  paint(ctx, c.sole, edge, 2.2);
  ctx.restore();
}

/** The same figure for every character: glow, shadow, running legs, pumping arms and the hit pose. */
/** The golden glow and circling stars of an invincible runner, in figure units around the runner's anchor. */
export function invincibleAura(ctx: CanvasRenderingContext2D, o: WaffleOpts) {
  if (o.glow <= 0) return;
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

export function figure(ctx: CanvasRenderingContext2D, o: WaffleOpts, L: Look) {
  ctx.save();
  ctx.translate(o.x, o.y);
  const u = o.size / 30;
  ctx.scale(u, u);

  const hit = o.mood === "ouch";
  const stride = hit ? 0 : Math.max(0, Math.min(1.25, o.stride));
  const going = Math.min(1, stride);
  const sL = Math.sin(o.run);
  const breathe = Math.sin(o.time * 2.6) * (1 - going);
  const hop = Math.abs(sL) * 4.5 * stride + breathe * 0.9;

  invincibleAura(ctx, o);

  const sh = 1 - hop * 0.04;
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
  const p: Pose = {
    o,
    going,
    hit,
    blink: o.mood === "happy" && o.time % 3.4 < 0.13,
    lx: Math.max(-1, Math.min(1, o.look)),
    sway: Math.sin(o.time * 13) * (0.12 + 0.2 * going),
  };

  const leg = (side: number, front: boolean) => {
    const swing = side === -1 ? sL : -sL;
    const lift = Math.max(0, swing) * stride;
    if (lift > 0.3 !== front) return;
    const back = Math.max(0, -swing) * stride;
    const footX = side * (10 + 5 * lift);
    const footY = 40 - 15 * lift - 3 * back;
    const s = 1 + 0.22 * lift - 0.1 * back;
    tube(ctx, side * 7.5, hipY, side * (10 + 9 * lift), (hipY + footY) / 2 - 2 * lift, footX, footY - 8 * s, 7.5, L.pants, L.edge);
    if (L.pantsStripe) stripe(ctx, side * 7.5, hipY, side * (10 + 9 * lift), (hipY + footY) / 2 - 2 * lift, footX, footY - 8 * s, 7.5, L.pantsStripe);
    shoe(ctx, footX, footY, s, side * 0.32 * lift, L.shoe, L.edge);
  };
  const arm = (side: number, front: boolean) => {
    const a = (side === -1 ? -sL : sL) * stride;
    if (!hit && a > 0.05 !== front) return;
    if (hit && !front) return;
    const sx0 = side * 14;
    const sy0 = by + 8;
    let hx = side * mix(22, 26 - 7 * Math.max(0, a), going);
    let hy = by + mix(21, 11 - 15 * a, going);
    let ex = side * 30;
    let ey = (sy0 + hy) / 2 + 5;
    if (hit) {
      hx = side * 29;
      hy = by - 20 + Math.sin(o.time * 30 + side) * 1.5;
      ex = side * 33;
      ey = by;
    }
    tube(ctx, sx0, sy0, ex, ey, hx, hy, 6.5, L.sleeve, L.edge);
    if (L.sleeveStripe) stripe(ctx, sx0, sy0, ex, ey, hx, hy, 6.5, L.sleeveStripe);
    circle(ctx, hx, hy, 5.4 * (1 + 0.16 * Math.max(0, a)));
    paint(ctx, L.hand, L.edge, 2.2);
    L.fist?.(ctx, side, hx, hy, p);
  };

  leg(-1, false);
  leg(1, false);
  arm(-1, false);
  arm(1, false);

  ctx.save();
  const gait = 0.035 * Math.cos(o.run * 2) * stride + 0.012 * breathe;
  ctx.translate(0, by + 28);
  ctx.scale(1 + gait, 1 - gait);
  ctx.translate(0, -28);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  L.behind?.(ctx, p);
  L.torso(ctx, p);
  L.head(ctx, p);
  ctx.restore();

  leg(-1, true);
  leg(1, true);
  arm(-1, true);
  arm(1, true);

  if (hit) {
    for (let i = 0; i < 3; i++) {
      const a = o.time * 7 + (i * TAU) / 3;
      star(ctx, Math.cos(a) * 20, by - 44 + Math.sin(a) * 5, 5, 5);
      paint(ctx, "#ffe45c", INK, 1.6);
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------------------
// Faces
// ---------------------------------------------------------------------------------------
/** Round cartoon eyes with the game's five moods. `lid` is the skin or fur colour around them. */
function eyes(ctx: CanvasRenderingContext2D, p: Pose, y: number, dx: number, r: number, lid: string, edge: string) {
  const mood = p.o.mood;
  const k = r / 7.8;
  for (const side of [-1, 1]) {
    const ex = side * dx;
    if (p.hit) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(ex - side * 5 * k, y - 5 * k);
      ctx.lineTo(ex + side * 4 * k, y);
      ctx.lineTo(ex - side * 5 * k, y + 5 * k);
      ctx.stroke();
      continue;
    }
    if (p.blink) {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ex, y - 2 * k, r * 0.83, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.stroke();
    } else {
      circle(ctx, ex, y, r);
      paint(ctx, "#fffdf6", edge, 1.8);
    }
    if (mood === "dizzy") {
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 14; i++) {
        const a = i * 0.9 + p.o.time * 10 * side;
        const q = i * 0.42 * k;
        if (i === 0) ctx.moveTo(ex + Math.cos(a) * q, y + Math.sin(a) * q);
        else ctx.lineTo(ex + Math.cos(a) * q, y + Math.sin(a) * q);
      }
      ctx.stroke();
      continue;
    }
    if (!p.blink) {
      const px = ex + p.lx * 2.6 * k;
      circle(ctx, px, y - 0.6 * k, (mood === "boost" ? 5.2 : 4.4) * k);
      ctx.fillStyle = edge;
      ctx.fill();
      circle(ctx, px + 1.5 * k, y - 2.4 * k, 1.6 * k);
      ctx.fillStyle = "#fff";
      ctx.fill();
      if (mood === "sticky") {
        ctx.fillStyle = lid;
        ctx.beginPath();
        ctx.arc(ex, y, r + 0.8, Math.PI * 1.05, Math.PI * 1.95);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = edge;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ex - r * 0.97, y - 1.4 * k);
        ctx.lineTo(ex + r * 0.97, y - 1.4 * k);
        ctx.stroke();
      }
    }
    const inner = mood === "sticky" ? -13 : mood === "boost" ? -12.5 : -9.2;
    const outer = mood === "sticky" ? -9.8 : mood === "boost" ? -13.5 : -12.6;
    ctx.strokeStyle = edge;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ex - side * 5.5 * k, y + inner * k);
    ctx.lineTo(ex + side * 6 * k, y + outer * k);
    ctx.stroke();
  }
}

function mouth(ctx: CanvasRenderingContext2D, p: Pose, y: number, k: number, edge: string) {
  const mood = p.o.mood;
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(k, k);
  ctx.strokeStyle = edge;
  if (mood === "happy") {
    ctx.beginPath();
    ctx.moveTo(-8, 0);
    ctx.quadraticCurveTo(0.5, 3, 9.5, -1.5);
    ctx.quadraticCurveTo(8, 10, -1, 9.5);
    ctx.quadraticCurveTo(-7.5, 8.5, -8, 0);
    ctx.closePath();
    paint(ctx, "#8f1d2c", edge, 2.2);
    ctx.beginPath();
    ctx.moveTo(-6.4, 1.6);
    ctx.quadraticCurveTo(0.5, 4.1, 8.2, 0.2);
    ctx.lineTo(7.6, 2.9);
    ctx.quadraticCurveTo(0.5, 6.3, -5.8, 4.1);
    ctx.closePath();
    ctx.fillStyle = "#fffdf6";
    ctx.fill();
  } else if (mood === "boost") {
    ctx.beginPath();
    ctx.arc(0, 0, 8.6, 0, Math.PI);
    ctx.closePath();
    paint(ctx, "#8f1d2c", edge, 2.2);
    rr(ctx, -6.2, 0.9, 12.4, 2.6, 1);
    ctx.fillStyle = "#fffdf6";
    ctx.fill();
  } else if (mood === "dizzy" || p.hit) {
    ell(ctx, 0, 4, p.hit ? 4.6 : 3.6, p.hit ? 5.2 : 4.4);
    paint(ctx, "#8f1d2c", edge, 2.2);
  } else {
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-7, 3.5);
    ctx.quadraticCurveTo(-3.5, -0.5, 0, 3.5);
    ctx.quadraticCurveTo(3.5, 7.5, 7, 3.5);
    ctx.stroke();
  }
  ctx.restore();
}

/** Glowing slanted eyes for the masked and hooded characters, with the same five moods. */
function slitEyes(ctx: CanvasRenderingContext2D, p: Pose, y: number, dx: number, color: string) {
  const mood = p.o.mood;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    const ex = side * dx;
    ctx.strokeStyle = color;
    if (p.hit) {
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(ex - 3.5, y - 3.5);
      ctx.lineTo(ex + 3.5, y + 3.5);
      ctx.moveTo(ex + 3.5, y - 3.5);
      ctx.lineTo(ex - 3.5, y + 3.5);
      ctx.stroke();
      continue;
    }
    if (mood === "dizzy") {
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let i = 0; i <= 12; i++) {
        const a = i * 0.9 + p.o.time * 10 * side;
        const q = i * 0.4;
        if (i === 0) ctx.moveTo(ex + Math.cos(a) * q, y + Math.sin(a) * q);
        else ctx.lineTo(ex + Math.cos(a) * q, y + Math.sin(a) * q);
      }
      ctx.stroke();
      continue;
    }
    if (p.blink) {
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ex - side * 4.5, y + 1);
      ctx.lineTo(ex + side * 5, y - 2);
      ctx.stroke();
      continue;
    }
    const alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * 0.28;
    ctx.fillStyle = color;
    ell(ctx, ex, y, 7.5, 5);
    ctx.fill();
    ctx.globalAlpha = alpha;
    const up = mood === "boost" ? 6 : 4;
    const down = mood === "sticky" ? 0.2 : 3.2;
    ctx.beginPath();
    ctx.moveTo(ex - side * 5, y + 1.6);
    ctx.quadraticCurveTo(ex, y - up, ex + side * 5.6, y - 3);
    ctx.quadraticCurveTo(ex + side, y + down, ex - side * 5, y + 1.6);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#fff";
    ell(ctx, ex + p.lx, y - 0.7, 1.7, 1);
    ctx.fill();
  }
}

/** Three-finger leaf emblem. */
function leaf(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, colors: readonly [string, string, string]) {
  ctx.fillStyle = colors[0];
  ell(ctx, x - s * 0.8, y + s * 0.15, s, s * 0.34, -0.6);
  ctx.fill();
  ctx.fillStyle = colors[2];
  ell(ctx, x + s * 0.8, y + s * 0.15, s, s * 0.34, 0.6);
  ctx.fill();
  ctx.fillStyle = colors[1];
  ell(ctx, x, y - s * 0.45, s * 0.36, s * 1.1);
  ctx.fill();
}

/** An open lab coat over a darker top; the hem swings with the stride. */
function labCoat(ctx: CanvasRenderingContext2D, p: Pose, inner: string, edge: string) {
  const s = p.sway * 4;
  rr(ctx, -10, 3, 20, 24, 5);
  paint(ctx, inner, edge, 2);
  for (const side of [-1, 1]) {
    poly(ctx, [side * 15, 3, side * 5, 3, side * 3, 24, side * 2.5 - s, 33, side * 19 - s, 32, side * 16.5, 16]);
    paint(ctx, "#f7f4ee", edge, 2.2);
    ctx.strokeStyle = "rgba(120,110,130,0.45)";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(side * 8, 21);
    ctx.lineTo(side * 14, 21);
    ctx.stroke();
  }
}

function locks(ctx: CanvasRenderingContext2D, p: Pose, fill: string, edge: string, bead: string, top: number) {
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x1 = side * (16 + i * 4.5) + p.sway * (3 + i);
      const y1 = 9 - i * 3;
      tube(ctx, side * (11 + i * 2), top, side * (17 + i * 4), top + 10, x1, y1, 4.2, fill, edge);
      ctx.strokeStyle = bead;
      ctx.lineWidth = 4.2;
      ctx.lineCap = "butt";
      ctx.setLineDash([1.6, 3.4]);
      ctx.beginPath();
      ctx.moveTo(side * (11 + i * 2), top);
      ctx.quadraticCurveTo(side * (17 + i * 4), top + 10, x1, y1);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.lineCap = "round";
    }
  }
}

// ---------------------------------------------------------------------------------------
// Kryptic: hooded purple alchemist
// ---------------------------------------------------------------------------------------
const kryptic: Look = {
  edge: INK,
  pants: "#1c0f22",
  sleeve: "#5a189a",
  hand: "#2a1a30",
  shoe: { upper: "#17101c", toe: "#33203c", sole: "#e040fb", trim: "#c77dff" },
  behind(ctx, p) {
    const s = p.sway * 5;
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.quadraticCurveTo(-29, 10, -34 - s, 29);
    ctx.lineTo(-25, 26);
    ctx.lineTo(-18 - s, 35);
    ctx.lineTo(-9, 28);
    ctx.lineTo(-s, 36);
    ctx.lineTo(9, 28);
    ctx.lineTo(18 - s, 35);
    ctx.lineTo(25, 26);
    ctx.lineTo(34 - s, 29);
    ctx.quadraticCurveTo(29, 10, 14, 2);
    ctx.closePath();
    paint(ctx, "#3c096c", INK, 2.4);
    ctx.strokeStyle = "#e040fb";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-32 - s, 27);
    ctx.lineTo(-25, 24);
    ctx.lineTo(-18 - s, 32.5);
    ctx.lineTo(-9, 26);
    ctx.lineTo(-s, 33.5);
    ctx.lineTo(9, 26);
    ctx.lineTo(18 - s, 32.5);
    ctx.lineTo(25, 24);
    ctx.lineTo(32 - s, 27);
    ctx.stroke();
  },
  torso(ctx) {
    rr(ctx, -13, 3, 26, 25, 6);
    paint(ctx, "#24102c", INK, 2.2);
    rr(ctx, -13, 19, 26, 4.5, 1.5);
    paint(ctx, "#7a4a2a", INK, 1.6);
    rr(ctx, -9.5, 20.5, 4, 7.5, 2);
    paint(ctx, "#d56bff", INK, 1.4);
    rr(ctx, -4.5, 20.5, 4, 7.5, 2);
    paint(ctx, "#d56bff", INK, 1.4);
  },
  head(ctx, p) {
    ctx.beginPath();
    ctx.moveTo(-22, 5);
    ctx.quadraticCurveTo(-26, -22, 1, -43);
    ctx.quadraticCurveTo(26, -22, 22, 5);
    ctx.quadraticCurveTo(0, 12, -22, 5);
    ctx.closePath();
    paint(ctx, "#6a1fb0", INK, 2.6);
    ctx.strokeStyle = "#c77dff";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(1, -40);
    ctx.lineTo(0.3, -26);
    ctx.stroke();
    ell(ctx, 0, -11, 14.5, 14);
    paint(ctx, "#12061c", "#c77dff", 1.6);
    slitEyes(ctx, p, -14, 6.6, "#ff5cf4");
    ctx.strokeStyle = "#ff5cf4";
    ctx.lineWidth = 1.8;
    if (p.hit || p.o.mood === "dizzy") {
      ell(ctx, 0, -3.5, 3, 3.4);
      ctx.stroke();
    } else {
      const open = p.o.mood === "boost" ? 3 : p.o.mood === "sticky" ? -1.5 : 1.6;
      ctx.beginPath();
      ctx.moveTo(-8, -6);
      ctx.lineTo(-6, -4 + open * 0.3);
      ctx.lineTo(-4, -5.6 + open * 0.5);
      ctx.lineTo(-2, -3 + open);
      ctx.lineTo(0, -5 + open);
      ctx.lineTo(2, -3 + open);
      ctx.lineTo(4, -5.6 + open * 0.5);
      ctx.lineTo(6, -4 + open * 0.3);
      ctx.lineTo(8, -6);
      ctx.stroke();
    }
  },
};

// ---------------------------------------------------------------------------------------
// JayDaRasta: striped beanie, beaded locks, white coat
// ---------------------------------------------------------------------------------------
const RASTA: readonly [string, string, string] = ["#d62828", "#ffd23f", "#2a9d3f"];
const rasta: Look = {
  edge: "#2b2118",
  pants: "#b8864e",
  sleeve: "#f7f4ee",
  hand: "#c98a52",
  shoe: { upper: "#d62828", toe: "#1d1d1f", sole: "#fffdf6", trim: "#ffd23f" },
  behind(ctx, p) {
    locks(ctx, p, "#c98a2b", "#5e390d", "#f3cf7a", -14);
  },
  torso(ctx, p) {
    labCoat(ctx, p, "#1d1d1f", "#2b2118");
    leaf(ctx, 0, 14, 4.2, RASTA);
  },
  head(ctx, p) {
    circle(ctx, 0, -11, 16.5);
    paint(ctx, "#c98a52", "#2b2118", 2.2);
    ctx.strokeStyle = "#2a1a10";
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.arc(0, -11, 14.4, 0.14 * Math.PI, 0.86 * Math.PI);
    ctx.stroke();
    eyes(ctx, p, -12, 7.2, 5.4, "#c98a52", "#2b2118");
    mouth(ctx, p, -3.5, 0.62, "#2b2118");
    // beanie
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-19.5, -17);
    ctx.bezierCurveTo(-27, -47, 27, -47, 19.5, -17);
    ctx.quadraticCurveTo(0, -22, -19.5, -17);
    ctx.closePath();
    ctx.save();
    ctx.clip();
    const bands: readonly [string, number][] = [["#2a9d3f", -47], ["#1d1d1f", -38.5], ["#d62828", -35], ["#ffd23f", -30], ["#1d1d1f", -25]];
    for (const [color, y] of bands) {
      ctx.fillStyle = color;
      ctx.fillRect(-28, y, 56, 32);
    }
    ctx.restore();
    ctx.strokeStyle = "#2b2118";
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
    leaf(ctx, 0, -20.5, 2.6, ["#ffd23f", "#ffd23f", "#ffd23f"]);
  },
};

// ---------------------------------------------------------------------------------------
// Funky Skunky: skunk in a lab coat with gold-rimmed purple glasses
// ---------------------------------------------------------------------------------------
const skunky: Look = {
  edge: INK,
  pants: "#1d1d1f",
  sleeve: "#f7f4ee",
  hand: "#2b2b2e",
  shoe: { upper: "#fffdf6", toe: "#7b2cbf", sole: "#fffdf6", trim: "#c77dff" },
  behind(ctx, p) {
    ctx.save();
    ctx.translate(-7, 25);
    ctx.rotate(p.sway * 0.22);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-26, 4, -40, -18, -31, -44);
    ctx.bezierCurveTo(-26, -62, -4, -62, -6, -46);
    ctx.bezierCurveTo(-16, -44, -16, -22, -2, -8);
    ctx.closePath();
    paint(ctx, "#1c1c1f", INK, 2.4);
    ctx.strokeStyle = "#fffdf6";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-9, -4);
    ctx.bezierCurveTo(-27, -12, -29, -34, -21, -48);
    ctx.stroke();
    ctx.strokeStyle = "rgba(199,125,255,0.6)";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-13, -5);
    ctx.bezierCurveTo(-30, -14, -32, -34, -25, -47);
    ctx.stroke();
    ctx.restore();
  },
  torso(ctx, p) {
    labCoat(ctx, p, "#1d1d1f", INK);
    ctx.strokeStyle = "#f4c430";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 4, 6.5, 0.12 * Math.PI, 0.88 * Math.PI);
    ctx.stroke();
    star(ctx, 0, 12, 2.6, 5);
    ctx.fillStyle = "#f4c430";
    ctx.fill();
  },
  head(ctx, p) {
    for (const side of [-1, 1]) {
      circle(ctx, side * 13.5, -25, 5.4);
      paint(ctx, "#1c1c1f", INK, 2.2);
      circle(ctx, side * 13.5, -24.5, 2.4);
      ctx.fillStyle = "#f29bb5";
      ctx.fill();
    }
    ell(ctx, 0, -11, 18.5, 16);
    paint(ctx, "#1c1c1f", INK, 2.4);
    // white blaze from the crown down to the muzzle
    ctx.beginPath();
    ctx.moveTo(-5, -26.4);
    ctx.quadraticCurveTo(0, -28.5, 5, -26.4);
    ctx.quadraticCurveTo(3, -17, 2.6, -8);
    ctx.lineTo(-2.6, -8);
    ctx.quadraticCurveTo(-3, -17, -5, -26.4);
    ctx.closePath();
    ctx.fillStyle = "#fffdf6";
    ctx.fill();
    ell(ctx, 0, -3, 10.5, 7.4);
    ctx.fillStyle = "#fffdf6";
    ctx.fill();
    eyes(ctx, p, -13, 8.4, 5.2, "#1c1c1f", INK);
    mouth(ctx, p, -2.4, 0.5, INK);
    ell(ctx, 0, -6.6, 3.2, 2.3);
    paint(ctx, "#3a2a30", INK, 1.2);
    // gold-rimmed purple glasses
    for (const side of [-1, 1]) {
      rr(ctx, side * 8.4 - 6.6, -18.6, 13.2, 10.6, 4);
      paint(ctx, "rgba(190,90,255,0.36)", "#f4c430", 1.6);
    }
    ctx.beginPath();
    ctx.moveTo(-1.8, -14);
    ctx.lineTo(1.8, -14);
    ctx.stroke();
  },
};

// ---------------------------------------------------------------------------------------
// DerpaCheef: pink tentacled head, purple and crimson robes
// ---------------------------------------------------------------------------------------
const PINK = "#ea4c9c";
const PINK_EDGE = "#7a1247";
const wizard: Look = {
  edge: INK,
  pants: "#2a0d33",
  sleeve: "#5a1a70",
  hand: PINK,
  shoe: { upper: "#17101c", toe: "#33203c", sole: "#f4b942", trim: "#f4b942" },
  behind(ctx, p) {
    const s = p.sway * 4;
    for (const side of [-1, 1]) {
      poly(ctx, [side * 12, 3, side * 31, -13, side * 22, 8]);
      paint(ctx, "#c1124f", INK, 2.2);
    }
    ctx.beginPath();
    ctx.moveTo(-14, 2);
    ctx.quadraticCurveTo(-28, 12, -31 - s, 33);
    ctx.quadraticCurveTo(-s, 40, 31 - s, 33);
    ctx.quadraticCurveTo(28, 12, 14, 2);
    ctx.closePath();
    paint(ctx, "#3b0f4f", INK, 2.4);
    ctx.strokeStyle = "#f4b942";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-29 - s, 31);
    ctx.quadraticCurveTo(-s, 37.5, 29 - s, 31);
    ctx.stroke();
  },
  torso(ctx) {
    rr(ctx, -12.5, 3, 25, 26, 5);
    paint(ctx, "#4a1259", INK, 2.2);
    ctx.strokeStyle = "#e0245e";
    ctx.lineWidth = 2.2;
    for (const y of [6.5, 11, 15.5]) {
      ctx.beginPath();
      ctx.moveTo(-8, y);
      ctx.lineTo(0, y + 3.6);
      ctx.lineTo(8, y);
      ctx.stroke();
    }
    rr(ctx, -12.5, 20.5, 25, 4.6, 2);
    paint(ctx, "#f4b942", INK, 1.6);
    circle(ctx, 0, 22.8, 4.4);
    paint(ctx, "#2a0d33", "#f4b942", 1.6);
    star(ctx, 0, 22.8, 2.8, 5);
    ctx.fillStyle = "#f4b942";
    ctx.fill();
  },
  head(ctx, p) {
    for (const [x, y, r] of [[-10, -30, 6.5], [10, -30, 6.5], [0, -33.5, 7]] as const) {
      circle(ctx, x, y, r);
      paint(ctx, PINK, PINK_EDGE, 2.2);
    }
    ell(ctx, 0, -17, 17.5, 17);
    paint(ctx, PINK, PINK_EDGE, 2.4);
    ctx.fillStyle = "rgba(255,255,255,0.28)";
    ell(ctx, -7, -27, 5, 2.6, -0.5);
    ctx.fill();
    if (!p.hit && p.o.mood !== "dizzy") {
      ctx.strokeStyle = PINK_EDGE;
      ctx.lineWidth = 2.6;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * 2.4, -17.5);
        ctx.lineTo(side * 13, -22.5 - (p.o.mood === "boost" ? 2 : 0));
        ctx.stroke();
      }
    }
    slitEyes(ctx, p, -15, 7.4, "#e7c6ff");
    const t = p.o.time;
    const wig = p.o.mood === "ouch" ? 5 : 2.4 + 1.6 * p.going;
    for (const [i, x] of ([-9, 9, -4.6, 4.6, 0] as const).entries()) {
      const w = Math.sin(t * 3.4 + i * 1.7) * wig;
      const len = 13 + (i % 2) * 3 + (i === 4 ? 6 : 0);
      tube(ctx, x * 0.8, -9, x * 1.3 + w, -9 + len * 0.55, x * 1.15 - w * 0.6 + p.sway * 2, -9 + len, 4.4, PINK, PINK_EDGE);
    }
  },
};

// ---------------------------------------------------------------------------------------
// Pseyesjay: ghillie hood, face mask, red lenses
// ---------------------------------------------------------------------------------------
const MOSS = "#5c6b2a";
const MOSS_EDGE = "#262e10";
function fringe(ctx: CanvasRenderingContext2D, marks: readonly (readonly [number, number, number])[], s: number) {
  ctx.strokeStyle = "#b5c046";
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (const [x, y, lean] of marks) {
    ctx.moveTo(x, y);
    ctx.lineTo(x + lean - s, y + 5);
  }
  ctx.stroke();
}
const operative: Look = {
  edge: "#1c1712",
  pants: "#46522a",
  sleeve: MOSS,
  hand: "#2b261e",
  shoe: { upper: "#5a4028", toe: "#3b2a1a", sole: "#1c1712", trim: "#e5383b" },
  behind(ctx, p) {
    const s = p.sway * 4;
    poly(ctx, [-14, 1, -27, 8, -24, 14, -33 - s, 20, -27, 25, -34 - s, 33, -23, 30, -18 - s, 37, -9, 30, -s, 35, 9, 30, 18 - s, 37, 23, 30, 34 - s, 33, 27, 25, 33 - s, 20, 24, 14, 27, 8, 14, 1]);
    paint(ctx, MOSS, MOSS_EDGE, 2.4);
    fringe(ctx, [[-25, 13, -2], [-28, 24, -2], [-19, 27, -1], [19, 27, 1], [28, 24, 2], [25, 13, 2], [-6, 27, 0], [6, 27, 0]], s);
  },
  torso(ctx) {
    rr(ctx, -13, 3, 26, 25, 5);
    paint(ctx, "#4d5a26", "#1c1712", 2.2);
    ctx.fillStyle = "#36401a";
    ell(ctx, -6, 11, 4.4, 3, 0.3);
    ctx.fill();
    ell(ctx, 5.5, 16, 5, 2.8, -0.3);
    ctx.fill();
    ctx.fillStyle = "#77813a";
    ell(ctx, 1, 8, 3.2, 1.9, 0.2);
    ctx.fill();
    ctx.fillStyle = "#e5383b";
    ctx.fillRect(6, 8.4, 5.4, 1.8);
    ctx.fillRect(7.8, 6.6, 1.8, 5.4);
    rr(ctx, -13, 20, 26, 5, 1.5);
    paint(ctx, "#3b2f1e", "#1c1712", 1.6);
    rr(ctx, -9.5, 19, 6.5, 7.5, 1.5);
    paint(ctx, "#6b5a36", "#1c1712", 1.4);
    rr(ctx, 3, 19, 6.5, 7.5, 1.5);
    paint(ctx, "#6b5a36", "#1c1712", 1.4);
  },
  head(ctx, p) {
    const s = p.sway * 3;
    ctx.beginPath();
    ctx.moveTo(-20, 4);
    ctx.lineTo(-24 - s, -5);
    ctx.lineTo(-19.5, -11);
    ctx.quadraticCurveTo(-23, -36, 0, -37);
    ctx.quadraticCurveTo(23, -36, 19.5, -11);
    ctx.lineTo(24 - s, -5);
    ctx.lineTo(20, 4);
    ctx.quadraticCurveTo(0, 10, -20, 4);
    ctx.closePath();
    paint(ctx, MOSS, MOSS_EDGE, 2.6);
    fringe(ctx, [[-15, -27, -2], [-18, -17, -2], [-6, -33, -1], [5, -33, 1], [17, -18, 2], [-19, -3, -1], [19, -3, 1]], s);
    ell(ctx, 0, -10, 13.5, 12.5);
    paint(ctx, "#15130f", MOSS_EDGE, 1.6);
    ctx.beginPath();
    ctx.arc(0, -10, 12, 0.02 * Math.PI, 0.98 * Math.PI);
    ctx.quadraticCurveTo(0, -13, 12, -9.2);
    ctx.closePath();
    paint(ctx, "#8c7a5c", "#3b2f1e", 1.6);
    ctx.fillStyle = "#3b2f1e";
    for (const x of [-3.4, 0, 3.4]) {
      circle(ctx, x, -3, 0.9);
      ctx.fill();
    }
    slitEyes(ctx, p, -14.5, 6.2, "#ff3b3b");
    // flip-up goggles
    ctx.save();
    ctx.translate(9, -31);
    ctx.rotate(0.36);
    rr(ctx, -9.5, -4.2, 19, 8.4, 3.4);
    paint(ctx, "#22201c", "#0d0c0a", 1.6);
    for (const x of [-5.6, 0, 5.6]) {
      circle(ctx, x, 0, 2.5);
      paint(ctx, "#ff3b3b", "#0d0c0a", 1);
      circle(ctx, x - 0.7, -0.8, 0.8);
      ctx.fillStyle = "#ffd0d0";
      ctx.fill();
    }
    ctx.restore();
  },
};

// ---------------------------------------------------------------------------------------
// Trom: conical straw hat, face mask, layered poncho
// ---------------------------------------------------------------------------------------
function ponchoBack(ctx: CanvasRenderingContext2D, s: number) {
  poly(ctx, [-14, 2, -31 - s, 22, -23, 24, -25 - s, 32, -13, 28, -9 - s, 36, 0, 30, 9 - s, 36, 13, 28, 25 - s, 32, 23, 24, 31 - s, 22, 14, 2]);
}
const SKIN = "#e0a064";
const strawHat: Look = {
  edge: INK,
  pants: "#1d1d1f",
  sleeve: "#2e8b3d",
  hand: SKIN,
  shoe: { upper: "#1d1d1f", toe: "#f2c12e", sole: "#fffdf6", trim: "#e5383b" },
  behind(ctx, p) {
    const s = p.sway * 4;
    // sword handle over the shoulder
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(-12, 2);
    ctx.lineTo(-27, -22);
    ctx.stroke();
    ctx.strokeStyle = "#f2c12e";
    ctx.lineWidth = 3;
    ctx.lineCap = "butt";
    ctx.setLineDash([2.4, 2.4]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "round";
    ponchoBack(ctx, s);
    paint(ctx, "#c9302c", INK, 2.4);
    ctx.save();
    ctx.translate(0, 2);
    ctx.scale(0.8, 0.84);
    ponchoBack(ctx, s);
    paint(ctx, "#f2c12e", INK, 1.6);
    ctx.restore();
    locks(ctx, p, "#b9772a", "#5e390d", "#f2c12e", -10);
  },
  torso(ctx) {
    poly(ctx, [-15, 3, 15, 3, 19, 20, 10, 18, 0, 29, -10, 18, -19, 20]);
    paint(ctx, "#2e8b3d", INK, 2.2);
    ctx.strokeStyle = "#ffd23f";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-15.5, 17);
    ctx.lineTo(-9.5, 15.5);
    ctx.lineTo(0, 25.5);
    ctx.lineTo(9.5, 15.5);
    ctx.lineTo(15.5, 17);
    ctx.stroke();
    circle(ctx, 0, 11.5, 4.8);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 6.7);
    ctx.lineTo(0, 16.3);
    ctx.moveTo(0, 11.5);
    ctx.lineTo(-3.4, 14.9);
    ctx.moveTo(0, 11.5);
    ctx.lineTo(3.4, 14.9);
    ctx.stroke();
  },
  head(ctx, p) {
    ell(ctx, 0, 6.5, 4, 4.6);
    paint(ctx, "#8a5a2b", INK, 1.6);
    circle(ctx, 0, -9, 16);
    paint(ctx, SKIN, INK, 2.2);
    ctx.beginPath();
    ctx.arc(0, -9, 16, 0.07 * Math.PI, 0.93 * Math.PI);
    ctx.closePath();
    paint(ctx, "#1d1d1f", INK, 2);
    leaf(ctx, 0, 0.5, 3.4, ["#4cd137", "#4cd137", "#4cd137"]);
    eyes(ctx, p, -10.5, 7, 4.8, SKIN, INK);
    // hat
    ctx.save();
    ctx.rotate(-0.07);
    ctx.beginPath();
    ctx.moveTo(-33, -22);
    ctx.quadraticCurveTo(0, -15, 33, -22);
    ctx.lineTo(3, -47);
    ctx.closePath();
    paint(ctx, "#dba25c", "#5e390d", 2.4);
    ctx.strokeStyle = "rgba(94,57,13,0.45)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const x of [-21, -9, 4, 16, 26]) {
      ctx.moveTo(3, -46);
      ctx.lineTo(x, -19.5 - Math.abs(x) * 0.06);
    }
    ctx.moveTo(-17, -32);
    ctx.quadraticCurveTo(2, -27, 20, -32);
    ctx.stroke();
    ctx.fillStyle = "#3fae4a";
    ell(ctx, -15, -27, 3.6, 1.7, -0.5);
    ctx.fill();
    ell(ctx, 16, -25, 3.6, 1.7, 0.5);
    ctx.fill();
    ell(ctx, -3, -38, 3, 1.5, 0.9);
    ctx.fill();
    circle(ctx, 6, -29, 3.6);
    paint(ctx, "#fffdf6", INK, 1.2);
    ctx.beginPath();
    ctx.arc(6, -29, 3.6, -0.5 * Math.PI, 0.5 * Math.PI);
    ctx.closePath();
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.restore();
  },
};

// ---------------------------------------------------------------------------------------
// Thinklikeh20: wild-haired scientist, purple goggles, patterned waistcoat
// ---------------------------------------------------------------------------------------
const HAIR = "#ece2f2";
const HAIR_EDGE = "#7d6496";
const OLD_SKIN = "#e6a877";
const thinklike: Look = {
  edge: "#2b2118",
  pants: "#5c4332",
  sleeve: "#f7f4ee",
  hand: OLD_SKIN,
  shoe: { upper: "#4a3226", toe: "#6b4a36", sole: "#2b2118", trim: "#d9a441" },
  behind(ctx, p) {
    const puffs: readonly (readonly [number, number, number])[] = [[-19, -12, 8], [-22, -23, 8.5], [-15, -33, 8.5], [-4, -38, 9], [8, -37, 8.5], [18, -30, 8.5], [23, -20, 8], [20, -10, 7.5]];
    for (const [i, [x, y, r]] of puffs.entries()) {
      circle(ctx, x + Math.sin(p.o.time * 5 + i) * p.going * 0.9 - p.sway * 3, y, r);
      paint(ctx, HAIR, HAIR_EDGE, 2.2);
    }
  },
  torso(ctx, p) {
    labCoat(ctx, p, "#6a2c91", "#2b2118");
    ctx.strokeStyle = "#f2a53a";
    ctx.lineWidth = 1.4;
    for (const [x, y] of [[-5, 16], [5, 13], [-4, 23], [5, 22]] as const) {
      ctx.beginPath();
      ctx.arc(x, y, 2, 0.2, 4.6);
      ctx.stroke();
    }
    poly(ctx, [-2.4, 4, 2.4, 4, 3.4, 13, 0, 17, -3.4, 13]);
    paint(ctx, "#c1272d", "#2b2118", 1.4);
    rr(ctx, -15.5, 7, 8.5, 4.6, 1);
    paint(ctx, "#17121a", "#d62828", 1.2);
    leaf(ctx, -11, 17.5, 2.6, ["#3f8f2f", "#3f8f2f", "#3f8f2f"]);
    ctx.fillStyle = "#3fd15b";
    ctx.fillRect(10, 22, 1.8, 5);
    ctx.fillStyle = "#e040fb";
    ctx.fillRect(12.6, 22, 1.8, 5);
  },
  head(ctx, p) {
    circle(ctx, 0, -11, 15.5);
    paint(ctx, OLD_SKIN, "#2b2118", 2.2);
    for (const [x, y, r] of [[-12, -23, 5.5], [-3, -27, 6], [7, -26.5, 5.5], [14, -21, 5]] as const) {
      circle(ctx, x, y, r);
      paint(ctx, HAIR, HAIR_EDGE, 2);
    }
    // goggles pushed up on the forehead
    rr(ctx, -12, -25.5, 24, 4, 2);
    paint(ctx, "#5a3a1e", "#2b2118", 1.4);
    for (const side of [-1, 1]) {
      circle(ctx, side * 6.4, -24.5, 4.8);
      paint(ctx, "#b24dff", "#b8822e", 2);
      circle(ctx, side * 6.4 - 1.4, -26, 1.3);
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.fill();
    }
    eyes(ctx, p, -12, 6.6, 4.6, OLD_SKIN, "#2b2118");
    for (const side of [-1, 1]) {
      circle(ctx, side * 6.6, -12, 6);
      paint(ctx, "rgba(240,110,200,0.22)", "#b8822e", 1.3);
    }
    mouth(ctx, p, -3.2, 0.5, "#2b2118");
    // moustache and chin tuft
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(0, -6.5);
      ctx.quadraticCurveTo(side * 6, -9, side * 11.5, -3.5);
      ctx.quadraticCurveTo(side * 5, -3, 0, -4.4);
      ctx.closePath();
      paint(ctx, "#fbf7f2", HAIR_EDGE, 1.4);
    }
    poly(ctx, [-2.6, 2.6, 2.6, 2.6, 0, 7.5]);
    paint(ctx, "#fbf7f2", HAIR_EDGE, 1.4);
    // cigar
    ctx.save();
    ctx.translate(5.5, -1.6);
    ctx.rotate(0.3);
    rr(ctx, 0, -1.9, 12, 3.8, 1.9);
    paint(ctx, "#a8662e", "#2b2118", 1.3);
    ctx.fillStyle = "#ff7a2f";
    ctx.fillRect(10.2, -1.2, 1.6, 2.4);
    ctx.restore();
  },
};

// ---------------------------------------------------------------------------------------
// Syrup: glossy syrup drop in shades and a lab coat
// ---------------------------------------------------------------------------------------
const AMBER = "#ff8f12";
const AMBER_EDGE = "#8a3406";
const syrup: Look = {
  edge: INK,
  pants: "#1d1d1f",
  sleeve: "#f7f4ee",
  hand: "#ffb52e",
  shoe: { upper: "#fffdf6", toe: "#1d1d1f", sole: "#fffdf6", trim: "#ff8f12" },
  torso(ctx, p) {
    labCoat(ctx, p, "#1d1d1f", INK);
    ctx.strokeStyle = "#ffb52e";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let i = 0; i <= 6; i++) {
      const a = (i * TAU) / 6 + Math.PI / 6;
      if (i === 0) ctx.moveTo(Math.cos(a) * 3.6, 13 + Math.sin(a) * 3.6);
      else ctx.lineTo(Math.cos(a) * 3.6, 13 + Math.sin(a) * 3.6);
    }
    ctx.stroke();
    rr(ctx, -10, 20, 20, 4.4, 1.5);
    paint(ctx, "#ff8f12", INK, 1.5);
    rr(ctx, -3, 19.4, 6, 5.6, 1.2);
    paint(ctx, "#ffd23f", INK, 1.3);
    rr(ctx, 7.5, 9, 7.5, 3.4, 1);
    paint(ctx, "#1d1d1f", "#fffdf6", 0.9);
  },
  head(ctx, p) {
    const t = p.sway * 6;
    // teardrop with a curled tip that trails behind
    ctx.beginPath();
    ctx.moveTo(-18.5, -9);
    ctx.bezierCurveTo(-19, -26, -7, -34, 3 - t * 0.3, -44);
    ctx.bezierCurveTo(10 - t, -50, 19 - t, -45, 17 - t, -37);
    ctx.bezierCurveTo(15 - t, -41, 10 - t * 0.6, -41, 11, -33);
    ctx.bezierCurveTo(18, -27, 19, -18, 18.5, -9);
    ctx.bezierCurveTo(18, 4, 7, 7, 2.6, 7);
    ctx.quadraticCurveTo(2, 12, 0, 12.5);
    ctx.quadraticCurveTo(-2, 12, -2.6, 7);
    ctx.bezierCurveTo(-7, 7, -18, 4, -18.5, -9);
    ctx.closePath();
    const g = ctx.createLinearGradient(-16, -40, 14, 8);
    g.addColorStop(0, "#ffc247");
    g.addColorStop(0.5, AMBER);
    g.addColorStop(1, "#e55f06");
    paint(ctx, g, AMBER_EDGE, 2.6);
    ctx.fillStyle = "rgba(255,255,255,0.6)";
    ell(ctx, -9, -24, 2.6, 6, 0.5);
    ctx.fill();
    ell(ctx, 13 - t, -44, 1.6, 2.6, -0.6);
    ctx.fill();
    // shades; the lenses carry the mood
    const mood = p.o.mood;
    const browLift = mood === "boost" ? -2 : mood === "sticky" ? 1.5 : 0;
    ctx.strokeStyle = AMBER_EDGE;
    ctx.lineWidth = 2.4;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 2.6, -19.5 + (mood === "sticky" ? -2 : 0));
      ctx.lineTo(side * 12.5, -22.5 + browLift);
      ctx.stroke();
    }
    for (const side of [-1, 1]) {
      poly(ctx, [side * 1.4, -17.5, side * 17, -18, side * 15.5, -9.5, side * 4, -8.5]);
      paint(ctx, "#17121a", "#ff8f12", 1.5);
      const cx = side * 9;
      const cy = -13.4;
      ctx.strokeStyle = "#ffb52e";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      if (p.hit) {
        ctx.moveTo(cx - 2.6, cy - 2.6);
        ctx.lineTo(cx + 2.6, cy + 2.6);
        ctx.moveTo(cx + 2.6, cy - 2.6);
        ctx.lineTo(cx - 2.6, cy + 2.6);
      } else if (mood === "dizzy") {
        for (let i = 0; i <= 10; i++) {
          const a = i * 0.9 + p.o.time * 10 * side;
          const q = i * 0.3;
          if (i === 0) ctx.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
          else ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
        }
      } else if (side === -1) {
        const beat = mood === "boost" ? 3.4 : p.blink ? 0.4 : 2.2;
        ctx.moveTo(cx - 4.6, cy);
        ctx.lineTo(cx - 1.6, cy);
        ctx.lineTo(cx - 0.6, cy - beat);
        ctx.lineTo(cx + 0.8, cy + beat);
        ctx.lineTo(cx + 1.8, cy);
        ctx.lineTo(cx + 4.6, cy);
      } else {
        ctx.moveTo(cx - 1, cy - 3);
        ctx.lineTo(cx - 1, cy - 1);
        ctx.lineTo(cx - 3.2, cy + 2.8);
        ctx.lineTo(cx + 3.2, cy + 2.8);
        ctx.lineTo(cx + 1, cy - 1);
        ctx.lineTo(cx + 1, cy - 3);
      }
      ctx.stroke();
    }
    mouth(ctx, p, -4.6, 0.72, AMBER_EDGE);
  },
};

// ---------------------------------------------------------------------------------------
// Joe B: Rottweiler in a hoodie and lab coat
// ---------------------------------------------------------------------------------------
const FUR = "#211a1c";
const TAN = "#d2802e";
const joeB: Look = {
  edge: "#120d0f",
  pants: "#1d1d1f",
  sleeve: "#f7f4ee",
  hand: "#3a2c2e",
  shoe: { upper: "#2a2022", toe: TAN, sole: "#3a2c2e", trim: "#120d0f" },
  behind(ctx, p) {
    // curled tail
    ctx.save();
    ctx.translate(10, 24);
    ctx.rotate(p.sway * 0.9);
    tube(ctx, 0, 0, 16, 2, 19, -11, 5.5, FUR, "#120d0f");
    tube(ctx, 19, -11, 20, -17, 14, -18, 4.4, TAN, "#120d0f");
    ctx.restore();
    // hood resting on the shoulders
    ell(ctx, 0, 2, 19.5, 8.5);
    paint(ctx, "#2a2226", "#120d0f", 2.2);
  },
  torso(ctx, p) {
    labCoat(ctx, p, "#1d1d1f", "#120d0f");
    ctx.strokeStyle = "#cfd3da";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-6, 4);
    ctx.lineTo(0, 13);
    ctx.lineTo(6, 4);
    ctx.stroke();
    poly(ctx, [0, 12, 5, 20, -5, 20]);
    paint(ctx, "#17121a", "#eef0f4", 1.4);
    ctx.strokeStyle = "#eef0f4";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const x of [-3, 0, 3]) {
      ctx.moveTo(x, 20);
      ctx.lineTo(x, 22.5 + (x === 0 ? 1.6 : 0));
    }
    ctx.stroke();
    poly(ctx, [-12, 9, -9, 14, -15, 14]);
    paint(ctx, "#f7f4ee", "#120d0f", 1.1);
  },
  head(ctx, p) {
    // floppy ears
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * 14.5, -22);
      ctx.rotate(side * (0.25 + p.sway * 0.5 + p.going * 0.15));
      poly(ctx, [-side * 4, -3, side * 7, -2, side * 8, 9, side * 2.5, 13, -side * 3, 5]);
      paint(ctx, FUR, "#120d0f", 2.2);
      ctx.restore();
    }
    ell(ctx, 0, -13, 17.5, 16);
    paint(ctx, FUR, "#120d0f", 2.4);
    // tan cheeks, muzzle and brow spots
    ctx.fillStyle = TAN;
    ell(ctx, -11, -5, 5, 5.5, 0.4);
    ctx.fill();
    ell(ctx, 11, -5, 5, 5.5, -0.4);
    ctx.fill();
    ell(ctx, 0, -3.6, 10.5, 8);
    paint(ctx, "#b96a22", "#120d0f", 1.8);
    ell(ctx, 0, -7.5, 7.5, 4.6);
    ctx.fillStyle = "#3a2c2e";
    ctx.fill();
    eyes(ctx, p, -16.5, 7.4, 4.6, FUR, "#120d0f");
    ctx.fillStyle = TAN;
    for (const side of [-1, 1]) {
      ell(ctx, side * 7.4, -23.6, 2.6, 1.6, side * 0.3);
      ctx.fill();
    }
    ell(ctx, 0, -9, 4.4, 3);
    paint(ctx, "#120d0f");
    ctx.fillStyle = "rgba(255,255,255,0.35)";
    ell(ctx, -1.2, -10, 1.4, 0.7);
    ctx.fill();
    mouth(ctx, p, -3.4, 0.5, "#120d0f");
  },
};

// ---------------------------------------------------------------------------------------
// Nymphmare: long platinum hair, black cat on the shoulder, platform boots
// ---------------------------------------------------------------------------------------
const BLONDE = "#f6e3c4";
const BLONDE_EDGE = "#a8793f";
const NYMPH_SKIN = "#e5a66b";
const nymphmare: Look = {
  edge: INK,
  pants: "#1b161f",
  sleeve: "#f7f4ee",
  hand: "#8e3fd0",
  shoe: { upper: "#17121a", toe: "#2c2233", sole: "#17121a", trim: "#d38bff" },
  behind(ctx, p) {
    const s = p.sway * 7;
    // hair streams behind and down one side
    ctx.beginPath();
    ctx.moveTo(-6, -30);
    ctx.bezierCurveTo(-28, -30, -30, -8, -27 - s * 0.5, 6);
    ctx.bezierCurveTo(-25, 16, -34 - s, 22, -28 - s, 33);
    ctx.bezierCurveTo(-24 - s, 26, -19 - s * 0.6, 30, -17, 22);
    ctx.bezierCurveTo(-13, 14, -12, 4, -10, -6);
    ctx.bezierCurveTo(4, -2, 20, -6, 19, -22);
    ctx.bezierCurveTo(16, -32, 4, -32, -6, -30);
    ctx.closePath();
    paint(ctx, BLONDE, BLONDE_EDGE, 2.4);
    ctx.strokeStyle = "rgba(168,121,63,0.55)";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-20, -14);
    ctx.bezierCurveTo(-24, 0, -20, 12, -25 - s * 0.7, 25);
    ctx.moveTo(-15, -8);
    ctx.bezierCurveTo(-18, 4, -16, 12, -20 - s * 0.5, 21);
    ctx.stroke();
    // black cat perched on the other shoulder
    tube(ctx, 21, 4, 30, 8, 28 + p.sway * 4, 17, 2.6, "#17121a", INK);
    ell(ctx, 19, 1.5, 6.5, 5.5);
    paint(ctx, "#17121a", INK, 1.8);
    poly(ctx, [14.6, -8, 16, -13.5, 19, -9.5]);
    paint(ctx, "#17121a", INK, 1.6);
    poly(ctx, [20.6, -9.5, 24, -13.5, 25, -7.6]);
    paint(ctx, "#17121a", INK, 1.6);
    circle(ctx, 20, -6, 5.6);
    paint(ctx, "#17121a", INK, 1.8);
    ctx.fillStyle = "#ffd23f";
    ell(ctx, 18, -6.4, 1.3, p.blink ? 0.3 : 1);
    ctx.fill();
    ell(ctx, 22.2, -6.4, 1.3, p.blink ? 0.3 : 1);
    ctx.fill();
  },
  torso(ctx, p) {
    labCoat(ctx, p, "#17121a", INK);
    ctx.strokeStyle = "#d38bff";
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-6, 6.5);
    ctx.quadraticCurveTo(-3, 9, 0, 6.5);
    ctx.quadraticCurveTo(3, 9, 6, 6.5);
    ctx.moveTo(0, 8);
    ctx.lineTo(0, 19);
    ctx.stroke();
    rr(ctx, -10, 20, 20, 4, 1.4);
    paint(ctx, "#2c2233", INK, 1.4);
    rr(ctx, -2.6, 19.6, 5.2, 4.8, 1);
    paint(ctx, "#cfd3da", INK, 1.2);
    rr(ctx, -6, 1.6, 12, 2.8, 1.2);
    paint(ctx, "#17121a", "#cfd3da", 1);
  },
  head(ctx, p) {
    circle(ctx, 0, -12, 15);
    paint(ctx, NYMPH_SKIN, INK, 2.2);
    eyes(ctx, p, -12.5, 6.6, 4.6, NYMPH_SKIN, INK);
    // lashes
    if (!p.hit) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(10.6, -14.5);
      ctx.lineTo(14, -17);
      ctx.stroke();
    }
    const mood = p.o.mood;
    if (mood === "happy" || mood === "sticky") {
      ctx.beginPath();
      ctx.moveTo(-4.6, -3.6);
      ctx.quadraticCurveTo(-2, -5.6, 0, -4.4);
      ctx.quadraticCurveTo(2, -5.6, 4.6, -3.6);
      ctx.quadraticCurveTo(0, mood === "happy" ? 1.2 : -2.4, -4.6, -3.6);
      ctx.closePath();
      paint(ctx, "#3a1247", INK, 1.2);
    } else {
      mouth(ctx, p, -4.4, 0.42, "#3a1247");
    }
    // fringe sweeps over one eye
    ctx.beginPath();
    ctx.moveTo(8, -27.5);
    ctx.bezierCurveTo(-6, -32, -19, -26, -17.5, -10);
    ctx.bezierCurveTo(-17, -3, -13, -1, -11.5, -5);
    ctx.bezierCurveTo(-9, -15, -3, -21, 8, -22.5);
    ctx.bezierCurveTo(13, -22, 16, -19, 16.5, -15);
    ctx.bezierCurveTo(18, -22, 14, -27, 8, -27.5);
    ctx.closePath();
    paint(ctx, BLONDE, BLONDE_EDGE, 2);
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ell(ctx, -6, -25, 5, 1.6, -0.3);
    ctx.fill();
  },
};

// ---------------------------------------------------------------------------------------
// Professor Provolone: smiley scholar in a mortarboard, glasses and a red bow tie
// ---------------------------------------------------------------------------------------
function bowTie(ctx: CanvasRenderingContext2D, y: number, fill: string, edge: string) {
  for (const side of [-1, 1]) {
    poly(ctx, [0, y, side * 7.5, y - 4, side * 7.5, y + 4]);
    paint(ctx, fill, edge, 1.5);
  }
  circle(ctx, 0, y, 2.2);
  paint(ctx, fill, edge, 1.5);
}
const SMILEY = "#ffd23f";
const SMILEY_EDGE = "#7a4b08";
const professor: Look = {
  edge: "#2b2118",
  pants: "#5c4332",
  sleeve: "#f7f4ee",
  hand: "#fffdf6",
  shoe: { upper: "#4a3226", toe: "#6b4a36", sole: "#2b2118", trim: "#d9a441" },
  torso(ctx, p) {
    labCoat(ctx, p, "#8a5a2b", "#2b2118");
    poly(ctx, [-4.5, 3, 4.5, 3, 0, 14]);
    paint(ctx, "#fffdf6", "#2b2118", 1.3);
    ctx.fillStyle = "#e9b949";
    for (const y of [16.5, 20.5, 24.5]) {
      circle(ctx, 0, y, 1.3);
      ctx.fill();
    }
    // pens in the coat pocket
    for (const [i, color] of (["#2f6fe0", "#d62828", "#e9b949"] as const).entries()) {
      ctx.fillStyle = color;
      ctx.fillRect(-14.5 + i * 2.3, 9.5, 1.6, 4.5);
    }
  },
  head(ctx, p) {
    circle(ctx, 0, -12, 16);
    const g = ctx.createRadialGradient(-5, -18, 2, 0, -12, 17);
    g.addColorStop(0, "#ffe98a");
    g.addColorStop(1, SMILEY);
    paint(ctx, g, SMILEY_EDGE, 2.2);
    eyes(ctx, p, -13.5, 6.8, 4.6, SMILEY, "#2b2118");
    // black-rimmed glasses
    ctx.strokeStyle = "#17121a";
    ctx.lineWidth = 1.8;
    for (const side of [-1, 1]) {
      rr(ctx, side * 6.8 - 6, -19, 12, 10.5, 2.4);
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(-0.8, -15);
    ctx.lineTo(0.8, -15);
    ctx.stroke();
    mouth(ctx, p, -4.6, 0.62, "#2b2118");
    // mortarboard and swinging tassel
    poly(ctx, [-11.5, -24.5, 11.5, -24.5, 10, -30, -10, -30]);
    paint(ctx, "#2a2530", "#120d0f", 1.8);
    poly(ctx, [-23, -31.5, 0, -38.5, 23, -31.5, 0, -25.5]);
    paint(ctx, "#17121a", "#120d0f", 2);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-17, -31.8);
    ctx.lineTo(0, -36.8);
    ctx.stroke();
    const tx = 18 - p.sway * 7;
    ctx.strokeStyle = "#e9b949";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -32);
    ctx.lineTo(16.5, -30);
    ctx.lineTo(tx, -22);
    ctx.stroke();
    poly(ctx, [tx - 1.6, -22.5, tx + 1.6, -22.5, tx + 3, -14.5, tx - 3, -14.5]);
    paint(ctx, "#e9b949", "#7a4b08", 1.2);
    circle(ctx, 0, -32, 1.6);
    paint(ctx, "#e9b949", "#7a4b08", 1);
    bowTie(ctx, 4.6, "#d62828", "#5c0f14");
  },
};

// ---------------------------------------------------------------------------------------
// Human: tuxedo, bow tie and a fedora
// ---------------------------------------------------------------------------------------
const GREY = "#aaa7b3";
const GREY_EDGE = "#3b3745";
const greyAlien: Look = {
  edge: "#120d0f",
  pants: "#17121a",
  sleeve: "#17121a",
  hand: GREY,
  shoe: { upper: "#17121a", toe: "#2a2530", sole: "#120d0f", trim: "#b24dff" },
  torso(ctx) {
    rr(ctx, -13, 3, 26, 26, 6);
    paint(ctx, "#17121a", "#120d0f", 2.2);
    poly(ctx, [-5.5, 3, 5.5, 3, 2.4, 24, -2.4, 24]);
    paint(ctx, "#fffdf6", "#120d0f", 1.3);
    for (const side of [-1, 1]) {
      poly(ctx, [side * 5.5, 3, side * 10.5, 4.5, side * 2.4, 24]);
      paint(ctx, "#2f2936", "#120d0f", 1.3);
    }
    ctx.fillStyle = "#17121a";
    for (const y of [12, 16.5, 21]) {
      circle(ctx, 0, y, 0.9);
      ctx.fill();
    }
    poly(ctx, [7, 13, 11.5, 13, 9.2, 10]);
    ctx.fillStyle = "#fffdf6";
    ctx.fill();
  },
  head(ctx, p) {
    const mood = p.o.mood;
    ctx.beginPath();
    ctx.moveTo(0, 5.5);
    ctx.bezierCurveTo(-8, 4.5, -19.5, -8, -18.5, -20);
    ctx.bezierCurveTo(-17.5, -34, 17.5, -34, 18.5, -20);
    ctx.bezierCurveTo(19.5, -8, 8, 4.5, 0, 5.5);
    ctx.closePath();
    const g = ctx.createLinearGradient(-14, -30, 12, 4);
    g.addColorStop(0, "#cfccd8");
    g.addColorStop(1, "#8d8a98");
    paint(ctx, g, GREY_EDGE, 2.2);
    for (const side of [-1, 1]) {
      const ex = side * 8.6;
      const ey = -12.5;
      if (p.hit) {
        ctx.strokeStyle = "#17121a";
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(ex - 4.5, ey - 3.5);
        ctx.lineTo(ex + 4.5, ey + 3.5);
        ctx.moveTo(ex + 4.5, ey - 3.5);
        ctx.lineTo(ex - 4.5, ey + 3.5);
        ctx.stroke();
        continue;
      }
      const ry = p.blink ? 0.9 : mood === "sticky" ? 3 : mood === "boost" ? 6.4 : 5.4;
      ell(ctx, ex, ey, 7.8, ry, side * 0.45);
      paint(ctx, "#120d14", GREY_EDGE, 1.4);
      if (p.blink) continue;
      if (mood === "dizzy") {
        ctx.strokeStyle = "#d58bff";
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (let i = 0; i <= 10; i++) {
          const a = i * 0.9 + p.o.time * 10 * side;
          const q = i * 0.42;
          if (i === 0) ctx.moveTo(ex + Math.cos(a) * q, ey + Math.sin(a) * q);
          else ctx.lineTo(ex + Math.cos(a) * q, ey + Math.sin(a) * q);
        }
        ctx.stroke();
        continue;
      }
      ctx.fillStyle = "rgba(178,77,255,0.55)";
      ell(ctx, ex + side * 1.5, ey + 1.6, 4, ry * 0.4, side * 0.45);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ell(ctx, ex - 1.5 + p.lx * 1.6, ey - ry * 0.35, 2.2, Math.min(1.5, ry * 0.3), side * 0.45);
      ctx.fill();
    }
    ctx.fillStyle = GREY_EDGE;
    for (const side of [-1, 1]) {
      ell(ctx, side * 1.3, -4.4, 0.6, 1);
      ctx.fill();
    }
    ctx.strokeStyle = GREY_EDGE;
    ctx.lineWidth = 1.6;
    if (p.hit || mood === "dizzy") {
      ell(ctx, 0, 0.2, 2, 2.4);
      paint(ctx, "#3b2540", GREY_EDGE, 1.4);
    } else {
      ctx.beginPath();
      ctx.moveTo(-4.5, -1);
      ctx.quadraticCurveTo(0.5, mood === "sticky" ? -1.4 : 2.6, 5.5, -2.2);
      ctx.stroke();
    }
    // fedora, tipped a little
    ctx.save();
    ctx.translate(0, -25);
    ctx.rotate(-0.13);
    ell(ctx, 0, 0, 23.5, 5.4);
    paint(ctx, "#17121a", "#120d0f", 2);
    ctx.beginPath();
    ctx.moveTo(-13.5, -0.5);
    ctx.lineTo(-11.5, -11.5);
    ctx.quadraticCurveTo(-5, -17, 0, -13.5);
    ctx.quadraticCurveTo(6, -17.5, 12, -11.5);
    ctx.lineTo(13.5, -0.5);
    ctx.quadraticCurveTo(0, 3.4, -13.5, -0.5);
    ctx.closePath();
    paint(ctx, "#211b26", "#120d0f", 2);
    ctx.beginPath();
    ctx.moveTo(-13.4, -0.8);
    ctx.lineTo(-12.7, -5);
    ctx.quadraticCurveTo(0, -1.4, 12.8, -5);
    ctx.lineTo(13.4, -0.8);
    ctx.quadraticCurveTo(0, 3, -13.4, -0.8);
    ctx.closePath();
    paint(ctx, "#f1eef5", "#120d0f", 1.2);
    ctx.restore();
    bowTie(ctx, 5.6, "#17121a", "#6b6475");
  },
};

// ---------------------------------------------------------------------------------------
// Teejmo: speaker cabinet with pink and purple hair and bass shades
// ---------------------------------------------------------------------------------------
const djSpeaker: Look = {
  edge: INK,
  pants: "#221c28",
  sleeve: "#3a3540",
  hand: "#fffdf6",
  shoe: { upper: "#17121a", toe: "#2f2936", sole: "#120d0f", trim: "#e040fb" },
  behind(ctx, p) {
    const n = 9;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const a = Math.PI * (1.08 + 0.84 * k);
      const reach = 17 + (i % 2) * 5;
      const bx = Math.cos(a) * 11;
      const tx = Math.cos(a) * (13 + reach * 0.75) - p.sway * 9;
      const ty = -31 + Math.sin(a) * reach;
      poly(ctx, [bx - 4.5, -29, bx + 4.5, -29, tx, ty]);
      paint(ctx, k < 0.55 ? "#ff3fb4" : "#8a3df0", k < 0.55 ? "#8c0f5c" : "#3d1580", 1.6);
    }
  },
  torso() {},
  head(ctx, p) {
    const mood = p.o.mood;
    rr(ctx, -15.5, -32, 31, 60, 4);
    const g = ctx.createLinearGradient(-15, -32, 15, 28);
    g.addColorStop(0, "#77727d");
    g.addColorStop(1, "#3a363f");
    paint(ctx, g, INK, 2.4);
    rr(ctx, -12.5, -29, 25, 54, 2.5);
    ctx.strokeStyle = "rgba(255,255,255,0.18)";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.fillStyle = "#1c1820";
    for (const [x, y] of [[-12, -28.5], [12, -28.5], [-12, 24.5], [12, 24.5]] as const) {
      circle(ctx, x, y, 1.4);
      ctx.fill();
    }
    // woofer thumps with the stride
    const thump = 1 + 0.07 * Math.sin(p.o.time * 22) * p.going + (mood === "boost" ? 0.06 : 0);
    circle(ctx, 0, 9.5, 12.6);
    paint(ctx, "#1c1820", INK, 1.8);
    circle(ctx, 0, 9.5, 9.8 * thump);
    const cone = ctx.createRadialGradient(-3, 6, 1, 0, 9.5, 10);
    cone.addColorStop(0, "#f0e6f4");
    cone.addColorStop(1, "#8f8798");
    paint(ctx, cone, "#3a363f", 1.4);
    circle(ctx, 0, 9.5, 3.9 * thump);
    paint(ctx, "#17121a", "#3a363f", 1.2);
    circle(ctx, -1.2, 8.2, 1.1);
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fill();
    // fringe over the top edge
    for (const [x, tip, color, edge] of [[-10, -4, "#ff3fb4", "#8c0f5c"], [-2, 5, "#ff3fb4", "#8c0f5c"], [7, 13, "#8a3df0", "#3d1580"]] as const) {
      poly(ctx, [x - 5, -33, x + 5, -33, tip - p.sway * 4, -24.5]);
      paint(ctx, color, edge, 1.5);
    }
    // scowling brows above the shades
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4;
    const lift = mood === "boost" ? -1.5 : mood === "sticky" ? 1.4 : 0;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(side * 2.2, -19.6);
      ctx.lineTo(side * 11.5, -23 + lift);
      ctx.stroke();
    }
    // shades: the lenses carry the mood as bass bars
    for (const side of [-1, 1]) {
      poly(ctx, [side * 1.2, -18, side * 16.5, -18.6, side * 15, -8.4, side * 3.6, -7.6]);
      paint(ctx, "#1c0f2a", "#e040fb", 1.5);
      const cx = side * 8.8;
      const cy = -13;
      ctx.strokeStyle = "#ff5cf0";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      if (p.hit) {
        ctx.moveTo(cx - 2.8, cy - 2.8);
        ctx.lineTo(cx + 2.8, cy + 2.8);
        ctx.moveTo(cx + 2.8, cy - 2.8);
        ctx.lineTo(cx - 2.8, cy + 2.8);
      } else if (mood === "dizzy") {
        for (let i = 0; i <= 10; i++) {
          const a = i * 0.9 + p.o.time * 10 * side;
          const q = i * 0.3;
          if (i === 0) ctx.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
          else ctx.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
        }
      } else {
        for (let i = 0; i < 4; i++) {
          const beat = p.blink || mood === "sticky" ? 0.8 : (mood === "boost" ? 3.4 : 2.2) * (0.55 + 0.45 * Math.abs(Math.sin(p.o.time * 9 + i * 1.7 + side)));
          const x = cx - 3.6 + i * 2.4;
          ctx.moveTo(x, cy + 3);
          ctx.lineTo(x, cy + 3 - beat * 1.6);
        }
      }
      ctx.stroke();
    }
    ctx.strokeStyle = "#e040fb";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-1.2, -16.5);
    ctx.lineTo(1.2, -16.5);
    ctx.stroke();
  },
};

// ---------------------------------------------------------------------------------------
// Santa TwatWaffler: the secret runner, with a sack of presents
// ---------------------------------------------------------------------------------------
const SANTA = "#d92b2b";
const SANTA_EDGE = "#5c0f14";
const FURW = "#fffdf6";
const FUR_EDGE = "#a79fb2";
export function fur(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
  rr(ctx, x, y, w, h, h / 2);
  paint(ctx, FURW, FUR_EDGE, 1.6);
}
const santaWaffle: Look = {
  edge: "#2b1010",
  pants: SANTA,
  sleeve: SANTA,
  hand: SANTA,
  shoe: { upper: "#1d1d1f", toe: "#2f2f33", sole: "#120d0f", trim: "#ffc940" },
  behind(ctx, p) {
    const s = p.sway * 7;
    ctx.save();
    ctx.translate(18 - s, 6);
    // presents and a candy cane poke out of the sack
    rr(ctx, -8, -19, 9, 9, 1);
    paint(ctx, "#2f9e44", "#14532d", 1.4);
    ctx.fillStyle = "#ffc940";
    ctx.fillRect(-4.6, -19, 2, 9);
    rr(ctx, 1, -17, 9, 8, 1);
    paint(ctx, "#9b3df0", "#3d1580", 1.4);
    ctx.fillStyle = "#ffc940";
    ctx.fillRect(4.6, -17, 2, 8);
    ctx.lineCap = "round";
    ctx.strokeStyle = "#fffdf6";
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(11, -10);
    ctx.lineTo(12.5, -21);
    ctx.quadraticCurveTo(13.5, -26, 17, -22.5);
    ctx.stroke();
    ctx.strokeStyle = "#d92b2b";
    ctx.lineWidth = 2.6;
    ctx.setLineDash([2, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(-9, -9);
    ctx.bezierCurveTo(-17, 6, -10, 19, 2, 19);
    ctx.bezierCurveTo(15, 19, 19, 5, 11, -9);
    ctx.quadraticCurveTo(1, -13, -9, -9);
    ctx.closePath();
    paint(ctx, "#c41f25", SANTA_EDGE, 2.2);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-6, 2);
    ctx.quadraticCurveTo(-7, 11, -1, 14.5);
    ctx.stroke();
    ctx.restore();
  },
  torso(ctx) {
    rr(ctx, -13, 3, 26, 25, 6);
    paint(ctx, SANTA, SANTA_EDGE, 2.2);
    fur(ctx, -2.6, 6, 5.2, 20);
    rr(ctx, -13.5, 15, 27, 5.4, 1.4);
    paint(ctx, "#1d1d1f", "#120d0f", 1.4);
    rr(ctx, -4.4, 13.8, 8.8, 7.8, 1.6);
    paint(ctx, "#ffc940", "#7a4b08", 1.4);
    rr(ctx, -2.2, 15.9, 4.4, 3.6, 0.8);
    ctx.fillStyle = "#1d1d1f";
    ctx.fill();
    fur(ctx, -15, 24.5, 30, 6.4);
  },
  head(ctx, p) {
    rr(ctx, -16.5, -27, 33, 31, 7.5);
    paint(ctx, "#f8b127", "#7a3e08", 2.4);
    ctx.fillStyle = "#ea8a1c";
    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 3; col++) {
        rr(ctx, -13.4 + col * 9.4, -17.6 + row * 6.8, 8, 5.4, 1.8);
        ctx.fill();
      }
    }
    eyes(ctx, p, -10.5, 6.8, 5, "#f8b127", "#2b1010");
    ctx.fillStyle = "rgba(255,92,92,0.55)";
    for (const side of [-1, 1]) {
      ell(ctx, side * 11.4, -4.4, 2.8, 1.7);
      ctx.fill();
    }
    mouth(ctx, p, -4.2, 0.56, "#2b1010");
    fur(ctx, -14.5, 0.8, 29, 6.2);
    // hat: the tail flops over the left side and swings behind the run
    const tx = -24 - p.sway * 8;
    tube(ctx, -6, -39, -21, -42, tx, -28.5, 7, SANTA, SANTA_EDGE);
    ctx.beginPath();
    ctx.moveTo(-17, -24);
    ctx.quadraticCurveTo(-15.5, -43, -2, -44.5);
    ctx.quadraticCurveTo(15, -44, 17, -24);
    ctx.closePath();
    paint(ctx, SANTA, SANTA_EDGE, 2.2);
    ctx.strokeStyle = "rgba(255,255,255,0.3)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-9, -31);
    ctx.quadraticCurveTo(-6, -39, 1, -40.5);
    ctx.stroke();
    fur(ctx, -19.5, -29.5, 39, 8.4);
    circle(ctx, tx, -25, 5.6);
    paint(ctx, FURW, FUR_EDGE, 1.6);
  },
};

const painter =
  (look: Look): RunnerPainter =>
  (ctx, o) =>
    figure(ctx, o, look);

/** The looks behind the painters; the outfit sheet renderer in scripts/waffle-dash-outfits dresses these same figures. */
export const CHARACTER_LOOKS: Record<string, Look> = {
  kryptic: kryptic,
  "rasta-scientist": rasta,
  "funky-skunky": skunky,
  "tentacle-wizard": wizard,
  "masked-operative": operative,
  "straw-hat": strawHat,
  thinklikeh20: thinklike,
  syrup: syrup,
  "joe-b": joeB,
  nymphmare: nymphmare,
  "waffle-professor": professor,
  "grey-alien": greyAlien,
  "dj-speaker": djSpeaker,
  "santa-waffle": santaWaffle,
};

/** Keyed by the permanent character ids in `characters.ts`. */
export const CHARACTER_PAINTERS: Record<string, RunnerPainter> = {
  kryptic: painter(kryptic),
  "rasta-scientist": painter(rasta),
  "funky-skunky": painter(skunky),
  "tentacle-wizard": painter(wizard),
  "masked-operative": painter(operative),
  "straw-hat": painter(strawHat),
  thinklikeh20: painter(thinklike),
  syrup: painter(syrup),
  "joe-b": painter(joeB),
  nymphmare: painter(nymphmare),
  "waffle-professor": painter(professor),
  "grey-alien": painter(greyAlien),
  "dj-speaker": painter(djSpeaker),
  "santa-waffle": painter(santaWaffle),
};
