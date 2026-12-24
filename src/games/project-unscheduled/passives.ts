/**
 * Signature passives: automatic, on a cooldown, separate from the Space-bar skill.
 * A passive is data on a character (characters.ts); the three kinds below cover
 * summons, auras on every enemy and buffs on the player. No Phaser here.
 */
interface PassiveBase {
  id: string;
  name: string;
  description: string;
  /** Fires this often (game ms). */
  everyMs: number;
  /** First time it can fire on a map (defaults to everyMs). */
  firstMs?: number;
  /** HUD icon: a frame of a loaded sheet. */
  icon: { key: string; frame: number | string };
  /** Sound cue key from the abilities manifest. */
  sound?: string;
}

/** A summon rises by the nearest enemy and hits it `hits` times for damage x mult each. durationMs keeps it fighting that long. */
export interface SummonPassive extends PassiveBase { kind: "summon"; summon: string; hits: number; damage: number; mult: number; durationMs?: number }
/** A cloud that puts a status on every enemy for durationMs. */
export interface AuraPassive extends PassiveBase { kind: "aura"; status: string; durationMs: number; cloud?: string }
/** A status on the player for durationMs. */
export interface SelfBuffPassive extends PassiveBase { kind: "selfBuff"; status: string; durationMs: number; cloud?: string }

export type PassiveDef = SummonPassive | AuraPassive | SelfBuffPassive;

/** The cooldown of one passive on one map. */
export class PassiveTimer {
  readyAt: number;
  activeUntil = 0;

  constructor(readonly def: PassiveDef, now = 0) {
    this.readyAt = now + (def.firstMs ?? def.everyMs);
  }

  cooldownLeft(now: number): number {
    return Math.max(0, this.readyAt - now);
  }

  isActive(now: number): boolean {
    return now < this.activeUntil;
  }

  /** Fires when the cooldown is up and there is something to use it on. Returns true when it fired. */
  tryTrigger(now: number, hasTarget: boolean): boolean {
    if (now < this.readyAt || !hasTarget) return false;
    this.readyAt = now + this.def.everyMs;
    this.activeUntil = this.def.kind === "summon" ? now + (this.def.durationMs ?? 0) : now + this.def.durationMs;
    return true;
  }

  /** Test switch: ready right now. */
  skip(now: number): void {
    this.readyAt = now;
  }
}
