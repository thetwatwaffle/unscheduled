/** Runtime placeholder art. Block colours on a 4px grid, matching the 8-bit sheets. */
import * as Phaser from "phaser";
import type { PlaceholderSpec } from "../assetManifest";

type G = Phaser.GameObjects.Graphics;

function shade(color: number, amount: number): number {
  const c = Phaser.Display.Color.IntegerToColor(color);
  return amount >= 0 ? c.lighten(amount).color : c.darken(-amount).color;
}

/** Snaps a rectangle onto the 4px grid and paints it solid. */
function block(g: G, x: number, y: number, w: number, h: number, color: number): void {
  const s = 4;
  const x0 = Math.round(x / s) * s;
  const y0 = Math.round(y / s) * s;
  const w0 = Math.max(s, Math.round(w / s) * s);
  const h0 = Math.max(s, Math.round(h / s) * s);
  g.fillStyle(color, 1);
  g.fillRect(x0, y0, w0, h0);
}

function humanoid(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  block(g, w * 0.3, h * 0.86, w * 0.4, h * 0.08, 0x12141c);
  block(g, w * 0.34, h * 0.7, w * 0.12, h * 0.2, shade(s.color, -24));
  block(g, w * 0.54, h * 0.7, w * 0.12, h * 0.2, shade(s.color, -24));
  block(g, w * 0.28, h * 0.42, w * 0.44, h * 0.32, s.color);
  block(g, w * 0.34, h * 0.46, w * 0.32, h * 0.1, shade(s.color, 22));
  block(g, w * 0.36, h * 0.16, w * 0.28, h * 0.22, s.accent);
  block(g, w * 0.4, h * 0.24, w * 0.2, h * 0.06, 0x12141c);
}

function turret(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  block(g, w * 0.18, h * 0.58, w * 0.64, h * 0.28, shade(s.color, -24));
  block(g, w * 0.3, h * 0.28, w * 0.4, h * 0.36, s.color);
  block(g, w * 0.46, h * 0.08, w * 0.08, h * 0.28, shade(s.color, -30));
  block(g, w * 0.42, h * 0.4, w * 0.16, h * 0.12, s.accent);
}

function blob(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  block(g, w * 0.16, h * 0.4, w * 0.68, h * 0.46, s.color);
  block(g, w * 0.28, h * 0.28, w * 0.44, h * 0.2, shade(s.color, 18));
  block(g, w * 0.34, h * 0.36, w * 0.12, h * 0.1, s.accent);
  block(g, w * 0.36, h * 0.56, w * 0.08, h * 0.08, 0x12141c);
  block(g, w * 0.56, h * 0.56, w * 0.08, h * 0.08, 0x12141c);
}

function bullet(g: G, s: PlaceholderSpec) {
  block(g, 0, s.h * 0.25, s.w, s.h * 0.5, 0x000000);
  block(g, 4, s.h * 0.25, Math.max(4, s.w - 8), s.h * 0.5, s.color);
  block(g, s.w * 0.55, s.h * 0.35, Math.max(4, s.w * 0.3), Math.max(4, s.h * 0.3), s.accent);
}

function portal(g: G, s: PlaceholderSpec) {
  const { w, h } = s;
  const rings = [0, 8, 16, 24];
  for (let i = 0; i < rings.length; i++) {
    const inset = rings[i] ?? 0;
    if (inset * 2 >= w || inset * 2 >= h) break;
    block(g, inset, inset, w - inset * 2, h - inset * 2, i % 2 ? s.accent : s.color);
  }
  block(g, w * 0.4, h * 0.4, w * 0.2, h * 0.2, 0x12141c);
}

function panel(g: G, s: PlaceholderSpec) {
  block(g, 0, 0, s.w, s.h, 0x000000);
  block(g, 4, 4, s.w - 8, s.h - 8, s.color);
  block(g, 8, 8, s.w - 16, 4, s.accent);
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
  scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
}

/** A stand-in character sheet: every frame number points at the same drawing, so animations still play. */
export function generatePlaceholderSheet(scene: Phaser.Scene, key: string, spec: PlaceholderSpec, frames: number): void {
  if (scene.textures.exists(key)) return;
  generatePlaceholder(scene, key, spec);
  const texture = scene.textures.get(key);
  for (let i = 0; i < frames; i++) texture.add(i, 0, 0, 0, spec.w, spec.h);
}
