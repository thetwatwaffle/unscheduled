/**
 * Bakes the three-band cel light into character, enemy, boss, prop and summon sheets once.
 * Outlines stay a separate draw (see scenes/look.ts) so they are not clipped by the frame.
 */
import * as Phaser from "phaser";
import { BOSSES } from "../bosses";
import { CHARACTERS } from "../characters";
import { ANIMATED_ATLAS } from "../dungeon/animatedProps";
import { ENEMIES } from "../enemies";
import { SUMMONS } from "../summons";
import { THEMES, type TilesetData } from "../themes";
import { VENDOR_SPRITE } from "../vendor/stock";
import { shadeFrames, type FrameBox } from "./shade";

const shaded = new WeakSet<Phaser.Textures.Texture>();

/** Call after boot has finished loading (and filling placeholders), before anything draws the sheets. */
export function bakeCartoonTextures(scene: Phaser.Scene): void {
  for (const character of CHARACTERS) shadeTexture(scene, character.sheet.key);
  for (const enemy of ENEMIES) shadeTexture(scene, enemy.sprite.key);
  for (const boss of BOSSES) shadeTexture(scene, boss.sprite.key);
  for (const summon of SUMMONS) shadeTexture(scene, summon.key);
  shadeTexture(scene, VENDOR_SPRITE.key);
  for (const theme of Object.values(THEMES)) {
    if (!scene.textures.exists(theme.atlasKey)) continue;
    const props = (scene.textures.get(theme.atlasKey).customData as { tileset?: TilesetData }).tileset?.props ?? {};
    const names = Object.entries(props)
      .filter(([name, prop]) => prop.layer !== "floor_overlay" && !name.includes("shadow"))
      .map(([name]) => name);
    shadeTexture(scene, theme.atlasKey, names);
  }
  if (scene.textures.exists(ANIMATED_ATLAS)) {
    const names = scene.textures.get(ANIMATED_ATLAS).getFrameNames(false).filter((name) => !name.includes("shadow"));
    shadeTexture(scene, ANIMATED_ATLAS, names);
  }
}

function shadeTexture(scene: Phaser.Scene, key: string, only?: readonly string[]): void {
  if (!scene.textures.exists(key)) return;
  const texture = scene.textures.get(key);
  if (shaded.has(texture)) return;
  const source = texture.source[0];
  const image = source?.image;
  if (!source || !image || image instanceof Uint8Array) return;
  const frames = frameBoxes(texture, only);
  if (frames.length === 0) return;
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  ctx.drawImage(image, 0, 0);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  shadeFrames(pixels.data, pixels.width, frames, false);
  ctx.putImageData(pixels, 0, 0);
  source.image = canvas;
  source.isCanvas = true;
  if (source.glTexture) source.update();
  shaded.add(texture);
}

function frameBoxes(texture: Phaser.Textures.Texture, only?: readonly string[]): FrameBox[] {
  const names = only ?? texture.getFrameNames(false);
  const boxes: FrameBox[] = [];
  for (const name of names) {
    if (!texture.has(name)) continue;
    const frame = texture.get(name);
    if (frame.sourceIndex !== 0 || frame.cutWidth <= 0 || frame.cutHeight <= 0) continue;
    boxes.push({ x: frame.cutX, y: frame.cutY, w: frame.cutWidth, h: frame.cutHeight });
  }
  return boxes;
}
