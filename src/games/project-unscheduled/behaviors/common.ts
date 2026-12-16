/** Small moves shared by the presets: face, approach, keep a distance, fire on cooldown. */
import { TILE } from "../config";
import { angleDiff } from "../combat/rules";
import type { Agent, BehaviorCtx } from "./types";

export const distToPlayer = (a: Agent, ctx: BehaviorCtx): number => Math.hypot(ctx.player.x - a.x, ctx.player.y - a.y);
export const angleToPlayer = (a: Agent, ctx: BehaviorCtx): number => Math.atan2(ctx.player.y - a.y, ctx.player.x - a.x);
export const tiles = (n: number | undefined, fallback: number): number => (n ?? fallback) * TILE;

/** Turns the aim toward the player, at most turnRateDeg per second (omit for instantly). */
export function facePlayer(a: Agent, ctx: BehaviorCtx, dt: number, turnRateDeg?: number): void {
  const want = angleToPlayer(a, ctx);
  if (turnRateDeg === undefined) {
    a.aim = want;
    return;
  }
  const max = (turnRateDeg * Math.PI * dt) / 180;
  const diff = angleDiff(want, a.aim);
  a.aim += Math.max(-max, Math.min(max, diff));
}

/** Walks toward the player around obstacles. */
export function approach(a: Agent, ctx: BehaviorCtx, speed = a.speed): void {
  const d = ctx.pathDir(a);
  a.move(d.x * speed, d.y * speed);
}

/**
 * Keeps about `range` from the player: closes in when far (or when it cannot
 * see the player), backs off inside `minRange`, and otherwise stands or circles.
 */
export function holdRange(a: Agent, ctx: BehaviorCtx, range: number, minRange: number, strafe: boolean): void {
  const dist = distToPlayer(a, ctx);
  if (dist > range * 1.15 || !ctx.canSee(a)) {
    approach(a, ctx);
    return;
  }
  const away = angleToPlayer(a, ctx) + Math.PI;
  if (dist < minRange) {
    a.move(Math.cos(away) * a.speed * 0.8, Math.sin(away) * a.speed * 0.8);
    return;
  }
  if (!strafe) {
    a.move(0, 0);
    return;
  }
  // Circle the player, changing direction now and then or when a wall is in the way.
  if (a.mem.strafe === undefined || ctx.now >= (a.mem.strafeFlipAt ?? 0) || a.hitWall) {
    a.mem.strafe = a.hitWall ? -(a.mem.strafe ?? 1) : ctx.rng() < 0.5 ? 1 : -1;
    a.mem.strafeFlipAt = ctx.now + 900 + ctx.rng() * 1400;
  }
  const side = away + (Math.PI / 2) * a.mem.strafe;
  a.move(Math.cos(side) * a.speed * 0.6, Math.sin(side) * a.speed * 0.6);
}

/** Fires along the current aim when the cooldown is up and the player is in sight. Returns true when it fired. */
export function fireWhenReady(a: Agent, ctx: BehaviorCtx): boolean {
  const attack = a.def.attack;
  if (!attack || ctx.now < (a.mem.nextFire ?? 0) || !ctx.canSee(a)) return false;
  ctx.fire(a, a.aim);
  // A little randomness so a group does not fire in step.
  a.mem.nextFire = ctx.now + attack.cooldownMs * (0.85 + ctx.rng() * 0.3);
  return true;
}
