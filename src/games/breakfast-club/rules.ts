/** The game's rules as plain functions, so they can be tested without a screen. */
import type { Point, RunResult, Weapon, WeaponId } from "./types";
import { WEAPONS } from "./roster";

export const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
/** Smallest signed turn from b to a. */
export const angDiff = (a: number, b: number): number =>
  Math.atan2(Math.sin(a - b), Math.cos(a - b));
/** Screen angle -> one of eight directions: S SE E NE N NW W SW. */
export const dir8 = (a: number): number => (((2 - Math.round(a / (Math.PI / 4))) % 8) + 8) % 8;

/** Armor takes a hit first; what is left comes off health. */
export function takeHit(hp: number, armor: number, damage: number): { hp: number; armor: number } {
  const soaked = Math.min(armor, damage);
  return { hp: Math.max(0, hp - (damage - soaked)), armor: armor - soaked };
}
export const canAttack = (energy: number, weapon: Pick<Weapon, "cost">): boolean =>
  energy >= weapon.cost;

/** The enemies a bouncing shot jumps to: the closest others in range, never the one just hit. */
export function bounceTargets<T extends Point & { dead: boolean }>(
  from: T,
  all: readonly T[],
  range: number,
  count: number,
  sees: (a: T, b: T) => boolean = () => true,
): T[] {
  return all
    .filter((q) => q !== from && !q.dead && dist(q, from) < range && sees(from, q))
    .sort((a, b) => dist(a, from) - dist(b, from))
    .slice(0, count);
}
/** Is a point inside a sword swing? Anything touching the hero always counts. */
export function inSwing(
  hero: Point,
  aim: number,
  reach: number,
  arcDeg: number,
  target: Point,
  radius: number,
): boolean {
  const d = dist(hero, target);
  if (d >= reach + radius) return false;
  if (d < 9) return true;
  const a = Math.atan2(target.y - hero.y, target.x - hero.x);
  return Math.abs(angDiff(a, aim)) < (arcDeg * Math.PI) / 360;
}
/** Which weapon picture to show: resting, winding up, or just fired. */
export function weaponFrame(
  weapon: Pick<Weapon, "frames" | "chargeMs">,
  now: number,
  chargeStart: number | null,
  shotAt: number,
): number {
  const f = weapon.frames;
  if (!f) return 0;
  if (chargeStart !== null && f.charge && weapon.chargeMs) {
    const i = Math.floor(((now - chargeStart) / weapon.chargeMs) * f.charge.length);
    return f.charge[Math.max(0, Math.min(f.charge.length - 1, i))] ?? 0;
  }
  const i = f.fireMs.findIndex((ms) => now - shotAt < ms);
  return i < 0 ? 0 : (f.fire[i] ?? 0);
}
/** Toasters never drop a weapon the hero already carries. */
export const lootPool = (carried: readonly WeaponId[]): Weapon[] =>
  WEAPONS.filter((w) => !carried.includes(w.id));

/** One point a second under ten minutes, plus coins, defeated enemies and a bonus for finishing. */
export function scoreRun(run: Omit<RunResult, "score" | "heroId">): number {
  const pace = run.won ? Math.max(0, 600 - Math.floor(run.timeMs / 1000)) : 0;
  return run.coins * 10 + run.defeated * 50 + (run.won ? 500 : 0) + pace;
}
/**
 * Camera scroll that lands level pixels exactly on screen pixels. Rounding to whole level pixels
 * instead makes the whole picture judder while running.
 */
export function snapScroll(centre: number, viewSize: number, zoom: number): number {
  const half = (viewSize / 2) * (zoom - 1);
  return (Math.round((centre - viewSize / 2) * zoom + half) - half) / zoom;
}
