/**
 * The cartoon look of a map: colour grade, vignette, soft drop shadows, crisp black outlines,
 * three-band cel light (baked into the sheets), a two-layer parallax backdrop, ambient
 * particles and light pools. Purely cosmetic: nothing here touches gameplay, and the moving
 * particles are left out when the player asked for reduced motion.
 */
import * as Phaser from "phaser";
import { paintParallax, PARALLAX_SIZE, PARALLAX_THEMES } from "../cartoon/parallax";
import { outlineOffsets } from "../cartoon/shade";
import { LOOK, PHONE_MAX_WIDTH, TILE } from "../config";
import { ambientAnimId, PARTICLES_ATLAS } from "../dungeon/animatedProps";
import type { Dungeon } from "../dungeon/generator";
import { reducedMotion } from "../fx";
import type { ThemeDef } from "../themes";

const SHADOW = "fx.shadow", GLOW = "fx.softglow", VIGNETTE = "fx.vignette";

type Target = Phaser.GameObjects.Sprite | Phaser.GameObjects.Image;
interface Mote { sprite: Phaser.GameObjects.Sprite | Phaser.GameObjects.Image; vx: number; vy: number; phase: number; sway: number }
interface Backdrop { sprite: Phaser.GameObjects.TileSprite; factor: number }

function radial(scene: Phaser.Scene, key: string, w: number, h: number, stops: [number, string][]): void {
  if (scene.textures.exists(key)) return;
  const canvas = scene.textures.createCanvas(key, w, h);
  if (!canvas) return;
  const ctx = canvas.context;
  // A circle gradient squashed to the canvas, so wide canvases give ellipses.
  ctx.save();
  ctx.scale(w / 2, h / 2);
  const g = ctx.createRadialGradient(1, 1, 0, 1, 1, 1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 2, 2);
  ctx.restore();
  canvas.refresh();
}

export class WorldLook {
  private readonly shadows = new Map<Target, Phaser.GameObjects.Image>();
  private readonly spare: Phaser.GameObjects.Image[] = [];
  /** Eight black copies per on-screen sprite. Kept in a pool so a room full of props does not allocate every frame. */
  private inks = new Map<Target, Phaser.GameObjects.Image[]>();
  private readonly inkPool: Phaser.GameObjects.Image[][] = [];
  private readonly offsets = outlineOffsets(LOOK.outline.px);
  private readonly motes: Mote[] = [];
  private readonly overlays: (Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle)[] = [];
  private readonly parallax: Backdrop[] = [];
  /** Extra particles are skipped on phones and tablets, which pay most for them. */
  private readonly lowPower: boolean;

  constructor(private readonly scene: Phaser.Scene, private readonly theme: ThemeDef, dungeon: Dungeon) {
    this.lowPower = !scene.sys.game.device.os.desktop || scene.scale.width < PHONE_MAX_WIDTH;
    radial(scene, SHADOW, 128, 64, [[0, "rgba(10,4,24,0.55)"], [0.6, "rgba(10,4,24,0.4)"], [1, "rgba(10,4,24,0)"]]);
    radial(scene, GLOW, 256, 256, [[0, "rgba(255,255,255,1)"], [0.5, "rgba(255,255,255,0.35)"], [1, "rgba(255,255,255,0)"]]);
    radial(scene, VIGNETTE, 512, 512, [[0, "rgba(16,6,32,0)"], [0.62, "rgba(16,6,32,0)"], [1, `rgba(16,6,32,${LOOK.vignette})`]]);

    this.grade();
    this.mountParallax();
    this.lightPools(dungeon);
    this.ambient();
    this.resize();
  }

  /** More saturation and contrast for the whole map (one pass over the camera), plus the theme's pale colour multiplied over it (warm for the city, green for the swamp, violet for the office). */
  private grade(): void {
    const cam = this.scene.cameras.main;
    const { grade } = this.theme;
    if (this.scene.renderer.type === Phaser.WEBGL && cam.postFX) {
      cam.postFX.clear();
      const matrix = cam.postFX.addColorMatrix();
      matrix.saturate(grade.saturate);
      matrix.contrast(grade.contrast, true);
    }
    const wash = this.scene.add.rectangle(0, 0, 8, 8, grade.tint, grade.tintAlpha).setScrollFactor(0).setDepth(LOOK.overlayDepth).setBlendMode(Phaser.BlendModes.MULTIPLY);
    const vignette = this.scene.add.image(0, 0, VIGNETTE).setScrollFactor(0).setDepth(LOOK.overlayDepth + 1);
    this.overlays.push(wash, vignette);
  }

  /**
   * Two full-screen layers behind the map. scrollFactor 0 pins them to the view; shifting
   * tilePosition by scroll * factor is the same lag as a scroll factor of 0.15 or 0.35,
   * and the layers stay covered at any zoom.
   */
  private mountParallax(): void {
    const colors = PARALLAX_THEMES[this.theme.id];
    this.scene.cameras.main.setBackgroundColor(colors.far.sky);
    this.parallax.push(
      { sprite: this.backdrop("far", -40), factor: LOOK.parallax.far },
      { sprite: this.backdrop("near", -30), factor: LOOK.parallax.near },
    );
  }

  private backdrop(layer: "far" | "near", depth: number): Phaser.GameObjects.TileSprite {
    const key = `fx.parallax.${this.theme.id}.${layer}`;
    if (!this.scene.textures.exists(key)) {
      const canvas = this.scene.textures.createCanvas(key, PARALLAX_SIZE, PARALLAX_SIZE);
      if (canvas) {
        paintParallax(canvas.context, this.theme.id, layer);
        canvas.refresh();
      }
    }
    return this.scene.add.tileSprite(0, 0, 32, 32, key).setOrigin(0, 0).setScrollFactor(0).setDepth(depth);
  }

  /** A soft pool of light in each room (ceiling lights, neon spill). */
  private lightPools(dungeon: Dungeon): void {
    const pool = this.theme.lightPool;
    if (!pool) return;
    for (const room of dungeon.rooms) {
      const light = this.scene.add.image(room.cx * TILE + TILE / 2, room.cy * TILE + TILE / 2, GLOW)
        .setDisplaySize(room.w * TILE * 1.1, room.h * TILE * 1.1).setTint(pool.color).setAlpha(pool.alpha).setBlendMode(Phaser.BlendModes.ADD).setDepth(-3.5);
      // Neon and tube lights are never quite steady.
      if (pool.flicker && !reducedMotion()) {
        this.scene.tweens.add({ targets: light, alpha: pool.alpha * 0.55, duration: Phaser.Math.Between(90, 160), yoyo: true, repeat: -1, repeatDelay: Phaser.Math.Between(1400, 4200), delay: Phaser.Math.Between(0, 3000) });
      }
    }
  }

  /** Leaves, fireflies, dust and mist: a small fixed pool that drifts across the view and wraps around it. */
  private ambient(): void {
    if (reducedMotion()) return;
    const view = this.scene.cameras.main.worldView;
    const share = this.lowPower ? LOOK.phoneParticleShare : 1;
    const place = () => ({ x: view.x + Math.random() * Math.max(1, view.width), y: view.y + Math.random() * Math.max(1, view.height) });
    if (this.scene.textures.exists(PARTICLES_ATLAS)) {
      for (const a of this.theme.ambient) {
        const key = ambientAnimId(a.anim);
        if (!this.scene.anims.exists(key)) continue;
        const frames = this.scene.anims.get(key)?.frames.length ?? 1;
        for (let i = Math.max(1, Math.round(a.count * share)); i > 0; i--) {
          const { x, y } = place();
          const sprite = this.scene.add.sprite(x, y, PARTICLES_ATLAS).setDepth(LOOK.overlayDepth - 2);
          sprite.play({ key, startFrame: Math.floor(Math.random() * frames) });
          if (a.glow) sprite.setBlendMode(Phaser.BlendModes.ADD);
          const speed = Phaser.Math.FloatBetween(a.speed[0], a.speed[1]);
          const dir = Math.random() * Math.PI * 2;
          this.motes.push({ sprite, vx: a.fall ? 0 : Math.cos(dir) * speed, vy: a.fall ? speed : Math.sin(dir) * speed, phase: Math.random() * 6.28, sway: a.fall ? 18 : 8 });
        }
      }
    }
    for (let i = Math.round(this.theme.mist * share); i > 0; i--) {
      const { x, y } = place();
      const sprite = this.scene.add.image(x, y, GLOW).setDepth(LOOK.overlayDepth - 3).setAlpha(LOOK.mistAlpha).setScale(Phaser.Math.FloatBetween(2.2, 3.6), Phaser.Math.FloatBetween(1.1, 1.8));
      this.motes.push({ sprite, vx: Phaser.Math.FloatBetween(6, 14), vy: 0, phase: Math.random() * 6.28, sway: 3 });
    }
  }

  /** Keeps the screen-wide overlays and the parallax covering the view at any zoom. Call after the camera zoom changes. */
  resize(): void {
    const { width, height } = this.scene.scale;
    const cam = this.scene.cameras.main;
    const zoom = cam.zoom || 1;
    for (const o of this.overlays) o.setPosition(width / 2, height / 2).setDisplaySize(width / zoom + 4, height / zoom + 4);
    // scrollFactor 0 ignores camera scroll, so the top-left of the view is not world (0, 0) once zoom leaves 1.
    const left = (cam.width * cam.originX) * (1 - 1 / zoom);
    const top = (cam.height * cam.originY) * (1 - 1 / zoom);
    const bleed = 4;
    for (const layer of this.parallax) {
      layer.sprite.setPosition(left - bleed, top - bleed).setSize(cam.width / zoom + bleed * 2, cam.height / zoom + bleed * 2);
    }
  }

  /**
   * Every frame: a shadow under each thing standing on the floor, a black contour on characters,
   * enemies, bosses and the props passed in, and the drifting particles. Pickups keep a shadow
   * and no contour, so loot stays easy to read.
   */
  update(dtMs: number, standing: readonly Target[], lying: readonly Target[], inked: readonly Target[] = []): void {
    const live = new Set<Target>();
    const place = (t: Target, grounded: boolean) => {
      if (!t.active || !t.scene) return;
      live.add(t);
      let shadow = this.shadows.get(t);
      if (!shadow) {
        shadow = this.spare.pop() ?? this.scene.add.image(0, 0, SHADOW);
        shadow.setVisible(true).setDepth(-3);
        this.shadows.set(t, shadow);
      }
      const w = Math.min(LOOK.shadow.maxWidth, t.displayWidth * (grounded ? LOOK.shadow.character : LOOK.shadow.pickup));
      // Characters stand on their origin; pickups hover, so theirs sits under the bottom edge.
      shadow.setPosition(t.x, grounded ? t.y - 2 : t.y + t.displayHeight * 0.45).setDisplaySize(w, w * 0.42).setAlpha(t.visible ? Math.min(1, t.alpha) : 0);
    };
    for (const t of standing) place(t, true);
    for (const t of lying) place(t, false);
    for (const [t, shadow] of this.shadows) {
      if (live.has(t)) continue;
      this.shadows.delete(t);
      this.spare.push(shadow.setVisible(false));
    }
    this.syncInk(standing, inked);
    this.scrollParallax();

    if (this.motes.length === 0) return;
    const view = this.scene.cameras.main.worldView;
    const dt = dtMs / 1000, pad = 48;
    const w = view.width + pad * 2, h = view.height + pad * 2;
    for (const m of this.motes) {
      m.phase += dt * 1.3;
      let x = m.sprite.x + (m.vx + Math.sin(m.phase) * m.sway) * dt;
      let y = m.sprite.y + (m.vy + Math.cos(m.phase * 0.7) * m.sway * 0.4) * dt;
      // Wrap around the view so the same few sprites are always on screen.
      if (x < view.x - pad) x += w; else if (x > view.right + pad) x -= w;
      if (y < view.y - pad) y += h; else if (y > view.bottom + pad) y -= h;
      m.sprite.setPosition(x, y);
    }
  }

  /** Black copies of the sprite, two world pixels out, using the sprite's own alpha so the contour hugs the art. */
  private syncInk(standing: readonly Target[], inked: readonly Target[]): void {
    const view = this.scene.cameras.main.worldView;
    const margin = TILE;
    const next = new Map<Target, Phaser.GameObjects.Image[]>();
    const consider = (t: Target) => {
      if (!t.active || !t.scene || !t.visible || t.alpha <= 0.02) return;
      if (t.x < view.x - margin || t.x > view.right + margin || t.y < view.y - margin || t.y > view.bottom + margin) return;
      const copies = this.inks.get(t) ?? this.inkPool.pop() ?? this.makeInk();
      this.placeInk(t, copies);
      next.set(t, copies);
    };
    for (const t of standing) consider(t);
    for (const t of inked) consider(t);
    for (const [t, copies] of this.inks) {
      if (!next.has(t)) this.stash(copies);
    }
    this.inks = next;
  }

  private makeInk(): Phaser.GameObjects.Image[] {
    return this.offsets.map(() => this.scene.add.image(0, 0, SHADOW).setVisible(false).setTintFill(LOOK.outline.color));
  }

  private placeInk(src: Target, copies: readonly Phaser.GameObjects.Image[]): void {
    copies.forEach((img, i) => {
      const off = this.offsets[i];
      if (!off) return;
      if (img.texture.key !== src.texture.key || img.frame.name !== src.frame.name) img.setTexture(src.texture.key, src.frame.name);
      img.setOrigin(src.originX, src.originY).setFlip(src.flipX, src.flipY).setScale(src.scaleX, src.scaleY).setRotation(src.rotation);
      img.setPosition(src.x + off[0], src.y + off[1]).setAlpha(src.alpha).setVisible(true).setDepth(src.depth - 0.02).setTintFill(LOOK.outline.color);
    });
  }

  private stash(copies: Phaser.GameObjects.Image[]): void {
    for (const img of copies) img.setVisible(false);
    this.inkPool.push(copies);
  }

  private scrollParallax(): void {
    const cam = this.scene.cameras.main;
    for (const layer of this.parallax) {
      layer.sprite.tilePositionX = cam.scrollX * layer.factor;
      layer.sprite.tilePositionY = cam.scrollY * layer.factor;
    }
  }

  destroy(): void {
    // On shutdown the camera may already be gone.
    (this.scene.cameras as Phaser.Cameras.Scene2D.CameraManager | undefined)?.main?.postFX?.clear();
    this.shadows.clear();
    this.spare.length = 0;
    this.inks.clear();
    this.inkPool.length = 0;
    this.motes.length = 0;
    this.overlays.length = 0;
    this.parallax.length = 0;
  }
}
