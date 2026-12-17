/**
 * Playable characters. Each sheet is a row of 256px right-facing frames.
 * Every direction of an animation uses that same range; the player flips
 * horizontally when moving or aiming left. Frame 0 is always idle, and it is
 * also the character-select preview and the HUD portrait.
 *
 * An unknown saved id (the previous roster included) resolves to Waffle.
 */
import { ASSET_ROOT } from "./config";
import { DIR4, DIR8, snapDir4, type Dir4, type Dir8 } from "./directions";
import type { PassiveDef } from "./passives";

export type AnimName = "idle" | "run" | "boost" | "hit" | "dizzy" | "stuck";
export const ANIM_NAMES: readonly AnimName[] = ["idle", "run", "boost", "hit", "dizzy", "stuck"];

/** Animations stored for all 8 directions; the rest have only S/E/N/W keys. */
const EIGHT_WAY: readonly AnimName[] = ["idle", "run", "boost"];

export interface AnimDef {
  frames: number;
  fps: number;
  loop: boolean;
}

export type VoiceEvent = "select" | "hurt" | "kill" | "skill" | "death" | "levelClear" | "bossIntro";
export const VOICE_EVENTS: readonly VoiceEvent[] = ["select", "hurt", "kill", "skill", "death", "levelClear", "bossIntro"];

export interface CharacterStats {
  maxHp: number;
  maxArmor: number;
  maxEnergy: number;
  /** Top speed in world pixels per second. */
  speed: number;
}

/** The three skill patterns: a dash nothing can hurt, a wall that stops bullets, and firing twice. */
export type SkillId = "shadow_dash" | "cheese_wall" | "dual_wield";

/** One strip of right-facing frames. */
export interface SheetBlock { start: number; frames: number; fps: number; loop: boolean }

export interface CharacterDef {
  id: string;
  name: string;
  description: string;
  sheet: { key: string; url: string; frameWidth: number; frameHeight: number; columns: number; /** Feet line, 0-1 down the frame. */ originY: number };
  anims: Record<AnimName, AnimDef>;
  /** Right-facing frame ranges. Every direction of an animation plays this block. */
  side: Record<AnimName, SheetBlock>;
  /** Drawn facing right, and mirrored when the horizontal facing is left. */
  sideView: true;
  stats: CharacterStats;
  /** Weapon id from weapons.ts: always the starting weapon in slot 1; it cannot be dropped or sold. */
  signatureWeapon: string;
  skill: { id: SkillId; name: string; description: string; cooldownMs: number; durationMs: number; /** How long the boost animation plays (defaults to the whole duration). */ boostMs?: number };
  /** Automatic ability on its own cooldown (separate from the skill). */
  passive?: PassiveDef;
  /** Texture key of the idle frame, used by the character card and the HUD head. */
  portrait: string;
  hudHead: string;
  voices: Record<VoiceEvent, string[]>;
}

const CELL = 256;
/** localStorage key for the last picked character. Old roster ids stored here fall back to Waffle. */
export const SAVED_CHARACTER_KEY = "project-unscheduled:character";
export const DEFAULT_CHARACTER_ID = "waffle";

const FACE_LEFT: ReadonlySet<string> = new Set(["W", "NW", "SW"]);
const FACE_RIGHT: ReadonlySet<string> = new Set(["E", "NE", "SE"]);

/** Horizontal facing for a side-view sheet. North and south keep the previous side. */
export function sideFacingLeft(dir: Dir8, wasLeft: boolean): boolean {
  if (FACE_LEFT.has(dir)) return true;
  if (FACE_RIGHT.has(dir)) return false;
  return wasLeft;
}

function sheet(id: string, columns: number, originY: number): CharacterDef["sheet"] {
  return { key: `char.${id}`, url: `${ASSET_ROOT}/characters/${id}.png`, frameWidth: CELL, frameHeight: CELL, columns, originY };
}

const noVoices = (): Record<VoiceEvent, string[]> => ({ select: [], hurt: [], kill: [], skill: [], death: [], levelClear: [], bossIntro: [] });

function sideArt(blocks: Record<AnimName, SheetBlock>): Pick<CharacterDef, "anims" | "side" | "sideView"> {
  const anims = {} as Record<AnimName, AnimDef>;
  for (const name of ANIM_NAMES) {
    const block = blocks[name];
    anims[name] = { frames: block.frames, fps: block.fps, loop: block.loop };
  }
  return { anims, side: blocks, sideView: true };
}

const block = (start: number, frames: number, fps: number, loop = true): SheetBlock => ({ start, frames, fps, loop });

/** Waffle Dash six-pose order, with the run and boost poses mirrored for the second step. */
const waffleSide = sideArt({
  idle: block(0, 1, 6),
  run: block(1, 2, 10),
  boost: block(3, 2, 12),
  stuck: block(5, 1, 6),
  dizzy: block(6, 1, 6),
  hit: block(7, 1, 8, false),
});

/** Crusader's seven-pose strip, and Cheese rendered in the same order: idle, run_a, run_b, boost, stuck, dizzy, hit. */
const sevenSide = sideArt({
  idle: block(0, 1, 6),
  run: block(1, 2, 10),
  boost: block(3, 1, 12),
  stuck: block(4, 1, 6),
  dizzy: block(5, 1, 6),
  hit: block(6, 1, 8, false),
});

const dash = (name: string, description: string, cooldownMs = 3000, durationMs = 220): CharacterDef["skill"] => ({ id: "shadow_dash", name, description, cooldownMs, durationMs });

export const CHARACTERS: CharacterDef[] = [
  {
    id: "waffle", name: "Waffle", description: "The waffle scientist, with a laser that jumps to one more target.",
    sheet: sheet("waffle", 8, 246 / CELL),
    ...waffleSide,
    stats: { maxHp: 6, maxArmor: 5, maxEnergy: 270, speed: 152 },
    signatureWeapon: "waffle_laser",
    skill: dash("Waffle Roll", "A quick roll that nothing can hurt."),
    portrait: "char.waffle", hudHead: "char.waffle", voices: noVoices(),
  },
  {
    id: "cheese", name: "Cheese", description: "Professor Provolone. The cannon gums enemies up, and a wall stops their shots.",
    sheet: sheet("cheese", 7, 244 / CELL),
    ...sevenSide,
    stats: { maxHp: 5, maxArmor: 6, maxEnergy: 280, speed: 140 },
    signatureWeapon: "cheese_cannon",
    skill: { id: "cheese_wall", name: "Cheese Wall", description: "Raises a wall that blocks enemy bullets for 4 seconds.", cooldownMs: 10000, durationMs: 4000, boostMs: 600 },
    portrait: "char.cheese", hudHead: "char.cheese", voices: noVoices(),
  },
  {
    id: "crusader", name: "Crusader", description: "Sword, shield and a white cross. A short charge nothing can touch.",
    sheet: sheet("crusader", 7, 246 / CELL),
    ...sevenSide,
    stats: { maxHp: 7, maxArmor: 6, maxEnergy: 260, speed: 136 },
    signatureWeapon: "katana",
    skill: dash("Shield Charge", "A short charge that nothing can hurt.", 2800, 240),
    portrait: "char.crusader", hudHead: "char.crusader", voices: noVoices(),
  },
];

/** A playable id, or Waffle when the saved value is missing or from the old roster. */
export function resolveCharacterId(id: unknown): string {
  return typeof id === "string" && CHARACTERS.some((c) => c.id === id) ? id : DEFAULT_CHARACTER_ID;
}

export function getCharacter(id: string): CharacterDef {
  const found = CHARACTERS.find((c) => c.id === resolveCharacterId(id));
  if (!found) throw new Error("No characters registered");
  return found;
}

export function readSavedCharacterId(): string {
  try {
    return resolveCharacterId(window.localStorage.getItem(SAVED_CHARACTER_KEY));
  } catch {
    return DEFAULT_CHARACTER_ID;
  }
}

/** Stores the resolved id, so an old roster id is replaced with Waffle. */
export function rememberCharacterId(id: string): void {
  try {
    window.localStorage.setItem(SAVED_CHARACTER_KEY, resolveCharacterId(id));
  } catch {
    /* private mode: the pick still works for this visit */
  }
}

/** Animation key for a character, animation and facing (diagonals snap for 4-way anims). */
export function animKey(characterId: string, anim: AnimName, dir: Dir8): string {
  const d = EIGHT_WAY.includes(anim) ? dir : snapDir4(dir);
  return `${characterId}:${anim}_${d}`;
}

export interface AnimSpec { key: string; start: number; end: number; fps: number; loop: boolean }

/** Every animation of a character. Side-view sheets repeat one right-facing range for each direction. */
export function buildAnimSpecs(def: CharacterDef): AnimSpec[] {
  const specs: AnimSpec[] = [];
  for (const name of ANIM_NAMES) {
    const block = def.side[name];
    const dirs: readonly (Dir8 | Dir4)[] = EIGHT_WAY.includes(name) ? DIR8 : DIR4;
    for (const dir of dirs) {
      specs.push({
        key: `${def.id}:${name}_${dir}`,
        start: block.start,
        end: block.start + block.frames - 1,
        fps: block.fps,
        loop: block.loop,
      });
    }
  }
  return specs;
}
