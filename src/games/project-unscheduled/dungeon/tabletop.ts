/**
 * Tabletop clutter sits only on island, desk and counter tops.
 * Phaser-free so the preview and the game share the same anchors.
 */
import { biomePropDef } from "../biomeAtlas";
import { TILE } from "../config";
import type { PropSpawn } from "./generator";

const HOSTS = new Set(["island_block", "counter_block", "cubicle_desk", "cubicle_block", "shop_counter"]);

/** How far up the host sprite the flat top plane sits, as a fraction of sprite height. */
const PLANE: Record<string, number> = {
  island_block: 0.58,
  counter_block: 0.56,
  cubicle_desk: 0.55,
  cubicle_block: 0.54,
  shop_counter: 0.54,
};

export function isSurfaceHost(name: string): boolean {
  return HOSTS.has(name);
}

export function footprintContains(host: PropSpawn, x: number, y: number): boolean {
  const def = biomePropDef(host.name);
  const w = def?.footprint[0] ?? 1;
  const h = def?.footprint[1] ?? 1;
  return x >= host.x && x < host.x + w && y <= host.y && y > host.y - h;
}

/** The island, desk or counter that owns this tabletop item, if any. */
export function hostSurfaceFor(props: readonly PropSpawn[], item: PropSpawn): PropSpawn | undefined {
  return props.find((host) => host.roomId === item.roomId && isSurfaceHost(host.name) && footprintContains(host, item.x, item.y));
}

export function surfacesOnHost(props: readonly PropSpawn[], host: PropSpawn, surfaceNames: readonly string[]): PropSpawn[] {
  return props.filter((p) => p.roomId === host.roomId && surfaceNames.includes(p.name) && hostSurfaceFor(props, p) === host);
}

/** World position of a tabletop item: centred on the host top plane, with a small spread when two share a host. */
export function tabletopPose(
  host: PropSpawn,
  itemIndex: number,
  itemCount: number,
): { x: number; y: number; hostBottom: number } {
  const def = biomePropDef(host.name);
  const width = def?.size[0] ?? TILE * 3;
  const height = def?.size[1] ?? TILE * 2;
  const left = host.x * TILE;
  const bottom = (host.y + 1) * TILE;
  const plane = PLANE[host.name] ?? 0.58;
  const spread = itemCount > 1 ? (itemIndex - (itemCount - 1) / 2) * 34 : 0;
  // Shop counters keep clutter on the wooden top, clear of the stool on the front-left.
  const shopShift = host.name === "shop_counter" ? 18 : 0;
  return {
    x: left + width / 2 + spread + shopShift,
    y: bottom - height * plane,
    hostBottom: bottom,
  };
}
