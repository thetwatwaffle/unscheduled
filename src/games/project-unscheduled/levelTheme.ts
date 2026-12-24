/**
 * Visual biomes for PROJECT: UNSCHEDULED. A map's look is one LevelTheme entry:
 * floor tones, 2.5D wall faces, lighting, gates, cover, shop dressing and neon FX.
 * Adding a custom theme later is one new object in LEVEL_THEMES plus a ThemeId
 * mapping. No Phaser here, so tests and the generator can read the palettes.
 */
import type { ThemeId } from "./themes";

export interface FloorPalette {
  base: number;
  alt: number;
  accent: number;
  crack: number;
  grout: number;
  border: number;
  shade: number;
}

export interface WallPalette {
  top: number;
  topHi: number;
  face: number;
  faceShade: number;
  trim: number;
  shadow: number;
  mortar: number;
}

export interface LightPalette {
  ambient: number;
  sconce: number;
  glow: number;
}

export interface GatePalette {
  bar: number;
  energy: number;
  frame: number;
  spike: number;
}

export interface CoverPalette {
  crate: number;
  crateBand: number;
  crateHi: number;
  barrel: number;
  barrelBand: number;
  pillarTop: number;
  pillarFace: number;
  pillarTrim: number;
}

export interface ShopPalette {
  counter: number;
  counterTop: number;
  shelf: number;
  pedestal: number;
  glow: number;
  lamp: number;
}

export interface FxPalette {
  player: number;
  enemy: number;
  melee: number;
  telegraph: number;
  ring: number;
  core: number;
  amber: number;
  cyan: number;
  violet: number;
  acid: number;
}

export interface WaterPalette {
  deep: number;
  mid: number;
  foam: number;
}

/** One pluggable visual theme. Every colour is a 0xRRGGBB integer. */
export interface LevelTheme {
  id: string;
  name: string;
  floor: FloorPalette;
  wall: WallPalette;
  light: LightPalette;
  gate: GatePalette;
  cover: CoverPalette;
  shop: ShopPalette;
  fx: FxPalette;
  water: WaterPalette;
  /** Colour grade over the painted map. */
  grade: { saturate: number; contrast: number; tint: number; tintAlpha: number };
  /** Pixel-art atlas to draw when it loads; omitted themes stay procedural. */
  atlas?: "kitchen" | "office";
  /** One preset for floor tint, trim highlights, and neon bounce. */
  palette: { primaryFloorColor: number; secondaryTrimColor: number; neonEmissiveColor: number };
}

export const LEVEL_THEMES = {
  slateVault: {
    id: "slateVault",
    name: "Slate Vault",
    floor: { base: 0x1a1e27, alt: 0x222833, accent: 0x2c3340, crack: 0x12151c, grout: 0x10131a, border: 0x2a3140, shade: 0x0c0e14 },
    wall: { top: 0x3a4254, topHi: 0x5a6478, face: 0x2a3140, faceShade: 0x1c2230, trim: 0x12161e, shadow: 0x07090d, mortar: 0x232a38 },
    light: { ambient: 0x1a2030, sconce: 0xffb15a, glow: 0xff8a3a },
    gate: { bar: 0xc9a24a, energy: 0xffd36a, frame: 0x6b5420, spike: 0xf0d48a },
    cover: { crate: 0x8a5a32, crateBand: 0x5a3a1e, crateHi: 0xc48a52, barrel: 0x6a4030, barrelBand: 0xc9a24a, pillarTop: 0x4a5366, pillarFace: 0x2e3544, pillarTrim: 0x1a1f2a },
    shop: { counter: 0x3a2a22, counterTop: 0x6a4a32, shelf: 0x2a221c, pedestal: 0x2c3344, glow: 0xffc46a, lamp: 0xffb15a },
    fx: { player: 0xff4d4d, enemy: 0xff6a3d, melee: 0x5ad0ff, telegraph: 0xff2d2d, ring: 0xffe08a, core: 0xffffff, amber: 0xffc14a, cyan: 0x4de0ff, violet: 0xc084fc, acid: 0x86efac },
    water: { deep: 0x163044, mid: 0x1e4a62, foam: 0x6aa8c4 },
    grade: { saturate: 0.08, contrast: 0.12, tint: 0xd8c4b0, tintAlpha: 0.18 },
    palette: { primaryFloorColor: 0x1a1e27, secondaryTrimColor: 0x8a93a6, neonEmissiveColor: 0xffb15a },
  },
  mossLab: {
    id: "mossLab",
    name: "Moss Lab",
    floor: { base: 0x123038, alt: 0x184048, accent: 0x1e5054, crack: 0x0c2428, grout: 0x0a1c20, border: 0x1c4a4e, shade: 0x071418 },
    wall: { top: 0x2a5a52, topHi: 0x3e7a6c, face: 0x1c403c, faceShade: 0x12302c, trim: 0x0c201e, shadow: 0x050e10, mortar: 0x1a3834 },
    light: { ambient: 0x102428, sconce: 0x7dffc8, glow: 0x3ad4a0 },
    gate: { bar: 0x4ad4b0, energy: 0x9affdc, frame: 0x1a4a40, spike: 0xc8ffe8 },
    cover: { crate: 0x6a4a2c, crateBand: 0x3e2c18, crateHi: 0xa07848, barrel: 0x3a5040, barrelBand: 0x7dffc8, pillarTop: 0x2e6a5c, pillarFace: 0x1a4038, pillarTrim: 0x0e2824 },
    shop: { counter: 0x1c3830, counterTop: 0x3a6858, shelf: 0x142820, pedestal: 0x1a3c38, glow: 0x7dffc8, lamp: 0x5ae0b0 },
    fx: { player: 0x4de0ff, enemy: 0xff6a3d, melee: 0x7dffc8, telegraph: 0xff3b3b, ring: 0x9affdc, core: 0xffffff, amber: 0xffd36a, cyan: 0x4de0ff, violet: 0xb48cff, acid: 0x86efac },
    water: { deep: 0x0c3a44, mid: 0x146070, foam: 0x6ad0c8 },
    grade: { saturate: 0.12, contrast: 0.1, tint: 0xb8e8dc, tintAlpha: 0.16 },
    palette: { primaryFloorColor: 0x123038, secondaryTrimColor: 0x7dffc8, neonEmissiveColor: 0x3ad4a0 },
  },
  breakfastKitchen: {
    id: "breakfastKitchen",
    name: "Breakfast Kitchen",
    atlas: "kitchen",
    floor: { base: 0x2eb8b0, alt: 0x3ecfc4, accent: 0xf3e2b0, crack: 0x1f8f8a, grout: 0x1a7d86, border: 0x7ee0d4, shade: 0x176870 },
    wall: { top: 0xf6f0e4, topHi: 0xfffaf2, face: 0x3d9bb8, faceShade: 0x2a7a96, trim: 0x163848, shadow: 0x0d2430, mortar: 0x57b4cc },
    light: { ambient: 0x3a2a14, sconce: 0xffc45a, glow: 0xffb03a },
    gate: { bar: 0xc9a24a, energy: 0xffd36a, frame: 0x6b5420, spike: 0xf0d48a },
    cover: { crate: 0x8a5a32, crateBand: 0x5a3a1e, crateHi: 0xc48a52, barrel: 0x6a4030, barrelBand: 0xc9a24a, pillarTop: 0x4a5366, pillarFace: 0x2e3544, pillarTrim: 0x1a1f2a },
    shop: { counter: 0x3a2a22, counterTop: 0x6a4a32, shelf: 0x2a221c, pedestal: 0x2c3344, glow: 0xffc46a, lamp: 0xffb15a },
    fx: { player: 0xff4d4d, enemy: 0xff6a3d, melee: 0x5ad0ff, telegraph: 0xff2d2d, ring: 0xffe08a, core: 0xffffff, amber: 0xffc14a, cyan: 0x4de0ff, violet: 0xc084fc, acid: 0x86efac },
    water: { deep: 0x163044, mid: 0x1e4a62, foam: 0x6aa8c4 },
    grade: { saturate: 0.06, contrast: 0.08, tint: 0xf0e0c8, tintAlpha: 0.1 },
    palette: { primaryFloorColor: 0x2eb8b0, secondaryTrimColor: 0xf0c36a, neonEmissiveColor: 0xffb03a },
  },
  modernOffice: {
    id: "modernOffice",
    name: "Modern Office",
    atlas: "office",
    floor: { base: 0x3aa0c4, alt: 0x4b78c8, accent: 0x8fd4ee, crack: 0x2a6f96, grout: 0x245f88, border: 0x9ad8f0, shade: 0x1d4e70 },
    wall: { top: 0xeaf6ff, topHi: 0xffffff, face: 0x3f6cb8, faceShade: 0x2c4f90, trim: 0x173056, shadow: 0x0e1c34, mortar: 0x5b86cc },
    light: { ambient: 0x143048, sconce: 0x7aeeff, glow: 0x3ad4ff },
    gate: { bar: 0x8ab4ff, energy: 0xc8e4ff, frame: 0x2a3a58, spike: 0xe8f4ff },
    cover: { crate: 0x4a5568, crateBand: 0x2a3344, crateHi: 0x7a8aa4, barrel: 0x3a4458, barrelBand: 0x7ad0ff, pillarTop: 0x4a5874, pillarFace: 0x2a3348, pillarTrim: 0x161c28 },
    shop: { counter: 0x1c2434, counterTop: 0x3a4a64, shelf: 0x141a28, pedestal: 0x222c40, glow: 0x7ad0ff, lamp: 0x9ad8ff },
    fx: { player: 0xc084fc, enemy: 0xff6a3d, melee: 0x7ad0ff, telegraph: 0xff2d2d, ring: 0x9ad8ff, core: 0xffffff, amber: 0xffc14a, cyan: 0x4de0ff, violet: 0xc084fc, acid: 0x86efac },
    water: { deep: 0x142038, mid: 0x1c3050, foam: 0x6a90c4 },
    grade: { saturate: 0.06, contrast: 0.08, tint: 0xdce6f8, tintAlpha: 0.08 },
    palette: { primaryFloorColor: 0x3aa0c4, secondaryTrimColor: 0x9ad8f0, neonEmissiveColor: 0x3ad4ff },
  },
  steelCorridor: {
    id: "steelCorridor",
    name: "Steel Corridor",
    floor: { base: 0x161a24, alt: 0x1c2230, accent: 0x242c3c, crack: 0x10141c, grout: 0x0c1018, border: 0x2a3348, shade: 0x080a10 },
    wall: { top: 0x3a4660, topHi: 0x6a7a9a, face: 0x242c40, faceShade: 0x181e2c, trim: 0x10141c, shadow: 0x06080c, mortar: 0x2a3348 },
    light: { ambient: 0x141828, sconce: 0x7ad0ff, glow: 0x4aa8ff },
    gate: { bar: 0x8ab4ff, energy: 0xc8e4ff, frame: 0x2a3a58, spike: 0xe8f4ff },
    cover: { crate: 0x4a5568, crateBand: 0x2a3344, crateHi: 0x7a8aa4, barrel: 0x3a4458, barrelBand: 0x7ad0ff, pillarTop: 0x4a5874, pillarFace: 0x2a3348, pillarTrim: 0x161c28 },
    shop: { counter: 0x1c2434, counterTop: 0x3a4a64, shelf: 0x141a28, pedestal: 0x222c40, glow: 0x7ad0ff, lamp: 0x9ad8ff },
    fx: { player: 0xc084fc, enemy: 0xff6a3d, melee: 0x7ad0ff, telegraph: 0xff2d2d, ring: 0x9ad8ff, core: 0xffffff, amber: 0xffc14a, cyan: 0x4de0ff, violet: 0xc084fc, acid: 0x86efac },
    water: { deep: 0x142038, mid: 0x1c3050, foam: 0x6a90c4 },
    grade: { saturate: 0.1, contrast: 0.14, tint: 0xc8d4f0, tintAlpha: 0.14 },
    palette: { primaryFloorColor: 0x161a24, secondaryTrimColor: 0x8ab4ff, neonEmissiveColor: 0x4aa8ff },
  },
} as const satisfies Record<string, LevelTheme>;

export type LevelThemeId = keyof typeof LEVEL_THEMES;

/** Which visual biome each existing map theme uses. A new map theme picks one of these, or a new LEVEL_THEMES entry. */
export const THEME_BIOME: Record<ThemeId, LevelThemeId> = {
  city: "breakfastKitchen",
  swamp: "mossLab",
  office: "modernOffice",
};

export const LEVEL_THEME_IDS = Object.keys(LEVEL_THEMES) as LevelThemeId[];

export function isLevelThemeId(value: unknown): value is LevelThemeId {
  return typeof value === "string" && value in LEVEL_THEMES;
}

export function getLevelTheme(id: LevelThemeId): LevelTheme {
  return LEVEL_THEMES[id];
}

export function biomeForTheme(themeId: ThemeId): LevelTheme {
  return LEVEL_THEMES[THEME_BIOME[themeId]];
}

/** Synthetic solid cover used when a map wants a dedicated pillar. */
export const COVER_PILLAR = "cover_pillar";

export const COVER_PILLAR_DEF = {
  footprint: [1, 1] as [number, number],
  size: [64, 88] as [number, number],
  collider: [12, 42, 40, 42] as [number, number, number, number],
  destructible: false,
  blocksMovement: true,
  blocksBullets: true,
  layer: "object",
};
