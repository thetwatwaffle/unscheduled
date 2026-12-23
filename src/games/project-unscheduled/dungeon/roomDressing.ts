/**
 * Paints the biome look over the collision tilemap: dark floors, chunky 2.5D
 * walls, sconces, corridor chevrons, animated gates and combat aftermath.
 * Collision still comes from DungeonMap; this layer is looks only.
 */
import * as Phaser from "phaser";
import { TILE } from "../config";
import { reducedMotion } from "../fx";
import type { LevelTheme } from "../levelTheme";
import { paintAftermath, paintDungeon, paintGate, type Brush } from "./paint";
import type { Dungeon, Room } from "./generator";

export class RoomDressing {
  private readonly bake: Phaser.GameObjects.Graphics;
  private readonly gates: Phaser.GameObjects.Graphics;
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly closed = new Set<string>();
  private aftermath = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly dungeon: Dungeon,
    private readonly theme: LevelTheme,
    seed: number,
  ) {
    this.bake = scene.add.graphics().setDepth(-9.4);
    paintDungeon(graphicsBrush(this.bake), dungeon, theme, seed, new Set(), false);
    this.gates = scene.add.graphics().setDepth(-8.6);
    this.marks = scene.add.graphics().setDepth(-8.8);
    this.drawGates();
  }

  /** Slam or retract every gate of a room. Collision is handled by DungeonMap. */
  setRoomLocked(roomId: number, locked: boolean): void {
    for (const d of this.dungeon.doors) if (d.roomId === roomId) {
      const key = `${d.x},${d.y}`;
      if (locked) this.closed.add(key);
      else this.closed.delete(key);
    }
    this.drawGates();
    if (!reducedMotion()) {
      this.scene.tweens.add({ targets: this.gates, alpha: 0.35, duration: 80, yoyo: true });
    }
  }

  /** Scorch, debris and silhouettes left on a room floor after a fight. */
  stampAftermath(room: Room): void {
    const brush = graphicsBrush(this.marks);
    const spots = 5 + (room.w % 3);
    for (let i = 0; i < spots; i++) {
      const x = (room.x + 2 + ((i * 5 + room.id) % Math.max(1, room.w - 4))) * TILE + TILE / 2;
      const y = (room.y + 2 + ((i * 3 + room.id) % Math.max(1, room.h - 4))) * TILE + TILE / 2;
      paintAftermath(brush, this.theme, x, y, this.aftermath + i);
    }
    this.aftermath += 1;
  }

  destroy(): void {
    this.bake.destroy();
    this.gates.destroy();
    this.marks.destroy();
  }

  private drawGates(): void {
    this.gates.clear();
    const brush = graphicsBrush(this.gates);
    for (const d of this.dungeon.doors) paintGate(brush, this.theme, d.x, d.y, d.orient, this.closed.has(`${d.x},${d.y}`));
  }
}

function graphicsBrush(g: Phaser.GameObjects.Graphics): Brush {
  return {
    fill: (color, alpha = 1) => { g.fillStyle(color, alpha); },
    rect: (x, y, w, h) => { g.fillRect(x, y, w, h); },
    circle: (x, y, r) => { g.fillCircle(x, y, r); },
    ellipse: (x, y, w, h) => { g.fillEllipse(x, y, w, h); },
    line: (x1, y1, x2, y2, color, width, alpha = 1) => {
      g.lineStyle(width, color, alpha);
      g.lineBetween(x1, y1, x2, y2);
    },
    glow: (x, y, r, color, alpha) => {
      g.fillStyle(color, alpha * 0.35);
      g.fillCircle(x, y, r);
    },
  };
}
