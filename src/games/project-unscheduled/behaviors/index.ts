/**
 * Behavior registry: preset name -> function. To add a preset, write one file
 * in this folder and add one line here; enemies use it by name (EnemyDef.behavior).
 */
import { charger } from "./charger";
import { chaser } from "./chaser";
import { kamikaze } from "./kamikaze";
import { shieldBearer } from "./shieldBearer";
import { shooter } from "./shooter";
import { shotgunner } from "./shotgunner";
import { sniper } from "./sniper";
import { summoner } from "./summoner";
import { turret } from "./turret";
import type { Behavior } from "./types";

export const BEHAVIORS: Record<string, Behavior> = {
  chaser,
  shooter,
  shotgunner,
  sniper,
  charger,
  shieldBearer,
  turret,
  summoner,
  kamikaze,
};

export function getBehavior(name: string): Behavior | undefined {
  return BEHAVIORS[name];
}
