/**
 * Playable characters. To add one: drop its sheet in public/game/project-unscheduled/characters/
 * and append an entry to CHARACTERS. Nothing else needs to change.
 *
 * SHEET LAYOUT (same for every character): 128x128 frames, 16 columns.
 * The sheet is split into "slots" of 8 frames. Slot order:
 *   0-7    idle  S, SE, E, NE, N, NW, W, SW
 *   8-15   run   (same 8 directions)
 *   16-23  boost (same 8 directions)
 *   24-27  hit   S, E, N, W
 *   28-31  dizzy S, E, N, W
 *   32-35  stuck S, E, N, W
 * An animation starts at frame slot*8 and uses only the first N frames of its slot.
 */
import { ASSET_ROOT, FRAME } from "./config";
import { DIR4, DIR8, snapDir4, type Dir4, type Dir8 } from "./directions";

export type AnimName = "idle" | "run" | "boost" | "hit" | "dizzy" | "stuck";
export const ANIM_NAMES: readonly AnimName[] = ["idle", "run", "boost", "hit", "dizzy", "stuck"];

/** Animations drawn in all 8 directions; the rest have only S/E/N/W. */
const EIGHT_WAY: readonly AnimName[] = ["idle", "run", "boost"];
const SLOT_BASE: Record<AnimName, number> = { idle: 0, run: 8, boost: 16, hit: 24, dizzy: 28, stuck: 32 };
const SLOT_FRAMES = 8;

export interface AnimDef {
  /** Frames used from the slot. A per-direction map overrides the default for S/E/N/W anims. */
  frames: number | ({ default: number } & Partial<Record<Dir4, number>>);
  fps: number;
  loop: boolean;
}

export type VoiceEvent = "select" | "hurt" | "kill" | "skill" | "death" | "levelClear" | "bossIntro";

export interface CharacterStats {
  maxHp: number;
  maxArmor: number;
  maxEnergy: number;
  /** Top speed in world pixels per second. */
  speed: number;
}

export type SkillId = "shadow_dash" | "cheese_wall" | "dual_wield";

export interface CharacterDef {
  id: string;
  name: string;
  description: string;
  sheet: { key: string; url: string; frameWidth: number; frameHeight: number; columns: number; /** Feet line, 0-1 down the frame. */ originY: number };
  anims: Record<AnimName, AnimDef>;
  stats: CharacterStats;
  /** Weapon id from weapons.ts. */
  startingWeapon: string;
  skill: { id: SkillId; name: string; description: string; cooldownMs: number; durationMs: number; /** How long the boost animation plays (defaults to the whole duration). */ boostMs?: number };
  /** Optional voice clips, e.g. { hurt: ["/game/project-unscheduled/voices/kryptic/hurt_1.mp3"] }. Missing files are ignored. */
  voices?: Partial<Record<VoiceEvent, string[]>>;
}

function sheet(id: string, originY: number): CharacterDef["sheet"] {
  return { key: `char.${id}`, url: `${ASSET_ROOT}/characters/${id}.png`, frameWidth: FRAME, frameHeight: FRAME, columns: 16, originY };
}

const a = (frames: AnimDef["frames"], fps: number, loop = true): AnimDef => ({ frames, fps, loop });

export const CHARACTERS: CharacterDef[] = [
  {
    id: "kryptic",
    name: "Kryptic",
    description: "A cloaked phantom who slips through danger.",
    sheet: sheet("kryptic", 0.9766),
    anims: { idle: a(4, 6), run: a(8, 12), boost: a(4, 14), hit: a(2, 8, false), dizzy: a(2, 4), stuck: a(1, 1) },
    stats: { maxHp: 6, maxArmor: 5, maxEnergy: 180, speed: 150 },
    startingWeapon: "pistol",
    skill: { id: "shadow_dash", name: "Shadow Dash", description: "A short dash that nothing can hurt.", cooldownMs: 3000, durationMs: 220 },
    voices: {},
  },
  {
    id: "provolone",
    name: "Professor Provolone",
    description: "A sturdy scientist with a cheesy defence.",
    sheet: sheet("provolone", 0.9766),
    anims: { idle: a(4, 6), run: a(8, 12), boost: a(8, 14), hit: a(4, 12, false), dizzy: a(8, 10), stuck: a(4, 6) },
    stats: { maxHp: 5, maxArmor: 6, maxEnergy: 220, speed: 140 },
    startingWeapon: "bubble_gun",
    skill: { id: "cheese_wall", name: "Cheese Wall", description: "Raises a wall that blocks enemy bullets for 4 seconds.", cooldownMs: 10000, durationMs: 4000, boostMs: 600 },
    voices: {},
  },
  {
    id: "rasta",
    name: "Rasta",
    description: "Laid back, tough, and twice as loud.",
    sheet: sheet("rasta", 0.9297),
    anims: { idle: a(4, 4), run: a(8, 12), boost: a(4, 14), hit: a({ default: 4, E: 3, W: 3 }, 10, false), dizzy: a(4, 5), stuck: a(4, 6) },
    stats: { maxHp: 7, maxArmor: 4, maxEnergy: 160, speed: 145 },
    startingWeapon: "smg",
    skill: { id: "dual_wield", name: "Irie Dual Wield", description: "Fires the current weapon twice for 5 seconds.", cooldownMs: 12000, durationMs: 5000, boostMs: 600 },
    voices: {},
  },
];

export function getCharacter(id: string): CharacterDef {
  const found = CHARACTERS.find((c) => c.id === id) ?? CHARACTERS[0];
  if (!found) throw new Error("No characters registered");
  return found;
}

/** Animation key for a character, animation and facing (diagonals snap for 4-way anims). */
export function animKey(characterId: string, anim: AnimName, dir: Dir8): string {
  const d = EIGHT_WAY.includes(anim) ? dir : snapDir4(dir);
  return `${characterId}:${anim}_${d}`;
}

export interface AnimSpec { key: string; start: number; end: number; fps: number; loop: boolean }

/** Every animation of a character, resolved to sheet frame ranges by the slot rule. */
export function buildAnimSpecs(def: CharacterDef): AnimSpec[] {
  const specs: AnimSpec[] = [];
  for (const name of ANIM_NAMES) {
    const anim = def.anims[name];
    const dirs: readonly (Dir8 | Dir4)[] = EIGHT_WAY.includes(name) ? DIR8 : DIR4;
    dirs.forEach((dir, i) => {
      const frames = typeof anim.frames === "number" ? anim.frames : (anim.frames[dir as Dir4] ?? anim.frames.default);
      const start = (SLOT_BASE[name] + i) * SLOT_FRAMES;
      specs.push({ key: `${def.id}:${name}_${dir}`, start, end: start + Math.min(frames, SLOT_FRAMES) - 1, fps: anim.fps, loop: anim.loop });
    });
  }
  return specs;
}
