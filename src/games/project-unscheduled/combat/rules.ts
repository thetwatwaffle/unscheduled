/**
 * Combat maths with no Phaser: damage rolls, spread, where the muzzle is,
 * swing arcs, sight lines and aim. Angles are radians, +y is south.
 */
import type { WeaponDef } from "../weapons";

export type Rng = () => number;
interface Point { x: number; y: number }

/** A crit multiplies damage by this. */
export const CRIT_MULT = 2;

export function rollDamage(damage: number, critChance: number, rng: Rng): { amount: number; crit: boolean } {
  const crit = rng() < critChance;
  return { amount: crit ? damage * CRIT_MULT : damage, crit };
}

/** Guns need their energy cost; melee (cost 0) can always be used. */
export function canFire(weapon: Pick<WeaponDef, "energyCost">, energy: number, costMult = 1): boolean {
  return energyCost(weapon, costMult) <= energy;
}

/** Energy one shot costs after buffs: whole numbers, rounded down, never below 0. */
export function energyCost(weapon: Pick<WeaponDef, "energyCost">, costMult = 1): number {
  return Math.max(0, Math.floor(weapon.energyCost * costMult + 1e-9));
}

/** Projectiles per shot: only weapons that already fire several get the extra ones. */
export function pelletCount(count: number, extra: number): number {
  return count > 1 ? count + extra : count;
}

/**
 * Directions of one shot. One projectile lands anywhere inside the spread cone;
 * several fan out evenly across it (6 pellets over 25° and so on).
 */
export function shotAngles(aim: number, spreadDeg: number, count: number, rng: Rng): number[] {
  const spread = (spreadDeg * Math.PI) / 180;
  if (count <= 1) return [aim + (rng() - 0.5) * spread];
  const step = spread / (count - 1);
  return Array.from({ length: count }, (_, i) => aim - spread / 2 + step * i + (rng() - 0.5) * step * 0.3);
}

/** A weapon is mirrored top-to-bottom when it points left, so it never hangs upside down. */
export const isFlipped = (aim: number): boolean => Math.cos(aim) < 0;

/** Sprite origin (0-1) that puts the grip on the hand, allowing for the mirror. */
export function gripOrigin(grip: Point, frameW: number, frameH: number, flipped: boolean): Point {
  const oy = grip.y / frameH;
  return { x: grip.x / frameW, y: flipped ? 1 - oy : oy };
}

/** From the hand to a point on the in-hand art (muzzle or tip), in world pixels. */
export function gripOffset(grip: Point, point: Point, aim: number, scale: number): Point {
  const lx = (point.x - grip.x) * scale;
  const ly = (isFlipped(aim) ? -(point.y - grip.y) : point.y - grip.y) * scale;
  const c = Math.cos(aim), s = Math.sin(aim);
  return { x: lx * c - ly * s, y: lx * s + ly * c };
}

/** Smallest signed difference between two angles. */
export function angleDiff(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

/**
 * Does a shield facing `facing` (radians) and covering arcDeg stop a bullet
 * travelling along (dx, dy)? Only bullets arriving from the front arc are stopped.
 */
export function shieldBlocks(facing: number, arcDeg: number, dx: number, dy: number): boolean {
  return Math.abs(angleDiff(Math.atan2(-dy, -dx), facing)) <= (arcDeg * Math.PI) / 360;
}

/** Is a target (a circle of targetRadius) inside a swing of this reach and arc? */
export function inArc(origin: Point, aim: number, target: Point, reach: number, arcDeg: number, targetRadius = 0): boolean {
  const dx = target.x - origin.x, dy = target.y - origin.y;
  const dist = Math.hypot(dx, dy);
  if (dist > reach + targetRadius) return false;
  if (dist <= targetRadius) return true;
  // A wide target counts when its edge reaches into the arc.
  const slack = Math.asin(Math.min(1, targetRadius / dist));
  return Math.abs(angleDiff(Math.atan2(dy, dx), aim)) <= (arcDeg * Math.PI) / 360 + slack;
}

/** Distance along a ray to the first blocked point, or max when nothing is in the way. */
export function rayDistance(blocked: (x: number, y: number) => boolean, from: Point, angle: number, max: number, step = 8): number {
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let d = 0; d <= max; d += step) if (blocked(from.x + c * d, from.y + s * d)) return d;
  return max;
}

export function hasLineOfSight(blocked: (x: number, y: number) => boolean, from: Point, to: Point): boolean {
  const dist = Math.hypot(to.x - from.x, to.y - from.y);
  return rayDistance(blocked, from, Math.atan2(to.y - from.y, to.x - from.x), dist, 12) >= dist;
}

/** Index of the nearest target within range that can be seen, or -1. */
export function pickTarget(from: Point, targets: readonly Point[], maxDist: number, canSee: (target: Point) => boolean): number {
  let best = -1, bestDist = maxDist;
  targets.forEach((t, i) => {
    const d = Math.hypot(t.x - from.x, t.y - from.y);
    if (d <= bestDist && canSee(t)) { best = i; bestDist = d; }
  });
  return best;
}

/** Shortest distance from a point to the segment a-b. */
export function distToSegment(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x, vy = b.y - a.y;
  const len2 = vx * vx + vy * vy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / len2));
  return Math.hypot(p.x - (a.x + vx * t), p.y - (a.y + vy * t));
}

/** Velocity after bouncing off a wall hit while moving sideways (hitX) and/or up or down (hitY). */
export function bounce(vx: number, vy: number, hitX: boolean, hitY: boolean): Point {
  // A corner hit straight on reports neither side: send it back the way it came.
  if (!hitX && !hitY) return { x: -vx, y: -vy };
  return { x: hitX ? -vx : vx, y: hitY ? -vy : vy };
}

/** What the Nth shot of a weapon (1 = the first) carries because of its on-hit hooks. */
export interface ShotMods { mult: number; label: string | null; orbit: { hits: number; intervalMs: number; radiusPx: number } | null; sound: string | null }

export function shotMods(weapon: Pick<WeaponDef, "onHit">, shotNo: number): ShotMods {
  const out: ShotMods = { mult: 1, label: null, orbit: null, sound: null };
  for (const hook of weapon.onHit ?? []) {
    if (hook.kind === "nthShotCrit" && hook.every > 0 && shotNo % hook.every === 0) {
      out.mult *= hook.mult;
      out.label = hook.label;
      out.sound = hook.sound ?? out.sound;
    } else if (hook.kind === "orbitHits" && hook.every > 0 && shotNo % hook.every === 0) {
      out.orbit = { hits: hook.hits, intervalMs: hook.intervalMs, radiusPx: hook.radiusPx };
      out.sound = hook.sound ?? out.sound;
    }
  }
  return out;
}

/** Should this shot be paid for? Weapons with energyEvery charge only every Nth shot. */
export function chargesEnergy(weapon: Pick<WeaponDef, "energyEvery">, shotNo: number): boolean {
  const every = Math.max(1, weapon.energyEvery ?? 1);
  return shotNo % every === 0;
}
