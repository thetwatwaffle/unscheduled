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
 * Every current character uses a 768x512 sheet: 6 columns x 4 rows = 24 frames of 128px,
 * one row per facing (S, N, W, E); diagonals reuse a cardinal row (SE=S, SW=W, NE=E, NW=N).
 * `sheetProblem` checks a loaded sheet against its entry at boot, so a sheet of another size
 * falls back to the placeholder instead of animating wrongly.
 *
 * Every character has a signatureWeapon (always slot 1; it cannot be dropped or
 * sold), a Space-bar skill and an optional automatic passive on its own cooldown.
 */
import { ASSET_ROOT, FRAME } from "./config";
import manifest from "./data/roster_manifest.json";
import { DIR4, DIR8, snapDir4, type Dir4, type Dir8 } from "./directions";
import type { PassiveDef } from "./passives";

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
  /** Voice clips per event, e.g. hurt: ["/game/project-unscheduled/voices/bambi_bacon/hurt_1.mp3"]. Empty = silent; missing files are ignored. */
  voices: Record<VoiceEvent, string[]>;
}

function sheet(id: string, originY: number, grid: { frameSize?: number; columns?: number; rows?: number } = {}): CharacterDef["sheet"] {
  const size = grid.frameSize ?? FRAME;
  const columns = grid.columns ?? 16;
  return { key: `char.${id}`, url: `${ASSET_ROOT}/characters/${id}.png`, frameWidth: size, frameHeight: size, columns, originY, ...(grid.rows ? { frames: columns * grid.rows } : {}) };
}

const noVoices = (): Record<VoiceEvent, string[]> => ({ select: [], hurt: [], kill: [], skill: [], death: [], levelClear: [], bossIntro: [] });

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

/** The three skill patterns with their default numbers; a character renames and retunes them. */
const dash = (name: string, description: string, cooldownMs = 3000, durationMs = 220): CharacterDef["skill"] => ({ id: "shadow_dash", name, description, cooldownMs, durationMs });
const twin = (name: string, description: string, cooldownMs = 12000, durationMs = 5000): CharacterDef["skill"] => ({ id: "dual_wield", name, description, cooldownMs, durationMs, boostMs: 600 });
const wall = (name: string, description: string, cooldownMs = 10000, durationMs = 4000): CharacterDef["skill"] => ({ id: "cheese_wall", name, description, cooldownMs, durationMs, boostMs: 600 });

/** Base damage of one summon hit before its multiplier. */
const SUMMON_HIT = 8;

/** First roster entry: unknown or retired saved ids fall back here. */
export const DEFAULT_CHARACTER_ID = "bambi_bacon";

/**
 * Retired roster ids from earlier builds. A saved or carried id that is no longer
 * playable maps to the replacement (or the default) so character select and a run never crash.
 */
export const LEGACY_CHARACTER_IDS: Record<string, string> = {
  labcoat: "bambi_bacon",
  twat_waffler: "labcoat_waffle",
  rasta_ninja: "sunnyside_shinobi",
  kryptic: DEFAULT_CHARACTER_ID,
  provolone: DEFAULT_CHARACTER_ID,
  rasta: DEFAULT_CHARACTER_ID,
  trs_scientist: DEFAULT_CHARACTER_ID,
  ghillie: DEFAULT_CHARACTER_ID,
  tentacle_sorcerer: DEFAULT_CHARACTER_ID,
  funky_skunky: DEFAULT_CHARACTER_ID,
  character_01: DEFAULT_CHARACTER_ID,
  character_02: DEFAULT_CHARACTER_ID,
  character_03: DEFAULT_CHARACTER_ID,
  character_04: DEFAULT_CHARACTER_ID,
  character_05: DEFAULT_CHARACTER_ID,
  character_06: DEFAULT_CHARACTER_ID,
  character_07: DEFAULT_CHARACTER_ID,
  character_08: DEFAULT_CHARACTER_ID,
  character_09: DEFAULT_CHARACTER_ID,
  character_10: DEFAULT_CHARACTER_ID,
};

export const CHARACTERS: CharacterDef[] = [
  {
    id: "bambi_bacon", name: "Bambi Bacon", description: "A bacon strip in boots, with a machine gun and a black cat with a temper.",
    ...rosterArt("bambi_bacon"),
    stats: { maxHp: 6, maxArmor: 4, maxEnergy: 270, speed: 150 },
    signatureWeapon: "bambi_bacon",
    skill: dash("Quick Step", "A quick step that nothing can hurt."),
    passive: { kind: "summon", id: "black_cat", name: "Cat Companion", description: "About every 6 s her cat runs to an enemy and hits it 3 times at 2x damage.", everyMs: 6000, firstMs: 3000, summon: "black_cat", hits: 3, damage: SUMMON_HIT / 2, mult: 2, icon: { key: "summon.black_cat", frame: 44 }, sound: "black_cat_swipe" },
    portrait: null, hudHead: null, voices: noVoices(),
  },
  {
    id: "labcoat_waffle", name: "Lab-Coat Waffle", description: "The waffle in charge, with a laser that never misses.",
    ...rosterArt("labcoat_waffle"),
    stats: { maxHp: 6, maxArmor: 5, maxEnergy: 270, speed: 150 },
    signatureWeapon: "labcoat_waffle",
    skill: dash("Waffle Roll", "A quick roll that nothing can hurt."),
    portrait: null, hudHead: null, voices: noVoices(),
  },
  {
    // The id stays "syrup"; only the sheet and kit stay with the new 6x4 art.
    id: "syrup", name: "S.Y.R.U.P.", description: "Slow, heavy and very, very sticky.",
    ...rosterArt("syrup"),
    stats: { maxHp: 8, maxArmor: 5, maxEnergy: 260, speed: 132 },
    signatureWeapon: "syrup",
    skill: twin("Double Pour", "Fires the current weapon twice for 5 seconds."),
    portrait: null, hudHead: null, voices: noVoices(),
  },
  {
    id: "margaret_mozzarella", name: "Margaret Mozzarella", description: "A sturdy cheese mage with a very melty cannon.",
    ...rosterArt("margaret_mozzarella"),
    stats: { maxHp: 5, maxArmor: 6, maxEnergy: 280, speed: 140 },
    signatureWeapon: "margaret_mozzarella",
    skill: wall("Mozzarella Wall", "Raises a wall that blocks enemy bullets for 4 seconds."),
    portrait: null, hudHead: null, voices: noVoices(),
  },
  {
    id: "cinnamon_roll_randy", name: "Cinnamon Roll Randy", description: "A patient archer: every shot sticks, and he rolls out of trouble.",
    ...rosterArt("cinnamon_roll_randy"),
    stats: { maxHp: 5, maxArmor: 4, maxEnergy: 250, speed: 148 },
    signatureWeapon: "cinnamon_roll_randy",
    skill: dash("Cinnamon Roll", "A roll into cover that nothing can hurt.", 4000, 240),
    portrait: null, hudHead: null, voices: noVoices(),
  },
  {
    id: "milk_wizard", name: "Milk Wizard", description: "Slams a spoon staff and calls a milk monster to fight beside him.",
    ...rosterArt("milk_wizard"),
    stats: { maxHp: 6, maxArmor: 6, maxEnergy: 280, speed: 138 },
    signatureWeapon: "milk_wizard",
    skill: dash("Staff Slam", "A slam-dash that nothing can hurt.", 3500),
    passive: { kind: "summon", id: "milk_monster", name: "Milk Monster", description: "Every 30 s a milk monster rises by the nearest enemy and fights for 15 seconds.", everyMs: 30000, firstMs: 8000, durationMs: 15000, summon: "sea_monster", hits: 1, damage: SUMMON_HIT * 2, mult: 2, icon: { key: "summon.sea_monster", frame: 2 }, sound: "sea_monster_roar" },
    portrait: null, hudHead: null, voices: noVoices(),
  },
  {
    id: "brewmaster_joe", name: "Brewmaster Joe", description: "A walking coffee mug with a shotgun and a second cup ready.",
    ...rosterArt("brewmaster_joe"),
    stats: { maxHp: 7, maxArmor: 5, maxEnergy: 260, speed: 142 },
    signatureWeapon: "brewmaster_joe",
    skill: twin("Double Shot", "Fires the current weapon twice for 5 seconds."),
    portrait: null, hudHead: null, voices: noVoices(),
  },
  {
    id: "sunnyside_shinobi", name: "Sunny-Side Shinobi", description: "Fast feet, faster stars, gone in a puff of smoke.",
    ...rosterArt("sunnyside_shinobi"),
    stats: { maxHp: 5, maxArmor: 4, maxEnergy: 250, speed: 162 },
    signatureWeapon: "sunnyside_shinobi",
    skill: dash("Ninja Dash", "A short dash that nothing can hurt.", 2500),
    passive: { kind: "selfBuff", id: "smoke_cloud", name: "Smoke Cloud", description: "Every 30 s a smoke cloud hides him for 10 s: enemies lose their target and wander.", everyMs: 30000, firstMs: 8000, status: "smoked", durationMs: 10000, cloud: "smoke_cloud", icon: { key: "summon.smoke_cloud", frame: 8 }, sound: "smoke_cloud_poof" },
    portrait: null, hudHead: null, voices: noVoices(),
  },
];

/** Turns a saved, carried or empty character id into a playable roster id. */
export function resolveCharacterId(id: string): string {
  if (CHARACTERS.some((c) => c.id === id)) return id;
  return LEGACY_CHARACTER_IDS[id] ?? DEFAULT_CHARACTER_ID;
}

export function getCharacter(id: string): CharacterDef {
  const found = CHARACTERS.find((c) => c.id === resolveCharacterId(id)) ?? CHARACTERS[0];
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
 * (SE = S, SW = W, NE = E, NW = N) answers with that row, so a hit or a knock-out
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
