/**
 * kamikaze: runs fast at the player, beeps and flashes when close, and blows
 * up when the fuse runs out. (It also explodes if killed first: any enemy with
 * explodeRadius does.)
 */
import { angleToPlayer, approach, distToPlayer, tiles } from "./common";
import type { Behavior } from "./types";

export const kamikaze: Behavior = (a, ctx) => {
  const p = a.def.behaviorParams;
  a.aim = angleToPlayer(a, ctx);
  if (a.mem.fuseAt === undefined) {
    approach(a, ctx);
    if (distToPlayer(a, ctx) <= tiles(p.triggerRange, 1.5)) {
      a.mem.fuseAt = ctx.now + (p.fuseMs ?? 700);
      a.mem.until = 0;
    }
    return;
  }
  a.warn = true;
  approach(a, ctx, a.speed * 0.55);
  if (ctx.now >= (a.mem.until ?? 0)) {
    ctx.beep(a);
    a.mem.until = ctx.now + 160;
  }
  if (ctx.now >= a.mem.fuseAt) ctx.explode(a);
};
