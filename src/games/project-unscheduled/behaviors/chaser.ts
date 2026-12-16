/** chaser: runs at the player around obstacles; its damage is contact damage. */
import { angleToPlayer, approach } from "./common";
import type { Behavior } from "./types";

export const chaser: Behavior = (a, ctx) => {
  a.aim = angleToPlayer(a, ctx);
  approach(a, ctx);
};
