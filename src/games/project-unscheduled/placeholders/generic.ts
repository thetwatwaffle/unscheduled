/** Runtime placeholder art, drawn with Phaser Graphics for assets that have no file yet. */
import * as Phaser from "phaser";
import type { PlaceholderSpec } from "../assetManifest";

type G = Phaser.GameObjects.Graphics;

function shade(color: number, amount: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return amount >= 0 ? c.lighten(amount).color : c.darken(-amount).color;
}

function humanoid(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  g.fillStyle(0x000000, 0.25).fillEllipse(w / 2, h * 0.94, w * 0.5, h * 0.1);
  g.fillStyle(shade(s.color, -20)).fillRoundedRect(w * 0.34, h * 0.72, w * 0.12, h * 0.2, 2).fillRoundedRect(w * 0.54, h * 0.72, w * 0.12, h * 0.2, 2);
  g.fillStyle(s.color).fillRoundedRect(w * 0.28, h * 0.42, w * 0.44, h * 0.36, w * 0.08);
  g.fillStyle(s.accent).fillCircle(w / 2, h * 0.28, w * 0.2);
  g.fillStyle(0x111827).fillCircle(w * 0.43, h * 0.28, w * 0.03).fillCircle(w * 0.57, h * 0.28, w * 0.03);
}

function turret(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  g.fillStyle(shade(s.color, -25)).fillRoundedRect(w * 0.15, h * 0.55, w * 0.7, h * 0.35, 4);
  g.fillStyle(s.color).fillCircle(w / 2, h * 0.5, w * 0.26);
  g.fillStyle(shade(s.color, -30)).fillRect(w * 0.46, h * 0.08, w * 0.08, h * 0.36);
  g.fillStyle(s.accent).fillCircle(w / 2, h * 0.5, w * 0.09);
}

function blob(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  g.fillStyle(0x000000, 0.25).fillEllipse(w / 2, h * 0.92, w * 0.7, h * 0.12);
  g.fillStyle(s.color).fillEllipse(w / 2, h * 0.6, w * 0.84, h * 0.66);
  g.fillStyle(s.accent, 0.8).fillEllipse(w * 0.38, h * 0.44, w * 0.2, h * 0.12);
  g.fillStyle(0x111827).fillCircle(w * 0.4, h * 0.62, w * 0.05).fillCircle(w * 0.6, h * 0.62, w * 0.05);
}

function bullet(g: G, s: PlaceholderSpec) {
  g.fillStyle(s.color).fillCircle(s.w / 2, s.h / 2, s.w / 2);
  g.fillStyle(s.accent).fillCircle(s.w / 2, s.h / 2, s.w / 4);
}

function portal(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  for (let i = 0; i < 4; i++) g.fillStyle(i % 2 ? s.accent : s.color, 0.35 + i * 0.18).fillEllipse(w / 2, h / 2, w * (0.95 - i * 0.22), h * (0.95 - i * 0.22));
}

function panel(g: G, s: PlaceholderSpec) {
  g.fillStyle(s.color, 0.92).fillRoundedRect(0, 0, s.w, s.h, 8);
  g.lineStyle(2, s.accent, 1).strokeRoundedRect(1, 1, s.w - 2, s.h - 2, 8);
}

const DRAW: Record<PlaceholderSpec["shape"], (g: G, s: PlaceholderSpec) => void> = {
  humanoid, turret, blob, bullet, portal, panel,
};

/** Draws a placeholder texture under `key`. Does nothing if the key already has a texture. */
export function generatePlaceholder(scene: Phaser.Scene, key: string, spec: PlaceholderSpec): void {
  if (scene.textures.exists(key)) return;
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  DRAW[spec.shape](g, spec);
  g.generateTexture(key, spec.w, spec.h);
  g.destroy();
}

/** A stand-in character sheet: every frame number points at the same drawing, so animations still play. */
export function generatePlaceholderSheet(scene: Phaser.Scene, key: string, spec: PlaceholderSpec, frames: number): void {
  if (scene.textures.exists(key)) return;
  generatePlaceholder(scene, key, spec);
  const texture = scene.textures.get(key);
  for (let i = 0; i < frames; i++) texture.add(i, 0, 0, 0, spec.w, spec.h);
}
