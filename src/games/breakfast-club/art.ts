/** Prepares the downloaded art files: names every picture inside them, and stands in for any file that is missing. */
import * as Phaser from "phaser";
import { FOE_ART, ITEM_FRAMES, RIG } from "./frames";
import type { FoeKind, HeroId } from "./types";

export const heroKey = (id: HeroId): string => `hero_${id}`;
export const foeKey = (kind: FoeKind): string => `foe_${kind}`;
export const ITEMS = "items";
const HERO_COLOURS = ["#d9963f", "#7d3fb0", "#e0701c", "#4c7a45", "#e4566e"];

type Boxes = Iterable<readonly [string, readonly number[]]>;
/** A plain picture with a coloured block wherever the real art would be. */
function placeholder(
  textures: Phaser.Textures.TextureManager,
  key: string,
  boxes: Boxes,
  colour: string,
): void {
  const list = [...boxes].map(
    ([name, b]) => [name, b[0] ?? 0, b[1] ?? 0, b[2] ?? 1, b[3] ?? 1] as const,
  );
  const w = Math.max(...list.map((b) => b[1] + b[3])) + 1;
  const h = Math.max(...list.map((b) => b[2] + b[4])) + 1;
  const tex = textures.createCanvas(key, w, h);
  if (!tex) return;
  const g = tex.getContext();
  for (const [name, x, y, bw, bh] of list) {
    if (name.endsWith("_")) continue; // outline pieces stay empty
    g.fillStyle = "#15101c";
    g.fillRect(x, y, bw, bh);
    g.fillStyle = colour;
    g.fillRect(x + 2, y + 2, Math.max(1, bw - 4), Math.max(1, bh - 4));
  }
  tex.refresh();
}

export function prepareArt(textures: Phaser.Textures.TextureManager, hero: HeroId): void {
  if (!textures.exists(ITEMS)) placeholder(textures, ITEMS, Object.entries(ITEM_FRAMES), "#ffc13d");
  const items = textures.get(ITEMS);
  for (const [name, [x, y, w, h]] of Object.entries(ITEM_FRAMES))
    if (!items.has(name)) items.add(name, 0, x, y, w, h);

  const parts = RIG[hero].f;
  const key = heroKey(hero);
  if (!textures.exists(key))
    placeholder(
      textures,
      key,
      Object.entries(parts),
      HERO_COLOURS[hero.length % HERO_COLOURS.length] ?? "#d9963f",
    );
  const sheet = textures.get(key);
  for (const [name, [x, y, w, h]] of Object.entries(parts))
    if (!sheet.has(name)) sheet.add(name, 0, x, y, w, h);

  for (const kind of ["grunt", "shotgun", "drone"] as const) {
    if (textures.exists(foeKey(kind))) continue;
    const { w, h, anims } = FOE_ART[kind];
    const count = anims.death[0] + anims.death[1] * 8;
    const cells = Array.from(
      { length: count },
      (_, i) =>
        [
          String(i),
          [(i % 12) * w + w * 0.3, Math.floor(i / 12) * h + h * 0.25, w * 0.4, h * 0.7],
        ] as const,
    );
    placeholder(textures, foeKey(kind), cells, "#3d4a63");
    const tex = textures.get(foeKey(kind));
    for (let i = 0; i < count; i++) tex.add(i, 0, (i % 12) * w, Math.floor(i / 12) * h, w, h);
  }
  for (const k of [ITEMS, key, foeKey("grunt"), foeKey("shotgun"), foeKey("drone")])
    textures.get(k).setFilter(Phaser.Textures.FilterMode.LINEAR);
}

const cache = new Map<string, string[]>();
/** The numbered pictures of one effect, in order, e.g. fx/milk_00, fx/milk_01. */
export function effectFrames(name: string): string[] {
  const known = cache.get(name);
  if (known) return known;
  const found = Object.keys(ITEM_FRAMES)
    .filter((f) => f.startsWith(`${name}_`) && /_\d\d$/.test(f))
    .sort();
  cache.set(name, found);
  return found;
}
