/**
 * State of one run (one attempt at the dungeon): health, armor, energy and
 * extra lives. No Phaser here, so the rules are easy to test.
 */
import { ARMOR_REGEN_DELAY_MS, ARMOR_REGEN_INTERVAL_MS, ENERGY_REGEN, HIT_INVULN_MS, REVIVE_INVULN_MS } from "./config";
import type { RunStats } from "./upgrades";

export type DamageResult = "ignored" | "hurt" | "revived" | "dead";

export interface RunSnapshot {
  hp: number; maxHp: number;
  armor: number; maxArmor: number;
  energy: number; maxEnergy: number;
  livesRemaining: number;
  coins: number;
  /** Vendor keycards held: each opens one of the vendor's crates. */
  keycards: number;
  /** Objective items collected this run. */
  powder: Record<PowderId, number>;
  dead: boolean;
  mods: RunMods;
  /** Ids of the buffs picked so far, in order. */
  buffs: string[];
  tally: RunTally;
}

/** Changes buffs make to the rules for the rest of the run. */
export interface RunMods {
  /** Extra wall bounces for every bullet. */
  bounce: number;
  /** Extra projectiles for weapons that already fire several. */
  extraPellets: number;
  energyCostMult: number;
  fireRateMult: number;
  /** Added to every weapon's crit chance (0-1). */
  critBonus: number;
  /** Heal 1 HP for every this many coins collected (0 = off). */
  coinsPerHeal: number;
  /** Multiplies how far away coins fly to the player. */
  magnetMult: number;
  meleeMult: number;
  /** Chance (0-1) that a bullet explodes when it hits. */
  explodeChance: number;
}

export const baseMods = (): RunMods => ({ bounce: 0, extraPellets: 0, energyCostMult: 1, fireRateMult: 1, critBonus: 0, coinsPerHeal: 0, magnetMult: 1, meleeMult: 1, explodeChance: 0 });

/** What the run summary shows. */
export interface RunTally { timeMs: number; roomsCleared: number; kills: number; coinsCollected: number }

export type PowderId = "powder_7oh" | "powder_mgm15";

export class RunState {
  hp: number;
  armor: number;
  energy: number;
  coins = 0;
  keycards = 0;
  powder: Record<PowderId, number> = { powder_7oh: 0, powder_mgm15: 0 };
  readonly mods: RunMods = baseMods();
  readonly buffs: string[] = [];
  readonly tally: RunTally = { timeMs: 0, roomsCleared: 0, kills: 0, coinsCollected: 0 };
  /** Game time of the next armor point (set by each hit taken). */
  private nextArmorAt = Infinity;
  /** Extra lives left; each one revives the player once. */
  livesRemaining: number;
  dead = false;
  /** Game time (ms) until which damage is ignored. */
  invulnerableUntil = 0;
  /** Game time of the last shot fired on this map (energy comes back once the guns have been quiet a while). */
  private lastFiredAt = -Infinity;
  /** Regenerated energy not yet a whole point. */
  private energyCarry = 0;

  constructor(readonly stats: RunStats) {
    this.hp = stats.maxHp;
    this.armor = stats.maxArmor;
    this.energy = stats.maxEnergy;
    this.livesRemaining = stats.extraLives;
  }

  /**
   * A new map starts its clock at 0, so times noted on the last map mean nothing there:
   * no leftover invulnerability, and missing armor starts coming back after the usual delay.
   */
  startMap(): void {
    this.invulnerableUntil = 0;
    this.lastFiredAt = -Infinity;
    this.nextArmorAt = this.armor < this.stats.maxArmor ? ARMOR_REGEN_DELAY_MS : Infinity;
  }

  isInvulnerable(now: number): boolean {
    return now < this.invulnerableUntil;
  }

  setInvulnerable(now: number, ms: number): void {
    this.invulnerableUntil = Math.max(this.invulnerableUntil, now + ms);
  }

  /**
   * Armor soaks damage first, then health (which never regenerates). A hit that
   * leaves the player alive gives a short invulnerability. At 0 health an extra
   * life (if any) is spent: full health and armor plus a longer invulnerability.
   * Otherwise the run ends.
   */
  damage(amount: number, now: number): DamageResult {
    if (this.dead || amount <= 0 || this.isInvulnerable(now)) return "ignored";
    const soaked = Math.min(this.armor, amount);
    this.armor -= soaked;
    this.hp = Math.max(0, this.hp - (amount - soaked));
    this.nextArmorAt = now + ARMOR_REGEN_DELAY_MS;
    if (this.hp > 0) {
      this.setInvulnerable(now, HIT_INVULN_MS);
      return "hurt";
    }
    if (this.livesRemaining > 0) {
      this.livesRemaining -= 1;
      this.hp = this.stats.maxHp;
      this.armor = this.stats.maxArmor;
      this.setInvulnerable(now, REVIVE_INVULN_MS);
      return "revived";
    }
    this.dead = true;
    return "dead";
  }

  /** Armor regeneration. Call every frame; returns true when armor changed. */
  tick(now: number): boolean {
    if (this.dead || this.armor >= this.stats.maxArmor || now < this.nextArmorAt) return false;
    this.armor += 1;
    this.nextArmorAt = now + ARMOR_REGEN_INTERVAL_MS;
    return true;
  }

  /** Note that a shot was just fired. */
  noteFired(now: number): void {
    this.lastFiredAt = now;
  }

  /**
   * Slow energy regeneration out of combat: while the room is clear, or once nothing has been fired for a while.
   * Call every frame; returns true when a whole point came back.
   */
  regenEnergy(now: number, deltaMs: number, roomClear: boolean): boolean {
    if (this.dead || this.energy >= this.stats.maxEnergy) {
      this.energyCarry = 0;
      return false;
    }
    if (!roomClear && now - this.lastFiredAt < ENERGY_REGEN.quietMs) return false;
    this.energyCarry += (ENERGY_REGEN.perSec * deltaMs) / 1000;
    const whole = Math.floor(this.energyCarry);
    if (whole <= 0) return false;
    this.energyCarry -= whole;
    this.addEnergy(whole);
    return true;
  }

  /** True when energy is at or under the HUD's warning line. */
  get energyLow(): boolean {
    return this.energy <= this.stats.maxEnergy * ENERGY_REGEN.lowShare;
  }

  /** Pays for a shot. Returns false (and takes nothing) when there is not enough energy. */
  spendEnergy(cost: number): boolean {
    if (cost > this.energy) return false;
    this.energy -= cost;
    return true;
  }

  addEnergy(amount: number): void {
    this.energy = Math.min(this.stats.maxEnergy, this.energy + amount);
  }

  addArmor(amount: number): void {
    if (!this.dead) this.armor = Math.min(this.stats.maxArmor, this.armor + amount);
  }

  heal(amount: number): void {
    if (!this.dead) this.hp = Math.min(this.stats.maxHp, this.hp + amount);
  }

  /** Coins picked up, with the coin bonus upgrade applied. */
  addCoins(amount: number): void {
    const gained = Math.round(amount * (1 + this.stats.coinBonusPct / 100));
    const before = this.tally.coinsCollected;
    this.coins += gained;
    this.tally.coinsCollected += gained;
    const per = this.mods.coinsPerHeal;
    if (per > 0) this.heal(Math.floor((before + gained) / per) - Math.floor(before / per));
  }

  /** Pays a price. Returns false (and takes nothing) when there are not enough coins. */
  spendCoins(price: number): boolean {
    if (price > this.coins) return false;
    this.coins -= price;
    return true;
  }

  snapshot(): RunSnapshot {
    return {
      hp: this.hp, maxHp: this.stats.maxHp,
      armor: this.armor, maxArmor: this.stats.maxArmor,
      energy: this.energy, maxEnergy: this.stats.maxEnergy,
      livesRemaining: this.livesRemaining, coins: this.coins, keycards: this.keycards, powder: { ...this.powder }, dead: this.dead,
      mods: { ...this.mods }, buffs: [...this.buffs], tally: { ...this.tally },
    };
  }
}
