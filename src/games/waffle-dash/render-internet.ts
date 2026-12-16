// Canvas 2D artwork for "The Internet" track. Same hazards and pickups as the breakfast table,
// redrawn: live wire = fork, virus = syrup, error pop-up = butter, bolt = jam, USB stick = bacon.
// Depth here is glow rather than cast shadow; the raised lane still uses the caller's light offset.
import { forkExtension, forkWarning, mulberry32, type CourseObj, type ObjKind } from "./course";
import { HALF_W } from "./track";

const TAU = Math.PI * 2;
const INK = "#04121c";
const CYAN = "#3fe0ff";
const MONO = '"Courier New", ui-monospace, monospace';

export const NET = {
  board: "#06202b",
  shadow: "rgba(0,0,0,0.4)",
  pickupGlow: "rgba(63,224,255,0.3)",
  vignette: "2,8,20",
  flameTop: "rgba(63,160,255,0.85)",
  flameEnd: "rgba(63,224,255,0)",
  stickyTint: "rgba(40,255,120,0.1)",
} as const;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Seamless circuit-board tile: traces run edge to edge at fixed rows and columns. */
export function makeCircuit(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return c;
  const rng = mulberry32(77);
  ctx.fillStyle = NET.board;
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = "rgba(63,224,255,0.05)";
  for (let x = 0; x < 256; x += 16) for (let y = 0; y < 256; y += 16) ctx.fillRect(x, y, 1.5, 1.5);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const pad = (x: number, y: number) => {
    circle(ctx, x, y, 5);
    ctx.fillStyle = "#1fbf8a";
    ctx.fill();
    circle(ctx, x, y, 2);
    ctx.fillStyle = NET.board;
    ctx.fill();
  };
  for (let i = 0; i < 6; i++) {
    const y = 20 + i * 40 + Math.floor(rng() * 3) * 4;
    const jog = 16 + Math.floor(rng() * 3) * 8;
    const x1 = 40 + Math.floor(rng() * 10) * 16;
    ctx.strokeStyle = i % 2 === 0 ? "#147a63" : "#0f5f6e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(x1, y);
    ctx.lineTo(x1 + jog, y + jog);
    ctx.lineTo(x1 + jog + 24, y + jog);
    ctx.lineTo(x1 + jog * 2 + 24, y);
    ctx.lineTo(256, y);
    ctx.stroke();
    pad(x1 + jog + 12, y + jog);
  }
  for (let i = 0; i < 4; i++) {
    const x = 28 + i * 64;
    const y0 = 30 + Math.floor(rng() * 5) * 40;
    ctx.strokeStyle = "#0d4c57";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y0 + 28);
    ctx.stroke();
    pad(x, y0);
    pad(x, y0 + 28);
  }
  return c;
}

/** The big processor in the middle of the board, where the tablecloth sits on the other track. */
export function drawNetCenter(ctx: CanvasRenderingContext2D, time: number, calm: boolean) {
  const S = 300;
  ctx.fillStyle = "#b9c4d0";
  for (let i = -6; i <= 6; i++) {
    ctx.fillRect(i * 44 - 7, -S - 34, 14, 34);
    ctx.fillRect(i * 44 - 7, S, 14, 34);
    ctx.fillRect(-S - 34, i * 44 - 7, 34, 14);
    ctx.fillRect(S, i * 44 - 7, 34, 14);
  }
  rr(ctx, -S, -S, S * 2, S * 2, 26);
  ctx.fillStyle = "#101a26";
  ctx.fill();
  ctx.strokeStyle = "#2b3b4f";
  ctx.lineWidth = 10;
  ctx.stroke();
  rr(ctx, -S + 46, -S + 46, (S - 46) * 2, (S - 46) * 2, 14);
  ctx.strokeStyle = `rgba(63,224,255,${calm ? 0.5 : 0.35 + 0.2 * Math.sin(time * 2)})`;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = CYAN;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `bold 120px ${MONO}`;
  ctx.fillText("WWW", 0, -30);
  ctx.font = `bold 34px ${MONO}`;
  ctx.fillStyle = "#7dff9c";
  ctx.fillText("01010111 01000110", 0, 70);
  circle(ctx, -S + 40, -S + 40, 11);
  ctx.fillStyle = "#2b3b4f";
  ctx.fill();
}

/** Raised data lane with neon kerbs. The caller sets round joins and butt caps. */
export function drawNetLane(ctx: CanvasRenderingContext2D, path: Path2D, lo: { x: number; y: number }, time: number, calm: boolean) {
  ctx.save();
  ctx.translate(lo.x * 13, lo.y * 13);
  ctx.strokeStyle = NET.shadow;
  ctx.lineWidth = HALF_W * 2 + 42;
  ctx.stroke(path);
  ctx.restore();
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = HALF_W * 2 + 36;
  ctx.stroke(path);
  ctx.strokeStyle = "#ff3df0";
  ctx.setLineDash([46, 46]);
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.strokeStyle = INK;
  ctx.lineWidth = HALF_W * 2 + 6;
  ctx.stroke(path);
  ctx.strokeStyle = "#0c2233";
  ctx.lineWidth = HALF_W * 2;
  ctx.stroke(path);
  ctx.strokeStyle = "#10293d";
  ctx.lineWidth = HALF_W * 2 - 14;
  ctx.stroke(path);
  ctx.strokeStyle = "#133149";
  ctx.lineWidth = HALF_W * 2 - 34;
  ctx.stroke(path);
  // data packets streaming along the middle of the lane
  ctx.strokeStyle = "rgba(63,224,255,0.7)";
  ctx.lineWidth = 6;
  ctx.setLineDash([30, 60]);
  ctx.lineDashOffset = calm ? 0 : -time * 120;
  ctx.stroke(path);
  ctx.setLineDash([]);
  ctx.lineDashOffset = 0;
}

export function drawNetStartLine(ctx: CanvasRenderingContext2D) {
  for (let i = 0; i < 12; i++) {
    for (let j = 0; j < 2; j++) {
      ctx.fillStyle = (i + j) % 2 === 0 ? INK : CYAN;
      ctx.fillRect(-HALF_W + i * 25, -25 + j * 25, 25, 25);
    }
  }
}

// ---------------------------------------------------------------------------------------
// Board decorations
// ---------------------------------------------------------------------------------------
export type NetDecorKind = "chip" | "binary" | "capacitor" | "led" | "resistor" | "bigChip";
export const NET_DECOR_ORDER: NetDecorKind[] = ["chip", "binary", "capacitor", "binary", "led", "bigChip", "binary", "resistor"];
export const NET_DECOR_SIZE: Record<NetDecorKind, number> = { chip: 62, binary: 70, capacitor: 40, led: 30, resistor: 50, bigChip: 92 };

function chip(ctx: CanvasRenderingContext2D, w: number, h: number, pins: number, label: string) {
  ctx.fillStyle = "#b9c4d0";
  for (let i = 0; i < pins; i++) {
    const x = -w / 2 + ((i + 0.5) / pins) * w;
    ctx.fillRect(x - 4, -h / 2 - 12, 8, 12);
    ctx.fillRect(x - 4, h / 2, 8, 12);
  }
  rr(ctx, -w / 2, -h / 2, w, h, 8);
  ctx.fillStyle = "#151f2c";
  ctx.fill();
  ctx.strokeStyle = "#33465c";
  ctx.lineWidth = 4;
  ctx.stroke();
  circle(ctx, -w / 2 + 12, -h / 2 + 12, 4);
  ctx.fillStyle = "#33465c";
  ctx.fill();
  ctx.fillStyle = "#8fa3ba";
  ctx.font = `bold ${Math.min(22, h * 0.3)}px ${MONO}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 0, 2);
}

export function drawNetDecor(ctx: CanvasRenderingContext2D, kind: NetDecorKind, seed: number, time: number, calm: boolean) {
  if (kind === "chip") chip(ctx, 110, 70, 6, "TRS-8");
  else if (kind === "bigChip") chip(ctx, 170, 120, 9, "HTTP/418");
  else if (kind === "capacitor") {
    circle(ctx, 0, 0, 34);
    ctx.fillStyle = "#1d2a3a";
    ctx.fill();
    ctx.strokeStyle = "#8fa3ba";
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 0, 34, -0.9, 0.9);
    ctx.lineTo(0, 0);
    ctx.fillStyle = "#c8d2e0";
    ctx.fill();
    ctx.strokeStyle = "#8fa3ba";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-14, -14);
    ctx.lineTo(14, 14);
    ctx.moveTo(14, -14);
    ctx.lineTo(-14, 14);
    ctx.stroke();
  } else if (kind === "led") {
    const on = calm ? 1 : 0.55 + 0.45 * Math.sin(time * 4 + seed);
    const hue = seed % 3 === 0 ? "255,61,240" : seed % 3 === 1 ? "125,255,156" : "63,224,255";
    circle(ctx, 0, 0, 34);
    ctx.fillStyle = `rgba(${hue},${0.18 * on})`;
    ctx.fill();
    circle(ctx, 0, 0, 15);
    ctx.fillStyle = `rgba(${hue},${0.5 + 0.5 * on})`;
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
    circle(ctx, -5, -5, 4);
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    ctx.fill();
  } else if (kind === "resistor") {
    ctx.strokeStyle = "#b9c4d0";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-56, 0);
    ctx.lineTo(56, 0);
    ctx.stroke();
    rr(ctx, -34, -13, 68, 26, 11);
    ctx.fillStyle = "#d9b77c";
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
    const bands = ["#e5383b", "#7a3ff0", "#ffc940", "#101a26"];
    bands.forEach((b, i) => {
      ctx.fillStyle = b;
      ctx.fillRect(-24 + i * 14, -12, 6, 24);
    });
  } else {
    // a drifting block of binary code
    ctx.font = `bold 22px ${MONO}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const rng = mulberry32(seed + 1);
    for (let col = 0; col < 5; col++) {
      const speed = 12 + rng() * 22;
      const off = calm ? 0 : (time * speed) % 26;
      for (let row = 0; row < 6; row++) {
        const bit = rng() < 0.5 ? "0" : "1";
        const y = -78 + row * 26 + off;
        const fade = 1 - Math.abs(y) / 92;
        if (fade <= 0) continue;
        ctx.fillStyle = col % 2 === 0 ? `rgba(125,255,156,${0.85 * fade})` : `rgba(63,224,255,${0.7 * fade})`;
        ctx.fillText(bit, -48 + col * 24, y);
      }
    }
  }
}

/** Binary digits drifting across the screen in front of the board. Skipped for reduced motion. */
export function drawBinaryDrift(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < 16; i++) {
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const b = Math.sin(i * 78.233) * 12543.123;
    const fa = a - Math.floor(a);
    const fb = b - Math.floor(b);
    const speed = 18 + fb * 40;
    const y = ((fb * h + time * speed) % (h + 60)) - 30;
    // keep to the edges so the lane ahead stays readable
    const x = i % 2 === 0 ? fa * w * 0.2 : w - fa * w * 0.2;
    const size = 13 + fa * 14;
    ctx.font = `bold ${size}px ${MONO}`;
    ctx.fillStyle = `rgba(125,255,156,${0.18 + fb * 0.3})`;
    ctx.fillText((i + Math.floor(time * (0.6 + fa))) % 2 === 0 ? "1" : "0", x + Math.sin(time + i) * 6, y);
  }
}

// ---------------------------------------------------------------------------------------
// Hazards and pickups (local frame: -y = forward, +x = runner's right)
// ---------------------------------------------------------------------------------------
export function drawVirus(ctx: CanvasRenderingContext2D, o: CourseObj, time: number) {
  const rx = o.r;
  const ry = o.r * 0.75;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const k = 0.92 + 0.1 * Math.sin(o.id * 1.7 + i * 2.3) + 0.03 * Math.sin(time * 3 + i);
    const x = Math.cos(a) * rx * k;
    const y = Math.sin(a) * ry * k;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = "rgba(20,120,60,0.55)";
  ctx.fill();
  ctx.strokeStyle = "#7dff9c";
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 6]);
  ctx.stroke();
  ctx.setLineDash([]);
  // corrupted pixels
  const rng = mulberry32(o.id + 9);
  for (let i = 0; i < 9; i++) {
    const a = rng() * TAU;
    const d = 0.35 + rng() * 0.5;
    ctx.fillStyle = i % 3 === 0 ? "#ff3df0" : "#7dff9c";
    ctx.fillRect(Math.cos(a) * rx * d - 3, Math.sin(a) * ry * d - 3, 6, 6);
  }
  // the bug itself
  const pulse = 1 + 0.06 * Math.sin(time * 5 + o.id);
  ctx.save();
  ctx.scale(pulse, pulse);
  ctx.strokeStyle = "#2a0b3d";
  ctx.lineWidth = 5;
  ctx.lineCap = "round";
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + time * 0.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
    ctx.lineTo(Math.cos(a) * 25, Math.sin(a) * 25);
    ctx.stroke();
    circle(ctx, Math.cos(a) * 26, Math.sin(a) * 26, 4);
    ctx.fillStyle = "#c04bff";
    ctx.fill();
    ctx.stroke();
  }
  circle(ctx, 0, 0, 17);
  ctx.fillStyle = "#9b30e8";
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.fillStyle = "#7dff9c";
  circle(ctx, -6, -3, 4);
  ctx.fill();
  circle(ctx, 6, -3, 4);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-7, 8);
  ctx.lineTo(-3, 5);
  ctx.lineTo(0, 8);
  ctx.lineTo(3, 5);
  ctx.lineTo(7, 8);
  ctx.stroke();
  ctx.restore();
  ctx.lineCap = "butt";
}

/** A floating error window. Drawn upright: the runner always heads up the screen. */
export function drawErrorPopup(ctx: CanvasRenderingContext2D, o: CourseObj, time: number, calm = false) {
  const lift = calm ? 5 : 5 + 3 * Math.sin(time * 2.6 + o.id);
  ctx.fillStyle = "rgba(255,60,60,0.22)";
  ctx.beginPath();
  ctx.ellipse(0, 20, 30 - lift * 0.6, 9, 0, 0, TAU);
  ctx.fill();
  ctx.save();
  ctx.translate(0, -lift);
  const jit = calm ? 0 : Math.floor(time * 9 + o.id) % 7 === 0 ? 2 : 0;
  ctx.translate(jit, 0);
  const W = 64;
  const H = 46;
  rr(ctx, -W / 2, -H / 2, W, H, 5);
  ctx.fillStyle = "#e9eef5";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.save();
  rr(ctx, -W / 2, -H / 2, W, H, 5);
  ctx.clip();
  ctx.fillStyle = "#d92b2b";
  ctx.fillRect(-W / 2, -H / 2, W, 13);
  ctx.restore();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 11, -H / 2 + 4);
  ctx.lineTo(W / 2 - 5, -H / 2 + 10);
  ctx.moveTo(W / 2 - 5, -H / 2 + 4);
  ctx.lineTo(W / 2 - 11, -H / 2 + 10);
  ctx.stroke();
  circle(ctx, -18, 6, 9);
  ctx.fillStyle = "#e5383b";
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-22, 2);
  ctx.lineTo(-14, 10);
  ctx.moveTo(-14, 2);
  ctx.lineTo(-22, 10);
  ctx.stroke();
  ctx.fillStyle = "#d92b2b";
  ctx.font = `bold 11px ${MONO}`;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("ERROR", -6, 2);
  ctx.fillStyle = "#8a96a6";
  ctx.fillRect(-6, 9, 30, 3);
  ctx.fillRect(-6, 15, 20, 3);
  ctx.restore();
}

export function drawBolt(ctx: CanvasRenderingContext2D, time: number, id: number) {
  const pulse = 0.75 + 0.25 * Math.sin(time * 6 + id);
  const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 34);
  glow.addColorStop(0, `rgba(80,190,255,${0.75 * pulse})`);
  glow.addColorStop(1, "rgba(80,190,255,0)");
  ctx.fillStyle = glow;
  circle(ctx, 0, 0, 34);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(6, -27);
  ctx.lineTo(-15, 3);
  ctx.lineTo(-3, 3);
  ctx.lineTo(-8, 27);
  ctx.lineTo(15, -6);
  ctx.lineTo(2, -6);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#0b3a8c";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = "#35a8ff";
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(4, -20);
  ctx.lineTo(-8, -1);
  ctx.lineTo(1, -1);
  ctx.lineTo(-2, 12);
  ctx.strokeStyle = "#d9f3ff";
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

export function drawUsb(ctx: CanvasRenderingContext2D, time: number, id: number) {
  ctx.save();
  ctx.rotate(-0.45 + 0.12 * Math.sin(time * 2.4 + id));
  const glow = ctx.createRadialGradient(0, 0, 6, 0, 0, 36);
  glow.addColorStop(0, "rgba(255,214,64,0.55)");
  glow.addColorStop(1, "rgba(255,214,64,0)");
  ctx.fillStyle = glow;
  circle(ctx, 0, 0, 36);
  ctx.fill();
  // metal plug
  rr(ctx, -9, -28, 18, 18, 2);
  ctx.fillStyle = "#d5dbe4";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.fillRect(-5, -23, 3.5, 4);
  ctx.fillRect(1.5, -23, 3.5, 4);
  // body
  rr(ctx, -13, -12, 26, 38, 7);
  ctx.fillStyle = "#ffc940";
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  rr(ctx, -9, -8, 5, 26, 2.5);
  ctx.fill();
  circle(ctx, 4, 14, 3.5);
  ctx.fillStyle = "#7dff9c";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

/** Cable drawn with its bare tip at x = 0, running out toward +x. */
function wireShape(ctx: CanvasRenderingContext2D, length: number) {
  rr(ctx, 24, -8, length - 24, 16, 8);
  ctx.fillStyle = "#e23b3b";
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fillStyle = "rgba(255,255,255,0.35)";
  ctx.fillRect(32, -5, length - 44, 3);
  ctx.fillStyle = "#ffe45c";
  for (let x = 60; x < length - 20; x += 46) ctx.fillRect(x, -8, 8, 16);
  // frayed copper strands
  ctx.strokeStyle = "#f2a04a";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  for (const y of [-7, 0, 7]) {
    ctx.beginPath();
    ctx.moveTo(26, y * 0.5);
    ctx.lineTo(2, y);
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

function spark(ctx: CanvasRenderingContext2D, power: number, calm: boolean) {
  const r = 26 * power;
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, r + 14);
  glow.addColorStop(0, "rgba(255,255,255,0.95)");
  glow.addColorStop(0.35, "rgba(120,210,255,0.6)");
  glow.addColorStop(1, "rgba(120,210,255,0)");
  ctx.fillStyle = glow;
  circle(ctx, 0, 0, r + 14);
  ctx.fill();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const arms = calm ? 6 : 7;
  for (let i = 0; i < arms; i++) {
    const a = calm ? (i / arms) * TAU : Math.random() * TAU;
    const len = calm ? r : r * (0.5 + Math.random() * 0.9);
    const kink = calm ? 0 : (Math.random() - 0.5) * 1.1;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a + kink) * len * 0.5, Math.sin(a + kink) * len * 0.5);
    ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
    ctx.strokeStyle = i % 2 === 0 ? "#ffe45c" : "#ffffff";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  ctx.lineCap = "butt";
}

/** Same timing and reach as the fork it replaces. `calm` keeps the warning and the spark steady. */
export function drawLiveWire(ctx: CanvasRenderingContext2D, o: CourseObj, time: number, calm = false) {
  const ext = forkExtension(o, time);
  const warn = forkWarning(o, time);
  if (warn || ext > 0) {
    const alpha = warn ? (calm ? 0.22 : 0.14 + 0.1 * Math.sin(time * 30)) : 0.12 * ext;
    ctx.fillStyle = `rgba(255,228,92,${Math.max(0, alpha)})`;
    const x0 = o.side === 1 ? HALF_W - o.reach : -HALF_W;
    ctx.fillRect(x0, -22, o.reach, 44);
  }
  ctx.save();
  const wiggle = warn && !calm ? Math.sin(time * 46) * 5 : 0;
  const tip = HALF_W - ext * o.reach - 8 + wiggle;
  ctx.translate(o.side * tip, 0);
  ctx.scale(o.side, 1);
  wireShape(ctx, o.reach + 150);
  // always live: a small crackle while it waits, a full spark as it whips out
  spark(ctx, ext > 0.1 ? 1 : warn ? 0.7 : 0.4, calm);
  ctx.restore();
  if (warn) {
    const bx = o.side * (HALF_W - 34);
    const s = calm ? 1.1 : 1 + 0.15 * Math.sin(time * 30);
    ctx.save();
    ctx.translate(bx, 0);
    ctx.scale(s, s);
    circle(ctx, 0, 0, 15);
    ctx.fillStyle = "#ffe45c";
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = INK;
    rr(ctx, -2.5, -9, 5, 11, 2.5);
    ctx.fill();
    circle(ctx, 0, 7, 2.8);
    ctx.fill();
    ctx.restore();
  }
}

/** Standalone icon for menus and buttons; the caller has centred the origin. */
export function drawNetIcon(ctx: CanvasRenderingContext2D, kind: ObjKind, size: number) {
  const o: CourseObj = { id: 1, kind, s: 0, d: 0, r: 60, side: 1, period: 2, phase: 0, reach: 150, taken: false };
  if (kind === "syrup") {
    ctx.scale(size / 150, size / 150);
    drawVirus(ctx, o, 0);
  } else if (kind === "butter") {
    ctx.scale(size / 78, size / 78);
    ctx.translate(0, 4);
    drawErrorPopup(ctx, o, 0, true);
  } else if (kind === "jam") {
    ctx.scale(size / 68, size / 68);
    drawBolt(ctx, 0, -1.57);
  } else if (kind === "bacon") {
    ctx.scale(size / 72, size / 72);
    drawUsb(ctx, 0, -1.57);
  } else {
    ctx.scale(size / 150, size / 150);
    ctx.rotate(-0.5);
    ctx.translate(-50, 0);
    wireShape(ctx, 130);
    spark(ctx, 0.9, true);
  }
}
