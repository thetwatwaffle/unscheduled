/**
 * sniper: stays far away, shows a thin red laser that tracks the player and
 * then locks, and fires one fast, hard-hitting shot along the locked line.
 */
import { angleToPlayer, facePlayer, holdRange, tiles } from "./common";
import type { Behavior } from "./types";

/** The laser stops tracking for this last part of the warning, so the shot can be dodged. */
const LOCK_FRACTION = 0.3;

export const sniper: Behavior = (a, ctx, dt) => {
  const p = a.def.behaviorParams;
  const attack = a.def.attack;
  const warnMs = attack?.telegraphMs ?? 900;

  if (a.mem.phase === 1) {
    // Aiming: stand still. Track, then lock, then fire.
    a.move(0, 0);
    const progress = (ctx.now - (a.mem.until ?? ctx.now)) / warnMs;
    const locked = progress >= 1 - LOCK_FRACTION;
    if (!locked) a.mem.lockedAim = angleToPlayer(a, ctx);
    a.aim = a.mem.lockedAim ?? a.aim;
    if (progress < 1) {
      ctx.telegraph(a, a.aim, Math.max(0, progress), locked);
      return;
    }
    ctx.fire(a, a.aim);
    a.mem.phase = 0;
    a.mem.nextFire = ctx.now + (attack?.cooldownMs ?? 2500);
    return;
  }

  facePlayer(a, ctx, dt);
  holdRange(a, ctx, tiles(p.preferredRange, 8), tiles(p.minRange, 4), false);
  if (attack && ctx.now >= (a.mem.nextFire ?? 0) && ctx.canSee(a)) {
    a.mem.phase = 1;
    a.mem.until = ctx.now;
  }
};
