/**
 * The weapons the player is holding: two slots, the in-hand sprite, firing,
 * the laser beam and swapping. Weapon data comes from the registry (../weapons).
 */
import * as Phaser from "phaser";
import { hasItemFrame, ITEM_FRAMES, itemAnim, ITEMS_ATLAS, itemTex } from "../assetManifest";
import type { Clock } from "../clock";
import { BULLET_HEIGHT, HAND_HEIGHT, ITEM_SCALE } from "../config";
import type { WeaponState } from "../events";
import type { RunState } from "../run";
import { getWeapon, type WeaponDef } from "../weapons";
import type { DamageSystem } from "./damage";
import type { MeleeSystem } from "./melee";
import type { NeonFx } from "./neonFx";
import type { ProjectileSystem } from "./projectiles";
import { blip } from "./sound";
import {
  weaponAtlasGrip,
  weaponAttackMs,
  weaponAttackStrip,
  weaponHoldOffset,
  weaponKeepsUpright,
  weaponNeon,
  weaponStripFrame,
  WEAPON_ATLAS_ENTRIES,
  WEAPONS_ATLAS_KEY,
} from "../weaponsAtlas";
import { canFire, chargesEnergy, energyCost, gripOffset, gripOrigin, isFlipped, pelletCount, rayDistance, shotAngles, shotMods } from "./rules";

const SWING_MS = 140;
const NO_ENERGY_EVERY_MS = 600;
/** Sideways gap between the two volleys while a "fire twice" skill is active. */
const DOUBLE_GAP = 7;

interface Holder { x: number; y: number; displayHeight: number; depth: number }

export class WeaponRig {
  readonly slots: [string | null, string | null];
  index: 0 | 1 = 0;
  /** Current aim, radians. */
  aim = 0;
  /** Called when the held weapons or the active slot change. */
  onChange: (state: WeaponState) => void = () => undefined;

  private readonly sprite: Phaser.GameObjects.Image;
  /** The second gun shown while a "fire twice" skill is active. */
  private readonly twin: Phaser.GameObjects.Image;
  /** Sunnyside Shinobi's off-hand katana. */
  private readonly offhand: Phaser.GameObjects.Image;
  private fireFrame = 0;
  private fireUntil = 0;
  private chargeStarted = -Infinity;
  private swingCount = 0;
  private attackStarted = -Infinity;
  private attackMs = 0;
  /** Milk Wizard slam: splash and Milk Monster. */
  onStaffSlam: (x: number, y: number, aim: number) => void = () => undefined;
  private doubled = false;
  private readonly beam: Phaser.GameObjects.TileSprite;
  private readonly beamEnd: Phaser.GameObjects.Sprite;
  private nextFireAt = 0;
  private swingStart = -Infinity;
  private nextNoEnergyAt = 0;
  /** Shots fired so far with each weapon on this map (every-Nth-shot hooks and the energy drip count them). */
  private readonly shots = new Map<string, number>();
  /** Called for every shot fired, with the weapon and what that shot carries (sounds). */
  onShot: (weapon: WeaponDef, cue: string | null) => void = () => undefined;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly holder: Holder,
    private readonly blocked: (x: number, y: number) => boolean,
    private readonly projectiles: ProjectileSystem,
    private readonly melee: MeleeSystem,
    private readonly damage: DamageSystem,
    private readonly clock: Clock,
    startingWeapon: string,
    private readonly neon: NeonFx | null = null,
  ) {
    this.slots = [getWeapon(startingWeapon) ? startingWeapon : null, null];
    this.sprite = scene.add.image(0, 0, ITEMS_ATLAS).setScale(ITEM_SCALE);
    this.twin = scene.add.image(0, 0, ITEMS_ATLAS).setScale(ITEM_SCALE).setVisible(false);
    this.offhand = scene.add.image(0, 0, ITEMS_ATLAS).setScale(ITEM_SCALE).setVisible(false);
    this.beam = scene.add.tileSprite(0, 0, 64, 64, ITEMS_ATLAS, ITEM_FRAMES.beam).setOrigin(0, 0.5).setScale(ITEM_SCALE).setVisible(false);
    this.beamEnd = scene.add.sprite(0, 0, ITEMS_ATLAS).setScale(ITEM_SCALE).setVisible(false);
    this.refreshSprite();
  }

  get current(): WeaponDef | undefined {
    const id = this.slots[this.index];
    return id ? getWeapon(id) : undefined;
  }

  state(): WeaponState {
    return { slots: [...this.slots], index: this.index };
  }

  /** Where the weapon is held. */
  hand(): { x: number; y: number } {
    return { x: this.holder.x, y: this.holder.y - HAND_HEIGHT * this.holder.displayHeight };
  }

  /** World position of the muzzle (or blade tip) for the current aim. */
  muzzle(): { x: number; y: number } {
    const hand = this.hand();
    const w = this.current;
    const point = w?.sprite.muzzle ?? w?.sprite.tip;
    if (!w || !point) return hand;
    const o = gripOffset(w.sprite.grip, point, this.aim, ITEM_SCALE);
    return { x: hand.x + o.x, y: hand.y + o.y };
  }

  /**
   * Call every frame. Aims the weapon and, while the trigger is held, fires at
   * the weapon's rate. doubled = a "fire twice" skill is active.
   */
  update(now: number, aim: number, trigger: boolean, run: RunState, doubled: boolean): { energyUsed: boolean; fired: boolean } {
    this.aim = aim;
    this.doubled = doubled;
    const w = this.current;
    let energyUsed = false;
    let fired = false;
    let beaming = false;

    if (w?.id === "margaret_mozzarella") {
      const charged = this.railgun(now, trigger, run, doubled);
      this.place(now, w);
      this.drawBeam(undefined);
      return charged;
    }
    if (w && trigger && now >= this.nextFireAt) {
      // Fast-ticking weapons pay only on every Nth shot, so their drain stays tiny.
      const shotNo = (this.shots.get(w.id) ?? 0) + 1;
      const cost = chargesEnergy(w, shotNo) ? energyCost(w, run.mods.energyCostMult) : 0;
      if (!run.spendEnergy(cost)) {
        this.noEnergy(now);
      } else {
        energyUsed = cost > 0;
        fired = true;
        this.nextFireAt = now + w.fireRateMs / run.mods.fireRateMult;
        this.fire(w, now, doubled, run.mods.extraPellets);
        // A burst: the rest of the shots follow on their own, along wherever the weapon points by then.
        for (let i = 1; i < (w.burst?.count ?? 1); i++) {
          this.clock.after(i * (w.burst?.gapMs ?? 80), () => { if (this.current === w && this.sprite.visible) this.fire(w, this.clock.now, this.doubled, run.mods.extraPellets); });
        }
      }
    }
    // The beam stays on between damage ticks for as long as the trigger is held and energy lasts.
    if (w?.projectile?.beam && trigger && canFire(w, run.energy, run.mods.energyCostMult)) beaming = true;

    this.place(now, w);
    this.drawBeam(beaming ? w : undefined);
    return { energyUsed, fired };
  }

  /** Switches to the other slot when it holds a weapon. */
  swap(): boolean {
    const other = this.index === 0 ? 1 : 0;
    if (!this.slots[other]) return false;
    this.index = other;
    this.changed();
    return true;
  }

  /**
   * Takes a floor weapon. Slot 1 is the character's signature weapon and never changes;
   * the pick-up goes into slot 2. Returns the id of the weapon that was dropped from it, if any.
   */
  pickUp(id: string): string | null {
    if (!getWeapon(id)) return null;
    const dropped = this.slots[1];
    this.slots[1] = id;
    this.index = 1;
    this.changed();
    return dropped;
  }

  /** Replaces what is held (a new run's starting weapon, or weapons carried to the next map). */
  load(slots: readonly [string | null, string | null], index: 0 | 1): void {
    this.slots[0] = slots[0] && getWeapon(slots[0]) ? slots[0] : null;
    this.slots[1] = slots[1] && getWeapon(slots[1]) ? slots[1] : null;
    this.index = this.slots[index] ? index : 0;
    this.changed();
  }

  hide(): void {
    this.sprite.setVisible(false);
    this.twin.setVisible(false);
    this.offhand.setVisible(false);
    this.drawBeam(undefined);
  }

  private changed(): void {
    this.nextFireAt = Math.max(this.nextFireAt, this.clock.now + 150);
    this.refreshSprite();
    this.onChange(this.state());
  }

  private refreshSprite(): void {
    const w = this.current;
    this.sprite.setVisible(Boolean(w));
    if (!w) return;
    const entry = WEAPON_ATLAS_ENTRIES[w.id];
    if (entry && this.scene.textures.exists(WEAPONS_ATLAS_KEY)) {
      const frame = entry.frames[0] ?? w.id;
      this.sprite.setTexture(WEAPONS_ATLAS_KEY, frame).setScale(ITEM_SCALE);
      this.twin.setTexture(WEAPONS_ATLAS_KEY, frame).setScale(ITEM_SCALE);
      if (entry.dualWield && entry.offhandFrame) this.offhand.setTexture(WEAPONS_ATLAS_KEY, entry.offhandFrame).setScale(ITEM_SCALE);
      return;
    }
    this.sprite.setTexture(itemTex(w.sprite.inhand), w.sprite.inhand).setScale(ITEM_SCALE);
    this.twin.setTexture(itemTex(w.sprite.inhand), w.sprite.inhand).setScale(ITEM_SCALE);
  }

  private showFireFrame(w: WeaponDef, now: number): void {
    const entry = WEAPON_ATLAS_ENTRIES[w.id];
    if (!entry || entry.frames.length < 2) return;
    this.fireFrame = 1;
    this.fireUntil = now + Math.max(180, (entry.frames.length - 1) * 70);
  }

  private startAttack(w: WeaponDef, now: number): void {
    const ms = weaponAttackMs(w.id);
    if (ms) {
      this.attackStarted = now;
      this.attackMs = ms;
      return;
    }
    this.showFireFrame(w, now);
  }

  private railgun(now: number, trigger: boolean, run: RunState, doubled: boolean): { energyUsed: boolean; fired: boolean } {
    const w = this.current;
    if (!w) return { energyUsed: false, fired: false };
    if (trigger && this.chargeStarted < 0) this.chargeStarted = now;
    if (trigger && this.chargeStarted >= 0 && now - this.chargeStarted >= 420 && now >= this.nextFireAt) {
      const shotNo = (this.shots.get(w.id) ?? 0) + 1;
      const cost = chargesEnergy(w, shotNo) ? energyCost(w, run.mods.energyCostMult) : 0;
      this.chargeStarted = -Infinity;
      if (!run.spendEnergy(cost)) {
        this.noEnergy(now);
        return { energyUsed: false, fired: false };
      }
      this.nextFireAt = now + w.fireRateMs / run.mods.fireRateMult;
      this.fireFrame = 3;
      this.fireUntil = now + 280;
      this.fire(w, now, doubled, run.mods.extraPellets);
      return { energyUsed: cost > 0, fired: true };
    }
    if (!trigger) this.chargeStarted = -Infinity;
    return { energyUsed: false, fired: false };
  }

  private fire(w: WeaponDef, now: number, doubled: boolean, extraPellets: number): void {
    const hand = this.hand();
    if (w.kind === "melee") {
      this.swingStart = now;
      this.swingCount += 1;
      this.startAttack(w, now);
      this.melee.swing(hand.x, hand.y, this.aim, w, this.swingCount);
      if (w.id === "milk_wizard") this.onStaffSlam(hand.x, hand.y, this.aim);
      if (doubled) this.clock.after(SWING_MS, () => this.melee.swing(this.hand().x, this.hand().y, this.aim, w, this.swingCount + 1));
      return;
    }
    this.startAttack(w, now);
    const proj = w.projectile;
    if (!proj) return;
    const shotNo = (this.shots.get(w.id) ?? 0) + 1;
    this.shots.set(w.id, shotNo);
    const mods = shotMods(w, shotNo);
    this.onShot(w, mods.sound);
    // Pressed against a wall the muzzle can poke into it; the shot then leaves from the hand, which never is.
    const tip = this.muzzle();
    const m = this.blocked(tip.x, tip.y + BULLET_HEIGHT) ? hand : tip;
    if (proj.beam) {
      this.beamDamage(w, m, doubled);
      return;
    }
    const flash = w.fx?.muzzle === undefined ? "fx/muzzle_flash" : w.fx.muzzle;
    if (flash) this.damage.fx(flash, m.x + Math.cos(this.aim) * 10, m.y + Math.sin(this.aim) * 10, this.aim, ITEM_SCALE * 1.6);
    this.neon?.muzzle(m.x, m.y, this.aim, weaponNeon(w.id));
    if (w.id === "brewmaster_joe") this.neon?.muzzle(m.x, m.y - 8, this.aim - 0.4, 0xfff4d0);
    // Sideways offsets: one volley from the muzzle, or two side by side.
    const px = -Math.sin(this.aim), py = Math.cos(this.aim);
    for (const side of doubled ? [-DOUBLE_GAP, DOUBLE_GAP] : [0]) {
      for (const angle of shotAngles(this.aim, w.spreadDeg, pelletCount(proj.count, extraPellets), this.damage.rng)) {
        this.projectiles.fire(m.x + px * side, m.y + py * side, angle, w, mods);
      }
    }
  }

  /** How far the beam reaches before a wall or a bullet-stopping prop. */
  private beamLength(w: WeaponDef, m: { x: number; y: number }): number {
    return rayDistance((x, y) => this.blocked(x, y + BULLET_HEIGHT), m, this.aim, w.projectile?.range ?? 900);
  }

  private beamDamage(w: WeaponDef, m: { x: number; y: number }, doubled: boolean): void {
    const len = this.beamLength(w, m);
    const c = Math.cos(this.aim), s = Math.sin(this.aim);
    for (const t of this.damage.targets()) {
      const hc = t.hitCircle();
      // Distance from the target to the beam segment.
      const along = Phaser.Math.Clamp((hc.x - m.x) * c + (hc.y - m.y) * s, 0, len);
      if (Phaser.Math.Distance.Between(hc.x, hc.y, m.x + c * along, m.y + s * along) > hc.r + 6) continue;
      this.damage.hit(t, w, c, s, w.projectile?.knockback ?? 0);
      if (doubled) this.damage.hit(t, w, c, s, 0);
    }
  }

  private drawBeam(w: WeaponDef | undefined): void {
    this.beam.setVisible(Boolean(w));
    this.beamEnd.setVisible(Boolean(w));
    if (!w) {
      this.beamEnd.stop();
      return;
    }
    const m = this.muzzle();
    const len = this.beamLength(w, m);
    // Per-weapon segment art: one frame, or an animation's frames cycled.
    const art = w.fx?.beam ?? ITEM_FRAMES.beam;
    const cycle = hasItemFrame(`${art}_00`);
    const frame = cycle ? `${art}_0${Math.floor(this.clock.now / 50) % 4}` : art;
    if (this.beam.frame.name !== frame) this.beam.setTexture(itemTex(frame), frame);
    this.beam.setPosition(m.x, m.y).setRotation(this.aim).setSize(len / ITEM_SCALE, this.beam.frame.height).setDepth(m.y + BULLET_HEIGHT);
    this.beam.tilePositionX -= 6;
    this.beamEnd.setPosition(m.x + Math.cos(this.aim) * len, m.y + Math.sin(this.aim) * len).setDepth(1e6);
    const end = itemAnim(w.fx?.beamEnd ?? "fx/laser_hit");
    if (this.beamEnd.anims.currentAnim?.key !== end || !this.beamEnd.anims.isPlaying) this.beamEnd.play({ key: end, repeat: -1 });
  }

  private noEnergy(now: number): void {
    if (now < this.nextNoEnergyAt) return;
    this.nextNoEnergyAt = now + NO_ENERGY_EVERY_MS;
    this.nextFireAt = now + 150;
    const hand = this.hand();
    this.damage.floatText(hand.x, hand.y - 60, "No energy", "#7dd3fc", 16);
    // A dry click for an empty gun.
    blip(this.scene, 1400, 40);
  }

  /** Puts the sprite in the hand, turned to the aim, behind the body when aiming up. */
  private place(now: number, w: WeaponDef | undefined): void {
    this.twin.setVisible(Boolean(w) && this.doubled && this.sprite.visible);
    const entry = w ? WEAPON_ATLAS_ENTRIES[w.id] : undefined;
    this.offhand.setVisible(Boolean(entry?.dualWield) && this.sprite.visible);
    if (!w) return;
    const hand = this.hand();
    const flipped = isFlipped(this.aim) && !weaponKeepsUpright(w.id);
    if (entry && this.scene.textures.exists(WEAPONS_ATLAS_KEY)) this.applyAtlasFrame(w, now);
    const frame = this.sprite.frame;
    const grip = weaponAtlasGrip(w.id, frame.name, w.sprite.grip);
    const o = gripOrigin(grip, frame.width, frame.height, flipped);
    let angle = this.aim + weaponHoldOffset(w.id);
    const t = (now - this.swingStart) / SWING_MS;
    if (w.melee && t >= 0 && t < 1) {
      // Sweep across the arc; the sweep runs the same way on screen whichever side is faced.
      const half = (w.melee.arcDeg * Math.PI) / 360;
      angle += (flipped ? 1 : -1) * half * (1 - 2 * t);
    }
    this.sprite.setOrigin(o.x, o.y).setFlipY(flipped).setPosition(hand.x, hand.y).setRotation(angle)
      .setDepth(this.holder.depth + (Math.sin(this.aim) < -0.3 ? -0.5 : 0.5));
    // The second gun sits in the other hand: the same pose, a little to the side.
    const side = flipped ? 1 : -1;
    this.twin.setOrigin(o.x, o.y).setFlipY(flipped).setRotation(angle)
      .setPosition(hand.x - Math.sin(this.aim) * 14 * side, hand.y + Math.cos(this.aim) * 14 * side).setDepth(this.sprite.depth - 0.1);
    if (entry?.dualWield) {
      const offFrame = this.offhand.frame;
      const offGrip = weaponAtlasGrip(w.id, offFrame.name, w.sprite.grip);
      const offOrigin = gripOrigin(offGrip, offFrame.width, offFrame.height, flipped);
      const offAngle = angle + (this.swingCount % 2 === 0 ? 0.35 : -0.35);
      this.offhand.setOrigin(offOrigin.x, offOrigin.y).setFlipY(flipped).setRotation(offAngle)
        .setPosition(hand.x - Math.sin(this.aim) * 16 * side, hand.y + Math.cos(this.aim) * 16 * side)
        .setDepth(this.sprite.depth - 0.05);
    }
  }

  private applyAtlasFrame(w: WeaponDef, now: number): void {
    const entry = WEAPON_ATLAS_ENTRIES[w.id];
    if (!entry) return;
    const attacking = this.attackMs > 0 && now < this.attackStarted + this.attackMs;
    if (attacking) {
      const elapsed = now - this.attackStarted;
      const mainStrip = weaponAttackStrip(w.id, this.swingCount, "main");
      const mainFrame = mainStrip ? weaponStripFrame(mainStrip, elapsed, this.attackMs) : entry.frames[0];
      if (mainFrame && this.sprite.frame.name !== mainFrame) this.sprite.setTexture(WEAPONS_ATLAS_KEY, mainFrame);
      if (entry.dualWield) {
        const offStrip = weaponAttackStrip(w.id, this.swingCount, "off");
        const offFrame = offStrip ? weaponStripFrame(offStrip, elapsed, this.attackMs) : entry.offhandFrame;
        if (offFrame && this.offhand.frame.name !== offFrame) this.offhand.setTexture(WEAPONS_ATLAS_KEY, offFrame);
      }
      return;
    }
    if (entry.dualWield && entry.offhandFrame && this.offhand.frame.name !== entry.offhandFrame) {
      this.offhand.setTexture(WEAPONS_ATLAS_KEY, entry.offhandFrame);
    }
    let index = 0;
    if (w.id === "margaret_mozzarella" && this.chargeStarted >= 0) {
      index = Math.min(2, 1 + Math.floor((now - this.chargeStarted) / 140));
    } else if (now < this.fireUntil && entry.frames.length > 1) {
      const span = Math.max(1, entry.frames.length - 1);
      const t = 1 - (this.fireUntil - now) / Math.max(180, span * 70);
      index = Math.min(entry.frames.length - 1, 1 + Math.floor(t * span));
      if (w.id === "margaret_mozzarella" && now > this.fireUntil - 90) index = entry.frames.length - 1;
    }
    const frame = entry.frames[index] ?? entry.frames[0];
    if (frame && this.sprite.frame.name !== frame) this.sprite.setTexture(WEAPONS_ATLAS_KEY, frame);
  }
}
