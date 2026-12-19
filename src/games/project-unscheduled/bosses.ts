/**
 * Boss registry: every boss is ONE entry in BOSSES, and a level names its boss
 * by id (levels.ts). All of a boss's numbers live in its entry: health, the
 * order of its patterns and each pattern's settings. No Phaser here.
 *
 * SHEET FORMAT: frames packed left to right, top to bottom, 16 columns. `anims`
 * maps a key to { start, frames, fps, loop, durations? }; `durations` gives each
 * frame its own time in ms instead of the flat fps. `events` marks the frames
 * (0-based, within one animation) that gameplay is tied to. Keys are <name>_<dir>, in 8
 * directions (S, SE, E, NE, N, NW, W, SW) or 4 (S, E, N, W; diagonals snap).
 * Names used by the fight: idle, walk, attack_charge, attack_stamp,
 * attack_paper, hurt, death. Real art goes at
 * the private game-assets storage area, project-unscheduled/boss/<id>.png; without it the boss is drawn
 * only if that file fails to load by placeholders/boss.ts.
 *
 * Units: speed uses the same stat as characters (150 = a normal run). Bullet
 * and dash speeds are world pixels per second. Times are milliseconds.
 */
import { ASSET_ROOT, CHARACTER_SCALE, FACTIONS } from "./config";
import { DIR4, DIR8, snapDir4, type Dir8 } from "./directions";
import type { SheetAnim } from "./enemies";

/** The frames of the attack animations that gameplay waits for (0-based within the animation). */
export interface BossEvents {
  /** windupEnd: the warning circle is full. impact: the slam around his feet. shockwave: the first bullet ring leaves. */
  attack_stamp: { windupEnd: number; impact: number; shockwave: number };
  /** release: the papers (and any summons) go out. */
  attack_paper: { windupEnd: number; release: number };
  /** The warning line shows up to windupEnd; he moves from dashStart to the end of dashEnd, and skids after it. */
  attack_charge: { windupEnd: number; dashStart: number; dashEnd: number };
}

export type PatternId = "ring" | "charge" | "taskForce" | "spiral";

export interface BossDef {
  id: string;
  name: string;
  /** Shown on the intro card and the health bar, e.g. "DR. SCHEDULE". */
  title: string;
  /** Voice clips per moment (intro, a pattern id, hurt, death...). Empty = silent. */
  voices: Record<string, string[]>;
  /** A weapon his chest always holds. */
  chestWeapon?: string;
  faction: string;
  sprite: { key: string; url: string; frameWidth: number; frameHeight: number; originY: number; scale: number; anims: Record<string, SheetAnim>; events: BossEvents };
  hp: number;
  speed: number;
  /** Damage for touching him (not during his charge, which only hurts while he is dashing). */
  contactDamage: number;
  /** Patterns in the order he uses them, over and over. */
  cycle: PatternId[];
  /** Pause between patterns. */
  restMs: number;
  /** Below this share of health the rests (and pattern timings) are multiplied by enragedTempo. */
  enragedBelow: number;
  enragedTempo: number;
  patterns: {
    /** "Regulation Ring": a gavel slam that hurts around his feet, then rings of bullets in every direction, each ring turned a little. */
    ring: { name: string; slamRadiusTiles: number; slamDamage: number; /** Floor hazard (hazards.ts) the slam leaves under him. */ slamPuddle?: string; rings: number; count: number; offsetDeg: number; gapMs: number; projectile: string; tint: number; speed: number; damage: number };
    /** "Executive Order": a warning line, then a dash. Hitting a wall turns him for another dash, up to `bounces` times. */
    charge: { name: string; speed: number; bounces: number; damage: number; recoverMs: number };
    /** "Task Force": a fan of papers thrown at the player, and enemies called in from the enemy registry. */
    taskForce: { name: string; ids: string[]; count: [number, number]; maxAlive: number; fan: { count: number; spreadDeg: number; projectile: string; tint: number; speed: number; damage: number } };
    /** "Red Tape": a rotating stream of bullets. */
    spiral: { name: string; durationMs: number; everyMs: number; arms: number; turnDeg: number; projectile: string; tint: number; speed: number; damage: number };
  };
  /** "Bureaucratic Shield": raised once each time health falls to one of these shares. */
  shield: { name: string; at: number[]; hp: number; damagePerHit: number; summonEveryMs: number };
  death: { ringCount: number; ringFadeMs: number; coins: number; slowMoMs: number };
}

const block = (dirs: readonly string[], name: string, start: number, frames: number, fps: number, loop: boolean, durations?: number[]): Record<string, SheetAnim> =>
  Object.fromEntries(dirs.map((dir, i) => [`${name}_${dir}`, { start: start + frames * i, frames, fps, loop, ...(durations ? { durations } : {}) }]));
const eight = (name: string, start: number, frames: number, fps: number, loop: boolean, durations?: number[]) => block(DIR8, name, start, frames, fps, loop, durations);
const four = (name: string, start: number, frames: number, fps: number, loop: boolean, durations?: number[]) => block(DIR4, name, start, frames, fps, loop, durations);

export const BOSSES: BossDef[] = [
  {
    // A fictional parody bureaucrat who wants to ban the powders. Not based on any real person.
    // The id and the sheet keep their first name ("health_czar" is his art); in the game he is Dr. Schedule.
    id: "health_czar", name: "Dr. Schedule", title: "DR. SCHEDULE", faction: FACTIONS.enemy,
    // No voice lines yet (none were supplied): every hook stays silent.
    voices: {},
    chestWeapon: "giant_rubber_stamp_hammer",
    sprite: {
      key: "boss.health_czar", url: `${ASSET_ROOT}/boss/health_czar.png`, frameWidth: 192, frameHeight: 192, originY: 0.9766,
      // 1.5x the player's scale: his art is drawn on 192px cells, the player's on 128px.
      scale: CHARACTER_SCALE * 1.5 * (128 / 192),
      anims: {
        ...eight("attack_charge", 0, 6, 10, false, [160, 300, 120, 100, 100, 160]),
        ...eight("attack_paper", 48, 6, 10, false, [180, 260, 200, 90, 110, 160]),
        ...eight("attack_stamp", 96, 6, 10, false, [180, 260, 200, 90, 110, 160]),
        // The last frame stays up after the animation ends.
        ...four("death", 144, 8, 8, false, [120, 120, 140, 120, 160, 140, 200, 400]),
        ...four("hurt", 176, 4, 12, false, [70, 90, 90, 120]),
        ...eight("idle", 192, 4, 6, true),
        ...eight("walk", 224, 8, 10, true),
      },
      events: {
        attack_stamp: { windupEnd: 2, impact: 3, shockwave: 4 },
        attack_paper: { windupEnd: 2, release: 3 },
        attack_charge: { windupEnd: 1, dashStart: 2, dashEnd: 4 },
      },
    },
    hp: 420, speed: 70, contactDamage: 2,
    cycle: ["ring", "charge", "taskForce", "spiral"],
    restMs: 1800, enragedBelow: 0.5, enragedTempo: 0.6,
    patterns: {
      ring: { name: "Regulation Ring", slamRadiusTiles: 2.5, slamDamage: 2, slamPuddle: "toxic", rings: 3, count: 18, offsetDeg: 10, gapMs: 650, projectile: "proj/energy_orb", tint: 0xff3b3b, speed: 300, damage: 1 },
      charge: { name: "Executive Order", speed: 1300, bounces: 2, damage: 3, recoverMs: 900 },
      taskForce: { name: "Task Force", ids: ["field_agent", "drone_k9"], count: [3, 4], maxAlive: 6, fan: { count: 5, spreadDeg: 56, projectile: "paper", tint: 0xffffff, speed: 340, damage: 1 } },
      spiral: { name: "Red Tape", durationMs: 3000, everyMs: 90, arms: 2, turnDeg: 13, projectile: "paper", tint: 0xffffff, speed: 260, damage: 1 },
    },
    shield: { name: "Bureaucratic Shield", at: [0.5, 0.2], hp: 30, damagePerHit: 1, summonEveryMs: 6000 },
    death: { ringCount: 30, ringFadeMs: 500, coins: 30, slowMoMs: 1600 },
  },
];

export function getBoss(id: string): BossDef | undefined {
  return BOSSES.find((b) => b.id === id);
}

/** How long each frame of an animation shows, in ms: its own durations, or the flat fps. */
export function frameDurations(a: SheetAnim): number[] {
  if (a.durations && a.durations.length === a.frames) return a.durations;
  return Array.from({ length: a.frames }, () => 1000 / a.fps);
}

/** One full play of an animation, in ms. */
export function animMs(a: SheetAnim): number {
  return frameDurations(a).reduce((sum, ms) => sum + ms, 0);
}

/** Time from the start of an animation until the given frame (0-based) comes up, in ms. */
export function msUntilFrame(a: SheetAnim, frame: number): number {
  return frameDurations(a).slice(0, Math.max(0, frame)).reduce((sum, ms) => sum + ms, 0);
}

/** Directions for a fan of shots centred on `aim`, in radians. */
export function fanAngles(count: number, aim: number, spreadDeg: number): number[] {
  if (count <= 1) return [aim];
  const spread = (spreadDeg * Math.PI) / 180;
  return Array.from({ length: count }, (_, i) => aim - spread / 2 + (spread * i) / (count - 1));
}

export const bossAnimId = (def: BossDef, key: string): string => `${def.id}:${key}`;

/** The sheet key for an animation name and facing: 8-way, then 4-way (diagonals snap), then undirected. */
export function resolveBossAnim(def: BossDef, name: string, dir: Dir8): string | null {
  for (const key of [`${name}_${dir}`, `${name}_${snapDir4(dir)}`, name]) if (def.sprite.anims[key]) return key;
  return null;
}

/** Evenly spaced directions for one ring of bullets, in radians. */
export function ringAngles(count: number, offsetRad = 0): number[] {
  return Array.from({ length: count }, (_, i) => offsetRad + (i / count) * Math.PI * 2);
}

export interface BossHitResult { /** Health actually lost. */ dealt: number; shieldRaised: boolean; shieldBroke: boolean; dead: boolean }

/** The boss's health and shield, with no Phaser. */
export class BossHealth {
  hp: number;
  shield = 0;
  /** Shield phases already used. */
  phases = 0;

  constructor(private readonly def: Pick<BossDef, "hp" | "shield">) {
    this.hp = def.hp;
  }

  get ratio(): number {
    return Math.max(0, this.hp / this.def.hp);
  }

  /**
   * One hit. While the shield is up the hit wears the shield down and he loses
   * only damagePerHit (never his last point). Otherwise he loses the full
   * amount, and reaching the next threshold raises the shield.
   */
  hit(amount: number): BossHitResult {
    const out: BossHitResult = { dealt: 0, shieldRaised: false, shieldBroke: false, dead: false };
    if (this.hp <= 0 || amount <= 0) return out;
    const before = this.hp;
    if (this.shield > 0) {
      this.shield = Math.max(0, this.shield - amount);
      this.hp = Math.max(1, this.hp - this.def.shield.damagePerHit);
      out.shieldBroke = this.shield === 0;
    } else {
      this.hp = Math.max(0, this.hp - amount);
      const next = this.def.shield.at[this.phases];
      if (this.hp > 0 && next !== undefined && this.ratio <= next) {
        this.phases += 1;
        this.shield = this.def.shield.hp;
        out.shieldRaised = true;
      }
    }
    out.dealt = before - this.hp;
    out.dead = this.hp <= 0;
    return out;
  }
}

/** Multiplier on his rests and timings: quicker once he is below the enraged share of health. */
export function bossTempo(def: Pick<BossDef, "enragedBelow" | "enragedTempo">, hpRatio: number): number {
  return hpRatio < def.enragedBelow ? def.enragedTempo : 1;
}

/** What the HUD's boss bar shows. */
export interface BossStatus { title: string; hp: number; maxHp: number; shield: number; shieldMax: number }
