/**
 * shieldBearer: advances slowly behind a riot shield and fires a pistol at
 * short range. It turns slowly, so it can be flanked. The shield itself (bullets
 * from the front arc are blocked) is handled for any enemy with shieldArcDeg.
 */
import { approach, distToPlayer, facePlayer, fireWhenReady, tiles } from "./common";
import type { Behavior } from "./types";

export const shieldBearer: Behavior = (a, ctx, dt) => {
  const p = a.def.behaviorParams;
  const range = tiles(p.preferredRange, 2.5);
  facePlayer(a, ctx, dt, p.turnRateDeg ?? 90);
  if (distToPlayer(a, ctx) > range || !ctx.canSee(a)) approach(a, ctx);
  else a.move(0, 0);
  if (distToPlayer(a, ctx) <= range * 1.8) fireWhenReady(a, ctx);
};
