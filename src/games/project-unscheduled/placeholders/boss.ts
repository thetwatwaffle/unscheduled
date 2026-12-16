/**
 * Stand-in boss art, used only when a boss's sheet is missing: one large
 * drawing of a suited figure with an oversized red tie, a clipboard and a
 * gavel. Every frame number of the sheet points at the same drawing, so the
 * boss's animations still "play" and the fight works without the real art.
 */
import * as Phaser from "phaser";
import type { BossDef } from "../bosses";

export function generateBossPlaceholder(scene: Phaser.Scene, def: BossDef): void {
  const key = def.sprite.key;
  if (scene.textures.exists(key)) return;
  const w = def.sprite.frameWidth, h = def.sprite.frameHeight;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const cx = w / 2;
  g.fillStyle(0x000000, 0.28).fillEllipse(cx, h * 0.95, w * 0.6, h * 0.08);
  // Legs and shoes.
  g.fillStyle(0x374151).fillRect(cx - w * 0.13, h * 0.7, w * 0.1, h * 0.22).fillRect(cx + w * 0.03, h * 0.7, w * 0.1, h * 0.22);
  g.fillStyle(0x111827).fillRoundedRect(cx - w * 0.16, h * 0.9, w * 0.14, h * 0.05, 4).fillRoundedRect(cx + w * 0.02, h * 0.9, w * 0.14, h * 0.05, 4);
  // Grey suit, white shirt, oversized red tie.
  g.fillStyle(0x6b7280).fillRoundedRect(cx - w * 0.24, h * 0.34, w * 0.48, h * 0.4, w * 0.06);
  g.fillStyle(0xf3f4f6).fillTriangle(cx - w * 0.08, h * 0.34, cx + w * 0.08, h * 0.34, cx, h * 0.52);
  g.fillStyle(0xdc2626).fillTriangle(cx - w * 0.05, h * 0.37, cx + w * 0.05, h * 0.37, cx, h * 0.42);
  g.fillTriangle(cx, h * 0.4, cx - w * 0.07, h * 0.66, cx + w * 0.07, h * 0.66).fillTriangle(cx - w * 0.07, h * 0.66, cx + w * 0.07, h * 0.66, cx, h * 0.72);
  // Head with slicked-back hair.
  g.fillStyle(0xf1c8a4).fillCircle(cx, h * 0.24, w * 0.11);
  g.fillStyle(0x1f2937).fillEllipse(cx, h * 0.16, w * 0.24, h * 0.09);
  g.fillStyle(0x111827).fillCircle(cx - w * 0.04, h * 0.25, 3).fillCircle(cx + w * 0.04, h * 0.25, 3).fillRect(cx - w * 0.04, h * 0.3, w * 0.08, 2);
  // Clipboard in one hand, gavel in the other.
  g.fillStyle(0x92400e).fillRoundedRect(cx - w * 0.38, h * 0.44, w * 0.15, h * 0.2, 3);
  g.fillStyle(0xf9fafb).fillRect(cx - w * 0.365, h * 0.47, w * 0.1, h * 0.15);
  g.fillStyle(0x78350f).fillRect(cx + w * 0.27, h * 0.36, w * 0.03, h * 0.26);
  g.fillStyle(0x451a03).fillRoundedRect(cx + w * 0.21, h * 0.3, w * 0.15, h * 0.08, 4);
  g.generateTexture(key, w, h);
  g.destroy();
  const texture = scene.textures.get(key);
  const frames = Math.max(...Object.values(def.sprite.anims).map((a) => a.start + a.frames));
  for (let i = 0; i < frames; i++) texture.add(i, 0, 0, 0, w, h);
}
