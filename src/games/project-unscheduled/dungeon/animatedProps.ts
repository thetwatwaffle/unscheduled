/**
 * Animated and breakable props from the tiles_v2_animated atlas (see data/packs/tiles_v2_animated.md).
 * The atlas JSON says which theme each animation belongs to and which prop it replaces, so this file
 * only folds that into a theme's prop list. No Phaser here.
 */
import type { TilesetData, TilesetProp } from "../themes";

export const ANIMATED_ATLAS = "tiles.animated";
export const PARTICLES_ATLAS = "tiles.particles";
/** Animation key of an ambient particle (leaf, firefly, dust mote). */
export const ambientAnimId = (name: string): string => `ambient.${name}`;
/** Animation key of a looping prop. */
export const propAnimId = (name: string): string => `prop.${name}`;

type Box = [number, number, number, number];

/** One entry of the atlas JSON's "animationInfo" block. */
export interface AnimatedInfo {
  biome: string;
  kind: "loop" | "break" | "particles";
  fps: number;
  loop: boolean;
  /** "<theme>/<prop>" when it is an animated version of a tiles_v2 prop. */
  baseProp?: string | null;
  footprint?: [number, number];
  size: [number, number];
  collider?: Box | null;
  blocksMovement?: boolean;
  blocksBullets?: boolean;
  layer?: string;
  frames: string[];
  destroyedState?: { blocksMovement: boolean; blocksBullets: boolean; collider?: Box | null };
}

/** Bits that fly off each breakable when it breaks (frame numbers of debris_NN). */
export const DEBRIS_BITS: Record<string, number[]> = {
  crate_break: [0, 1],
  barrel_break: [2, 3, 7],
  evidence_boxes_break: [4, 5],
  powder_sacks_break: [6, 4],
  desk_break: [0, 1, 5],
};
/** How many bits fly, and for how long. */
export const DEBRIS = { min: 3, max: 6, ms: 500 } as const;

/** A theme's props with the animated atlas folded in: blinking versions, break frames, and the props only that atlas has. */
export function withAnimatedProps(themeId: string, data: TilesetData, info: Record<string, AnimatedInfo> | undefined): TilesetData {
  if (!info) return data;
  const props: Record<string, TilesetProp> = { ...data.props };
  for (const [name, a] of Object.entries(info)) {
    if (a.biome !== themeId || a.kind === "particles") continue;
    const [baseTheme, base] = (a.baseProp ?? "").split("/");
    const existing = base && baseTheme === themeId ? props[base] : undefined;
    if (a.kind === "loop") {
      if (existing && base) props[base] = { ...existing, anim: name };
      else if (!a.baseProp) {
        props[name] = {
          footprint: a.footprint ?? [1, 1], size: a.size, collider: a.collider ?? null, destructible: false,
          blocksMovement: a.blocksMovement ?? false, blocksBullets: a.blocksBullets ?? false, layer: a.layer ?? "object", anim: name,
        };
      }
    } else if (existing && base) {
      props[base] = {
        ...existing, destructible: true, breakAnim: name,
        ...(a.destroyedState ? { destroyed: { blocksMovement: a.destroyedState.blocksMovement, blocksBullets: a.destroyedState.blocksBullets, collider: a.destroyedState.collider ?? null } } : {}),
      };
    }
  }
  return { ...data, props };
}

/** Which break frame shows: _00 above half health, _01 at half or less, _02 once broken. */
export function breakFrame(anim: string, hp: number, maxHp: number): string {
  return `${anim}_${hp <= 0 ? "02" : hp <= maxHp * 0.5 ? "01" : "00"}`;
}
