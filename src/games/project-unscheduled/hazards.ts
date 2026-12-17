/**
 * Floor hazards: puddles left by some projectiles and boss attacks. Whoever stands in one
 * gets its status effect (combat/status.ts) for as long as they stay. One entry per hazard;
 * a weapon names one with projectile.puddle, a boss pattern with slamPuddle. No Phaser here.
 */
export interface HazardDef {
  id: string;
  name: string;
  /** Items animation (a 128x96 top-down loop). */
  art: string;
  /** Status put on whoever stands in it. */
  status: string;
  /** How long the puddle stays, ms. */
  durationMs: number;
  /** Half its width in world pixels (it is 0.7 as deep as it is wide). */
  radiusPx: number;
}

export const HAZARDS: Record<string, HazardDef> = {
  ice: { id: "ice", name: "Ice puddle", art: "hazard/ice_puddle", status: "chilled", durationMs: 5000, radiusPx: 56 },
  fire: { id: "fire", name: "Fire puddle", art: "hazard/fire_puddle", status: "burning", durationMs: 4000, radiusPx: 56 },
  toxic: { id: "toxic", name: "Toxic puddle", art: "hazard/toxic_puddle", status: "toxic", durationMs: 5000, radiusPx: 56 },
};

export const getHazard = (id: string): HazardDef | undefined => HAZARDS[id];
/** Most puddles on the floor at once; the oldest goes first. */
export const MAX_PUDDLES = 10;

/** Is a point (feet) inside a puddle centred on (cx, cy)? */
export function inPuddle(def: HazardDef, cx: number, cy: number, x: number, y: number): boolean {
  const dx = (x - cx) / def.radiusPx, dy = (y - cy) / (def.radiusPx * 0.7);
  return dx * dx + dy * dy <= 1;
}
