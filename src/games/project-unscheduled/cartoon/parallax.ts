/**
 * Two repeating backdrops per biome, drawn once into a canvas and scrolled slower than the
 * rooms. Far is the sky or ceiling; near is the silhouette layer in front of it.
 */
import type { ThemeId } from "../themes";

export const PARALLAX_SIZE = 512;

export interface ParallaxColors {
  /** Flat fill, also used as the camera clear colour so a gap matches the backdrop. */
  sky: string;
  haze: string;
  /** Windows, moon, fluorescent panels, canopy. */
  accent: string;
  /** Near-layer masses (roofs, trunks, cubicles). */
  mass: string;
}

export const PARALLAX_THEMES: Record<ThemeId, { far: ParallaxColors; near: ParallaxColors }> = {
  city: {
    far: { sky: "#241448", haze: "#c46a3a", accent: "#ffd29a", mass: "#3a2468" },
    near: { sky: "#140c22", haze: "#2a1848", accent: "#ffe08a", mass: "#1c1030" },
  },
  swamp: {
    far: { sky: "#12352c", haze: "#3d8f72", accent: "#f3f6d2", mass: "#1d4a3a" },
    near: { sky: "#0c241c", haze: "#164e38", accent: "#8fd18a", mass: "#07140f" },
  },
  office: {
    far: { sky: "#1a2236", haze: "#33405c", accent: "#e7eefc", mass: "#243049" },
    near: { sky: "#121826", haze: "#2a3854", accent: "#c5d4f2", mass: "#1c2638" },
  },
};

type Ctx = CanvasRenderingContext2D;

/** A pattern that repeats every PARALLAX_SIZE pixels, so a scrolling tile never shows a seam. */
export function paintParallax(ctx: Ctx, theme: ThemeId, layer: "far" | "near"): void {
  const colors = PARALLAX_THEMES[theme][layer];
  const size = PARALLAX_SIZE;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = colors.sky;
  ctx.fillRect(0, 0, size, size);
  switch (theme) {
    case "city":
      layer === "far" ? cityFar(ctx, colors, size) : cityNear(ctx, colors, size);
      return;
    case "swamp":
      layer === "far" ? swampFar(ctx, colors, size) : swampNear(ctx, colors, size);
      return;
    case "office":
      layer === "far" ? officeFar(ctx, colors, size) : officeNear(ctx, colors, size);
      return;
    default: {
      const neverTheme: never = theme;
      void neverTheme;
    }
  }
}

function cityFar(ctx: Ctx, colors: ParallaxColors, size: number): void {
  const band = ctx.createLinearGradient(0, size * 0.45, 0, size);
  band.addColorStop(0, "rgba(0,0,0,0)");
  band.addColorStop(1, colors.haze);
  ctx.fillStyle = band;
  ctx.fillRect(0, size * 0.45, size, size * 0.55);
  ctx.fillStyle = colors.mass;
  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < 2; x++) {
      ctx.beginPath();
      ctx.ellipse(64 + x * 256, 300 + y * 80, 90, 36, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function cityNear(ctx: Ctx, colors: ParallaxColors, size: number): void {
  ctx.fillStyle = colors.mass;
  for (let i = 0; i < 4; i++) {
    const x = i * 128;
    const h = 70 + ((i * 37) % 50);
    ctx.fillRect(x + 8, size - h - 40, 96, h);
    ctx.fillStyle = colors.accent;
    for (let wy = size - h - 24; wy < size - 56; wy += 18) {
      for (let wx = x + 18; wx < x + 90; wx += 16) ctx.fillRect(wx, wy, 6, 8);
    }
    ctx.fillStyle = colors.mass;
  }
}

function swampFar(ctx: Ctx, colors: ParallaxColors, size: number): void {
  ctx.fillStyle = colors.haze;
  ctx.globalAlpha = 0.35;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse((i * 140) % size, 180 + (i % 2) * 90, 100, 28, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.accent;
  ctx.beginPath();
  ctx.arc(96, 84, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colors.mass;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.ellipse(40 + i * 180, 360, 70, 24, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function swampNear(ctx: Ctx, colors: ParallaxColors, size: number): void {
  ctx.fillStyle = colors.mass;
  for (let i = 0; i < 8; i++) {
    const x = 16 + i * 64;
    ctx.fillRect(x, 80, 14, size - 120);
    ctx.beginPath();
    ctx.ellipse(x + 7, 90, 34, 16, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = colors.accent;
  ctx.globalAlpha = 0.85;
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    ctx.ellipse(70 + i * 120, 200 + (i % 2) * 40, 28, 12, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function officeFar(ctx: Ctx, colors: ParallaxColors, size: number): void {
  const cell = 64;
  ctx.strokeStyle = colors.haze;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let p = cell; p < size; p += cell) {
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
  }
  ctx.stroke();
  ctx.fillStyle = colors.accent;
  for (let y = 0; y < size; y += cell * 2) {
    for (let x = cell; x < size; x += cell * 2) ctx.fillRect(x + 10, y + 22, 44, 10);
  }
}

function officeNear(ctx: Ctx, colors: ParallaxColors, size: number): void {
  ctx.fillStyle = colors.mass;
  for (let y = 0; y < size; y += 128) {
    for (let x = 0; x < size; x += 128) ctx.fillRect(x + 18, y + 18, 92, 72);
  }
  ctx.fillStyle = colors.haze;
  for (let y = 0; y < size; y += 128) {
    for (let x = 0; x < size; x += 128) {
      for (let s = 0; s < 5; s++) ctx.fillRect(x + 26, y + 28 + s * 12, 76, 3);
    }
  }
  ctx.fillStyle = colors.accent;
  for (let y = 40; y < size; y += 128) ctx.fillRect(0, y, size, 6);
}
