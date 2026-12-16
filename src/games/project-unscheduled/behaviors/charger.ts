/**
 * charger: walks up, winds up (flash and shake), then dashes in a straight
 * line. Hitting a wall stuns it; its damage is contact damage.
 */
import { SPEED_SCALE } from "../config";
import { angleToPlayer, approach, distToPlayer, tiles } from "./common";
import type { Behavior } from "./types";

const SEEK = 0, WINDUP = 1, DASH = 2;
/** A dash that hits nothing ends after this long. */
const DASH_MS = 900;
const REST_MS = 1100;

export const charger: Behavior = (a, ctx) => {
  const p = a.def.behaviorParams;
  const phase = a.mem.phase ?? SEEK;

  if (phase === WINDUP) {
    a.move(0, 0);
    a.warn = true;
    a.aim = angleToPlayer(a, ctx);
    if (ctx.now < (a.mem.until ?? 0)) return;
    // Lock the direction at the end of the wind-up.
    a.mem.dirX = Math.cos(a.aim);
    a.mem.dirY = Math.sin(a.aim);
    a.mem.phase = DASH;
    a.mem.until = ctx.now + DASH_MS;
    a.warn = false;
    return;
  }

  if (phase === DASH) {
    const speed = (p.chargeSpeed ?? 400) * SPEED_SCALE;
    a.move((a.mem.dirX ?? 0) * speed, (a.mem.dirY ?? 0) * speed);
    // Give the dash a moment to get going before a wall counts.
    const started = ctx.now > (a.mem.until ?? 0) - DASH_MS + 80;
    if (started && a.hitWall) {
      ctx.stun(a, p.wallStunMs ?? 1000);
      a.mem.phase = SEEK;
      a.mem.nextFire = ctx.now + REST_MS;
    } else if (ctx.now >= (a.mem.until ?? 0)) {
      a.mem.phase = SEEK;
      a.mem.nextFire = ctx.now + REST_MS;
    }
    return;
  }

  a.warn = false;
  a.aim = angleToPlayer(a, ctx);
  approach(a, ctx);
  if (ctx.now >= (a.mem.nextFire ?? 0) && distToPlayer(a, ctx) <= tiles(p.chargeRange, 6) && ctx.canSee(a)) {
    a.mem.phase = WINDUP;
    a.mem.until = ctx.now + (p.chargeWindupMs ?? 600);
  }
};
