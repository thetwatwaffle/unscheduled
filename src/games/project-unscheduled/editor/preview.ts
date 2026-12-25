/** Phaser-powered design viewport, using exactly the production autotile rules. */
import * as Phaser from "phaser";
import { TILE } from "../config";
import { buildTileLayers, type TileLayers } from "../dungeon/autotile";
import { THEMES, type TilesetData } from "../themes";
import { MAX_SIZE, previewDungeon, type Point, type RoomDraft } from "./roomDraft";

export interface EditorViewport {
  draw(draft: RoomDraft, grid: boolean, collision: boolean): void;
  cellAt(x: number, y: number): Point;
  pan(dx: number, dy: number): void;
  zoomBy(factor: number, x?: number, y?: number): void;
  fit(): void;
}
interface Options {
  draft: RoomDraft;
  tileset: TilesetData;
  imageUrl: string;
  ready(view: EditorViewport): void;
  failed(message: string): void;
}

export function createEditorGame(parent: HTMLElement, options: Options): Phaser.Game {
  let frame = 0;
  const scene = new class extends Phaser.Scene {
    private draft = options.draft;
    private grid = true;
    private collision = false;
    private shownGrid = true;
    private shownCollision = false;
    private last: TileLayers | undefined;
    private lastSize = "";
    private source!: HTMLImageElement | HTMLCanvasElement;
    private texture!: Phaser.Textures.CanvasTexture;
    private lines!: Phaser.GameObjects.Graphics;
    private cx = 0;
    private cy = 0;
    private zoom = 1;

    constructor() { super("MapStudio"); }
    preload() {
      this.load.once("loaderror", () => options.failed("The theme artwork could not load."));
      this.load.image("editor.atlas", options.imageUrl);
    }
    create() {
      try {
        if (!this.textures.exists("editor.atlas")) throw new Error("Missing atlas.");
        this.source = this.textures.get("editor.atlas").getSourceImage() as HTMLImageElement | HTMLCanvasElement;
        if (options.tileset.tileSize !== TILE || this.source.width < TILE || this.source.width % TILE !== 0)
          throw new Error("The atlas does not match the 64px room grid.");
        const texture = this.textures.createCanvas("editor.map", MAX_SIZE * TILE, MAX_SIZE * TILE);
        if (!texture) throw new Error("Unable to allocate the map preview.");
        this.texture = texture;
        this.texture.setFilter(options.draft.theme === "industrial" ? Phaser.Textures.FilterMode.NEAREST : Phaser.Textures.FilterMode.LINEAR);
        this.add.image(0, 0, texture.key).setOrigin(0);
        this.lines = this.add.graphics().setDepth(1);
        this.renderDraft();
        this.fit();
        this.scale.on("resize", this.fit, this);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
          cancelAnimationFrame(frame);
          this.scale.off("resize", this.fit, this);
        });
        options.ready({
          draw: (draft, grid, collision) => {
            if (draft.theme !== options.draft.theme) return;
            this.draft = draft; this.grid = grid; this.collision = collision;
            if (!frame) frame = requestAnimationFrame(() => {
              frame = 0;
              try { this.renderDraft(); } catch (error) { options.failed(error instanceof Error ? error.message : "Preview failed."); }
            });
          },
          cellAt: (x, y) => ({
            x: Math.floor((this.cx + (x - this.scale.width / 2) / this.zoom) / TILE),
            y: Math.floor((this.cy + (y - this.scale.height / 2) / this.zoom) / TILE),
          }),
          pan: (dx, dy) => {
            this.cx -= dx / this.zoom; this.cy -= dy / this.zoom; this.camera();
          },
          zoomBy: (factor, x = this.scale.width / 2, y = this.scale.height / 2) => {
            const old = this.zoom;
            this.zoom = Phaser.Math.Clamp(old * factor, 0.15, 3);
            this.cx += (x - this.scale.width / 2) * (1 / old - 1 / this.zoom);
            this.cy += (y - this.scale.height / 2) * (1 / old - 1 / this.zoom);
            this.camera();
          },
          fit: () => this.fit(),
        });
      } catch (error) { options.failed(error instanceof Error ? error.message : "Preview failed."); }
    }
    private camera() {
      this.cx = Phaser.Math.Clamp(this.cx, 0, this.draft.width * TILE);
      this.cy = Phaser.Math.Clamp(this.cy, 0, this.draft.height * TILE);
      this.cameras.main.setZoom(this.zoom).centerOn(this.cx, this.cy);
    }
    private fit() {
      this.cx = this.draft.width * TILE / 2;
      this.cy = this.draft.height * TILE / 2;
      this.zoom = Phaser.Math.Clamp(Math.min(this.scale.width / (this.draft.width * TILE + 64),
        this.scale.height / (this.draft.height * TILE + 64)), 0.15, 3);
      this.camera();
    }
    private renderDraft() {
      const r = this.draft, data = options.tileset;
      const ids = Object.fromEntries(Object.entries(data.tiles).map(([name, tile]) => [name, tile.gridIndex]));
      const layers = buildTileLayers(previewDungeon(r), ids, data.floorVariants, r.seed, {
        rareFloorRate: r.theme === "industrial" ? 0.22 : THEMES[r.theme].rareFloorRate, ...(data.mixableFloors ? { mixable: data.mixableFloors } : {}),
      });
      const cols = this.source.width / TILE;
      const ctx = this.texture.context;
      const size = r.width + "x" + r.height;
      const sizeChanged = this.lastSize !== size;
      const all = sizeChanged || !this.last || this.shownCollision !== this.collision;
      if (sizeChanged) ctx.clearRect(0, 0, this.texture.width, this.texture.height);
      const draw = (id: number, x: number, y: number) => {
        if (id < 0) return;
        if (!Number.isInteger(id) || (Math.floor(id / cols) + 1) * TILE > this.source.height)
          throw new Error("Invalid atlas tile index.");
        ctx.drawImage(this.source, (id % cols) * TILE, Math.floor(id / cols) * TILE, TILE, TILE, x * TILE, y * TILE, TILE, TILE);
      };
      let changed = false;
      const solids = new Set(layers.solid);
      for (let y = 0; y < r.height; y++) for (let x = 0; x < r.width; x++) {
        const base = layers.base[y]![x]!;
        if (!all && this.last?.base[y]?.[x] === base &&
          layers.overlays.every((layer, i) => layer[y]?.[x] === this.last?.overlays[i]?.[y]?.[x])) continue;
        changed = true;
        ctx.clearRect(x * TILE, y * TILE, TILE, TILE);
        draw(base, x, y);
        for (const layer of layers.overlays) draw(layer[y]![x]!, x, y);
        if (this.collision && solids.has(base)) {
          ctx.fillStyle = "rgba(235,70,85,0.36)";
          ctx.fillRect(x * TILE, y * TILE, TILE, TILE);
        }
      }
      if (changed || sizeChanged) this.texture.refresh();
      if (sizeChanged || this.shownGrid !== this.grid) {
        this.lines.clear();
        if (this.grid) {
          this.lines.lineStyle(1.5, 0xa5bdce, 0.23);
          this.lines.beginPath();
          for (let x = 0; x <= r.width; x++) { this.lines.moveTo(x * TILE, 0); this.lines.lineTo(x * TILE, r.height * TILE); }
          for (let y = 0; y <= r.height; y++) { this.lines.moveTo(0, y * TILE); this.lines.lineTo(r.width * TILE, y * TILE); }
          this.lines.strokePath();
        }
      }
      this.last = layers; this.lastSize = size; this.shownGrid = this.grid; this.shownCollision = this.collision;
      if (sizeChanged) this.fit();
    }
  }();
  const game = new Phaser.Game({
    type: Phaser.AUTO, parent, backgroundColor: "#121920", roundPixels: true,
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    loader: { imageLoadType: "HTMLImageElement", crossOrigin: "anonymous" },
    banner: false, audio: { noAudio: true }, scene: [scene],
  });
  // The same mobile rotation issue the live game guards against also affects its editor.
  const observer = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = parent;
    if (w > 0 && h > 0 && (game.scale.width !== w || game.scale.height !== h)) game.scale.resize(w, h);
  });
  observer.observe(parent);
  game.events.once(Phaser.Core.Events.DESTROY, () => observer.disconnect());
  return game;
}
