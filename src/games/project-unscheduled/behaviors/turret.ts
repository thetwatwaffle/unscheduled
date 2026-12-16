/** turret: never moves. Turns toward the player and fires bursts; optionally every Nth burst is a ring. */
import { facePlayer } from "./common";
import type { Behavior } from "./types";

export const turret: Behavior = (a, ctx, dt) => {
  const p = a.def.behaviorParams;
  a.move(0, 0);
  facePlayer(a, ctx, dt, p.turnRateDeg ?? 140);
  const attack = a.def.attack;
  if (!attack || ctx.now < (a.mem.nextFire ?? 0) || !ctx.canSee(a)) return;
  a.mem.bursts = (a.mem.bursts ?? 0) + 1;
  if (p.ringCount && p.ringEvery && a.mem.bursts % p.ringEvery === 0) ctx.fireRing(a, p.ringCount);
  else ctx.fire(a, a.aim);
  a.mem.nextFire = ctx.now + attack.cooldownMs;
};
