/** Small shared UI helpers for the menu-style scenes, built on the UI atlas. */
import * as Phaser from "phaser";
import { UI_ATLAS } from "../assetManifest";
import { sfx } from "../combat/sound";

export const FONT = '"Trebuchet MS", system-ui, sans-serif';
export const COLORS = { text: "#f5f3ff", dim: "#a5a1c2", accent: 0x8b5cf6, accentHover: 0xa78bfa, panel: 0x1e1b2e, panelEdge: 0x3b3560, hp: 0xef4444, armor: 0x94a3b8, energy: 0x38bdf8, speed: 0x4ade80 } as const;

interface Insets { left: number; top: number; right: number; bottom: number }
interface UiFrameInfo { nineSlice?: Insets; bars?: { x: number; y: number; w: number; h: number }[] }

/** The "ui" block of the UI atlas JSON: 9-slice insets, bar slots and so on, per frame name. */
export function uiInfo(scene: Phaser.Scene, frame: string): UiFrameInfo {
  const ui = (scene.textures.get(UI_ATLAS).customData as { ui?: Record<string, UiFrameInfo> }).ui;
  return ui?.[frame] ?? {};
}

/** A stretchable piece of the UI atlas (9-slice). */
export function nineSlice(scene: Phaser.Scene, x: number, y: number, frame: string, width: number, height: number): Phaser.GameObjects.NineSlice {
  const i = uiInfo(scene, frame).nineSlice ?? { left: 12, top: 12, right: 12, bottom: 12 };
  return scene.add.nineslice(x, y, UI_ATLAS, frame, width, height, i.left, i.right, i.top, i.bottom).setOrigin(0.5);
}

/** A text button drawn with button_normal / button_hover / button_pressed. */
export function makeButton(scene: Phaser.Scene, x: number, y: number, label: string, onClick: () => void, width = 220): Phaser.GameObjects.Container {
  const height = 64;
  const faces = (["button_normal", "button_hover", "button_pressed"] as const).map((frame) => nineSlice(scene, 0, 0, frame, width, height));
  const [normal, hover, pressed] = faces;
  const text = scene.add.text(0, -2, label, { fontFamily: FONT, fontSize: "20px", fontStyle: "bold", color: "#ffffff" }).setOrigin(0.5);
  const show = (face: Phaser.GameObjects.NineSlice | undefined, down = false) => {
    for (const f of faces) f.setVisible(f === face);
    // The pressed face sits 4px lower in the art, so the label follows it.
    text.setY(down ? 2 : -2);
  };
  show(normal);
  const hit = scene.add.zone(0, 0, width, height).setInteractive({ useHandCursor: true })
    .on("pointerover", () => show(hover))
    .on("pointerout", () => show(normal))
    .on("pointerdown", () => { show(pressed, true); sfx(scene, "click"); })
    .on("pointerup", () => { show(hover); onClick(); });
  return scene.add.container(x, y, [...faces, text, hit]);
}

/** Rebuilds a simple scene when the window size changes. */
export function restartOnResize(scene: Phaser.Scene, data?: () => object): void {
  const onResize = () => scene.scene.restart(data?.());
  scene.scale.on("resize", onResize);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scale.off("resize", onResize));
}
