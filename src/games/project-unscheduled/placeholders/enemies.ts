/**
 * Placeholder art for enemies that have no sheet yet, drawn at runtime: a
 * readable top-down figure in a dark windbreaker and cap, with one accent per
 * type, plus the thing it holds (gun, ram, shield), which is drawn separately
 * so it can point at the player. Everything here is keyed by
 * sprite.placeholder, so real art replaces it by setting sprite.url.
 */
import * as Phaser from "phaser";
import type { EnemyDef, EnemyShape } from "../enemies";

type G = Phaser.GameObjects.Graphics;
type Spec = EnemyDef["sprite"]["placeholder"];
const S = 96;

function shade(color: number, amount: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return amount >= 0 ? c.lighten(amount).color : c.darken(-amount).color;
}

/** Shoulders, arms, head and cap seen from above and slightly in front. */
function figure(g: G, s: Spec, wide = 1): void {
  g.fillStyle(0x000000, 0.28).fillEllipse(S / 2, S * 0.9, S * 0.5 * wide, S * 0.12);
  g.fillStyle(0x0b0f1a).fillRoundedRect(S * 0.36, S * 0.68, S * 0.11, S * 0.2, 3).fillRoundedRect(S * 0.53, S * 0.68, S * 0.11, S * 0.2, 3);
  g.fillStyle(s.color).fillRoundedRect(S * (0.5 - 0.23 * wide), S * 0.38, S * 0.46 * wide, S * 0.36, 10);
  g.fillStyle(shade(s.color, 12)).fillRoundedRect(S * (0.5 - 0.3 * wide), S * 0.42, S * 0.1, S * 0.24, 4).fillRoundedRect(S * (0.5 + 0.3 * wide) - S * 0.1, S * 0.42, S * 0.1, S * 0.24, 4);
  // Head, cap and brim.
  g.fillStyle(0xd9a37c).fillCircle(S / 2, S * 0.29, S * 0.15);
  g.fillStyle(0x0b0f1a).fillCircle(S / 2, S * 0.25, S * 0.16).fillRoundedRect(S * 0.34, S * 0.27, S * 0.32, S * 0.07, 3);
  g.fillStyle(0x111827).fillRect(S * 0.4, S * 0.33, S * 0.2, S * 0.035);
}

const PAINT: Record<EnemyShape, (g: G, s: Spec) => void> = {
  agent(g, s) {
    figure(g, s);
    // Vest stripe across the chest.
    g.fillStyle(s.accent).fillRect(S * 0.28, S * 0.5, S * 0.44, S * 0.07);
  },
  marksman(g, s) {
    figure(g, s);
    g.fillStyle(shade(s.color, 20)).fillRect(S * 0.3, S * 0.5, S * 0.4, S * 0.05);
    // Red scope glint by the eye.
    g.fillStyle(s.accent).fillCircle(S * 0.6, S * 0.31, S * 0.045);
    g.fillStyle(0xffffff, 0.9).fillCircle(S * 0.61, S * 0.3, S * 0.018);
  },
  breacher(g, s) {
    figure(g, s, 1.18);
    // Tactical vest.
    g.fillStyle(0x0b0f1a).fillRoundedRect(S * 0.31, S * 0.42, S * 0.38, S * 0.26, 6);
    g.fillStyle(s.accent).fillRect(S * 0.36, S * 0.47, S * 0.28, S * 0.04).fillRect(S * 0.36, S * 0.56, S * 0.28, S * 0.04);
  },
  riot(g, s) {
    figure(g, s, 1.12);
    g.fillStyle(0x0b0f1a).fillRoundedRect(S * 0.31, S * 0.42, S * 0.38, S * 0.26, 6);
    // Helmet visor.
    g.fillStyle(s.accent, 0.75).fillRoundedRect(S * 0.38, S * 0.26, S * 0.24, S * 0.09, 3);
  },
  supervisor(g, s) {
    figure(g, s);
    g.fillStyle(0xfacc15).fillRect(S * 0.28, S * 0.5, S * 0.44, S * 0.04);
    // White clipboard held at the chest.
    g.fillStyle(0x8b5e34).fillRoundedRect(S * 0.52, S * 0.52, S * 0.2, S * 0.24, 2);
    g.fillStyle(s.accent).fillRect(S * 0.54, S * 0.55, S * 0.16, S * 0.19);
    g.fillStyle(0x64748b).fillRect(S * 0.56, S * 0.59, S * 0.12, S * 0.015).fillRect(S * 0.56, S * 0.64, S * 0.12, S * 0.015).fillRect(S * 0.56, S * 0.69, S * 0.08, S * 0.015);
  },
  turret(g, s) {
    g.fillStyle(0x000000, 0.28).fillEllipse(S / 2, S * 0.88, S * 0.62, S * 0.14);
    // Tripod legs and the gun housing; the barrel is drawn separately so it can turn.
    g.lineStyle(6, shade(s.color, -30));
    g.lineBetween(S / 2, S * 0.56, S * 0.22, S * 0.88).lineBetween(S / 2, S * 0.56, S * 0.78, S * 0.88).lineBetween(S / 2, S * 0.56, S / 2, S * 0.9);
    g.fillStyle(s.color).fillRoundedRect(S * 0.32, S * 0.36, S * 0.36, S * 0.26, 6);
    g.fillStyle(shade(s.color, 25)).fillRect(S * 0.36, S * 0.4, S * 0.28, S * 0.05);
    g.fillStyle(s.accent).fillCircle(S / 2, S * 0.53, S * 0.045);
  },
  k9(g, s) {
    quadruped(g, s);
    // Red warning light on its back.
    g.fillStyle(s.accent).fillCircle(S * 0.5, S * 0.5, S * 0.07);
    g.fillStyle(0xffffff, 0.8).fillCircle(S * 0.48, S * 0.48, S * 0.025);
  },
  dog(g, s) {
    quadruped(g, s);
    // Collar.
    g.fillStyle(s.accent).fillRect(S * 0.6, S * 0.5, S * 0.05, S * 0.14);
  },
};

function quadruped(g: G, s: Spec): void {
  g.fillStyle(0x000000, 0.28).fillEllipse(S / 2, S * 0.9, S * 0.6, S * 0.1);
  g.fillStyle(shade(s.color, -25));
  for (const x of [0.26, 0.38, 0.58, 0.7]) g.fillRoundedRect(S * x, S * 0.68, S * 0.07, S * 0.2, 2);
  g.fillStyle(s.color).fillRoundedRect(S * 0.2, S * 0.5, S * 0.58, S * 0.24, 8);
  g.fillStyle(shade(s.color, 12)).fillRoundedRect(S * 0.66, S * 0.4, S * 0.2, S * 0.2, 5);
  g.fillStyle(shade(s.color, -20)).fillTriangle(S * 0.68, S * 0.42, S * 0.72, S * 0.32, S * 0.76, S * 0.42);
  g.fillStyle(0x111827).fillCircle(S * 0.82, S * 0.48, S * 0.02);
}

/** Draws the placeholder texture for an enemy under its sprite key (a no-op when the key already has art). */
export function generateEnemyPlaceholder(scene: Phaser.Scene, def: EnemyDef): void {
  const { key, placeholder } = def.sprite;
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  PAINT[placeholder.shape](g, placeholder);
  g.generateTexture(key, S, S);
  g.destroy();
}

/** What a placeholder enemy holds, pointing where it aims. Lengths are world pixels. */
interface HeldPart { length: number; thickness: number; color: number; alpha: number; /** Distance from the body along the aim. */ out: number; /** True = turned sideways (a shield). */ across: boolean }

const HELD: Record<EnemyShape, HeldPart[]> = {
  agent: [{ length: 26, thickness: 5, color: 0x1f2937, alpha: 1, out: 10, across: false }],
  marksman: [{ length: 44, thickness: 4, color: 0x1f2937, alpha: 1, out: 8, across: false }],
  // Grey battering ram.
  breacher: [{ length: 34, thickness: 12, color: 0x9ca3af, alpha: 1, out: 8, across: false }],
  // Big translucent blue shield, plus a pistol poking past it.
  riot: [{ length: 22, thickness: 4, color: 0x1f2937, alpha: 1, out: 16, across: false }, { length: 50, thickness: 9, color: 0x60a5fa, alpha: 0.55, out: 24, across: true }],
  turret: [{ length: 34, thickness: 7, color: 0x1f2937, alpha: 1, out: 4, across: false }],
  supervisor: [],
  k9: [],
  dog: [],
};

/** Creates the held parts for a placeholder enemy. Position them every frame with placeHeld. */
export function makeHeld(scene: Phaser.Scene, def: EnemyDef): Phaser.GameObjects.Rectangle[] {
  return HELD[def.sprite.placeholder.shape].map((p) =>
    scene.add.rectangle(0, 0, p.across ? p.thickness : p.length, p.across ? p.length : p.thickness, p.color, p.alpha)
      .setOrigin(p.across ? 0.5 : 0, 0.5).setStrokeStyle(1, 0x000000, 0.5).setData("out", p.out));
}

/** Puts the held parts at chest height (cx, cy), turned to the aim; behind the body when aiming up. */
export function placeHeld(parts: Phaser.GameObjects.Rectangle[], cx: number, cy: number, aim: number, depth: number): void {
  for (const part of parts) {
    const out = part.getData("out") as number;
    part.setPosition(cx + Math.cos(aim) * out, cy + Math.sin(aim) * out * 0.8).setRotation(aim).setDepth(depth + (Math.sin(aim) < -0.3 ? -0.5 : 0.5));
  }
}
