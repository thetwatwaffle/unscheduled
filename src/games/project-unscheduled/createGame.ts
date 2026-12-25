/** Builds the Phaser game. Only ever loaded by ProjectUnscheduledPage through a dynamic import(). */
import * as Phaser from "phaser";
import { DEBUG } from "./config";
import { REG_HOST } from "./events";
import { BootScene } from "./scenes/BootScene";
import { CharacterSelectScene } from "./scenes/CharacterSelectScene";
import { GameScene } from "./scenes/GameScene";
import { MenuScene } from "./scenes/MenuScene";
import { TransitionScene } from "./scenes/TransitionScene";
import { UIScene } from "./scenes/UIScene";

/** What the page gives the game: a way out to the Games list, and a note of when the in-game HUD is on screen. */
export interface GameHost { exit(): void; hudShown(shown: boolean): void }

export function createGame(parent: HTMLElement, host: GameHost): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#000000",
    pixelArt: false,
    roundPixels: true,
    scale: { mode: Phaser.Scale.RESIZE, width: "100%", height: "100%" },
    physics: { default: "arcade", arcade: { gravity: { x: 0, y: 0 }, debug: DEBUG.physics } },
    // Load images through <img> tags so missing files fail quietly and fall back to placeholders.
    // The files come from private storage on another address, so they must be requested with CORS or WebGL refuses them.
    loader: { imageLoadType: "HTMLImageElement", crossOrigin: "anonymous" },
    banner: false,
    // The transition curtain is last so it draws (and takes input) on top of everything.
    scene: [BootScene, MenuScene, CharacterSelectScene, GameScene, UIScene, TransitionScene],
  });
  // Turning a phone can leave Phaser with the new window size noted but never applied (its rotation
  // handler resizes to the old size, then records the new one). Apply it here, once per new size.
  let applied = "";
  game.events.on(Phaser.Core.Events.POST_STEP, () => {
    const { parentSize, gameSize } = game.scale;
    if (parentSize.width === gameSize.width && parentSize.height === gameSize.height) return;
    const size = `${parentSize.width}x${parentSize.height}`;
    if (size === applied) return;
    applied = size;
    game.scale.refresh();
  });
  game.registry.set(REG_HOST, host);
  return game;
}

/** The editor owns a separate preview scene; normal gameplay is never mounted alongside it. */
export { createEditorGame } from "./editor/preview";
/** Separate fixed-room interaction test; does not mount the game scenes. */
export { createPrototypeGame } from "./editor/prototypeScene";
