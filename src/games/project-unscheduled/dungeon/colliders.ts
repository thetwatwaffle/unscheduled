/** Prop collision boxes. No Phaser here. */
import type { TilesetProp } from "../themes";

/** Atlas colliders are [x, y, w, h] from the sprite's top-left. A box that falls outside the sprite is replaced by one around its base. */
export function colliderRect(def: Pick<TilesetProp, "collider" | "size">): { x: number; y: number; w: number; h: number } {
  const [x, y, w, h] = def.collider ?? [0, 0, 0, 0];
  const [sw, sh] = def.size;
  const ok = w > 0 && h > 0 && x >= 0 && y >= 0 && x + w <= sw && y + h <= sh;
  return ok ? { x, y, w, h } : { x: 8, y: Math.max(0, sh - 52), w: Math.max(8, sw - 16), h: Math.min(48, sh) };
}
