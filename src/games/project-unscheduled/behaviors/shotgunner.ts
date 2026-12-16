/** shotgunner: closes to short range, fires a spread of pellets, then pauses. */
import { approach, distToPlayer, facePlayer, fireWhenReady, tiles } from "./common";
import type { Behavior } from "./types";

export const shotgunner: Behavior = (a, ctx, dt) => {
  const p = a.def.behaviorParams;
  if (ctx.now < (a.mem.until ?? 0)) {
    a.move(0, 0);
    return;
  }
  facePlayer(a, ctx, dt);
  if (distToPlayer(a, ctx) > tiles(p.preferredRange, 3) || !ctx.canSee(a)) {
    approach(a, ctx);
    return;
  }
  a.move(0, 0);
  if (fireWhenReady(a, ctx)) a.mem.until = ctx.now + (p.pauseMs ?? 900);
};
