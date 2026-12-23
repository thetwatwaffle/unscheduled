/** Builds what the generator needs to know about a theme from its atlas data. No Phaser here. */
import { kitForAtlas } from "../biomeAtlas";
import { COVER_PILLAR, COVER_PILLAR_DEF, biomeForTheme } from "../levelTheme";
import type { ThemeDef, TilesetData } from "../themes";
import type { ScatterProp, ThemeLayout } from "./generator";

const COVER_NAMES = new Set(["crate", "barrel", "pallet_stack", COVER_PILLAR]);

export function themeLayout(theme: ThemeDef, data: TilesetData): ThemeLayout {
  const names = Object.entries(data.props);
  const hasWater = data.tiles["water_0"] !== undefined;
  const scatter: ScatterProp[] = names
    .filter(([, p]) => p.layer === "object")
    .map(([name, p]) => ({ name, w: p.footprint[0], h: p.footprint[1], weight: theme.scatterWeights[name] ?? 1, solid: p.blocksMovement }))
    .filter((s) => s.weight > 0);
  const pillar: ScatterProp = { name: COVER_PILLAR, w: COVER_PILLAR_DEF.footprint[0], h: COVER_PILLAR_DEF.footprint[1], weight: 3, solid: true };
  const cover = [...scatter.filter((s) => COVER_NAMES.has(s.name) && s.solid !== false && s.w === 1 && s.h === 1), pillar];
  return {
    scatter: [...scatter, pillar],
    cover,
    wallDecor: names.filter(([, p]) => p.layer === "wall_decor").map(([name]) => name),
    water: theme.water && hasWater,
    waterDecor: theme.waterDecor.filter((n) => data.props[n]),
    farmPlants: data.tiles["crop_row_0"] ? theme.farmPlants.filter((n) => data.props[n]) : [],
    pillars: theme.pillars.filter((n) => data.props[n]),
    boardwalk: (data.tiles["boardwalk_h_0"] ?? data.tiles["boardwalk_h"]) !== undefined && (data.tiles["boardwalk_v_0"] ?? data.tiles["boardwalk_v"]) !== undefined,
    groundDecor: names.filter(([, p]) => p.layer.startsWith("ground_decor")).map(([name]) => name),
    ceiling: names.filter(([, p]) => p.layer === "floor_overlay").map(([name, p]) => ({ name, w: p.footprint[0], h: p.footprint[1] })),
    ...(biomeForTheme(theme.id).atlas ? { kit: kitForAtlas(biomeForTheme(theme.id).atlas as "kitchen" | "office") } : {}),
  };
}
