/**
 * D2's Breakfast Kitchen hazard atlas. Frames are {x,y,w,h} in atlas pixels.
 * Phaser-free so the preview and the live game share the same rectangles.
 */
import hazardsAtlas from "./assets/hazards/hazards_atlas.json";
import hazardsAtlasUrl from "./assets/hazards/hazards_atlas.png";

export interface HazardFrame {
  x: number;
  y: number;
  w: number;
  h: number;
  kind?: string;
}

export interface HazardAnimation {
  idle: string;
  frames: string[];
  anchor: string;
}

export const HAZARD_ATLAS_KEY = "hazards.kitchen";
export const HAZARD_ATLAS_URL = hazardsAtlasUrl;
export const HAZARD_FRAMES = hazardsAtlas.frames as Record<string, HazardFrame>;
export const HAZARD_ANIMATIONS = hazardsAtlas.animations as Record<string, HazardAnimation>;

export const HAZARD_ANIM_FRAMES = 10;
export const HAZARD_ANIM_FRAME_MS = 50;
export const HAZARD_ANIM_MS = HAZARD_ANIM_FRAMES * HAZARD_ANIM_FRAME_MS;

/** Kitchen cover barrels spawn as syrup_barrel; the atlas idle frame is syrup_barrel_regular. */
export function hazardIdleFrame(name: string): string {
  return name === "syrup_barrel" ? "syrup_barrel_regular" : name;
}

export function hazardFrame(name: string): HazardFrame | undefined {
  return HAZARD_FRAMES[name] ?? HAZARD_FRAMES[hazardIdleFrame(name)];
}

export function hazardAnimStrip(name: string): string[] | undefined {
  return HAZARD_ANIMATIONS[hazardIdleFrame(name)]?.frames;
}

export function hazardAnimFrame(name: string, elapsedMs: number): string | undefined {
  const strip = hazardAnimStrip(name);
  if (!strip?.length) return undefined;
  const index = Math.min(strip.length - 1, Math.max(0, Math.floor(elapsedMs / HAZARD_ANIM_FRAME_MS)));
  return strip[index];
}

export function isHazardAtlasProp(name: string): boolean {
  return Boolean(HAZARD_FRAMES[hazardIdleFrame(name)]);
}
