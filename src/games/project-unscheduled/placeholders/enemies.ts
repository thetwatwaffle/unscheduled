/**
 * Placeholder art for enemies that have no sheet yet. Drawn on a 4px grid
 * with flat tones and a solid black outline so they match the chunky 8-bit
 * enemy sheets. The held gun, ram or shield is a separate nearest-filtered
 * sprite so it can point at the player. Real art replaces this by setting
 * sprite.url.
 */
import * as Phaser from "phaser";
import type { EnemyDef, EnemyShape } from "../enemies";

type G = Phaser.GameObjects.Graphics;
type Spec = EnemyDef["sprite"]["placeholder"];
type Grid = (number | null)[][];
const CELL = 4;
const N = 24;
const S = CELL * N;
const INK = 0x12141c;
const SKIN = 0xe09558;
const SKIN_DARK = 0xb57444;
const WHITE = 0xf4f1ea;
const RANK = 0xfacc15;

function shade(color: number, amount: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return amount >= 0 ? c.lighten(amount).color : c.darken(-amount).color;
}

function blank(): Grid {
  return Array.from({ length: N }, () => Array.from({ length: N }, () => null));
}

function stamp(grid: Grid, x: number, y: number, w: number, h: number, color: number): void {
  for (let yy = y; yy < y + h; yy++) {
    const row = grid[yy];
    if (!row) continue;
    for (let xx = x; xx < x + w; xx++) if (xx >= 0 && xx < N) row[xx] = color;
  }
}

function filled(grid: Grid, x: number, y: number): boolean {
  return grid[y]?.[x] != null;
}

/** Paints the grid, then a one-cell black outline around every occupied cell. */
function paint(g: G, grid: Grid): void {
  g.fillStyle(0x000000, 1);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (filled(grid, x, y)) continue;
      let edge = false;
      for (let dy = -1; dy <= 1 && !edge; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && filled(grid, x + dx, y + dy)) edge = true;
      if (edge) g.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
  }
  for (let y = 0; y < N; y++) {
    const row = grid[y];
    if (!row) continue;
    for (let x = 0; x < N; x++) {
      const color = row[x];
      if (color == null) continue;
      g.fillStyle(color, 1);
      g.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
  }
}

interface Figure {
  wide?: boolean;
  visor?: boolean;
  scope?: boolean;
  stripes?: boolean;
  clipboard?: boolean;
  rank?: boolean;
}

/** Front-view chibi in a cap and jacket. One accent marks the enemy's job. */
function human(grid: Grid, spec: Spec, opt: Figure): void {
  const mid = spec.color;
  const dark = shade(mid, -32);
  const lite = shade(mid, 26);
  const x0 = opt.wide ? 7 : 9;
  const bodyW = opt.wide ? 10 : 6;
  stamp(grid, x0, 3, bodyW, 2, INK);
  stamp(grid, x0 - 1, 5, bodyW + 2, 1, INK);
  if (opt.rank) stamp(grid, x0 + 2, 3, 2, 1, RANK);
  stamp(grid, x0, 6, bodyW, 3, SKIN);
  stamp(grid, x0 + 1, 7, bodyW - 2, 1, opt.visor ? spec.accent : INK);
  if (opt.scope) {
    stamp(grid, x0 + bodyW - 2, 7, 1, 1, spec.accent);
    stamp(grid, x0 + bodyW - 1, 6, 1, 1, WHITE);
  }
  stamp(grid, x0 - 2, 10, 2, 5, dark);
  stamp(grid, x0 + bodyW, 10, 2, 5, dark);
  stamp(grid, x0, 9, bodyW, 7, mid);
  stamp(grid, x0 + 1, 10, bodyW - 2, 2, lite);
  if (opt.clipboard) {
    stamp(grid, x0 + 1, 12, bodyW - 2, 4, 0x8b5e34);
    stamp(grid, x0 + 2, 13, Math.max(2, bodyW - 4), 3, WHITE);
    stamp(grid, x0 + 2, 13, Math.max(2, bodyW - 4), 1, INK);
  } else if (opt.stripes) {
    stamp(grid, x0, 12, bodyW, 1, spec.accent);
    stamp(grid, x0, 14, bodyW, 1, spec.accent);
  } else {
    stamp(grid, x0, 13, bodyW, 1, spec.accent);
  }
  const gap = opt.wide ? 2 : 1;
  const leg = 2;
  const left = x0 + Math.floor((bodyW - (leg * 2 + gap)) / 2);
  stamp(grid, left, 16, leg, 4, dark);
  stamp(grid, left + leg + gap, 16, leg, 4, dark);
  stamp(grid, left - 1, 20, leg + 1, 2, INK);
  stamp(grid, left + leg + gap, 20, leg + 1, 2, INK);
}

function turret(grid: Grid, spec: Spec): void {
  const mid = spec.color;
  const dark = shade(mid, -30);
  const lite = shade(mid, 24);
  stamp(grid, 5, 19, 2, 2, dark);
  stamp(grid, 6, 17, 2, 2, dark);
  stamp(grid, 7, 15, 2, 2, dark);
  stamp(grid, 8, 13, 2, 2, dark);
  stamp(grid, 17, 19, 2, 2, dark);
  stamp(grid, 16, 17, 2, 2, dark);
  stamp(grid, 15, 15, 2, 2, dark);
  stamp(grid, 14, 13, 2, 2, dark);
  stamp(grid, 11, 15, 2, 6, dark);
  stamp(grid, 8, 8, 8, 6, mid);
  stamp(grid, 9, 9, 6, 2, lite);
  stamp(grid, 10, 11, 4, 2, spec.accent);
}

/** Side-view quadruped. The sprite is flipped when it aims left. */
function beast(grid: Grid, spec: Spec, drone: boolean): void {
  const mid = spec.color;
  const dark = shade(mid, -28);
  const lite = shade(mid, 22);
  stamp(grid, 3, 12, 2, 2, dark);
  stamp(grid, 5, 11, 10, 5, mid);
  stamp(grid, 6, 11, 7, 2, lite);
  stamp(grid, 14, 10, 6, 5, mid);
  stamp(grid, 15, 8, 3, 2, dark);
  stamp(grid, 18, 13, 3, 2, SKIN_DARK);
  stamp(grid, 17, 11, 1, 1, INK);
  if (drone) {
    stamp(grid, 8, 9, 2, 2, spec.accent);
    stamp(grid, 8, 9, 1, 1, WHITE);
  } else {
    stamp(grid, 13, 12, 2, 3, spec.accent);
  }
  for (const x of [6, 9, 12, 15]) {
    stamp(grid, x, 16, 2, 4, dark);
    stamp(grid, x, 20, 2, 2, INK);
  }
}

const PAINT: Record<EnemyShape, (g: G, spec: Spec) => void> = {
  agent(g, spec) {
    const grid = blank();
    human(grid, spec, {});
    paint(g, grid);
  },
  marksman(g, spec) {
    const grid = blank();
    human(grid, spec, { scope: true });
    paint(g, grid);
  },
  breacher(g, spec) {
    const grid = blank();
    human(grid, spec, { wide: true, stripes: true });
    paint(g, grid);
  },
  riot(g, spec) {
    const grid = blank();
    human(grid, spec, { wide: true, visor: true });
    paint(g, grid);
  },
  supervisor(g, spec) {
    const grid = blank();
    human(grid, spec, { clipboard: true, rank: true });
    paint(g, grid);
  },
  turret(g, spec) {
    const grid = blank();
    turret(grid, spec);
    paint(g, grid);
  },
  k9(g, spec) {
    const grid = blank();
    beast(grid, spec, true);
    paint(g, grid);
  },
  dog(g, spec) {
    const grid = blank();
    beast(grid, spec, false);
    paint(g, grid);
  },
};

/** Draws the placeholder texture for an enemy under its sprite key (a no-op when the key already has art). */
export function generateEnemyPlaceholder(scene: Phaser.Scene, def: EnemyDef): void {
  const { key, placeholder } = def.sprite;
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  PAINT[placeholder.shape](g, placeholder);
  g.generateTexture(key, S, S);
  g.destroy();
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
}

/** What a placeholder enemy holds, pointing where it aims. Sizes are pixels and stay on the 4px grid. */
interface HeldPart { w: number; h: number; color: number; stripe: number; /** Distance from the body along the aim. */ out: number; /** True = turned sideways (a shield). */ across: boolean }

const HELD: Record<EnemyShape, HeldPart[]> = {
  agent: [{ w: 32, h: 12, color: 0x23262e, stripe: 0x9ca3af, out: 12, across: false }],
  marksman: [{ w: 48, h: 12, color: 0x23262e, stripe: 0xd1d5db, out: 10, across: false }],
  breacher: [{ w: 40, h: 16, color: 0x9ca3af, stripe: 0x4b5563, out: 10, across: false }],
  riot: [
    { w: 28, h: 12, color: 0x23262e, stripe: 0x9ca3af, out: 18, across: false },
    { w: 16, h: 52, color: 0x2563eb, stripe: 0x93c5fd, out: 26, across: true },
  ],
  turret: [{ w: 40, h: 12, color: 0x1f2937, stripe: 0x6b7280, out: 6, across: false }],
  supervisor: [],
  k9: [],
  dog: [],
};

function heldKey(shape: EnemyShape, index: number): string {
  return `enemy.held.${shape}.${index}`;
}

function heldTexture(scene: Phaser.Scene, shape: EnemyShape, index: number, part: HeldPart): string {
  const key = heldKey(shape, index);
  if (!scene.textures.exists(key)) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x000000, 1).fillRect(0, 0, part.w, part.h);
    g.fillStyle(part.color, 1).fillRect(CELL, CELL, part.w - CELL * 2, part.h - CELL * 2);
    if (part.across) g.fillStyle(part.stripe, 1).fillRect(CELL, CELL, CELL, part.h - CELL * 2);
    else if (part.h >= 16) g.fillStyle(part.stripe, 1).fillRect(CELL, CELL, part.w - CELL * 2, CELL);
    g.generateTexture(key, part.w, part.h);
    g.destroy();
  }
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
  return key;
}

/** Creates the held parts for a placeholder enemy. Position them every frame with placeHeld. */
export function makeHeld(scene: Phaser.Scene, def: EnemyDef): Phaser.GameObjects.Image[] {
  const shape = def.sprite.placeholder.shape;
  return HELD[shape].map((part, index) =>
    scene.add.image(0, 0, heldTexture(scene, shape, index, part)).setOrigin(part.across ? 0.5 : 0, 0.5).setData("out", part.out));
}

/** Puts the held parts at chest height (cx, cy), turned to the aim; behind the body when aiming up. */
export function placeHeld(parts: Phaser.GameObjects.Image[], cx: number, cy: number, aim: number, depth: number): void {
  for (const part of parts) {
    const out = part.getData("out") as number;
    part.setPosition(cx + Math.cos(aim) * out, cy + Math.sin(aim) * out * 0.8).setRotation(aim).setDepth(depth + (Math.sin(aim) < -0.3 ? -0.5 : 0.5));
  }
}
