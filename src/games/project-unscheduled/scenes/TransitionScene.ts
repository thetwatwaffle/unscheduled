/**
 * The black curtain between maps. It runs on top of every other scene for the
 * whole visit, so a fade works even while the game scene is paused or being
 * rebuilt: cover() fades to black, the caller swaps the map behind it, and
 * reveal() shows the stage card and fades back in.
 */
import * as Phaser from "phaser";
import { SCENES } from "../events";
import { FONT } from "./ui";

export const FADE_MS = 300;
/** How long the stage card stays up before the fade-in starts. */
export const CARD_HOLD_MS = 550;
/** If the map behind the curtain never reports back, the curtain opens by itself after this long. */
const WATCHDOG_MS = 5000;

export class TransitionScene extends Phaser.Scene {
  private curtain!: Phaser.GameObjects.Rectangle;
  private card!: Phaser.GameObjects.Text;
  private watchdog: Phaser.Time.TimerEvent | undefined;
  /** True from the start of a cover until the fade-in has finished. */
  busy = false;

  constructor() {
    super(SCENES.Transition);
  }

  create(): void {
    this.busy = false;
    this.curtain = this.add.rectangle(0, 0, 10, 10, 0x000000, 1).setOrigin(0).setAlpha(0).setVisible(false);
    this.card = this.add.text(0, 0, "", { fontFamily: FONT, fontSize: "34px", fontStyle: "bold", color: "#fde68a", stroke: "#000000", strokeThickness: 6, align: "center" }).setOrigin(0.5).setAlpha(0);
    this.layout();
    this.scale.on("resize", this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.scale.off("resize", this.layout, this));
  }

  private layout(): void {
    const { width, height } = this.scale;
    this.curtain.setSize(width, height);
    this.card.setPosition(width / 2, height / 2).setFontSize(Math.max(18, Math.min(34, width / 14))).setWordWrapWidth(width - 32);
  }

  /** Fades to black, then calls done (once) with the screen fully covered. */
  cover(done: () => void): void {
    this.busy = true;
    this.stopAll();
    this.card.setAlpha(0);
    // While it is up the curtain swallows every click and tap meant for the scenes below.
    this.curtain.setVisible(true).setInteractive();
    this.tweens.add({
      targets: this.curtain, alpha: 1, duration: FADE_MS * (1 - this.curtain.alpha),
      onComplete: () => {
        this.watchdog = this.time.delayedCall(WATCHDOG_MS, () => this.reveal(null));
        done();
      },
    });
  }

  /** Shows the stage card on black (null = no card), then fades in and calls done. */
  reveal(card: string | null, done: () => void = () => undefined): void {
    this.busy = true;
    this.stopAll();
    this.curtain.setVisible(true).setAlpha(1).setInteractive();
    this.card.setText(card ?? "").setAlpha(card ? 1 : 0);
    const delay = card ? CARD_HOLD_MS : 0;
    this.tweens.add({ targets: this.card, alpha: 0, delay, duration: FADE_MS });
    this.tweens.add({
      targets: this.curtain, alpha: 0, delay, duration: FADE_MS,
      onComplete: () => {
        this.curtain.setVisible(false).disableInteractive();
        this.busy = false;
        done();
      },
    });
  }

  private stopAll(): void {
    this.watchdog?.remove();
    this.watchdog = undefined;
    this.tweens.killTweensOf([this.curtain, this.card]);
  }
}
