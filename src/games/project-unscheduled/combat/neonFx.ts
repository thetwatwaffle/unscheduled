/**
 * Oversized neon combat FX: glowing shots, slash crescents, muzzle blooms,
 * ground rings and punchy trails. Everything is pooled so a busy room stays
 * allocation-light.
 */
import * as Phaser from "phaser";
import { reducedMotion } from "../fx";
import type { LevelTheme } from "../levelTheme";

const GLOW = "fx.neon.glow";
const CORE = "fx.neon.core";

function ensureTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(GLOW)) {
    const c = scene.textures.createCanvas(GLOW, 64, 64);
    if (c) {
      const ctx = c.context;
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, "rgba(255,255,255,1)");
      g.addColorStop(0.35, "rgba(255,255,255,0.45)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      c.refresh();
    }
  }
  if (!scene.textures.exists(CORE)) {
    const c = scene.textures.createCanvas(CORE, 16, 16);
    if (c) {
      c.context.fillStyle = "#0b1220";
      c.context.beginPath();
      c.context.arc(8, 8, 7, 0, Math.PI * 2);
      c.context.fill();
      c.context.fillStyle = "#ffffff";
      c.context.beginPath();
      c.context.arc(8, 8, 5, 0, Math.PI * 2);
      c.context.fill();
      c.context.fillStyle = "rgba(255,255,255,0.95)";
      c.context.beginPath();
      c.context.arc(6, 6, 1.6, 0, Math.PI * 2);
      c.context.fill();
      c.refresh();
    }
  }
}

export class NeonFx {
  private readonly halos: Phaser.GameObjects.Image[] = [];
  private readonly rings: Phaser.GameObjects.Image[] = [];
  private readonly trails: Phaser.GameObjects.Image[] = [];
  private trailAt = 0;

  constructor(private readonly scene: Phaser.Scene, private theme: LevelTheme) {
    ensureTextures(scene);
    for (let i = 0; i < 80; i++) this.halos.push(scene.add.image(0, 0, GLOW).setVisible(false).setBlendMode(Phaser.BlendModes.ADD).setDepth(1e6 - 2));
    for (let i = 0; i < 24; i++) this.rings.push(scene.add.image(0, 0, GLOW).setVisible(false).setBlendMode(Phaser.BlendModes.ADD).setDepth(-4));
    for (let i = 0; i < 60; i++) this.trails.push(scene.add.image(0, 0, GLOW).setVisible(false).setBlendMode(Phaser.BlendModes.ADD).setDepth(1e6 - 3));
  }

  setTheme(theme: LevelTheme): void {
    this.theme = theme;
  }

  muzzle(x: number, y: number, angle: number, color = this.theme.fx.amber): void {
    const flash = this.scene.add.image(x + Math.cos(angle) * 10, y + Math.sin(angle) * 10, GLOW)
      .setTint(color).setBlendMode(Phaser.BlendModes.ADD).setDepth(1e6).setDisplaySize(54, 36).setRotation(angle);
    this.scene.tweens.add({ targets: flash, alpha: 0, scaleX: 1.4, duration: 90, onComplete: () => flash.destroy() });
  }

  slash(x: number, y: number, aim: number, reach: number, color = this.theme.fx.melee): void {
    const g = this.scene.add.graphics({ x, y }).setDepth(1e6).setRotation(aim);
    const half = 1.05;
    g.lineStyle(12, 0x0b1220, 0.9);
    g.beginPath().arc(0, 0, reach * 0.92, -half, half).strokePath();
    g.fillStyle(color, 0.28);
    g.beginPath();
    g.arc(0, 0, reach * 1.02, -half, half, false);
    g.arc(0, 0, reach * 0.52, half, -half, true);
    g.closePath();
    g.fillPath();
    g.fillStyle(color, 0.78);
    g.beginPath();
    g.arc(0, 0, reach * 0.96, -half, half, false);
    g.arc(0, 0, reach * 0.62, half, -half, true);
    g.closePath();
    g.fillPath();
    g.lineStyle(6, this.theme.fx.core, 0.95);
    g.beginPath().arc(0, 0, reach * 0.9, -half, half).strokePath();
    this.scene.tweens.add({ targets: g, alpha: 0, scale: 1.12, duration: reducedMotion() ? 80 : 180, onComplete: () => g.destroy() });
  }

  shotHalo(x: number, y: number, color: number, size = 28): void {
    const img = this.halos.find((h) => !h.visible);
    if (!img) return;
    img.setVisible(true).setPosition(x, y).setTint(color).setDisplaySize(size, size).setAlpha(0.85);
  }

  trail(x: number, y: number, color: number): void {
    if (reducedMotion()) return;
    const img = this.trails[this.trailAt++ % this.trails.length];
    if (!img) return;
    img.setVisible(true).setPosition(x, y).setTint(color).setDisplaySize(16, 16).setAlpha(0.45);
    this.scene.tweens.add({ targets: img, alpha: 0, duration: 140, onComplete: () => img.setVisible(false) });
  }

  /** Ground rings under the player and hostile enemies. */
  ringsUnder(player: { x: number; y: number }, foes: readonly { x: number; y: number }[]): void {
    let i = 0;
    const place = (x: number, y: number, color: number, size: number) => {
      const img = this.rings[i++];
      if (!img) return;
      img.setVisible(true).setPosition(x, y + 6).setTint(color).setDisplaySize(size, size * 0.45).setAlpha(0.4);
    };
    place(player.x, player.y, this.theme.fx.ring, 46);
    for (const f of foes) place(f.x, f.y, this.theme.fx.telegraph, 40);
    for (; i < this.rings.length; i++) this.rings[i]?.setVisible(false);
  }

  hideShots(): void {
    for (const h of this.halos) h.setVisible(false);
  }

  alert(x: number, y: number): void {
    const t = this.scene.add.text(x, y - 36, "!", { fontFamily: "sans-serif", fontSize: "28px", fontStyle: "bold", color: "#ff4d4d", stroke: "#000000", strokeThickness: 5 }).setOrigin(0.5).setDepth(1e6);
    this.scene.tweens.add({ targets: t, y: y - 52, alpha: 0, duration: 420, onComplete: () => t.destroy() });
  }
}

export function shotColor(theme: LevelTheme, kind: "player" | "enemy" | "amber" | "cyan" | "violet" | "acid"): number {
  switch (kind) {
    case "player": return theme.fx.player;
    case "enemy": return theme.fx.enemy;
    case "amber": return theme.fx.amber;
    case "cyan": return theme.fx.cyan;
    case "violet": return theme.fx.violet;
    case "acid": return theme.fx.acid;
    default: {
      const _never: never = kind;
      return _never;
    }
  }
}
