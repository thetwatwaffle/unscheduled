/**
 * Stand-in for Dr. Schedule when his sheet fails to load. One chunky 8-bit
 * figure is reused for every frame, so the fight's animations still play.
 */
import * as Phaser from "phaser";
import type { BossDef } from "../bosses";

const CELL = 4;

function block(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, color: number): void {
  const x0 = Math.round(x / CELL) * CELL;
  const y0 = Math.round(y / CELL) * CELL;
  const w0 = Math.max(CELL, Math.round(w / CELL) * CELL);
  const h0 = Math.max(CELL, Math.round(h / CELL) * CELL);
  g.fillStyle(color, 1);
  g.fillRect(x0, y0, w0, h0);
}

export function generateBossPlaceholder(scene: Phaser.Scene, def: BossDef): void {
  const key = def.sprite.key;
  if (scene.textures.exists(key)) return;
  const w = def.sprite.frameWidth;
  const h = def.sprite.frameHeight;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const cx = w / 2;
  block(g, cx - w * 0.16, h * 0.72, w * 0.12, h * 0.18, 0x1f2937);
  block(g, cx + w * 0.04, h * 0.72, w * 0.12, h * 0.18, 0x1f2937);
  block(g, cx - w * 0.18, h * 0.88, w * 0.16, h * 0.06, 0x111827);
  block(g, cx + w * 0.02, h * 0.88, w * 0.16, h * 0.06, 0x111827);
  block(g, cx - w * 0.28, h * 0.34, w * 0.56, h * 0.42, 0x3b0764);
  block(g, cx - w * 0.2, h * 0.38, w * 0.4, h * 0.1, 0x581c87);
  block(g, cx - w * 0.08, h * 0.34, w * 0.16, h * 0.36, 0xf8fafc);
  block(g, cx - w * 0.04, h * 0.4, w * 0.08, h * 0.26, 0xdc2626);
  block(g, cx - w * 0.12, h * 0.14, w * 0.24, h * 0.2, 0xf1c8a4);
  block(g, cx - w * 0.1, h * 0.2, w * 0.2, h * 0.05, 0x111827);
  block(g, cx - w * 0.4, h * 0.46, w * 0.14, h * 0.2, 0x92400e);
  block(g, cx - w * 0.36, h * 0.5, w * 0.08, h * 0.14, 0xf9fafb);
  block(g, cx + w * 0.26, h * 0.36, w * 0.04, h * 0.24, 0x78350f);
  block(g, cx + w * 0.2, h * 0.3, w * 0.16, h * 0.08, 0x451a03);
  g.generateTexture(key, w, h);
  g.destroy();
  const texture = scene.textures.get(key);
  texture.setFilter(Phaser.Textures.FilterMode.NEAREST);
  const frames = Math.max(...Object.values(def.sprite.anims).map((a) => a.start + a.frames));
  for (let i = 0; i < frames; i++) texture.add(i, 0, 0, 0, w, h);
}
