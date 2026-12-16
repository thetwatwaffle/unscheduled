/**
 * What a behavior preset sees. No Phaser here: a behavior only reads the
 * enemy's position and numbers, asks it to move, and calls the helpers in ctx.
 */
import type { Rng } from "../combat/rules";
import type { EnemyDef } from "../enemies";

/** A behavior's own notes between frames (timers, phases, a locked direction). Times are game ms. */
export interface Memory {
  nextFire?: number;
  phase?: number;
  until?: number;
  dirX?: number;
  dirY?: number;
  strafe?: number;
  strafeFlipAt?: number;
  lockedAim?: number;
  nextSummon?: number;
  fuseAt?: number;
  bursts?: number;
  [key: string]: number | undefined;
}

/** The enemy as a behavior sees it. */
export interface Agent {
  readonly def: EnemyDef;
  /** Feet position, world pixels. */
  readonly x: number;
  readonly y: number;
  /** Top speed, world pixels per second. */
  readonly speed: number;
  /** Where it is looking / pointing its gun, radians. Behaviors set this. */
  aim: number;
  /** True while it should flash and shake as a warning (wind-up, lit fuse). */
  warn: boolean;
  /** True when it ran into a wall or prop on the last frame. */
  readonly hitWall: boolean;
  mem: Memory;
  /** Asks to move at this velocity (world pixels per second) until the next frame. */
  move(vx: number, vy: number): void;
}

export interface BehaviorCtx {
  /** Game time, ms. */
  now: number;
  /** The player's feet. */
  player: { x: number; y: number };
  rng: Rng;
  /** Unit direction of the next step toward the player, around walls, water and props. */
  pathDir(agent: Agent): { x: number; y: number };
  /** Can the enemy see the player (no wall in between)? */
  canSee(agent: Agent): boolean;
  /** Fires the enemy's attack (all bullets of one shot, or a whole burst) along angle. */
  fire(agent: Agent, angle: number): void;
  /** Fires a ring of bullets in every direction. */
  fireRing(agent: Agent, count: number): void;
  /** Draws the warning laser for this frame. progress 0-1; `locked` = it has stopped tracking. */
  telegraph(agent: Agent, angle: number, progress: number, locked: boolean): void;
  /** Calls in `count` of enemy `id` next to the agent unless it already has maxAlive. Returns true when any arrived. */
  summon(agent: Agent, id: string, count: number, maxAlive: number): boolean;
  /** Stops the enemy from acting for a while. */
  stun(agent: Agent, ms: number): void;
  /** Blows the enemy up (uses its explodeRadius / explodeDamage). */
  explode(agent: Agent): void;
  /** A short warning beep. */
  beep(agent: Agent): void;
}

/** One preset: called every frame for each enemy that can act. dt is seconds. */
export type Behavior = (agent: Agent, ctx: BehaviorCtx, dt: number) => void;
