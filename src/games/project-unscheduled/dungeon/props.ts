/** Props (crates, desks, plants…): drawing, solid bodies, and breaking the destructible ones. */
import * as Phaser from "phaser";
import { BARREL_BLAST, PROP_HP, TILE } from "../config";
import type { ThemeDef, TilesetProp } from "../themes";
import { reducedMotion } from "../fx";
import { ANIMATED_ATLAS, breakFrame, DEBRIS, DEBRIS_BITS, propAnimId } from "./animatedProps";
import { colliderRect } from "./colliders";
import type { Dungeon, PropSpawn } from "./generator";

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

  constructor(private readonly scene: Phaser.Scene, dungeon: Dungeon, private readonly theme: ThemeDef, defs: Record<string, TilesetProp>) {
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
    const image = anim ? this.scene.add.sprite(left, bottom, ANIMATED_ATLAS, `${anim}_00`)
      : breaks ? this.scene.add.sprite(left, bottom, ANIMATED_ATLAS, breakFrame(breaks, 1, 1))
        : this.scene.add.sprite(left, bottom, this.theme.atlasKey, spawn.name);
    image.setOrigin(0, 1);
    if (anim && !reducedMotion()) {
      const key = propAnimId(anim);
      // Copies start on different frames so they never blink in step.
      if (this.scene.anims.exists(key)) image.play({ key, startFrame: Math.floor(Math.random() * (this.scene.anims.get(key)?.frames.length ?? 1)) });
    }
    // Standing props sort with characters by their bottom edge; flat decor lies on the floor, a ceiling shadow below that.
    image.setDepth(spawn.layer === "object" ? bottom : def.layer === "floor_overlay" ? -6 : -5);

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

  /** Standing props and ground decals. Floor shadows stay out so the ink does not ring them. */
  inked(): Phaser.GameObjects.Sprite[] {
    return this.props.filter((p) => p.def.layer !== "floor_overlay" && !p.spawn.name.includes("shadow")).map((p) => p.image);
  }

  /** The prop that stops a bullet at this point, if any. */
  bulletBlockerAt(x: number, y: number): Prop | undefined {
    return this.blockers.find((p) => p.rect.contains(x, y));
  }

  /** Breakable props whose centre is within a circle (melee swings and explosions). */
  breakablesNear(x: number, y: number, radius: number): Prop[] {
    return this.props.filter((p) => p.hp !== Infinity && Phaser.Math.Distance.Between(x, y, p.rect.centerX, p.rect.centerY) <= radius);
  }

  /** The destructible prop under a point, if any (for bullets). */
  propAt(x: number, y: number): Prop | undefined {
    return this.props.find((p) => p.hp !== Infinity && p.image.getBounds().contains(x, y));
  }

  /** Hits a prop. Breakable props lose HP and break at 0; barrels explode. */
  damage(prop: Prop, amount: number): void {
    if (prop.hp === Infinity || !this.props.includes(prop)) return;
    prop.hp -= amount;
    if (prop.hp > 0) {
      if (prop.def.breakAnim && prop.image.texture.key === ANIMATED_ATLAS) prop.image.setFrame(breakFrame(prop.def.breakAnim, prop.hp, PROP_HP));
      this.scene.tweens.add({ targets: prop.image, alpha: 0.5, duration: 60, yoyo: true });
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
    } else {
      prop.body?.destroy();
      this.scene.tweens.add({ targets: image, alpha: 0, scaleX: 1.15, scaleY: 0.7, duration: 140, onComplete: () => image.destroy() });
    }
    this.onBreak(cx, cy, prop.spawn.name);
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
