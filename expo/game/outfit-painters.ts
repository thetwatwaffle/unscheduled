import { Path2D, OffscreenCanvas2D, type Ctx2D, type Gradient, type Pattern } from "./canvas2d";
// Paid outfits for the owner's characters: each outfit dresses the character's own Look on the shared figure,
// so an outfit animates exactly like the plain runner and never changes size, stride or timing.
import { CHARACTER_LOOKS, INK, TAU, circle, ell, figure, fur, paint, poly, rr, star, tube, type Look, type Pose } from "./painters";
import type { RunnerPainter } from "./render";

type Ctx = Ctx2D;

/** Where clothes sit on one character, in figure units (the neck is near y = 0, the feet near y = 40). */
interface Fit {
  /** Hat brim line and half-width; `rise` is how tall a hat must be to cover what is already on the head. */
  brim: number;
  hw: number;
  rise?: number;
  /** Eye line and distance of each eye from the middle. */
  eye: number;
  dx: number;
  /** Scarf and collar line. */
  neck?: number;
  /** False when the head covers the body (Teejmo is one tall speaker). */
  jacket?: boolean;
}

const FITS: Record<string, Fit> = {
  kryptic: { brim: -25, hw: 16, rise: 22, eye: -14, dx: 6.6, neck: 6 },
  "rasta-scientist": { brim: -25, hw: 16, eye: -12, dx: 7 },
  "funky-skunky": { brim: -22, hw: 14, eye: -13, dx: 7 },
  "tentacle-wizard": { brim: -29, hw: 13, eye: -24, dx: 6, neck: 5 },
  "masked-operative": { brim: -26, hw: 14, eye: -14, dx: 6 },
  "straw-hat": { brim: -24, hw: 15, rise: 26, eye: -11, dx: 7 },
  thinklikeh20: { brim: -30, hw: 14, eye: -12, dx: 6.5 },
  syrup: { brim: -27, hw: 13, rise: 24, eye: -13, dx: 8, neck: 8 },
  "joe-b": { brim: -22, hw: 14, eye: -17, dx: 7 },
  nymphmare: { brim: -25, hw: 14, eye: -13, dx: 6 },
  "waffle-professor": { brim: -27, hw: 14, eye: -14, dx: 7 },
  "grey-alien": { brim: -27, hw: 13, eye: -10, dx: 8 },
  "dj-speaker": { brim: -31, hw: 15, eye: -17, dx: 9, neck: -4, jacket: false },
};

/** The garment outline every outfit shares: a body with a flared hem wide enough to cover a lab coat. */
function garment(ctx: Ctx, p: Pose, fill: string, edge: string) {
  const s = p.sway * 4;
  poly(ctx, [-13, 12, -19 - s, 32, 19 - s, 32, 13, 12]);
  paint(ctx, fill, edge, 2.2);
  rr(ctx, -14, 2, 28, 24, 6);
  paint(ctx, fill, edge, 2.2);
  ctx.fillStyle = fill;
  ctx.fillRect(-11.5, 14, 23, 14);
}

function glow(ctx: Ctx, x: number, y: number, r: number, rgb: string, alpha = 0.9) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${alpha})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  circle(ctx, x, y, r);
  ctx.fill();
}

function pumpkin(ctx: Ctx, x: number, y: number, r: number, face = true) {
  ell(ctx, x, y, r, r * 0.86);
  paint(ctx, "#ff8a1f", "#7a3206", 1.6);
  ctx.strokeStyle = "rgba(122,50,6,0.55)";
  ctx.lineWidth = 1;
  ell(ctx, x, y, r * 0.5, r * 0.86);
  ctx.stroke();
  rr(ctx, x - r * 0.14, y - r * 1.12, r * 0.28, r * 0.36, 0.6);
  paint(ctx, "#2f9e44", "#14532d", 1);
  if (!face) return;
  ctx.fillStyle = "#2b1206";
  for (const side of [-1, 1]) {
    poly(ctx, [x + side * r * 0.2, y - r * 0.1, x + side * r * 0.62, y - r * 0.2, x + side * r * 0.42, y - r * 0.5]);
    ctx.fill();
  }
  poly(ctx, [x - r * 0.6, y + r * 0.2, x - r * 0.3, y + r * 0.34, x - r * 0.12, y + r * 0.2, x + r * 0.12, y + r * 0.34, x + r * 0.3, y + r * 0.2, x + r * 0.6, y + r * 0.2, x, y + r * 0.66]);
  ctx.fill();
}

function flame(ctx: Ctx, x: number, y: number, s: number, t: number) {
  const f = Math.sin(t * 17) * 0.12;
  const lick = (k: number, fill: string, edge?: string) => {
    ctx.beginPath();
    ctx.moveTo(x - 6.5 * s * k, y + 2 * s);
    ctx.bezierCurveTo(x - 9 * s * k, y - 6 * s * k, x - 2 * s * k + f * 8, y - 8 * s * k, x + f * 10 * s, y - 16 * s * k);
    ctx.bezierCurveTo(x + 3 * s * k, y - 9 * s * k, x + 9 * s * k, y - 7 * s * k, x + 6.5 * s * k, y + 2 * s);
    ctx.quadraticCurveTo(x, y + 6 * s * k, x - 6.5 * s * k, y + 2 * s);
    ctx.closePath();
    paint(ctx, fill, edge, 1.4);
  };
  lick(1, "#ff5a1f", "#7a1a06");
  lick(0.66, "#ffa51f");
  lick(0.36, "#ffe873");
}

// ---------------------------------------------------------------------------------------
// Xmas: red coat with white fur, green scarf, Santa hat
// ---------------------------------------------------------------------------------------
const RED = "#d92b2b";
const RED_EDGE = "#5c0f14";
function xmas(base: Look, f: Fit): Look {
  const neck = f.neck ?? 3;
  return {
    ...base,
    sleeve: RED,
    hand: "#fffdf6",
    torso(ctx, p) {
      base.torso(ctx, p);
      if (f.jacket === false) return;
      garment(ctx, p, RED, RED_EDGE);
      fur(ctx, -2.6, 5, 5.2, 22);
      rr(ctx, -13.5, 16, 27, 5.2, 1.4);
      paint(ctx, "#1d1d1f", "#120d0f", 1.4);
      rr(ctx, -4.2, 14.9, 8.4, 7.4, 1.6);
      paint(ctx, "#ffc940", "#7a4b08", 1.4);
      fur(ctx, -19.5 - p.sway * 4, 27.5, 39, 6);
    },
    head(ctx, p) {
      base.head(ctx, p);
      // scarf
      const sw = p.sway * 5;
      tube(ctx, 7, neck + 3, 10 - sw, neck + 10, 8 - sw, neck + 17, 5, "#2f9e44", "#14532d");
      rr(ctx, -13, neck, 26, 6.4, 3);
      paint(ctx, "#2f9e44", "#14532d", 1.8);
      ctx.fillStyle = "#fffdf6";
      for (const x of [-8, -2, 4]) ctx.fillRect(x, neck + 0.9, 2.2, 4.6);
      // hat: the tail flops to the left and swings with the run
      const rise = f.rise ?? 20;
      const top = f.brim - rise;
      const tx = -f.hw - 7 - p.sway * 8;
      tube(ctx, -5, top + 4, -f.hw - 4, top + 1, tx, f.brim - 3, 7, RED, RED_EDGE);
      ctx.beginPath();
      ctx.moveTo(-f.hw, f.brim + 2);
      ctx.quadraticCurveTo(-f.hw + 1.5, top + 1, -2, top);
      ctx.quadraticCurveTo(f.hw - 2, top + 1, f.hw, f.brim + 2);
      ctx.closePath();
      paint(ctx, RED, RED_EDGE, 2.2);
      fur(ctx, -f.hw - 2.5, f.brim - 3, f.hw * 2 + 5, 8.4);
      circle(ctx, tx, f.brim, 5.4);
      paint(ctx, "#fffdf6", "#a79fb2", 1.6);
    },
  };
}

// ---------------------------------------------------------------------------------------
// Halloween: orange scalloped cape, jack-o-lantern top, pumpkin bucket
// ---------------------------------------------------------------------------------------
function halloween(base: Look, f: Fit): Look {
  const neck = f.neck ?? 3;
  return {
    ...base,
    sleeve: "#1d1d1f",
    behind(ctx, p) {
      const s = p.sway * 5;
      ctx.beginPath();
      ctx.moveTo(-13, 1);
      ctx.quadraticCurveTo(-30, 9, -36 - s, 30);
      ctx.quadraticCurveTo(-28, 27, -24 - s, 35);
      ctx.quadraticCurveTo(-16, 29, -12 - s, 37);
      ctx.quadraticCurveTo(-5, 30, -s, 38);
      ctx.quadraticCurveTo(5, 30, 12 - s, 37);
      ctx.quadraticCurveTo(16, 29, 24 - s, 35);
      ctx.quadraticCurveTo(28, 27, 36 - s, 30);
      ctx.quadraticCurveTo(30, 9, 13, 1);
      ctx.closePath();
      paint(ctx, "#ff8a1f", "#7a3206", 2.4);
      ctx.strokeStyle = "rgba(122,50,6,0.4)";
      ctx.lineWidth = 1.4;
      for (const x of [-22, 22]) {
        ctx.beginPath();
        ctx.moveTo(x * 0.6, 6);
        ctx.quadraticCurveTo(x, 14, x * 1.15 - s, 28);
        ctx.stroke();
      }
      base.behind?.(ctx, p);
    },
    torso(ctx, p) {
      base.torso(ctx, p);
      if (f.jacket === false) return;
      garment(ctx, p, "#1d1d1f", INK);
      pumpkin(ctx, 0, 16.5, 8.2);
      rr(ctx, -14, 25, 28, 3.6, 1.2);
      paint(ctx, "#7a4a2a", INK, 1.3);
    },
    head(ctx, p) {
      base.head(ctx, p);
      // cape collar and pumpkin clasp
      poly(ctx, [-14, neck - 1, -3, neck + 5, -14, neck + 7]);
      paint(ctx, "#ff8a1f", "#7a3206", 1.8);
      poly(ctx, [14, neck - 1, 3, neck + 5, 14, neck + 7]);
      paint(ctx, "#ff8a1f", "#7a3206", 1.8);
      pumpkin(ctx, 0, neck + 4, 4.2, f.jacket === false);
    },
    fist(ctx, side, x, y, p) {
      base.fist?.(ctx, side, x, y, p);
      if (side !== -1) return;
      const s = p.sway * 6;
      ctx.strokeStyle = "#2b1206";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x - 5 + s, y + 9);
      ctx.quadraticCurveTo(x, y - 1, x + 5 + s, y + 9);
      ctx.stroke();
      pumpkin(ctx, x + s, y + 12, 6.6);
    },
  };
}

// ---------------------------------------------------------------------------------------
// 4th of July: star vest, striped sleeves, star cap, sparkler
// ---------------------------------------------------------------------------------------
const NAVY = "#2447b8";
const NAVY_EDGE = "#0f1f5c";
function july(base: Look, f: Fit): Look {
  return {
    ...base,
    sleeve: "#fffdf6",
    sleeveStripe: "#d62828",
    shoe: { upper: "#d62828", toe: "#fffdf6", sole: "#fffdf6", trim: NAVY },
    torso(ctx, p) {
      base.torso(ctx, p);
      if (f.jacket === false) return;
      garment(ctx, p, NAVY, NAVY_EDGE);
      rr(ctx, -3.4, 3, 6.8, 26, 2);
      paint(ctx, "#fffdf6", NAVY_EDGE, 1.4);
      ctx.fillStyle = "#d62828";
      for (let y = 6; y < 27; y += 5) ctx.fillRect(-2.6, y, 5.2, 2.4);
      ctx.fillStyle = "#fffdf6";
      for (const [x, y] of [[-9, 8], [-8.5, 16], [-11, 24], [9, 8], [8.5, 16], [11, 24]] as const) {
        star(ctx, x, y, 2.7, 5);
        ctx.fill();
      }
    },
    head(ctx, p) {
      base.head(ctx, p);
      if (f.jacket === false) {
        // a star-spangled band across the speaker instead of a vest
        rr(ctx, -15.5, -6, 31, 6, 1);
        paint(ctx, NAVY, NAVY_EDGE, 1.4);
        ctx.fillStyle = "#fffdf6";
        for (const x of [-10, -3.4, 3.4, 10]) {
          star(ctx, x, -3, 2.2, 5);
          ctx.fill();
        }
      }
      const rise = Math.max(13, (f.rise ?? 20) - 6);
      const top = f.brim - rise;
      ctx.beginPath();
      ctx.moveTo(-f.hw, f.brim + 2);
      ctx.bezierCurveTo(-f.hw - 1, top, f.hw + 1, top, f.hw, f.brim + 2);
      ctx.closePath();
      paint(ctx, NAVY, NAVY_EDGE, 2.2);
      // peak
      ctx.beginPath();
      ctx.moveTo(-f.hw - 1, f.brim + 1);
      ctx.quadraticCurveTo(0, f.brim - 3, f.hw + 1, f.brim + 1);
      ctx.quadraticCurveTo(f.hw + 7, f.brim + 5, f.hw - 2, f.brim + 5.5);
      ctx.quadraticCurveTo(0, f.brim + 2.5, -f.hw + 2, f.brim + 5.5);
      ctx.quadraticCurveTo(-f.hw - 7, f.brim + 5, -f.hw - 1, f.brim + 1);
      ctx.closePath();
      paint(ctx, "#d62828", RED_EDGE, 1.8);
      star(ctx, 0, f.brim - rise * 0.42, Math.min(5.2, rise * 0.3), 5);
      paint(ctx, "#fffdf6", NAVY_EDGE, 1);
    },
    fist(ctx, side, x, y, p) {
      base.fist?.(ctx, side, x, y, p);
      if (side !== 1) return;
      const tx = x + 7;
      const ty = y - 15;
      ctx.lineCap = "round";
      ctx.strokeStyle = "#5b4a3a";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(x - 1, y + 3);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      glow(ctx, tx, ty, 9, "255,214,74", 0.7);
      ctx.strokeStyle = "#ffd23f";
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 8; i++) {
        const a = (i * TAU) / 8 + p.o.time * 5;
        const r = 4.5 + 3.5 * Math.abs(Math.sin(p.o.time * 11 + i * 1.7));
        ctx.beginPath();
        ctx.moveTo(tx + Math.cos(a) * 1.5, ty + Math.sin(a) * 1.5);
        ctx.lineTo(tx + Math.cos(a) * r, ty + Math.sin(a) * r);
        ctx.stroke();
      }
      star(ctx, tx, ty, 2.6, 4);
      ctx.fillStyle = "#fffdf6";
      ctx.fill();
    },
  };
}

// ---------------------------------------------------------------------------------------
// Cyberpunk: black streetwear, neon-purple circuitry, glowing visor
// ---------------------------------------------------------------------------------------
const NEON = "#c05cff";
function circuits(ctx: Ctx, pulse: number) {
  ctx.strokeStyle = NEON;
  ctx.globalAlpha = pulse;
  ctx.lineWidth = 1.3;
  ctx.lineJoin = "miter";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 4, 5);
    ctx.lineTo(side * 4, 10);
    ctx.lineTo(side * 9, 13);
    ctx.lineTo(side * 9, 20);
    ctx.lineTo(side * 5, 23);
    ctx.lineTo(side * 5, 29);
    ctx.moveTo(side * 9, 16.5);
    ctx.lineTo(side * 12.5, 16.5);
    ctx.moveTo(side * 12, 6);
    ctx.lineTo(side * 12, 10);
    ctx.stroke();
    ctx.fillStyle = "#f3d6ff";
    for (const [x, y] of [[4, 5], [9, 20], [12.5, 16.5], [12, 10], [5, 29]] as const) {
      circle(ctx, side * x, y, 1.1);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.lineJoin = "round";
}
function cyberpunk(base: Look, f: Fit): Look {
  return {
    ...base,
    pants: "#15121c",
    pantsStripe: "rgba(192,92,255,0.55)",
    sleeve: "#15121c",
    sleeveStripe: "rgba(192,92,255,0.55)",
    hand: "#2a2433",
    shoe: { upper: "#15121c", toe: "#2a2433", sole: NEON, trim: "#5ce1ff" },
    torso(ctx, p) {
      base.torso(ctx, p);
      if (f.jacket === false) return;
      garment(ctx, p, "#15121c", "#07050b");
      ctx.strokeStyle = "#3a3346";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.lineTo(0, 31);
      ctx.stroke();
      circuits(ctx, 0.75 + 0.25 * Math.sin(p.o.time * 6));
    },
    head(ctx, p) {
      base.head(ctx, p);
      // visor: the cybernetic eyes
      const w = f.dx + 7.5;
      const pulse = 0.75 + 0.25 * Math.sin(p.o.time * 6);
      glow(ctx, 0, f.eye, w + 7, "92,225,255", 0.35 * pulse);
      rr(ctx, -w, f.eye - 4.2, w * 2, 8.4, 3.4);
      const g = ctx.createLinearGradient(-w, 0, w, 0);
      g.addColorStop(0, "#5ce1ff");
      g.addColorStop(0.5, "#c05cff");
      g.addColorStop(1, "#ff5cf4");
      paint(ctx, g, "#07050b", 2);
      ctx.fillStyle = "rgba(255,255,255,0.75)";
      if (p.hit || p.o.mood === "dizzy") {
        for (const side of [-1, 1]) ctx.fillRect(side * f.dx - 3, f.eye - 0.7, 6, 1.4);
      } else {
        for (const side of [-1, 1]) {
          ell(ctx, side * f.dx + p.lx * 1.6, f.eye, 2.6, p.blink ? 0.5 : 1.7);
          ctx.fill();
        }
      }
      if (f.jacket === false) {
        ctx.save();
        ctx.translate(0, -3);
        ctx.scale(1, 0.55);
        circuits(ctx, pulse);
        ctx.restore();
      }
    },
    fist(ctx, side, x, y, p) {
      base.fist?.(ctx, side, x, y, p);
      if (side !== -1) return;
      const r = 5 + 1.2 * Math.sin(p.o.time * 9);
      glow(ctx, x - 2, y - 2, r + 6, "192,92,255", 0.8);
      circle(ctx, x - 2, y - 2, r * 0.45);
      ctx.fillStyle = "#f3d6ff";
      ctx.fill();
      ctx.fillStyle = NEON;
      for (let i = 0; i < 4; i++) {
        const a = p.o.time * 4 + (i * TAU) / 4;
        ctx.fillRect(x - 2 + Math.cos(a) * (r + 3) - 0.9, y - 2 + Math.sin(a) * (r + 3) - 0.9, 1.8, 1.8);
      }
    },
  };
}

// ---------------------------------------------------------------------------------------
// Infernal: dark armor, molten cracks, flaming fists, fiery eyes, horns
// ---------------------------------------------------------------------------------------
function cracks(ctx: Ctx, pulse: number) {
  const lines: readonly (readonly number[])[] = [
    [-11, 6, -6, 11, -8, 16, -3, 20, -6, 27],
    [10, 5, 6, 10, 9, 15, 4, 19, 7, 25, 3, 30],
    [-3, 20, 4, 19],
    [-6, 11, -1, 8],
    [9, 15, 13, 17],
  ];
  for (const [color, width] of [["#ff5a1f", 2.4], ["#ffd23f", 1]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.globalAlpha = color === "#ffd23f" ? pulse : 1;
    for (const pts of lines) {
      ctx.beginPath();
      for (let i = 0; i + 1 < pts.length; i += 2) {
        if (i === 0) ctx.moveTo(pts[i] ?? 0, pts[i + 1] ?? 0);
        else ctx.lineTo(pts[i] ?? 0, pts[i + 1] ?? 0);
      }
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}
const ASH = "#2a2422";
const ASH_EDGE = "#0d0a09";
function infernal(base: Look, f: Fit): Look {
  return {
    ...base,
    pants: "#1c1716",
    sleeve: ASH,
    sleeveStripe: "rgba(255,90,31,0.5)",
    hand: "#ff8a1f",
    shoe: { upper: "#1c1716", toe: "#3a302c", sole: "#ff5a1f", trim: "#ffd23f" },
    behind(ctx, p) {
      const s = p.sway * 5;
      poly(ctx, [-13, 1, -27, 12, -33 - s, 33, -26, 28, -21 - s, 38, -14, 30, -8 - s, 39, 0, 31, 8 - s, 39, 14, 30, 21 - s, 38, 26, 28, 33 - s, 33, 27, 12, 13, 1]);
      paint(ctx, "#171210", ASH_EDGE, 2.4);
      ctx.strokeStyle = "#ff5a1f";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const hem = [-33 - s, 33, -26, 28, -21 - s, 38, -14, 30, -8 - s, 39, 0, 31, 8 - s, 39, 14, 30, 21 - s, 38, 26, 28, 33 - s, 33];
      for (let i = 0; i + 1 < hem.length; i += 2) {
        if (i === 0) ctx.moveTo(hem[i] ?? 0, (hem[i + 1] ?? 0) - 1.6);
        else ctx.lineTo(hem[i] ?? 0, (hem[i + 1] ?? 0) - 1.6);
      }
      ctx.stroke();
      base.behind?.(ctx, p);
    },
    torso(ctx, p) {
      base.torso(ctx, p);
      if (f.jacket === false) return;
      garment(ctx, p, ASH, ASH_EDGE);
      for (const side of [-1, 1]) {
        poly(ctx, [side * 7, 2, side * 17, 2.5, side * 18.5, 9, side * 10, 9.5]);
        paint(ctx, "#4a403b", ASH_EDGE, 1.6);
      }
      rr(ctx, -14, 23, 28, 4, 1.2);
      paint(ctx, "#4a403b", ASH_EDGE, 1.3);
      cracks(ctx, 0.6 + 0.4 * Math.sin(p.o.time * 7));
    },
    head(ctx, p) {
      // horns sit behind the head's outline but in front of the cape
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(side * (f.hw - 7), f.brim + 5);
        ctx.quadraticCurveTo(side * (f.hw + 2), f.brim - 4, side * (f.hw + 5), f.brim - 17);
        ctx.quadraticCurveTo(side * (f.hw + 9), f.brim - 2, side * (f.hw + 1), f.brim + 8);
        ctx.closePath();
        paint(ctx, "#2a2422", ASH_EDGE, 2);
        ctx.strokeStyle = "#ff5a1f";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(side * (f.hw + 2.5), f.brim + 2);
        ctx.lineTo(side * (f.hw + 4.6), f.brim - 8);
        ctx.stroke();
      }
      base.head(ctx, p);
      const pulse = 0.7 + 0.3 * Math.sin(p.o.time * 8);
      if (!p.hit && !p.blink) {
        for (const side of [-1, 1]) {
          glow(ctx, side * f.dx, f.eye, 7.5, "255,120,31", 0.85 * pulse);
          ell(ctx, side * f.dx + p.lx * 1.4, f.eye, 2.4, 1.5);
          ctx.fillStyle = "#ffe873";
          ctx.fill();
        }
      }
      if (f.jacket === false) {
        ctx.save();
        ctx.translate(0, -4);
        ctx.scale(1, 0.55);
        cracks(ctx, pulse);
        ctx.restore();
      }
    },
    fist(ctx, side, x, y, p) {
      glow(ctx, x, y - 3, 13, "255,120,31", 0.55);
      flame(ctx, x, y - 1, 0.95, p.o.time + side);
      base.fist?.(ctx, side, x, y, p);
    },
  };
}

const DRESS: Record<string, (base: Look, fit: Fit) => Look> = {
  xmas,
  halloween,
  "july-4th": july,
  "custom-1": cyberpunk,
  "custom-2": infernal,
};

/** Every character dressed here, for `WEARABLE_CHARACTERS` to stay in step (checked by a test). */
export const DRESSED_CHARACTER_IDS: readonly string[] = Object.keys(FITS);

const built = new Map<string, RunnerPainter>();

/** The painter for a look id ("character@outfit"), or undefined when that character or outfit is not drawn here. */
export function outfitPainter(characterId: string, outfitId: string): RunnerPainter | undefined {
  const key = `${characterId}@${outfitId}`;
  const ready = built.get(key);
  if (ready) return ready;
  const base = CHARACTER_LOOKS[characterId];
  const fit = FITS[characterId];
  const dress = DRESS[outfitId];
  if (!base || !fit || !dress) return undefined;
  const look = dress(base, fit);
  const painter: RunnerPainter = (ctx, o) => figure(ctx, o, look);
  built.set(key, painter);
  return painter;
}
