/** shooter: keeps its preferred range, circles, and fires at the player with slight inaccuracy. */
import { facePlayer, fireWhenReady, holdRange, tiles } from "./common";
import type { Behavior } from "./types";

export const shooter: Behavior = (a, ctx, dt) => {
  const p = a.def.behaviorParams;
  facePlayer(a, ctx, dt);
  holdRange(a, ctx, tiles(p.preferredRange, 5), tiles(p.minRange, 2.5), p.strafe !== 0);
  fireWhenReady(a, ctx);
};
