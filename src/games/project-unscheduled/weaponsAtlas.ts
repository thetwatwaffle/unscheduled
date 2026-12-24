/**
 * D2's signature-weapon atlas. Every frame of one strip shares a size and pivot;
 * frame 0 is idle. The Spoon Staff and Cinnamon Bow are stored vertically.
 */
import weaponsAtlas from "./assets/weapons/weapons_atlas.json";
import weaponsAtlasUrl from "./assets/weapons/weapons_atlas.png";

export interface WeaponAtlasFrame {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CinnamonArrowFrames {
  hero: string;
  right: string;
  left: string;
  up: string;
  down: string;
  flight: string[];
  impact: string[];
}

export interface WeaponAtlasEntry {
  name: string;
  frames: string[];
  dualWield: boolean;
  style: string;
  offhandFrame?: string;
  animation?: string[];
  mainAnimation?: string[];
  offhandAnimation?: string[];
  arrowFrames?: CinnamonArrowFrames;
}

export const WEAPONS_ATLAS_KEY = "weapons.signature.d2";
export const WEAPONS_ATLAS_URL = weaponsAtlasUrl;
export const WEAPON_ATLAS_FRAMES = weaponsAtlas.frames as Record<string, WeaponAtlasFrame>;
export const WEAPON_ATLAS_ENTRIES = weaponsAtlas.weapons as Record<string, WeaponAtlasEntry>;

/** How long each upgraded attack strip stays on screen. */
export const WEAPON_ATTACK_MS: Record<string, number> = {
  milk_wizard: 520,
  bambi_bacon: 300,
  cinnamon_roll_randy: 560,
  sunnyside_shinobi: 240,
};

export const CINNAMON_FLIGHT_FRAME_MS = 55;
export const CINNAMON_IMPACT_FRAME_MS = 50;
export const CINNAMON_IMPACT_MS = CINNAMON_IMPACT_FRAME_MS * 4;

/** Live roster ids that stand in for D2's character keys. */
export const D2_CHARACTER_ALIAS: Record<string, string> = {
  labcoat_waffle: "labcoat_waffle",
  twat_waffler: "labcoat_waffle",
  syrup: "syrup",
  milk_wizard: "milk_wizard",
  tentacle_sorcerer: "milk_wizard",
  cinnamon_roll_randy: "cinnamon_roll_randy",
  trs_scientist: "cinnamon_roll_randy",
  bambi_bacon: "bambi_bacon",
  ghillie: "bambi_bacon",
  brewmaster_joe: "brewmaster_joe",
  funky_skunky: "brewmaster_joe",
  margaret_mozzarella: "margaret_mozzarella",
  provolone: "margaret_mozzarella",
  sunnyside_shinobi: "sunnyside_shinobi",
  rasta_ninja: "sunnyside_shinobi",
};

export function d2WeaponIdFor(characterId: string): string | undefined {
  const key = D2_CHARACTER_ALIAS[characterId];
  return key && WEAPON_ATLAS_ENTRIES[key] ? key : undefined;
}

export function weaponAtlasFrame(name: string): WeaponAtlasFrame | undefined {
  return WEAPON_ATLAS_FRAMES[name];
}

/**
 * Spoon Staff is drawn bowl-down, so a negative quarter turn points the bowl
 * along the aim. Cinnamon Bow is already upright with the stave curving right
 * and the string on the left, which is perpendicular to a rightward aim.
 */
export function weaponHoldOffset(characterId: string): number {
  const key = D2_CHARACTER_ALIAS[characterId] ?? characterId;
  if (key === "milk_wizard") return -Math.PI / 2;
  return 0;
}

/** Vertical staff and bow keep their own facing; FlipY would reverse the bowl or the stave. */
export function weaponKeepsUpright(characterId: string): boolean {
  const key = D2_CHARACTER_ALIAS[characterId] ?? characterId;
  return key === "milk_wizard" || key === "cinnamon_roll_randy";
}

export const WEAPON_NEON: Record<string, number> = {
  labcoat_waffle: 0xffd24a,
  syrup: 0xffb03a,
  milk_wizard: 0xd8f6ff,
  cinnamon_roll_randy: 0xffb347,
  bambi_bacon: 0xff7a18,
  brewmaster_joe: 0xffd27a,
  margaret_mozzarella: 0xfff36a,
  sunnyside_shinobi: 0xffe066,
};

export function weaponNeon(weaponId: string): number | undefined {
  return WEAPON_NEON[weaponId];
}

export function weaponAttackMs(weaponId: string): number | undefined {
  return WEAPON_ATTACK_MS[weaponId];
}

/** Attack strip for this swing. Dual katanas alternate main-hand and off-hand. */
export function weaponAttackStrip(weaponId: string, swing = 0, hand: "main" | "off" = "main"): string[] | undefined {
  const entry = WEAPON_ATLAS_ENTRIES[weaponId];
  if (!entry) return undefined;
  if (entry.dualWield) {
    const mainTurn = swing % 2 === 1;
    if (hand === "main") return mainTurn ? entry.mainAnimation : undefined;
    return mainTurn ? undefined : entry.offhandAnimation;
  }
  return entry.animation;
}

export function weaponStripFrame(strip: readonly string[], elapsedMs: number, durationMs: number): string | undefined {
  if (strip.length === 0 || durationMs <= 0) return strip[0];
  const t = Math.max(0, Math.min(0.999, elapsedMs / durationMs));
  return strip[Math.min(strip.length - 1, Math.floor(t * strip.length))];
}

/**
 * Grip in atlas pixels. Idle sprites keep the registry grip; attack strips are
 * larger and registered on the weapon body, so the grip shifts with the extra padding.
 */
export function weaponAtlasGrip(weaponId: string, frameName: string, idleGrip: { x: number; y: number }): { x: number; y: number } {
  if (frameName.startsWith("milk_wizard_slam_")) return { x: 29, y: 78 };
  if (frameName.startsWith("cinnamon_roll_randy_draw_")) return { x: 36, y: 56 };
  if (frameName.startsWith("bambi_bacon_fire_")) return { x: 16, y: 35 };
  if (frameName.startsWith("sunnyside_shinobi_main_slash_")) return { x: 16, y: 72 };
  if (frameName.startsWith("sunnyside_shinobi_offhand_slash_")) return { x: 16, y: 70 };
  if (weaponId === "sunnyside_shinobi" && frameName === "sunnyside_shinobi_offhand") return idleGrip;
  return idleGrip;
}

export function cinnamonArrowFrames(): CinnamonArrowFrames | undefined {
  return WEAPON_ATLAS_ENTRIES["cinnamon_roll_randy"]?.arrowFrames;
}

export function cinnamonFlightFrame(elapsedMs: number): string {
  const flight = cinnamonArrowFrames()?.flight ?? [];
  if (flight.length === 0) return "cinnamon_arrow_right";
  return flight[Math.floor(Math.max(0, elapsedMs) / CINNAMON_FLIGHT_FRAME_MS) % flight.length] ?? flight[0]!;
}

export function cinnamonImpactFrame(elapsedMs: number): string {
  const impact = cinnamonArrowFrames()?.impact ?? [];
  if (impact.length === 0) return "cinnamon_arrow_impact_0";
  const index = Math.min(impact.length - 1, Math.floor(Math.max(0, elapsedMs) / CINNAMON_IMPACT_FRAME_MS));
  return impact[index] ?? impact[0]!;
}

/** Axis-aligned sprite when the shot is nearly cardinal; otherwise the flight strip is rotated. */
export function cinnamonDirectionalFrame(angle: number): string | undefined {
  const arrows = cinnamonArrowFrames();
  if (!arrows) return undefined;
  const deg = ((angle * 180) / Math.PI + 360) % 360;
  if (deg < 20 || deg > 340) return arrows.right;
  if (Math.abs(deg - 90) < 20) return arrows.down;
  if (Math.abs(deg - 180) < 20) return arrows.left;
  if (Math.abs(deg - 270) < 20) return arrows.up;
  return undefined;
}
