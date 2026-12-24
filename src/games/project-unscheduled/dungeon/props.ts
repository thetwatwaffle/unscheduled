/** Props (crates, desks, plants…): drawing, solid bodies, and breaking the destructible ones. */
import * as Phaser from "phaser";
import { BARREL_BLAST, PROP_HP, TILE } from "../config";
import { reducedMotion } from "../fx";
import { BIOME_ATLASES, kitForAtlas } from "../biomeAtlas";
import { biomeForTheme, COVER_PILLAR } from "../levelTheme";
import type { ThemeDef, TilesetProp } from "../themes";
import { canvasBrush, paintBarrel, paintCrate, paintPillar } from "./paint";
import { ANIMATED_ATLAS, breakFrame, DEBRIS, DEBRIS_BITS, propAnimId } from "./animatedProps";
import { colliderRect } from "./colliders";
import type { Dungeon, PropSpawn } from "./generator";
import { HIGH_COVER, LOW_COVER_H, MODULAR_COVER } from "./atlasDraw";
import { FLOOR_TRAPS, isBreakfastHazard } from "../breakfastHazards";
import { hazardDrawSize, paintBreakfastHazard } from "./hazardPaint";
import { HAZARD_ANIM_MS, HAZARD_ATLAS_KEY, hazardAnimFrame, hazardFrame, hazardIdleFrame, isHazardAtlasProp } from "../hazardAtlas";
import { footprintContains, hostSurfaceFor, isSurfaceHost, surfacesOnHost, tabletopPose } from "./tabletop";

export interface Prop {
  spawn: PropSpawn;
  def: TilesetProp;
  image: Phaser.GameObjects.Sprite;
  /** Solid box, when the prop blocks movement. */
  body: Phaser.GameObjects.Zone | null;
  /** Hits left; Infinity for props that cannot break. */
  hp: number;
  /** The drawn area, for bullets. */
  rect: Phaser.Geom.Rectangle;
}

export class PropSystem {
  /** Static bodies of every prop that blocks movement. Collide with this. */
  readonly solids: Phaser.Physics.Arcade.StaticGroup;
  readonly props: Prop[] = [];
  /** Standing props that stop bullets. */
  private blockers: Prop[] = [];
  /** Called when a barrel blows up, so the scene can hurt whoever is nearby. */
  onExplosion: (x: number, y: number, radius: number, damage: number) => void = () => undefined;
  /** Called when a breakable prop breaks, with its centre (the scene drops energy there). */
  onBreak: (x: number, y: number, name: string) => void = () => undefined;
  /** Breakfast hazards handle their own telegraph and blast. Return true to skip the default break. */
  onHazardHit: (prop: Prop, amount: number) => boolean = () => false;
  /** Regular kitchen barrels mid-shatter, keyed by the game clock. */
  private readonly shattering: { prop: Prop; started: number }[] = [];

  constructor(private readonly scene: Phaser.Scene, private readonly dungeon: Dungeon, private readonly theme: ThemeDef, defs: Record<string, TilesetProp>) {
    this.solids = scene.physics.add.staticGroup();
    for (const spawn of dungeon.props) {
      const def = defs[spawn.name];
      if (def) this.add(spawn, def);
    }
  }

  private add(spawn: PropSpawn, def: TilesetProp): void {
    // The sprite's bottom-left corner sits on the bottom-left corner of its footprint.
    const left = spawn.x * TILE;
    const bottom = (spawn.y + 1) * TILE;
    // Blinking and breakable props are drawn from the animated atlas; frame 00 there matches the still prop exactly.
    const animated = this.scene.textures.exists(ANIMATED_ATLAS);
    const anim = animated ? def.anim : undefined;
    const breaks = animated ? def.breakAnim : undefined;
    const image = this.spriteFor(spawn, def, left, bottom, anim, breaks);
    const floorTrap = FLOOR_TRAPS.has(spawn.name);
    const atlasProp = isHazardAtlasProp(spawn.name);
    const tabletop = !floorTrap && spawn.layer === "ground" && !spawn.name.startsWith("pedestal_") ? this.placeTabletop(spawn, def, image) : false;
    if (!tabletop) {
      image.setOrigin(0, 1);
      if (atlasProp) {
        const frame = hazardFrame(hazardIdleFrame(spawn.name));
        const size = frame ? hazardDrawSize(spawn.name, frame) : { w: TILE, h: floorTrap ? TILE : 86 };
        image.setDisplaySize(size.w, size.h);
        image.setPosition(left + (TILE - size.w) / 2, bottom);
      }
      const pad = Number(image.getData("inkPad") ?? 0);
      if (pad) image.setPosition(left - pad, bottom + pad);
      if (!atlasProp && !floorTrap && spawn.layer === "object" && !MODULAR_COVER.has(spawn.name)) {
        const tall = HIGH_COVER.has(spawn.name) ? Math.round(TILE * 1.48) : Math.max(def.size[1], LOW_COVER_H);
        image.setDisplaySize(image.displayWidth, tall + pad * 2);
      }
    }
    if (anim && !reducedMotion()) {
      const key = propAnimId(anim);
      // Copies start on different frames so they never blink in step.
      if (this.scene.anims.exists(key)) image.play({ key, startFrame: Math.floor(Math.random() * (this.scene.anims.get(key)?.frames.length ?? 1)) });
    }
    // Standing props sort with characters by their bottom edge; tabletop clutter draws just after its host.
    if (!tabletop) image.setDepth(floorTrap ? -6 : spawn.layer === "object" ? bottom : def.layer === "floor_overlay" ? -6 : -5);
    if (MODULAR_COVER.has(spawn.name)) image.setVisible(false);
    if (def.destructible && !floorTrap && !atlasProp) {
      this.scene.add.ellipse(left + def.size[0] / 2, bottom - 4, def.size[0] * 0.7, 10, 0x000000, 0.34).setDepth(bottom - 1);
    }
    if (atlasProp && !floorTrap) {
      this.scene.add.ellipse(left + TILE / 2, bottom - 4, Math.max(28, image.displayWidth * 0.7), 10, 0x000000, 0.34).setDepth(bottom - 1);
    }

    let body: Phaser.GameObjects.Zone | null = null;
    if (spawn.layer === "object" && def.blocksMovement) {
      const c = colliderRect(def);
      const top = bottom - def.size[1];
      body = this.scene.add.zone(left + c.x + c.w / 2, top + c.y + c.h / 2, c.w, c.h);
      this.solids.add(body);
    }
    const prop: Prop = { spawn, def, image, body, hp: def.destructible ? PROP_HP : Infinity, rect: image.getBounds() };
    this.props.push(prop);
    if (spawn.layer === "object" && def.blocksBullets) this.blockers.push(prop);
  }

  private spriteFor(spawn: PropSpawn, def: TilesetProp, left: number, bottom: number, anim: string | undefined, breaks: string | undefined): Phaser.GameObjects.Sprite {
    if (isHazardAtlasProp(spawn.name)) {
      const idle = hazardIdleFrame(spawn.name);
      if (this.scene.textures.exists(HAZARD_ATLAS_KEY) && this.scene.textures.get(HAZARD_ATLAS_KEY).has(idle)) {
        const sprite = this.scene.add.sprite(left, bottom, HAZARD_ATLAS_KEY, idle);
        const frame = hazardFrame(idle);
        const size = frame ? hazardDrawSize(spawn.name, frame) : { w: TILE, h: FLOOR_TRAPS.has(spawn.name) ? TILE : 86 };
        sprite.setDisplaySize(size.w, size.h);
        this.scene.textures.get(HAZARD_ATLAS_KEY).setFilter(Phaser.Textures.FilterMode.NEAREST);
        return sprite;
      }
      const key = this.hazardTexture(spawn.name);
      const sprite = this.scene.add.sprite(left, bottom, key);
      const frame = hazardFrame(idle);
      const size = frame ? hazardDrawSize(spawn.name, frame) : { w: TILE, h: FLOOR_TRAPS.has(spawn.name) ? TILE : 86 };
      sprite.setDisplaySize(size.w, size.h);
      sprite.setTexture(key);
      this.scene.textures.get(key).setFilter(Phaser.Textures.FilterMode.NEAREST);
      return sprite;
    }
    const biome = biomeForTheme(this.theme.id);
    const atlas = biome.atlas ? BIOME_ATLASES[biome.atlas] : undefined;
    if (atlas && this.scene.textures.exists(atlas.textureKey) && this.scene.textures.get(atlas.textureKey).has(spawn.name)) {
      const key = this.outlinedAtlasTexture(atlas.textureKey, spawn.name, def.size[0], def.size[1]);
      const sprite = this.scene.add.sprite(left, bottom, key);
      sprite.setDisplaySize(def.size[0] + 6, def.size[1] + 6);
      sprite.setData("inkPad", 3);
      return sprite;
    }
    if (spawn.name === COVER_PILLAR || !this.scene.textures.exists(this.theme.atlasKey) || !this.scene.textures.get(this.theme.atlasKey).has(spawn.name)) {
      const key = this.coverTexture(spawn.name);
      return this.scene.add.sprite(left, bottom, key);
    }
    if (anim) return this.scene.add.sprite(left, bottom, ANIMATED_ATLAS, `${anim}_00`);
    if (breaks) return this.scene.add.sprite(left, bottom, ANIMATED_ATLAS, breakFrame(breaks, 1, 1));
    return this.scene.add.sprite(left, bottom, this.theme.atlasKey, spawn.name);
  }

  /** Sit a tabletop item on its host's top plane. Returns false when the item has no host. */
  private placeTabletop(spawn: PropSpawn, def: TilesetProp, image: Phaser.GameObjects.Sprite): boolean {
    const host = hostSurfaceFor(this.dungeon.props, spawn);
    if (!host) return false;
    const biome = biomeForTheme(this.theme.id);
    const surfaces = biome.atlas ? kitForAtlas(biome.atlas).surface : [];
    const siblings = surfacesOnHost(this.dungeon.props, host, surfaces);
    const index = Math.max(0, siblings.findIndex((p) => p === spawn || (p.name === spawn.name && p.x === spawn.x && p.y === spawn.y)));
    const pose = tabletopPose(host, index, Math.max(1, siblings.length));
    const shadow = this.scene.add.ellipse(pose.x, pose.y + 3, Math.max(18, def.size[0] * 0.55), 8, 0x000000, 0.28).setDepth(pose.hostBottom + 0.4);
    const pad = Number(image.getData("inkPad") ?? 0);
    image.setOrigin(0.5, 1).setPosition(pose.x, pose.y + pad).setDisplaySize(def.size[0] * 0.78 + pad * 2, def.size[1] * 0.78 + pad * 2).setDepth(pose.hostBottom + 0.6);
    image.setData("tableShadow", shadow);
    return true;
  }

  /** Brighten an atlas prop and stamp a crisp dark cartoon outline around it. */
  private outlinedAtlasTexture(atlasKey: string, frame: string, w: number, h: number): string {
    const key = `biome.ink.${atlasKey}.${frame}.${w}x${h}`;
    if (this.scene.textures.exists(key)) return key;
    const pad = 3;
    const canvas = this.scene.textures.createCanvas(key, w + pad * 2, h + pad * 2);
    if (!canvas) return atlasKey;
    const ctx = canvas.context;
    const source = this.scene.textures.get(atlasKey);
    const image = source.getSourceImage() as CanvasImageSource;
    const cut = source.get(frame);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingEnabled = false;
    ctx.filter = "saturate(1.45) brightness(1.16) contrast(1.08)";
    ctx.drawImage(image, cut.cutX, cut.cutY, cut.cutWidth, cut.cutHeight, pad, pad, w, h);
    ctx.filter = "none";
    const ink = document.createElement("canvas");
    ink.width = canvas.width;
    ink.height = canvas.height;
    const ictx = ink.getContext("2d");
    if (ictx) {
      ictx.drawImage(canvas.canvas, 0, 0);
      ictx.globalCompositeOperation = "source-in";
      ictx.fillStyle = "#0b1220";
      ictx.fillRect(0, 0, ink.width, ink.height);
      ctx.globalCompositeOperation = "destination-over";
      for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, -2], [-2, 2], [2, 2]] as const) {
        ctx.drawImage(ink, dx, dy);
      }
      ctx.globalCompositeOperation = "source-over";
    }
    canvas.refresh();
    return key;
  }

  private hazardTexture(name: string): string {
    const key = `biome.hazard.${name}`;
    if (this.scene.textures.exists(key)) return key;
    const floor = FLOOR_TRAPS.has(name);
    const idle = hazardIdleFrame(name);
    const frame = hazardFrame(idle);
    const size = frame ? hazardDrawSize(name, frame) : { w: TILE, h: floor ? TILE : 86 };
    const canvas = this.scene.textures.createCanvas(key, size.w, size.h);
    if (!canvas) return key;
    canvas.context.clearRect(0, 0, canvas.width, canvas.height);
    canvas.context.imageSmoothingEnabled = false;
    if (frame && this.scene.textures.exists(HAZARD_ATLAS_KEY)) {
      const source = this.scene.textures.get(HAZARD_ATLAS_KEY).getSourceImage() as CanvasImageSource;
      canvas.context.drawImage(source, frame.x, frame.y, frame.w, frame.h, 0, 0, size.w, size.h);
    } else {
      paintBreakfastHazard(canvas.context, name, (size.w - TILE) / 2, canvas.height, name === "waffle_griddle_trap" ? "warn" : "cool", 400);
    }
    canvas.refresh();
    return key;
  }

  /** Theme-painted crate, barrel or pillar when the atlas frame is missing or the prop is a synthetic pillar. */
  private coverTexture(name: string): string {
    const biome = biomeForTheme(this.theme.id);
    const key = `biome.cover.${biome.id}.${name}`;
    if (this.scene.textures.exists(key)) return key;
    const canvas = this.scene.textures.createCanvas(key, 64, 88);
    if (!canvas) return key;
    const brush = canvasBrush(canvas.context);
    canvas.context.clearRect(0, 0, 64, 88);
    if (name === "barrel") paintBarrel(brush, biome, 32, 84);
    else if (name === COVER_PILLAR) paintPillar(brush, biome, 32, 84);
    else paintCrate(brush, biome, 32, 84);
    canvas.refresh();
    return key;
  }

  /** The prop that stops a bullet at this point, if any. */
  bulletBlockerAt(x: number, y: number): Prop | undefined {
    return this.blockers.find((p) => p.rect.contains(x, y));
  }

  /** Breakable props whose centre is within a circle (melee swings and explosions). */
  breakablesNear(x: number, y: number, radius: number): Prop[] {
    return this.props.filter((p) => (p.hp !== Infinity || isBreakfastHazard(p.spawn.name)) && p.spawn.name !== "waffle_griddle_trap" && Phaser.Math.Distance.Between(x, y, p.rect.centerX, p.rect.centerY) <= radius);
  }

  /** The destructible prop under a point, if any (for bullets). */
  propAt(x: number, y: number): Prop | undefined {
    return this.props.find((p) => (p.hp !== Infinity || isBreakfastHazard(p.spawn.name)) && p.image.getBounds().contains(x, y));
  }

  /** Floor traps and canisters that shots can still puncture. */
  hazardAt(x: number, y: number): Prop | undefined {
    return this.props.find((p) => isBreakfastHazard(p.spawn.name) && p.spawn.name !== "waffle_griddle_trap" && p.image.visible && p.image.getBounds().contains(x, y));
  }

  /** Advance regular-barrel shatter strips on the game clock. */
  update(now: number): void {
    for (let i = this.shattering.length - 1; i >= 0; i--) {
      const live = this.shattering[i];
      if (!live) continue;
      if (live.started < 0) live.started = now;
      const elapsed = now - live.started;
      const frameName = hazardAnimFrame(live.prop.spawn.name, elapsed);
      if (frameName && live.prop.image.texture.key === HAZARD_ATLAS_KEY) {
        this.applyHazardFrame(live.prop, frameName);
      }
      if (elapsed < HAZARD_ANIM_MS) continue;
      live.prop.image.setVisible(false);
      live.prop.image.destroy();
      this.shattering.splice(i, 1);
    }
  }

  private applyHazardFrame(prop: Prop, frameName: string): void {
    const frame = hazardFrame(frameName);
    if (!frame) return;
    const size = hazardDrawSize(prop.spawn.name, frame);
    const left = prop.spawn.x * TILE;
    const bottom = (prop.spawn.y + 1) * TILE;
    prop.image.setTexture(HAZARD_ATLAS_KEY, frameName);
    prop.image.setDisplaySize(size.w, size.h);
    prop.image.setPosition(left + (TILE - size.w) / 2, bottom);
    prop.image.setDepth(bottom);
  }

  /** Hits a prop. Breakable props lose HP and break at 0; barrels explode. */
  damage(prop: Prop, amount: number): void {
    if (!this.props.includes(prop)) return;
    if (isBreakfastHazard(prop.spawn.name)) {
      this.onHazardHit(prop, amount);
      return;
    }
    if (prop.hp === Infinity) return;
    prop.hp -= amount;
    if (prop.hp > 0) {
      if (prop.def.breakAnim && prop.image.texture.key === ANIMATED_ATLAS) prop.image.setFrame(breakFrame(prop.def.breakAnim, prop.hp, PROP_HP));
      prop.image.setTint(0xffffff);
      this.scene.tweens.add({ targets: prop.image, alpha: 0.45, duration: 60, yoyo: true, onComplete: () => prop.image.clearTint() });
      return;
    }
    this.break(prop);
  }

  /** A few bits fly off a breaking prop and fade. Skipped when the player asked for less motion. */
  private debris(x: number, y: number, bits: number[]): void {
    if (bits.length === 0 || reducedMotion()) return;
    const count = Phaser.Math.Between(DEBRIS.min, DEBRIS.max);
    for (let i = 0; i < count; i++) {
      const bit = bits[i % bits.length] ?? 0;
      const piece = this.scene.add.image(x, y, ANIMATED_ATLAS, `debris_${String(bit).padStart(2, "0")}`).setDepth(y + TILE);
      const angle = Math.random() * Math.PI * 2, reach = Phaser.Math.Between(24, 64);
      this.scene.tweens.add({
        targets: piece, x: x + Math.cos(angle) * reach, y: y + Math.sin(angle) * reach * 0.6, angle: Phaser.Math.Between(-240, 240), alpha: 0,
        duration: DEBRIS.ms, ease: "Quad.easeOut", onComplete: () => piece.destroy(),
      });
    }
  }

  private break(prop: Prop): void {
    this.props.splice(this.props.indexOf(prop), 1);
    this.blockers = this.blockers.filter((p) => p !== prop);
    const { image, def } = prop;
    const cx = image.x + image.displayWidth / 2;
    const cy = image.y - image.displayHeight / 2;
    const breaks = image.texture.key === ANIMATED_ATLAS ? def.breakAnim : undefined;
    if (breaks) {
      // The broken frame stays on the floor as debris; a collapsed desk is still in the way but no longer stops bullets.
      this.scene.tweens.killTweensOf(image);
      image.setAlpha(1).setFrame(breakFrame(breaks, 0, PROP_HP));
      const left = def.destroyed;
      if (left?.blocksMovement && left.collider && prop.body) {
        const [x, y, w, h] = left.collider;
        prop.body.setPosition(image.x + x + w / 2, image.y - def.size[1] + y + h / 2).setSize(w, h);
        (prop.body.body as Phaser.Physics.Arcade.StaticBody).updateFromGameObject();
      } else {
        prop.body?.destroy();
        image.setDepth(-4);
      }
      this.debris(cx, cy, DEBRIS_BITS[breaks] ?? []);
    } else if (prop.spawn.name === "syrup_barrel" || prop.spawn.name === "syrup_barrel_regular") {
      prop.body?.destroy();
      this.scene.tweens.killTweensOf(image);
      image.setAlpha(1).clearTint();
      this.shattering.push({ prop, started: -1 });
      const first = hazardAnimFrame(prop.spawn.name, 0);
      if (first && this.scene.textures.exists(HAZARD_ATLAS_KEY)) this.applyHazardFrame(prop, first);
    } else {
      prop.body?.destroy();
      this.scene.tweens.add({ targets: image, alpha: 0, scaleX: 1.15, scaleY: 0.7, duration: 140, onComplete: () => image.destroy() });
    }
    this.onBreak(cx, cy, prop.spawn.name);
    if (isSurfaceHost(prop.spawn.name)) {
      for (const other of [...this.props]) {
        if (other.spawn.layer !== "ground" || other.spawn.roomId !== prop.spawn.roomId) continue;
        if (!footprintContains(prop.spawn, other.spawn.x, other.spawn.y)) continue;
        const shadow = other.image.getData("tableShadow") as Phaser.GameObjects.Ellipse | undefined;
        shadow?.destroy();
        other.image.destroy();
        this.props.splice(this.props.indexOf(other), 1);
      }
    }
    if (prop.spawn.name !== "barrel") return;

    const blast = this.scene.add.circle(cx, cy, 10, 0xffa63d, 0.75).setDepth(1e6);
    this.scene.tweens.add({ targets: blast, radius: BARREL_BLAST.radius, alpha: 0, duration: 260, onComplete: () => blast.destroy() });
    this.onExplosion(cx, cy, BARREL_BLAST.radius, BARREL_BLAST.damage);
    // Chain reaction: anything breakable in range takes the blast too.
    for (const other of [...this.props]) {
      const ox = other.image.x + other.image.displayWidth / 2;
      const oy = other.image.y - other.image.displayHeight / 2;
      if (Phaser.Math.Distance.Between(cx, cy, ox, oy) <= BARREL_BLAST.radius) this.damage(other, PROP_HP);
    }
  }
}
