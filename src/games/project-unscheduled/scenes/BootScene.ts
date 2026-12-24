/** Loads everything in the asset manifest, fills gaps with placeholders, then opens the menu. */
import * as Phaser from "phaser";
import { allAssets, ITEM_ATLASES, itemAnim, itemExtraImages, registerItemFrame } from "../assetManifest";
import { assetUrl } from "../assetUrls";
import { preloadAudio } from "../audio";
import { BIOME_ATLASES } from "../biomeAtlas";
import { CHEST_ATLAS_FRAMES, CHESTS_ATLAS_KEY, CHESTS_ATLAS_URL } from "../chestsAtlas";
import { HAZARD_ATLAS_KEY, HAZARD_ATLAS_URL, HAZARD_FRAMES } from "../hazardAtlas";
import { WEAPON_ATLAS_FRAMES, WEAPONS_ATLAS_KEY, WEAPONS_ATLAS_URL } from "../weaponsAtlas";
import { bossAnimId, BOSSES, frameDurations, type BossDef } from "../bosses";
import type { SheetAnim } from "../enemies";
import { buildAnimSpecs, CHARACTERS, sheetProblem } from "../characters";
import { enemyAnimId, ENEMIES } from "../enemies";
import { createEnemyFxAnims } from "../combat/enemyFx";
import { ambientAnimId, ANIMATED_ATLAS, PARTICLES_ATLAS, propAnimId } from "../dungeon/animatedProps";
import { SCENES } from "../events";
import { summonAnimId, SUMMONS } from "../summons";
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

    preloadAudio(this);
    for (const atlas of Object.values(BIOME_ATLASES)) this.load.image(atlas.textureKey, atlas.imageUrl);
    this.load.image(HAZARD_ATLAS_KEY, HAZARD_ATLAS_URL);
    this.load.image(WEAPONS_ATLAS_KEY, WEAPONS_ATLAS_URL);
    this.load.image(CHESTS_ATLAS_KEY, CHESTS_ATLAS_URL);
    for (const [key, entry] of allAssets()) {
      if (!entry.path) continue;
      // Private files: no address means the member cannot load it, so it is treated as missing.
      const url = assetUrl(entry.path);
      if (!url) continue;
      if (entry.kind === "spritesheet" && entry.frame) this.load.spritesheet(key, url, entry.frame);
      else if (entry.kind === "atlas" && entry.json) { const json = assetUrl(entry.json); if (json) this.load.atlas(key, url, json); }
      else if (entry.kind === "audio") this.load.audio(key, url);
      else this.load.image(key, url);
    }
  }

  create(): void {
    // A character sheet of the wrong size would animate the wrong frames: drop it so the placeholder stands in, and say why.
    for (const atlas of Object.values(BIOME_ATLASES)) {
      if (!this.textures.exists(atlas.textureKey)) continue;
      const tex = this.textures.get(atlas.textureKey);
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      for (const [name, frame] of Object.entries(atlas.frames)) {
        if (!tex.has(name)) tex.add(name, 0, frame.x, frame.y, frame.w, frame.h);
      }
    }
    for (const [key, frames] of [[HAZARD_ATLAS_KEY, HAZARD_FRAMES], [WEAPONS_ATLAS_KEY, WEAPON_ATLAS_FRAMES], [CHESTS_ATLAS_KEY, CHEST_ATLAS_FRAMES]] as const) {
      if (!this.textures.exists(key)) continue;
      const tex = this.textures.get(key);
      tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
      for (const [name, frame] of Object.entries(frames)) {
        if (!tex.has(name)) tex.add(name, 0, frame.x, frame.y, frame.w, frame.h);
      }
    }
    for (const def of CHARACTERS) {
      const source = this.textures.exists(def.sheet.key) ? this.textures.get(def.sheet.key).source[0] : undefined;
      const problem = source ? sheetProblem(def, source.width, source.height) : null;
      if (!problem) continue;
      console.warn(`[project-unscheduled] ${def.name} uses placeholder art: ${problem}`);
      this.textures.remove(def.sheet.key);
    }
    const missing: string[] = [];
    for (const [key, entry] of allAssets()) {
      if (this.textures.exists(key)) {
        // Only the old pixel-art HUD atlas asks for crisp pixels; everything else is smooth.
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
    for (const def of SUMMONS) {
      if (this.textures.get(def.key).frameTotal <= 2) continue;
      for (const [name, a] of Object.entries(def.anims)) {
        const key = summonAnimId(def, name);
        if (this.anims.exists(key)) continue;
        const frames = Array.from({ length: a.frames }, (_, i) => ({ key: def.key, frame: a.start + i, ...(a.durations ? { duration: a.durations[i] ?? 0 } : {}) }));
        this.anims.create({ key, frames, frameRate: a.fps, repeat: a.loop ? -1 : 0 });
      }
    }
    this.createItemAnims();
    createEnemyFxAnims(this);
    this.createLoops(ANIMATED_ATLAS, propAnimId);
    this.createLoops(PARTICLES_ATLAS, ambientAnimId);
    setMuted(this.game, isMuted());
    this.scene.launch(SCENES.Transition);
    this.scene.start(SCENES.Menu);
  }

  /** Looping animations listed in an atlas's JSON (blinking props, ambient particles). */
  private createLoops(atlas: string, id: (name: string) => string): void {
    if (!this.textures.exists(atlas)) return;
    const data = this.textures.get(atlas).customData as {
      animations?: Record<string, string[]>;
      animationInfo?: Record<string, { fps?: number; loop?: boolean; kind?: string }>;
    };
    for (const [name, frames] of Object.entries(data.animations ?? {})) {
      const info = data.animationInfo?.[name];
      if (info?.loop === false || info?.kind === "break" || info?.kind === "particles" || this.anims.exists(id(name))) continue;
      this.anims.create({ key: id(name), frames: frames.map((frame) => ({ key: atlas, frame })), frameRate: info?.fps ?? 8, repeat: -1 });
    }
  }

  /** Item frames are looked up by name across every item atlas; effects and spins come from each atlas's JSON. */
  private createItemAnims(): void {
    for (const atlas of ITEM_ATLASES) {
      if (!this.textures.exists(atlas)) continue;
      const texture = this.textures.get(atlas);
      for (const frame of texture.getFrameNames()) registerItemFrame(frame, atlas);
      const data = texture.customData as {
        animations?: Record<string, string[]>;
        animationInfo?: Record<string, { fps: number; loop: boolean }>;
      };
      for (const [name, frames] of Object.entries(data.animations ?? {})) {
        const key = itemAnim(name);
        if (this.anims.exists(key)) continue;
        const info = data.animationInfo?.[name];
        this.anims.create({ key, frames: frames.map((frame) => ({ key: atlas, frame })), frameRate: info?.fps ?? 12, repeat: info?.loop ? -1 : 0 });
      }
    }
    // Art delivered as single images: each becomes a frame of its own texture under the item frame's name.
    for (const [frame, key] of itemExtraImages()) {
      if (!this.textures.exists(key)) continue;
      const texture = this.textures.get(key);
      const source = texture.source[0];
      if (source && !texture.has(frame)) texture.add(frame, 0, 0, 0, source.width, source.height);
      registerItemFrame(frame, key);
    }
  }
}

/** A boss animation's frames, each with its own time on screen when the entry gives per-frame durations. */
function bossFrames(def: BossDef, a: SheetAnim): Phaser.Types.Animations.AnimationFrame[] {
  const times = a.durations ? frameDurations(a) : null;
  return Array.from({ length: a.frames }, (_, i) => ({ key: def.sprite.key, frame: a.start + i, ...(times ? { duration: times[i] ?? 0 } : {}) }));
}
