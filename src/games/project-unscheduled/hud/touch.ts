/**
 * On-screen controls for phones: a joystick that appears under the left thumb,
 * and FIRE, SWAP (use) and SKILL buttons on the right. It only writes to the
 * shared PadState; the game scene reads it.
 */
import * as Phaser from "phaser";
import { UI_ATLAS } from "../assetManifest";
import { FONT } from "../scenes/ui";
import { stickVector, type PadState, type UseLabel } from "./pad";

const STICK_RADIUS = 56;
const ALPHA = 0.62;

interface Button { image: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; held: number | null }

export class TouchControls {
  private readonly ring: Phaser.GameObjects.Arc;
  private readonly knob: Phaser.GameObjects.Arc;
  private readonly fire: Button;
  private readonly use: Button;
  private readonly skill: Button;
  /** Cooldown ring drawn on the SKILL button. */
  readonly skillRing: Phaser.GameObjects.Graphics;
  private stickId: number | null = null;
  private origin = { x: 0, y: 0 };

  constructor(private readonly scene: Phaser.Scene, private readonly pad: PadState, private readonly blocked: () => boolean) {
    // Joystick + three buttons at once needs more than the two pointers Phaser starts with.
    if (scene.input.manager.pointersTotal < 5) scene.input.addPointer(5 - scene.input.manager.pointersTotal);
    this.ring = scene.add.circle(0, 0, STICK_RADIUS).setStrokeStyle(4, 0xffffff, 0.45).setFillStyle(0x000000, 0.18).setVisible(false).setDepth(20);
    this.knob = scene.add.circle(0, 0, 26, 0xc4b5fd, 0.75).setVisible(false).setDepth(21);
    this.fire = this.button("FIRE", 18, () => { pad.fire = true; }, () => { pad.fire = false; });
    this.use = this.button("SWAP", 13, () => { pad.use = true; });
    this.skill = this.button("SKILL", 13, () => { pad.skill = true; });
    this.skillRing = scene.add.graphics().setDepth(22);

    scene.input.on("pointerdown", this.down, this);
    scene.input.on("pointermove", this.move, this);
    scene.input.on("pointerup", this.up, this);
    scene.input.on("pointerupoutside", this.up, this);
    pad.active = true;
  }

  /** A round button that calls press on touch and release when that finger lifts or slides off. */
  private button(text: string, size: number, press: () => void, release?: () => void): Button {
    const image = this.scene.add.image(0, 0, UI_ATLAS, "btn_round_normal").setOrigin(0.5).setAlpha(ALPHA).setDepth(20).setInteractive();
    const label = this.scene.add.text(0, 0, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: "bold", color: "#ffffff", stroke: "#000000", strokeThickness: 4, align: "center" }).setOrigin(0.5).setDepth(21);
    const b: Button = { image, label, held: null };
    const face = (name: string) => image.setFrame(name, false, false);
    const let_go = (pointer: Phaser.Input.Pointer) => {
      if (b.held !== pointer.id) return;
      b.held = null;
      face("btn_round_normal");
      release?.();
    };
    image.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
      if (this.blocked()) return;
      b.held = pointer.id;
      face("btn_round_pressed");
      press();
    });
    image.on("pointerup", let_go);
    image.on("pointerout", let_go);
    return b;
  }

  /** Puts the buttons in the bottom-right corner for the current window size. */
  layout(width: number, height: number): void {
    const k = Phaser.Math.Clamp(Math.min(width, height) / 400, 0.85, 1.25);
    const place = (b: Button, x: number, y: number, px: number) => {
      b.image.setPosition(x, y).setScale((px * k) / 80);
      b.label.setPosition(x, y);
    };
    place(this.fire, width - 74 * k, height - 84 * k, 104);
    place(this.use, width - 62 * k, height - 204 * k, 76);
    place(this.skill, width - 190 * k, height - 62 * k, 76);
    this.skillRing.setPosition(this.skill.image.x, this.skill.image.y).setScale(k);
    this.release();
  }

  setUseLabel(label: UseLabel): void {
    if (this.use.label.text !== label) this.use.label.setText(label);
  }

  /** Draws the cooldown on the SKILL button: left = share of the cooldown still to run (0 = ready). */
  drawSkill(left: number, active: boolean): void {
    this.skillRing.clear().lineStyle(5, active ? 0xfde047 : left > 0 ? 0x8b5cf6 : 0x4ade80, 0.9).beginPath()
      .arc(0, 0, 36, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left), false).strokePath();
    this.skill.image.setAlpha(left > 0 && !active ? ALPHA * 0.6 : ALPHA);
  }

  /** Lets go of everything (a menu opened, the window changed size). */
  release(): void {
    this.stickId = null;
    this.pad.x = 0;
    this.pad.y = 0;
    this.pad.fire = false;
    this.ring.setVisible(false);
    this.knob.setVisible(false);
    for (const b of [this.fire, this.use, this.skill]) {
      b.held = null;
      b.image.setFrame("btn_round_normal", false, false);
    }
  }

  private down(pointer: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]): void {
    // The joystick starts wherever a free thumb lands on the left half, away from any button.
    if (this.stickId !== null || over.length > 0 || this.blocked() || pointer.x > this.scene.scale.width / 2) return;
    this.stickId = pointer.id;
    this.origin = { x: pointer.x, y: pointer.y };
    this.ring.setPosition(pointer.x, pointer.y).setVisible(true);
    this.knob.setPosition(pointer.x, pointer.y).setVisible(true);
  }

  private move(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.stickId) return;
    const dx = pointer.x - this.origin.x, dy = pointer.y - this.origin.y;
    const v = stickVector(dx, dy, STICK_RADIUS);
    this.pad.x = v.x;
    this.pad.y = v.y;
    const len = Math.hypot(dx, dy) || 1;
    const reach = Math.min(len, STICK_RADIUS);
    this.knob.setPosition(this.origin.x + (dx / len) * reach, this.origin.y + (dy / len) * reach);
  }

  private up(pointer: Phaser.Input.Pointer): void {
    if (pointer.id !== this.stickId) return;
    this.stickId = null;
    this.pad.x = 0;
    this.pad.y = 0;
    this.ring.setVisible(false);
    this.knob.setVisible(false);
  }
}
