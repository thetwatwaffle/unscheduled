/** summoner: stays back and periodically calls in helpers, up to a cap of living ones. */
import { facePlayer, fireWhenReady, holdRange, tiles } from "./common";
import type { Behavior } from "./types";

export const summoner: Behavior = (a, ctx, dt) => {
  const p = a.def.behaviorParams;
  facePlayer(a, ctx, dt);
  holdRange(a, ctx, tiles(p.preferredRange, 7), tiles(p.minRange, 4), false);
  fireWhenReady(a, ctx);
  if (!p.summonId) return;
  // The first call comes a moment after it arrives.
  if (a.mem.nextSummon === undefined) a.mem.nextSummon = ctx.now + 1500;
  if (ctx.now < a.mem.nextSummon) return;
  const called = ctx.summon(a, p.summonId, p.summonCount ?? 2, p.maxAlive ?? 4);
  // When the cap is full, look again soon rather than waiting a whole cooldown.
  a.mem.nextSummon = ctx.now + (called ? (p.summonCooldownMs ?? 6000) : 1000);
};
