/** Professor Provolone's Cheese Wall: a slab that rises across the aim and stops enemy bullets for a few seconds. */
import * as Phaser from "phaser";
import { CHEESE_WALL, TILE } from "../config";
import { distToSegment } from "./rules";

interface Wall { ax: number; ay: number; bx: number; by: number; until: number; g: Phaser.GameObjects.Graphics }

export class CheeseWalls {
  private walls: Wall[] = [];

  constructor(private readonly scene: Phaser.Scene) {}

  /** Raises a wall in front of (x, y), at right angles to the aim, lasting durationMs. */
  spawn(x: number, y: number, aim: number, now: number, durationMs: number): void {
    const cx = x + Math.cos(aim) * CHEESE_WALL.aheadTiles * TILE, cy = y + Math.sin(aim) * CHEESE_WALL.aheadTiles * TILE;
    const half = (CHEESE_WALL.widthTiles * TILE) / 2;
    const px = -Math.sin(aim) * half, py = Math.cos(aim) * half;
    // Drawn as a row of upright cheese blocks along the wall's line, far ones first so near ones overlap them.
    const g = this.scene.add.graphics({ x: cx, y: cy }).setDepth(cy + Math.abs(py));
    const blocks = 9, bw = 30, height = 46;
    const order = Array.from({ length: blocks }, (_, i) => (i / (blocks - 1)) * 2 - 1).sort((a, b) => a * py - b * py);
    for (const t of order) {
      const bx = px * t, by = py * t;
      g.fillStyle(0xb45309, 1).fillRoundedRect(bx - bw / 2 - 2, by - height - 2, bw + 4, height + 10, 6);
      g.fillStyle(0xfacc15, 1).fillRoundedRect(bx - bw / 2, by - height, bw, height + 4, 5);
      g.fillStyle(0xeab308, 1).fillCircle(bx - 5, by - height * 0.65, 5).fillCircle(bx + 6, by - height * 0.25, 4);
    }
    g.setScale(1, 0);
    this.scene.tweens.add({ targets: g, scaleY: 1, duration: 140, ease: "Back.easeOut" });
    this.walls.push({ ax: cx - px, ay: cy - py, bx: cx + px, by: cy + py, until: now + durationMs, g });
  }

  /** Does a wall stop a bullet at this ground point? */
  blocks = (x: number, y: number): boolean =>
    this.walls.some((w) => distToSegment({ x, y }, { x: w.ax, y: w.ay }, { x: w.bx, y: w.by }) <= CHEESE_WALL.thickness);

  update(now: number): void {
    for (const w of this.walls) {
      if (now < w.until) continue;
      this.scene.tweens.add({ targets: w.g, alpha: 0, scaleY: 0, duration: 180, onComplete: () => w.g.destroy() });
    }
    this.walls = this.walls.filter((w) => now < w.until);
  }
}
