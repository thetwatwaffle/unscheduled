/** Builds what the generator needs to know about a theme from its atlas data. No Phaser here. */
import type { ThemeDef, TilesetData } from "../themes";
import type { ThemeLayout } from "./generator";

export function themeLayout(theme: ThemeDef, data: TilesetData): ThemeLayout {
  const names = Object.entries(data.props);
  const hasWater = data.tiles["water_0"] !== undefined;
  return {
    scatter: names
      .filter(([, p]) => p.layer === "object")
      .map(([name, p]) => ({ name, w: p.footprint[0], h: p.footprint[1], weight: theme.scatterWeights[name] ?? 1, solid: p.blocksMovement }))
      .filter((s) => s.weight > 0),
    wallDecor: names.filter(([, p]) => p.layer === "wall_decor").map(([name]) => name),
    water: theme.water && hasWater,
    waterDecor: theme.waterDecor.filter((n) => data.props[n]),
    farmPlants: data.tiles["crop_row_0"] ? theme.farmPlants.filter((n) => data.props[n]) : [],
    pillars: theme.pillars.filter((n) => data.props[n]),
    boardwalk: (data.tiles["boardwalk_h_0"] ?? data.tiles["boardwalk_h"]) !== undefined && (data.tiles["boardwalk_v_0"] ?? data.tiles["boardwalk_v"]) !== undefined,
    groundDecor: names.filter(([, p]) => p.layer.startsWith("ground_decor")).map(([name]) => name),
    ceiling: names.filter(([, p]) => p.layer === "floor_overlay").map(([name, p]) => ({ name, w: p.footprint[0], h: p.footprint[1] })),
  };
}
