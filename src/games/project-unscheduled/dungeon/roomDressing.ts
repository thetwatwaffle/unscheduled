/**
 * Paints the biome look over the collision tilemap. Pixel-art atlases are used
 * when they loaded; otherwise the procedural painter stands in.
 */
import * as Phaser from "phaser";
import { BIOME_ATLASES } from "../biomeAtlas";
import { TILE } from "../config";
import { reducedMotion } from "../fx";
import type { LevelTheme } from "../levelTheme";
import { drawAtlasDungeon, drawCoverTile, MODULAR_COVER } from "./atlasDraw";
import { paintAftermath, paintDungeon, paintGate, type Brush } from "./paint";
import type { Dungeon, Room } from "./generator";

export class RoomDressing {
  private readonly bake: Phaser.GameObjects.Graphics;
  private readonly atlasImage: Phaser.GameObjects.Image | null;
  private readonly gates: Phaser.GameObjects.Graphics;
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly mood: Phaser.GameObjects.Graphics;
  private readonly closed = new Set<string>();
  private readonly cover: Phaser.GameObjects.Image[] = [];
  private aftermath = 0;
  private readonly seed: number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly dungeon: Dungeon,
    private readonly theme: LevelTheme,
    seed: number,
  ) {
    this.seed = seed;
    this.bake = scene.add.graphics().setDepth(-9.4);
    this.gates = scene.add.graphics().setDepth(-8.6);
    this.marks = scene.add.graphics().setDepth(-8.8);
    this.mood = scene.add.graphics().setDepth(5000);
    this.atlasImage = this.bakeAtlas();
    if (!this.atlasImage) paintDungeon(graphicsBrush(this.bake), dungeon, theme, seed, new Set(), false);
    this.drawGates();
    this.spawnCover();
  }

  setRoomLocked(roomId: number, locked: boolean): void {
    for (const d of this.dungeon.doors) if (d.roomId === roomId) {
      const key = `${d.x},${d.y}`;
      if (locked) this.closed.add(key);
      else this.closed.delete(key);
    }
    if (this.atlasImage) this.bakeAtlas();
    this.drawGates();
    if (!reducedMotion()) this.scene.tweens.add({ targets: this.gates, alpha: 0.35, duration: 80, yoyo: true });
  }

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

  /** Gentle sconce pulse and stove steam. Skipped when the player asked for reduced motion. */
  update(time: number): void {
    this.mood.clear();
    if (!this.atlasImage || reducedMotion()) return;
    const pulse = 0.16 + Math.sin(time / 420) * 0.08;
    const kitchen = this.theme.atlas !== "office";
    const glow = kitchen ? 0xffb15a : 0x9aeeff;
    for (const room of this.dungeon.rooms) {
      const lamps = this.dungeon.props.filter((p) => p.roomId === room.id && p.name === "sconce");
      const xs = lamps.length > 0 ? lamps.map((p) => p.x) : [];
      if (xs.length === 0) {
        for (let x = room.x + 2; x < room.x + room.w - 2; x += 4) {
          if (Math.abs(x - room.cx) <= 2) continue;
          xs.push(x);
        }
      }
      for (const x of xs) {
        this.mood.fillStyle(glow, pulse);
        this.mood.fillEllipse(x * TILE + TILE / 2, room.y * TILE + 28, 70, 36);
      }
    }
    for (const p of this.dungeon.props) {
      if (p.name !== "stove" && p.name !== "espresso" && p.name !== "printer") continue;
      const baseX = p.x * TILE + TILE;
      const baseY = p.y * TILE + 8;
      for (let i = 0; i < 3; i++) {
        const rise = ((time / 18) + i * 14 + p.x * 3) % 36;
        this.mood.fillStyle(0xf4f7fb, 0.22 * (1 - rise / 36));
        this.mood.fillEllipse(baseX + Math.sin((time + i * 200) / 180) * 4, baseY - rise, 8, 12);
      }
    }
  }

  /** Extruded cover sprites, depth-sorted so a character can tuck behind the raised cap. */
  private spawnCover(): void {
    if (!this.theme.atlas) return;
    const cells = new Set<string>();
    for (const p of this.dungeon.props) {
      if (!MODULAR_COVER.has(p.name)) continue;
      const w = p.name === "island_block" || p.name === "cubicle_desk" ? 2 : 1;
      for (let i = 0; i < w; i++) cells.add(`${p.x + i},${p.y}`);
    }
    for (const key of cells) {
      const [x, y] = key.split(",").map(Number) as [number, number];
      const tex = `biome.coverblock.${this.theme.id}.${key}.${this.seed}`;
      if (this.scene.textures.exists(tex)) this.scene.textures.remove(tex);
      const canvas = this.scene.textures.createCanvas(tex, TILE, TILE + 22);
      if (!canvas) continue;
      drawCoverTile(canvas.context, cells, x, y, this.theme, 0, 10);
      canvas.refresh();
      const image = this.scene.add.image(x * TILE, (y + 1) * TILE + 12, tex).setOrigin(0, 1).setDepth((y + 1) * TILE);
      this.cover.push(image);
    }
  }

  destroy(): void {
    this.bake.destroy();
    this.atlasImage?.destroy();
    this.gates.destroy();
    this.marks.destroy();
    this.mood.destroy();
    for (const image of this.cover) image.destroy();
  }

  private bakeAtlas(): Phaser.GameObjects.Image | null {
    const id = this.theme.atlas;
    if (!id) return null;
    const atlas = BIOME_ATLASES[id];
    if (!this.scene.textures.exists(atlas.textureKey)) return null;
    // Bake in room-sized strips so the texture stays under common GPU limits.
    const key = `biome.bake.${atlas.id}.${this.seed}`;
    if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
    const w = Math.min(this.dungeon.width * TILE, 4096);
    const h = Math.min(this.dungeon.height * TILE, 4096);
    const canvas = this.scene.textures.createCanvas(key, w, h);
    if (!canvas) return null;
    const image = this.scene.textures.get(atlas.textureKey).getSourceImage() as CanvasImageSource;
    drawAtlasDungeon(canvas.context, image, atlas, this.dungeon, this.seed, this.closed, this.theme);
    canvas.refresh();
    this.bake.setVisible(false);
    if (this.atlasImage) {
      this.atlasImage.setTexture(key);
      return this.atlasImage;
    }
    return this.scene.add.image(0, 0, key).setOrigin(0).setDepth(-9.4);
  }

  private drawGates(): void {
    this.gates.clear();
    if (this.atlasImage) return;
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
