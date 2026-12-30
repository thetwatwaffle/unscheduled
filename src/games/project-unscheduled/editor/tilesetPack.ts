/** Local art imports only. No network URLs, executable content or runtime theme changes. */
import { TILE } from "../config";
import type { TilesetData } from "../themes";

export const PACK_LIMIT = 1024 * 1024;
export interface TilesetPack {
  format: "unscheduled-tileset";
  version: 1;
  theme: "industrial";
  name: string;
  width: number;
  height: number;
  imagePngBase64: string;
  tileset: TilesetData;
}
const record = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid tileset metadata.");
  return value as Record<string, unknown>;
};
const dimension = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= TILE && n <= 1024 && n % TILE === 0;
const required = ["floor_0", "wall_face_0", "wall_face_edge_W", "wall_face_edge_E",
  "floor_shadow_N", "floor_shadow_W", ...["NW","NE","SW","SE"].map(n => "wall_top_inner_" + n),
  ...Array.from({length:16}, (_, i) => "wall_top_" + String(i).padStart(2,"0")),
  ...["h_open","h_closed","v_open","v_closed"].map(n => "door_" + n)];

export function parseTilesetPack(value: unknown): TilesetPack {
  const r = record(value);
  if (r["format"] !== "unscheduled-tileset" || r["version"] !== 1 || r["theme"] !== "industrial" ||
      typeof r["name"] !== "string" || !r["name"].trim() || r["name"].length > 80 ||
      !dimension(r["width"]) || !dimension(r["height"]) || typeof r["imagePngBase64"] !== "string" ||
      r["imagePngBase64"].length > PACK_LIMIT - 32768 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(r["imagePngBase64"])) throw new Error("Invalid or incompatible Industrial tileset.");
  const { width, height, imagePngBase64 } = r;
  const png = atob(imagePngBase64);
  const u32 = (i: number) => ((png.charCodeAt(i) << 24) | (png.charCodeAt(i+1) << 16) |
    (png.charCodeAt(i+2) << 8) | png.charCodeAt(i+3)) >>> 0;
  if (png.length < 45 || png.slice(0,8) !== "\x89PNG\r\n\x1a\n" || png.slice(12,16) !== "IHDR" ||
      u32(8) !== 13 || u32(16) !== width || u32(20) !== height ||
      png.slice(-8,-4) !== "IEND") throw new Error("Tileset PNG dimensions or format are invalid.");
  const t = record(r["tileset"]);
  if (t["tileSize"] !== TILE || Object.keys(record(t["props"])).length) throw new Error("Only 64px terrain tiles are supported.");
  const entries = Object.entries(record(t["tiles"]));
  const limit = width * height / (TILE * TILE);
  if (entries.length > limit) throw new Error("Too many tiles.");
  const seen = new Set<number>();
  const tiles: TilesetData["tiles"] = Object.fromEntries(entries.map(([name, value]) => {
    const tile = record(value), i = tile["gridIndex"];
    if (!/^(floor|wall_top|wall_face|door)_[a-zA-Z0-9_]{1,40}$/.test(name) ||
        typeof i !== "number" || !Number.isInteger(i) || i < 0 || i >= limit || seen.has(i))
      throw new Error("Invalid tile name or index.");
    seen.add(i);
    return [name, {gridIndex:i}];
  }));
  if (required.some(name => !Object.hasOwn(tiles, name))) throw new Error("Missing required wall, floor or gate tiles.");
  const floors = (value: unknown): string[] => {
    if (!Array.isArray(value) || !value.length || value.length > limit ||
        value.some(n => typeof n !== "string" || !/^floor_(?!shadow_)/.test(n) || !Object.hasOwn(tiles,n)))
      throw new Error("Invalid floor variants.");
    return [...new Set(value as string[])];
  };
  const floorVariants = floors(t["floorVariants"]), mixableFloors = floors(t["mixableFloors"]);
  if (!mixableFloors.includes("floor_0") || mixableFloors.some(n => !floorVariants.includes(n)))
    throw new Error("Missing plain floor variant.");
  return {format:"unscheduled-tileset", version:1, theme:"industrial", name:r["name"].trim(),
    width, height, imagePngBase64, tileset:{tileSize:TILE, floorVariants, mixableFloors, tiles, props:{}}};
}
