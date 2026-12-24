/**
 * Playable characters. To add one: drop its sheet in the private game-assets storage area, project-unscheduled/characters/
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
 *
 * The roster-pack characters use the other layout: sequential blocks listed in
 * data/roster_manifest.json (anims[key] = {start, frames, fps, loop}); `rosterChar`
 * below reads it, so such a character needs no frame numbers here.
 *
 * The ten temporary characters (character_01 ... character_10) each have their own manifest entry on a
 * small grid: 768x512, i.e. 6 columns x 4 rows = 24 frames of 128px, one row per facing (S, N, W, E);
 * diagonals reuse a cardinal row (SE=S, SW=W, NE=E, NW=N). `sheetProblem` checks a loaded sheet against its entry at boot, so a
 * sheet of another size falls back to the placeholder instead of animating wrongly.
 *
 * Every character has a signatureWeapon (always slot 1; it cannot be dropped or
 * sold), a Space-bar skill and an optional automatic passive on its own cooldown.
 */
import { ASSET_ROOT, FRAME } from "./config";
import manifest from "./data/roster_manifest.json";
import { DIR4, DIR8, snapDir4, type Dir4, type Dir8 } from "./directions";
import type { PassiveDef } from "./passives";
import { d2WeaponIdFor } from "./weaponsAtlas";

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

/** One sheet animation given by its first frame (the roster-pack layout). */
export interface SheetBlock { start: number; frames: number; fps: number; loop: boolean }

export interface CharacterDef {
  id: string;
  name: string;
  description: string;
  sheet: { key: string; url: string; frameWidth: number; frameHeight: number; columns: number; /** Feet line, 0-1 down the frame. */ originY: number; /** Exact frame count the sheet must have, when its layout is only known by its size. */ frames?: number };
  anims: Record<AnimName, AnimDef>;
  /** Roster-pack sheets: explicit frame blocks keyed <anim>_<dir>, used instead of the slot rule. */
  blocks?: Record<string, SheetBlock>;
  stats: CharacterStats;
  /** Weapon id from weapons.ts: always the starting weapon in slot 1; it cannot be dropped or sold. */
  signatureWeapon: string;
  skill: { id: SkillId; name: string; description: string; cooldownMs: number; durationMs: number; /** How long the boost animation plays (defaults to the whole duration). */ boostMs?: number };
  /** Automatic ability on its own cooldown (separate from the skill). */
  passive?: PassiveDef;
  /** ui_v2 atlas frames; null = no drawn portrait yet, so the sheet's own standing frame is shown (see previewFrame). */
  portrait: string | null;
  hudHead: string | null;
  /** True while the weapon, skill and numbers are generic stand-ins awaiting the owner's design; the select card says so. */
  temporary?: true;
  /** Voice clips per event, e.g. hurt: ["/game/project-unscheduled/voices/kryptic/hurt_1.mp3"]. Empty = silent; missing files are ignored. */
  voices: Record<VoiceEvent, string[]>;
}

function sheet(id: string, originY: number, grid: { frameSize?: number; columns?: number; rows?: number } = {}): CharacterDef["sheet"] {
  const size = grid.frameSize ?? FRAME;
  const columns = grid.columns ?? 16;
  return { key: `char.${id}`, url: `${ASSET_ROOT}/characters/${id}.png`, frameWidth: size, frameHeight: size, columns, originY, ...(grid.rows ? { frames: columns * grid.rows } : {}) };
}

const a = (frames: AnimDef["frames"], fps: number, loop = true): AnimDef => ({ frames, fps, loop });
const noVoices = (): Record<VoiceEvent, string[]> => ({ select: [], hurt: [], kill: [], skill: [], death: [], levelClear: [], bossIntro: [] });
const art = (id: string) => ({ portrait: `hero_${id}_portrait`, hudHead: `hero_${id}_hud` });

/** Sheet, origin and animations of a roster-pack character, straight from the manifest. */
function rosterArt(id: string): Pick<CharacterDef, "sheet" | "anims" | "blocks"> {
  const entry = (manifest.characters as unknown as Record<string, { frameSize?: number; columns?: number; rows?: number; origin: { y: number }; anims: Record<string, SheetBlock> }>)[id];
  if (!entry) throw new Error(`No roster sheet for ${id}`);
  const of = (name: AnimName): AnimDef => {
    const block = entry.anims[`${name}_S`];
    return { frames: block?.frames ?? 1, fps: block?.fps ?? 8, loop: block?.loop ?? true };
  };
  return {
    sheet: sheet(id, entry.origin.y, entry),
    anims: { idle: of("idle"), run: of("run"), boost: of("boost"), hit: of("hit"), dizzy: of("dizzy"), stuck: of("stuck") },
    blocks: entry.anims,
  };
}

/** How many temporary characters there are: character_01 ... character_10. */
export const TEMP_CHARACTER_COUNT = 10;
export const tempCharacterId = (n: number): string => `character_${String(n).padStart(2, "0")}`;

/**
 * TEMPORARY PLACEHOLDER LOADOUT shared by character_01 ... character_10 until the owner designs each one:
 * the same middle-of-the-road stats as the first roster entry, the common machine gun and the plain dash, no passive.
 * These are stand-in numbers, not a design. Change them here (or per character) once names and abilities are chosen.
 */
export const TEMP_LOADOUT = {
  stats: { maxHp: 6, maxArmor: 5, maxEnergy: 260, speed: 150 },
  signatureWeapon: "smg",
  skill: { name: "Dash", description: "A short dash that nothing can hurt." },
} as const;

/** A temporary character: its own sheet and manifest entry, a placeholder name and the shared placeholder loadout. */
function tempCharacter(n: number): CharacterDef {
  const id = tempCharacterId(n);
  return {
    id, name: `Character ${String(n).padStart(2, "0")}`, description: "Temporary name. Final details to come.",
    ...rosterArt(id),
    stats: { ...TEMP_LOADOUT.stats },
    signatureWeapon: TEMP_LOADOUT.signatureWeapon,
    skill: dash(TEMP_LOADOUT.skill.name, TEMP_LOADOUT.skill.description),
    temporary: true,
    portrait: null, hudHead: null, voices: noVoices(),
  };
}

/** The three skill patterns with their default numbers; a character renames and retunes them. */
const dash = (name: string, description: string, cooldownMs = 3000, durationMs = 220): CharacterDef["skill"] => ({ id: "shadow_dash", name, description, cooldownMs, durationMs });
const twin = (name: string, description: string, cooldownMs = 12000, durationMs = 5000): CharacterDef["skill"] => ({ id: "dual_wield", name, description, cooldownMs, durationMs, boostMs: 600 });

/** Base damage of one summon hit before its multiplier. */
const SUMMON_HIT = 8;

export const CHARACTERS: CharacterDef[] = [
  {
    id: "kryptic", name: "Kryptic", description: "A cloaked phantom with a gun full of black lightning.",
    sheet: sheet("kryptic", 0.9766),
    anims: { idle: a(4, 6), run: a(8, 12), boost: a(4, 14), hit: a(2, 8, false), dizzy: a(2, 4), stuck: a(1, 1) },
    stats: { maxHp: 6, maxArmor: 5, maxEnergy: 260, speed: 150 },
    signatureWeapon: "black_lightning_gun",
    skill: dash("Shadow Dash", "A short dash that nothing can hurt."),
    passive: { kind: "summon", id: "demon", name: "Shadow Demon", description: "Every 30 s a demon hits the nearest enemy twice at 3x damage.", everyMs: 30000, firstMs: 8000, summon: "demon", hits: 2, damage: SUMMON_HIT, mult: 3, icon: { key: "summon.demon", frame: 26 }, sound: "demon_summon_boom" },
    ...art("kryptic"), voices: noVoices(),
  },
  {
    id: "provolone", name: "Professor Provolone", description: "A sturdy scientist with a very cheesy cannon.",
    sheet: sheet("provolone", 0.9766),
    anims: { idle: a(4, 6), run: a(8, 12), boost: a(8, 14), hit: a(4, 12, false), dizzy: a(8, 10), stuck: a(4, 6) },
    stats: { maxHp: 5, maxArmor: 6, maxEnergy: 280, speed: 140 },
    signatureWeapon: d2WeaponIdFor("provolone") ?? "cheese_cannon",
    skill: { id: "cheese_wall", name: "Cheese Wall", description: "Raises a wall that blocks enemy bullets for 4 seconds.", cooldownMs: 10000, durationMs: 4000, boostMs: 600 },
    ...art("provolone"), voices: noVoices(),
  },
  {
    // The id stays "rasta"; only the display name changed.
    id: "rasta", name: "JayDaRasta", description: "Laid back, tough, and gone in a puff of smoke.",
    sheet: sheet("rasta", 0.9297),
    anims: { idle: a(4, 4), run: a(8, 12), boost: a(4, 14), hit: a({ default: 4, E: 3, W: 3 }, 10, false), dizzy: a(4, 5), stuck: a(4, 6) },
    stats: { maxHp: 7, maxArmor: 4, maxEnergy: 250, speed: 145 },
    signatureWeapon: "smg",
    skill: twin("Irie Dual Wield", "Fires the current weapon twice for 5 seconds."),
    passive: { kind: "selfBuff", id: "smoke_cloud", name: "Smoke Cloud", description: "Every 30 s a smoke cloud hides him for 10 s: enemies lose their target and wander.", everyMs: 30000, firstMs: 8000, status: "smoked", durationMs: 10000, cloud: "smoke_cloud", icon: { key: "summon.smoke_cloud", frame: 8 }, sound: "smoke_cloud_poof" },
    ...art("rasta"), voices: noVoices(),
  },
  {
    id: "twat_waffler", name: "Twat Waffler", description: "The waffle in charge, with a laser that never misses.",
    ...rosterArt("twat_waffler"),
    stats: { maxHp: 6, maxArmor: 5, maxEnergy: 270, speed: 150 },
    signatureWeapon: d2WeaponIdFor("twat_waffler") ?? "waffle_laser",
    skill: dash("Waffle Roll", "A quick roll that nothing can hurt."),
    ...art("twat_waffler"), voices: noVoices(),
  },
  {
    id: "syrup", name: "S.Y.R.U.P.", description: "Slow, heavy and very, very sticky.",
    ...rosterArt("syrup"),
    stats: { maxHp: 8, maxArmor: 5, maxEnergy: 260, speed: 132 },
    signatureWeapon: d2WeaponIdFor("syrup") ?? "syrup_gun",
    skill: twin("Double Pour", "Fires the current weapon twice for 5 seconds."),
    ...art("syrup"), voices: noVoices(),
  },
  {
    id: "trs_scientist", name: "TRS Mad Scientist", description: "His plasma turns the Feds on each other.",
    ...rosterArt("trs_scientist"),
    stats: { maxHp: 5, maxArmor: 5, maxEnergy: 300, speed: 146 },
    signatureWeapon: d2WeaponIdFor("trs_scientist") ?? "plasma_gun",
    skill: dash("Lab Slide", "A short slide that nothing can hurt.", 3500),
    ...art("trs_scientist"), voices: noVoices(),
  },
  {
    id: "ghillie", name: "Ghillie", description: "A patient sniper: every 5th shot is a headshot.",
    ...rosterArt("ghillie"),
    stats: { maxHp: 5, maxArmor: 4, maxEnergy: 250, speed: 142 },
    signatureWeapon: d2WeaponIdFor("ghillie") ?? "ghillie_sniper_rifle",
    skill: dash("Bush Roll", "A roll into cover that nothing can hurt.", 4000, 240),
    ...art("ghillie"), voices: noVoices(),
  },
  {
    id: "tentacle_sorcerer", name: "Sea Monster", description: "A sorcerer of the deep with a friend below.",
    ...rosterArt("tentacle_sorcerer"),
    stats: { maxHp: 6, maxArmor: 6, maxEnergy: 280, speed: 138 },
    signatureWeapon: d2WeaponIdFor("tentacle_sorcerer") ?? "sea_water_gun",
    skill: twin("Twin Tides", "Fires the current weapon twice for 5 seconds.", 13000),
    passive: { kind: "summon", id: "sea_monster", name: "Sea Monster", description: "Every 30 s a sea monster rises by the nearest enemy and hits it for 2x damage.", everyMs: 30000, firstMs: 8000, summon: "sea_monster", hits: 1, damage: SUMMON_HIT * 2, mult: 2, icon: { key: "summon.sea_monster", frame: 2 }, sound: "sea_monster_roar" },
    ...art("tentacle_sorcerer"), voices: noVoices(),
  },
  {
    id: "rasta_ninja", name: "Rasta Ninja", description: "Fast feet, faster stars.",
    ...rosterArt("rasta_ninja"),
    stats: { maxHp: 5, maxArmor: 4, maxEnergy: 250, speed: 162 },
    signatureWeapon: d2WeaponIdFor("rasta_ninja") ?? "ninja_stars",
    skill: dash("Ninja Dash", "A short dash that nothing can hurt.", 2500),
    ...art("rasta_ninja"), voices: noVoices(),
  },
  {
    id: "labcoat", name: "Lab Girl", description: "A machine gun and a black cat with a temper.",
    ...rosterArt("labcoat"),
    stats: { maxHp: 6, maxArmor: 4, maxEnergy: 270, speed: 150 },
    signatureWeapon: "assault_rifle",
    skill: dash("Quick Step", "A quick step that nothing can hurt."),
    passive: { kind: "summon", id: "black_cat", name: "Cat Companion", description: "About every 6 s her cat runs to an enemy and hits it 3 times at 2x damage.", everyMs: 6000, firstMs: 3000, summon: "black_cat", hits: 3, damage: SUMMON_HIT / 2, mult: 2, icon: { key: "summon.black_cat", frame: 44 }, sound: "black_cat_swipe" },
    ...art("labcoat"), voices: noVoices(),
  },
  {
    id: "funky_skunky", name: "Funky Skunky", description: "A shotgun, and a smell nobody survives.",
    ...rosterArt("funky_skunky"),
    stats: { maxHp: 7, maxArmor: 5, maxEnergy: 250, speed: 144 },
    signatureWeapon: d2WeaponIdFor("funky_skunky") ?? "shotgun",
    skill: twin("Double Barrel", "Fires the current weapon twice for 5 seconds."),
    passive: { kind: "aura", id: "gas_cloud", name: "Gas Cloud", description: "Every 30 s a gas cloud poisons every enemy for 15 s.", everyMs: 30000, firstMs: 8000, status: "poisoned", durationMs: 15000, cloud: "gas_cloud", icon: { key: "summon.gas_cloud", frame: 8 }, sound: "poison_gas_hiss" },
    ...art("funky_skunky"), voices: noVoices(),
  },
  ...Array.from({ length: TEMP_CHARACTER_COUNT }, (_, i) => tempCharacter(i + 1)),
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

/**
 * The cardinal a facing is drawn as on this character's sheet. A sheet whose diagonals reuse a straight-on row
 * (the temporary characters: SE = S, SW = W, NE = E, NW = N) answers with that row, so a hit or a knock-out
 * keeps showing the side the character was already drawn facing. Other sheets snap the usual way.
 */
export function drawnDir4(def: CharacterDef, dir: Dir8): Dir4 {
  const own = def.blocks?.[`idle_${dir}`];
  if (own) for (const c of DIR4) if (c !== dir && def.blocks?.[`idle_${c}`]?.start === own.start) return c;
  return snapDir4(dir);
}

/**
 * The animation to play for a character, animation and facing. Same as animKey, except that
 * facings sharing one sheet row answer with one key (so turning between them never restarts the walk),
 * 4-way animations follow drawnDir4, and a missing animation falls back to idle, then to null (hold a still frame).
 */
export function playKey(def: CharacterDef, anim: AnimName, dir: Dir8): string | null {
  if (!def.blocks) return animKey(def.id, anim, dir);
  const eight = EIGHT_WAY.includes(anim);
  const d = eight ? dir : drawnDir4(def, dir);
  const block = def.blocks[`${anim}_${d}`];
  if (!block) return anim === "idle" ? null : playKey(def, "idle", dir);
  const dirs: readonly (Dir8 | Dir4)[] = eight ? DIR8 : DIR4;
  const first = dirs.find((o) => { const b = def.blocks?.[`${anim}_${o}`]; return b !== undefined && b.start === block.start && b.frames === block.frames; });
  return `${def.id}:${anim}_${first ?? d}`;
}

/** The sheet frame that shows the character standing and facing the player: used for select cards and the HUD head when there is no drawn portrait. */
export function previewFrame(def: CharacterDef): number {
  return def.blocks ? (def.blocks["idle_S"]?.start ?? 0) : SLOT_BASE.idle * SLOT_FRAMES;
}

/** Why a loaded sheet of this pixel size cannot be this character's sheet, or null when it fits. */
export function sheetProblem(def: CharacterDef, width: number, height: number): string | null {
  const { frameWidth, frameHeight, columns } = def.sheet;
  const where = `${def.sheet.url} is ${width}x${height}`;
  if (width !== frameWidth * columns) return `${where}: expected ${frameWidth * columns} wide (${columns} frames of ${frameWidth}px)`;
  if (height % frameHeight !== 0) return `${where}: height is not a whole number of ${frameHeight}px rows`;
  const have = columns * (height / frameHeight);
  const need = Math.max(...buildAnimSpecs(def).map((s) => s.end)) + 1;
  if (def.sheet.frames !== undefined && have !== def.sheet.frames) return `${where}: expected ${frameWidth * columns}x${(def.sheet.frames / columns) * frameHeight} (${def.sheet.frames} frames), found ${have} frames`;
  if (have < need) return `${where}: needs ${need} frames, found ${have}`;
  return null;
}

export interface AnimSpec { key: string; start: number; end: number; fps: number; loop: boolean }

/** Every animation of a character, resolved to sheet frame ranges: by its manifest blocks, else by the slot rule. */
export function buildAnimSpecs(def: CharacterDef): AnimSpec[] {
  const specs: AnimSpec[] = [];
  for (const name of ANIM_NAMES) {
    const anim = def.anims[name];
    const dirs: readonly (Dir8 | Dir4)[] = EIGHT_WAY.includes(name) ? DIR8 : DIR4;
    dirs.forEach((dir, i) => {
      const key = `${def.id}:${name}_${dir}`;
      const block = def.blocks?.[`${name}_${dir}`];
      if (def.blocks) {
        if (block) specs.push({ key, start: block.start, end: block.start + block.frames - 1, fps: block.fps, loop: block.loop });
        return;
      }
      const frames = typeof anim.frames === "number" ? anim.frames : (anim.frames[dir as Dir4] ?? anim.frames.default);
      const start = (SLOT_BASE[name] + i) * SLOT_FRAMES;
      specs.push({ key, start, end: start + Math.min(frames, SLOT_FRAMES) - 1, fps: anim.fps, loop: anim.loop });
    });
  }
  return specs;
}
