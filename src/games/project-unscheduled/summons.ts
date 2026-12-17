/**
 * Summons: short-lived helpers (sea monster, demon, black cat) and the clouds
 * (smoke, gas). Sheets and frame timings come from data/roster_manifest.json;
 * how each one behaves is the entry below. No Phaser here.
 */
import { ASSET_ROOT, CHARACTER_SCALE } from "./config";
import manifest from "./data/roster_manifest.json";

export interface SummonAnim { start: number; frames: number; fps: number; loop: boolean; durations?: number[]; events?: Record<string, number> }

export interface SummonDef {
  id: string;
  key: string;
  url: string;
  frameSize: number;
  originY: number;
  scale: number;
  anims: Record<string, SummonAnim>;
  /** Animations have a direction suffix (_S, _E, _N, _W). */
  directional: boolean;
  /** Played once on arrival, in order. */
  intro: string[];
  /** Repeated until every hit has landed. */
  attack: string;
  /** Frame events of the attack animation that land a hit. */
  hitEvents: string[];
  /** Played once before it goes. */
  outro: string[];
  /** Runs from the player to the target and back (the cat) instead of appearing next to it. */
  travel?: { speed: number; run: string };
  /** How far from the target it stands, world pixels. */
  standOff: number;
}

interface RawSheet { file: string; frameSize: number; origin: { x: number; y: number }; anims: Record<string, SummonAnim> }
const raw = manifest.summons as unknown as Record<string, RawSheet>;

function summon(id: string, scale: number, rest: Pick<SummonDef, "directional" | "intro" | "attack" | "hitEvents" | "outro" | "standOff"> & { travel?: NonNullable<SummonDef["travel"]> }): SummonDef {
  const sheet = raw[id];
  if (!sheet) throw new Error(`No summon sheet for ${id}`);
  return { id, key: `summon.${id}`, url: `${ASSET_ROOT}/summons/${id}.png`, frameSize: sheet.frameSize, originY: sheet.origin.y, scale, anims: sheet.anims, ...rest };
}

export const SUMMONS: SummonDef[] = [
  summon("sea_monster", CHARACTER_SCALE, { directional: true, intro: ["emerge"], attack: "attack", hitEvents: ["impact"], outro: ["submerge"], standOff: 54 }),
  summon("demon", CHARACTER_SCALE, { directional: true, intro: ["appear"], attack: "attack", hitEvents: ["impact1", "impact2"], outro: ["vanish"], standOff: 58 }),
  summon("black_cat", CHARACTER_SCALE, { directional: true, intro: [], attack: "attack", hitEvents: ["hit"], outro: [], standOff: 34, travel: { speed: 520, run: "run" } }),
  // Clouds: start -> loop (for as long as the effect lasts) -> dissipate.
  summon("smoke_cloud", 1.0, { directional: false, intro: ["start"], attack: "loop", hitEvents: [], outro: ["dissipate"], standOff: 0 }),
  summon("gas_cloud", 1.5, { directional: false, intro: ["start"], attack: "loop", hitEvents: [], outro: ["dissipate"], standOff: 0 }),
];

export const getSummon = (id: string): SummonDef | undefined => SUMMONS.find((s) => s.id === id);

/** Animation key in the game's animation list. */
export const summonAnimId = (def: SummonDef, anim: string): string => `${def.key}:${anim}`;

/** Names of the events that fall on a frame (0-based) of an animation. */
export function eventsAt(anim: SummonAnim | undefined, frame: number): string[] {
  return Object.entries(anim?.events ?? {}).filter(([, at]) => at === frame).map(([name]) => name);
}
