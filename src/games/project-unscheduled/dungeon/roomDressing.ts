/**
 * Paints the biome look over the collision tilemap. Pixel-art atlases are used
 * when they loaded; otherwise the procedural painter stands in.
 */
import * as Phaser from "phaser";
import { BIOME_ATLASES } from "../biomeAtlas";
import { PHONE_MAX_WIDTH, TILE } from "../config";
import { reducedMotion } from "../fx";
import type { LevelTheme } from "../levelTheme";
import { drawAtlasDungeon, drawCoverTile, HIGH_COVER_H, LOW_COVER_H, MODULAR_COVER } from "./atlasDraw";
import { bakeScale, bakeTiles, doorPatches, overlaps, worldRect, type Rect } from "./bakePlan";
import { paintAftermath, paintDungeon, paintGate, type Brush } from "./paint";
import type { Dungeon, Room } from "./generator";

interface Piece { key: string; tile: Rect; canvas: Phaser.Textures.CanvasTexture }

export class RoomDressing {
  private readonly bake: Phaser.GameObjects.Graphics;
  private atlasImages: Phaser.GameObjects.Image[] = [];
  private pieces: Piece[] = [];
  /** Painted size against drawn size: half on phones and tablets. */
  private readonly scale: number;
  private readonly gates: Phaser.GameObjects.Graphics;
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly mood: Phaser.GameObjects.Graphics;
  private readonly closed = new Set<string>();
  private readonly cover: Phaser.GameObjects.Image[] = [];
  private readonly coverKeys: string[] = [];
  private aftermath = 0;
  private readonly seed: number;

  private get hasAtlas(): boolean {
    return this.atlasImages.length > 0;
  }

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly dungeon: Dungeon,
    private readonly theme: LevelTheme,
    seed: number,
  ) {
    this.seed = seed;
    this.scale = bakeScale(!scene.sys.game.device.os.desktop || scene.scale.width < PHONE_MAX_WIDTH);
    this.bake = scene.add.graphics().setDepth(-9.4);
    this.gates = scene.add.graphics().setDepth(-8.6);
    this.marks = scene.add.graphics().setDepth(-8.8);
    this.mood = scene.add.graphics().setDepth(5000);
    this.bakeAtlas();
    if (!this.hasAtlas) paintDungeon(graphicsBrush(this.bake), dungeon, theme, seed, new Set(), false);
    this.drawGates();
    this.spawnCover();
  }

  setRoomLocked(roomId: number, locked: boolean): void {
    for (const d of this.dungeon.doors) if (d.roomId === roomId) {
      const key = `${d.x},${d.y}`;
      if (locked) this.closed.add(key);
      else this.closed.delete(key);
    }
    if (this.hasAtlas) this.repaintDoors(roomId);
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
  update(time: number, playerX = 0, playerY = 0): void {
    this.mood.clear();
    if (!this.hasAtlas || reducedMotion()) return;
    this.paintCoverCue(playerX, playerY);
    this.paintCutaway(playerX, playerY);
    this.paintMotes(time);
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

  private paintCoverCue(playerX: number, playerY: number): void {
    const tx = Math.floor(playerX / TILE), ty = Math.floor(playerY / TILE);
    const neon = this.theme.palette.neonEmissiveColor;
    const trim = this.theme.palette.secondaryTrimColor;
    for (const p of this.dungeon.props) {
      if (p.layer !== "object") continue;
      if (Math.abs(p.x - tx) + Math.abs(p.y - ty) !== 1) continue;
      const high = p.name === "counter_block" || p.name === "cubicle_block" || p.name === "stove" || p.name === "printer";
      const x = p.x * TILE, y = p.y * TILE;
      this.mood.lineStyle(3, trim, 0.95);
      this.mood.strokeRect(x + 3, y - 16, TILE - 6, 8);
      const sx = playerX < (p.x + 0.5) * TILE ? x + TILE - 8 : x + 8;
      this.mood.lineStyle(3, neon, 1);
      this.mood.beginPath();
      this.mood.arc(sx, y + 18, high ? 12 : 9, Math.PI * 0.15, Math.PI * (high ? 1.85 : 0.85));
      this.mood.strokePath();
    }
  }

  private paintCutaway(playerX: number, playerY: number): void {
    // A soft hole in the mood layer marks where foreground cover hides the player; the cover sprites fade nearby.
    for (const image of this.cover) {
      const near = Math.abs(image.x + TILE / 2 - playerX) < TILE * 0.9 && playerY < image.y && image.y - playerY < TILE * 1.2;
      image.setAlpha(near ? 0.45 : 1);
    }
    const room = this.dungeon.rooms.find((r) => playerY > (r.y + r.h - 1) * TILE && playerY < (r.y + r.h + 1) * TILE);
    if (!room) return;
    this.mood.fillStyle(0x0d111a, 0.15);
    this.mood.fillCircle(playerX, playerY - 20, 28);
  }

  private paintMotes(time: number): void {
    const tint = this.theme.palette.neonEmissiveColor;
    for (let i = 0; i < 10; i++) {
      const room = this.dungeon.rooms[i % this.dungeon.rooms.length];
      if (!room) continue;
      const x = (room.x + 2 + ((i * 3) % Math.max(1, room.w - 3))) * TILE + ((time / 40 + i * 17) % TILE);
      const y = (room.y + 2 + ((i * 5) % Math.max(1, room.h - 3))) * TILE + Math.sin((time + i * 90) / 300) * 6;
      this.mood.fillStyle(tint, 0.18);
      this.mood.fillCircle(x, y, 1.6);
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
      const high = this.dungeon.props.some((p) => (p.name === "counter_block" || p.name === "cubicle_block") && p.x === x && p.y === y);
      const tall = (high ? HIGH_COVER_H : LOW_COVER_H) + 12;
      const canvas = this.scene.textures.createCanvas(tex, TILE, tall);
      if (!canvas) continue;
      this.coverKeys.push(tex);
      drawCoverTile(canvas.context, cells, x, y, this.theme, 0, tall - TILE);
      canvas.refresh();
      const image = this.scene.add.image(x * TILE, (y + 1) * TILE + 12, tex).setOrigin(0, 1).setDepth((y + 1) * TILE);
      this.cover.push(image);
    }
  }

  destroy(): void {
    this.bake.destroy();
    this.clearAtlas();
    this.gates.destroy();
    this.marks.destroy();
    this.mood.destroy();
    for (const image of this.cover) image.destroy();
    // Each map makes its own cover pictures; let them go with the map.
    for (const key of this.coverKeys) if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
  }

  private clearAtlas(): void {
    for (const image of this.atlasImages) image.destroy();
    this.atlasImages = [];
    for (const piece of this.pieces) if (this.scene.textures.exists(piece.key)) this.scene.textures.remove(piece.key);
    this.pieces = [];
  }

  /** Paints the map once, straight into GPU-safe pieces. Never onto one map-sized canvas: that took ~100 MB on top of the pieces and closed the tab on phones. */
  private bakeAtlas(): void {
    const id = this.theme.atlas;
    if (!id) return;
    const atlas = BIOME_ATLASES[id];
    if (!this.scene.textures.exists(atlas.textureKey)) return;
    this.clearAtlas();
    for (const tile of bakeTiles(this.dungeon.width * TILE, this.dungeon.height * TILE, this.scale)) {
      const key = `biome.bake.${atlas.id}.${this.seed}.${tile.x}.${tile.y}`;
      if (this.scene.textures.exists(key)) this.scene.textures.remove(key);
      const canvas = this.scene.textures.createCanvas(key, tile.w, tile.h);
      if (!canvas) {
        this.clearAtlas();
        return;
      }
      const piece: Piece = { key, tile, canvas };
      this.pieces.push(piece);
      this.paintPiece(piece);
      this.atlasImages.push(this.scene.add.image(tile.x / this.scale, tile.y / this.scale, key).setOrigin(0).setScale(1 / this.scale).setDepth(-9.4));
    }
    this.bake.setVisible(false);
  }

  /** Paints one piece, or only the given world-pixel patches of it. */
  private paintPiece(piece: Piece, patches?: readonly Rect[]): void {
    const id = this.theme.atlas;
    if (!id) return;
    const atlas = BIOME_ATLASES[id];
    const image = this.scene.textures.get(atlas.textureKey).getSourceImage() as CanvasImageSource;
    const ctx = piece.canvas.context;
    ctx.save();
    ctx.setTransform(this.scale, 0, 0, this.scale, -piece.tile.x, -piece.tile.y);
    if (patches) {
      ctx.beginPath();
      for (const r of patches) ctx.rect(r.x, r.y, r.w, r.h);
      ctx.clip();
      for (const r of patches) ctx.clearRect(r.x, r.y, r.w, r.h);
    }
    drawAtlasDungeon(ctx, image, atlas, this.dungeon, this.seed, this.closed, this.theme, worldRect(piece.tile, this.scale), this.scale < 1);
    ctx.restore();
    piece.canvas.refresh();
  }

  /** A room's gates changed: repaint just the patches around its doors, in the pieces they touch. */
  private repaintDoors(roomId: number): void {
    const patches = doorPatches(this.dungeon.doors.filter((d) => d.roomId === roomId), TILE);
    for (const piece of this.pieces) {
      const area = worldRect(piece.tile, this.scale);
      const mine = patches.filter((r) => overlaps(r, area));
      if (mine.length > 0) this.paintPiece(piece, mine);
    }
  }

  private drawGates(): void {
    this.gates.clear();
    if (this.hasAtlas) return;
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
