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

export const HAZARD_ATLAS_KEY = "hazards.kitchen";
export const HAZARD_ATLAS_URL = hazardsAtlasUrl;
export const HAZARD_FRAMES = hazardsAtlas.frames as Record<string, HazardFrame>;

export function hazardFrame(name: string): HazardFrame | undefined {
  return HAZARD_FRAMES[name];
}
