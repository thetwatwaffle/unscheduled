/** Builds the Phaser game. Only ever loaded by BreakfastClubPage through a dynamic import(). */
import * as Phaser from "phaser";
import type { Controls } from "./controls";
import { LevelScene } from "./LevelScene";
import type { LevelData } from "./LevelScene";
import type { Sound } from "./sound";
import type { GameHost, HeroId, WeaponId } from "./types";

export interface BreakfastGame {
  /** Starts a fresh run. The weapon only matters for heroes without one of their own. */
  start(hero: HeroId, weapon: WeaponId): void;
  /** Goes on to the next level with the same hero, health, weapons, coins and toys. */
  next(): void;
  pause(): void;
  resume(): void;
  destroy(): void;
}
export interface GameParts {
  controls: Controls;
  sound: Sound;
  host: GameHost;
  /** The visitor prefers less motion: no shake, flashing or blinking. */
  reduced: boolean;
}

export function createGame(parent: HTMLElement, parts: GameParts): BreakfastGame {
  // The canvas uses real screen pixels, so the art stays sharp on phones.
  const size = (): [number, number] => {
    const k = Math.min(window.devicePixelRatio || 1, 3);
    return [
      Math.max(1, Math.round(parent.clientWidth * k)),
      Math.max(1, Math.round(parent.clientHeight * k)),
    ];
  };
  const [width, height] = size();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width,
    height,
    pixelArt: true,
    backgroundColor: "#050308",
    banner: false,
    audio: { noAudio: true },
    scale: { mode: Phaser.Scale.NONE },
    // Touch, mouse and keys are read by the page, so they stop working the moment it goes away.
    input: { mouse: false, touch: false, keyboard: false },
    // Load pictures through <img> tags so missing files fail quietly and fall back to placeholders.
    loader: { imageLoadType: "HTMLImageElement", crossOrigin: "anonymous" },
    scene: [],
  });
  const watch = new ResizeObserver(() => game.scale.resize(...size()));
  watch.observe(parent);

  let ready = false;
  let queued: (() => void) | null = null;
  game.events.once(Phaser.Core.Events.READY, () => {
    ready = true;
    game.scene.add("level", LevelScene, false);
    queued?.();
  });
  let current: LevelData | null = null;
  const play = (data: LevelData): void => {
    current = data;
    const go = (): void => {
      game.scene.stop("level");
      game.scene.start("level", data);
    };
    if (ready) go();
    else queued = go;
  };
  return {
    start: (hero, weapon) => play({ hero, weapon, carry: null, ...parts }),
    next() {
      const scene = ready ? game.scene.getScene("level") : null;
      if (current && scene instanceof LevelScene) play({ ...current, carry: scene.carryOn() });
    },
    pause: () => {
      if (ready && game.scene.isActive("level")) game.scene.pause("level");
    },
    resume: () => {
      if (ready && game.scene.isPaused("level")) game.scene.resume("level");
    },
    destroy() {
      watch.disconnect();
      game.destroy(true);
    },
  };
}
