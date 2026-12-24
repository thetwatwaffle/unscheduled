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

export interface WeaponAtlasEntry {
  name: string;
  frames: string[];
  dualWield: boolean;
  style: string;
  offhandFrame?: string;
}

export const WEAPONS_ATLAS_KEY = "weapons.signature.d2";
export const WEAPONS_ATLAS_URL = weaponsAtlasUrl;
export const WEAPON_ATLAS_FRAMES = weaponsAtlas.frames as Record<string, WeaponAtlasFrame>;
export const WEAPON_ATLAS_ENTRIES = weaponsAtlas.weapons as Record<string, WeaponAtlasEntry>;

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
