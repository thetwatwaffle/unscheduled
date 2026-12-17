/** Small shared UI helpers for the menus and the HUD, built on the cartoon HUD kit (ui_cartoon). */
import * as Phaser from "phaser";
import { UI_ATLAS } from "../assetManifest";
import { sfx } from "../combat/sound";

export const FONT = '"Trebuchet MS", system-ui, sans-serif';
export const COLORS = { text: "#f5f3ff", dim: "#a5a1c2", accent: 0x8b5cf6, accentHover: 0xa78bfa, panel: 0x1e1b2e, panelEdge: 0x3b3560, hp: 0xef4444, armor: 0x94a3b8, energy: 0x38bdf8, speed: 0x4ade80 } as const;

interface Insets { left: number; top: number; right: number; bottom: number }
interface UiFrameInfo { nineSlice?: Insets; inner?: { x: number; y: number; w: number; h: number } }

/** Text on the cartoon HUD: white (or a colour) with the kit's dark-purple outline. */
export const INK = "#221634";
export type ButtonKind = "primary" | "secondary" | "danger" | "gold";
const BUTTON_FRAMES: Record<ButtonKind, string> = { primary: "button", secondary: "button_secondary", danger: "button_danger", gold: "button_gold" };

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

/** A text button drawn with the kit's normal / hover / pressed faces. Gold buttons take dark text. */
export function makeButton(scene: Phaser.Scene, x: number, y: number, label: string, onClick: () => void, width = 220, kind: ButtonKind = "primary"): Phaser.GameObjects.Container {
  const height = 64;
  const base = BUTTON_FRAMES[kind];
  const faces = (["normal", "hover", "pressed"] as const).map((state) => nineSlice(scene, 0, 0, `${base}_${state}`, width, height));
  const [normal, hover, pressed] = faces;
  const gold = kind === "gold";
  const text = scene.add.text(0, 0, label, { fontFamily: FONT, fontSize: "20px", fontStyle: "bold", color: gold ? "#3a2208" : "#ffffff", stroke: gold ? "#ffe9a8" : INK, strokeThickness: gold ? 2 : 4 }).setOrigin(0.5);
  // The face's centre sits at 36 of the art's 80px (40 when pressed: it moves down 4px).
  const faceY = (down: boolean) => ((down ? 40 : 36) / 80 - 0.5) * height;
  const show = (face: Phaser.GameObjects.NineSlice | undefined, down = false) => {
    for (const f of faces) f.setVisible(f === face);
    text.setY(faceY(down));
  };
  show(normal);
  const hit = scene.add.zone(0, 0, width, height).setInteractive({ useHandCursor: true })
    .on("pointerover", () => show(hover))
    .on("pointerout", () => show(normal))
    .on("pointerdown", () => { show(pressed, true); sfx(scene, "click"); })
    .on("pointerup", () => { show(hover); onClick(); });
  return scene.add.container(x, y, [...faces, text, hit]);
}

/** A panel with its header banner sitting half over the top edge. Returns the pieces to add to a container centred on the panel. */
export function panelWithBanner(scene: Phaser.Scene, kind: "pause" | "victory" | "gameover", width: number, height: number, title?: string): Phaser.GameObjects.GameObject[] {
  const scale = Math.min(0.8, (width - 20) / 400);
  const parts: Phaser.GameObjects.GameObject[] = [nineSlice(scene, 0, 0, `panel_${kind}`, width, height)];
  // With a title of our own the blank banner is used; otherwise the one with its label drawn in.
  parts.push(scene.add.image(0, -height / 2, UI_ATLAS, title ? `banner_${kind}_blank` : `banner_${kind}`).setOrigin(0.5).setScale(scale));
  if (title) {
    parts.push(scene.add.text(0, -height / 2 + (42 - 52) * scale, title, { fontFamily: FONT, fontSize: `${Math.round(26 * scale / 0.8)}px`, fontStyle: "bold", color: "#ffffff", stroke: INK, strokeThickness: 5 }).setOrigin(0.5));
  }
  return parts;
}

/** Rebuilds a simple scene when the window size changes. */
export function restartOnResize(scene: Phaser.Scene, data?: () => object): void {
  const onResize = () => scene.scene.restart(data?.());
  scene.scale.on("resize", onResize);
  scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.scale.off("resize", onResize));
}
