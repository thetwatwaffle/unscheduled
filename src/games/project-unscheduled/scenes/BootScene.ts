/** Loads everything in the asset manifest, fills gaps with placeholders, then opens the menu. */
import * as Phaser from "phaser";
import { allAssets, itemAnim, ITEMS_ATLAS } from "../assetManifest";
import { bossAnimId, BOSSES, frameDurations, type BossDef } from "../bosses";
import type { SheetAnim } from "../enemies";
import { buildAnimSpecs, CHARACTERS } from "../characters";
import { enemyAnimId, ENEMIES } from "../enemies";
import { SCENES } from "../events";
import { isMuted, setMuted } from "../settings";
import { VENDOR_SPRITE, vendorAnim } from "../vendor/stock";
import { generateBossPlaceholder } from "../placeholders/boss";
import { generateEnemyPlaceholder } from "../placeholders/enemies";
import { generatePlaceholder, generatePlaceholderSheet } from "../placeholders/generic";
import { COLORS, FONT } from "./ui";

export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.Boot);
  }

  preload(): void {
    const { width, height } = this.scale;
    const barW = Math.min(320, width - 80);
    this.add.text(width / 2, height / 2 - 30, "Loading…", { fontFamily: FONT, fontSize: "18px", color: COLORS.text }).setOrigin(0.5);
    this.add.rectangle(width / 2, height / 2, barW + 6, 18).setStrokeStyle(2, 0xffffff, 0.6);
    const bar = this.add.rectangle(width / 2 - barW / 2, height / 2, 1, 12, COLORS.accent).setOrigin(0, 0.5);
    this.load.on("progress", (p: number) => { bar.width = Math.max(1, barW * p); });
    // A missing optional file is expected (placeholder art takes over), so it must never stop the boot.
    this.load.on("loaderror", () => undefined);

    for (const [key, entry] of allAssets()) {
      if (!entry.path) continue;
      if (entry.kind === "spritesheet" && entry.frame) this.load.spritesheet(key, entry.path, entry.frame);
      else if (entry.kind === "atlas" && entry.json) this.load.atlas(key, entry.path, entry.json);
      else if (entry.kind === "audio") this.load.audio(key, entry.path);
      else this.load.image(key, entry.path);
    }
  }

  create(): void {
    const missing: string[] = [];
    for (const [key, entry] of allAssets()) {
      if (this.textures.exists(key)) {
        // Pixel art (tiles, UI) stays crisp; characters keep the default smooth filter.
        if (entry.filter === "nearest") this.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
        continue;
      }
      if (entry.required) missing.push(entry.path ?? key);
      if (!entry.placeholder) continue;
      if (entry.kind === "spritesheet") generatePlaceholderSheet(this, key, entry.placeholder, 16 * 18);
      else generatePlaceholder(this, key, entry.placeholder);
    }
    if (missing.length > 0) {
      const { width, height } = this.scale;
      this.children.removeAll(true);
      this.add.text(width / 2, height / 2, `The game could not load its artwork.\nPlease refresh the page.\n\n${missing.join("\n")}`, { fontFamily: FONT, fontSize: "16px", color: COLORS.text, align: "center", wordWrap: { width: width - 40 } }).setOrigin(0.5);
      return;
    }
    for (const def of CHARACTERS) {
      for (const spec of buildAnimSpecs(def)) {
        if (this.anims.exists(spec.key)) continue;
        this.anims.create({
          key: spec.key,
          frames: this.anims.generateFrameNumbers(def.sheet.key, { start: spec.start, end: spec.end }),
          frameRate: spec.fps,
          repeat: spec.loop ? -1 : 0,
        });
      }
    }
    for (const def of ENEMIES) {
      // No sheet (or it failed to load): a drawn stand-in under the same key, with no animations.
      generateEnemyPlaceholder(this, def);
      if (this.textures.get(def.sprite.key).frameTotal <= 2) continue;
      for (const [key, a] of Object.entries(def.sprite.anims)) {
        const id = enemyAnimId(def, key);
        if (this.anims.exists(id)) continue;
        this.anims.create({ key: id, frames: this.anims.generateFrameNumbers(def.sprite.key, { start: a.start, end: a.start + a.frames - 1 }), frameRate: a.fps, repeat: a.loop ? -1 : 0 });
      }
    }
    for (const def of BOSSES) {
      // No sheet (or it failed to load): one drawn figure stands in for every frame.
      generateBossPlaceholder(this, def);
      for (const [key, a] of Object.entries(def.sprite.anims)) {
        const id = bossAnimId(def, key);
        if (!this.anims.exists(id)) this.anims.create({ key: id, frames: bossFrames(def, a), frameRate: a.fps, repeat: a.loop ? -1 : 0 });
      }
    }
    for (const [name, a] of Object.entries(VENDOR_SPRITE.anims)) {
      const key = vendorAnim(name as keyof typeof VENDOR_SPRITE.anims);
      if (!this.anims.exists(key)) this.anims.create({ key, frames: this.anims.generateFrameNumbers(VENDOR_SPRITE.key, { start: a.start, end: a.start + a.frames - 1 }), frameRate: a.fps, repeat: a.loop ? -1 : 0 });
    }
    this.createItemAnims();
    setMuted(this.game, isMuted());
    this.scene.launch(SCENES.Transition);
    this.scene.start(SCENES.Menu);
  }

  /** Effects and the coin spin: frame lists and speeds come from the items atlas JSON. */
  private createItemAnims(): void {
    const data = this.textures.get(ITEMS_ATLAS).customData as {
      animations?: Record<string, string[]>;
      animationInfo?: Record<string, { fps: number; loop: boolean }>;
    };
    for (const [name, frames] of Object.entries(data.animations ?? {})) {
      const key = itemAnim(name);
      if (this.anims.exists(key)) continue;
      const info = data.animationInfo?.[name];
      this.anims.create({ key, frames: frames.map((frame) => ({ key: ITEMS_ATLAS, frame })), frameRate: info?.fps ?? 12, repeat: info?.loop ? -1 : 0 });
    }
  }
}

/** A boss animation's frames, each with its own time on screen when the entry gives per-frame durations. */
function bossFrames(def: BossDef, a: SheetAnim): Phaser.Types.Animations.AnimationFrame[] {
  const times = a.durations ? frameDurations(a) : null;
  return Array.from({ length: a.frames }, (_, i) => ({ key: def.sprite.key, frame: a.start + i, ...(times ? { duration: times[i] ?? 0 } : {}) }));
}
