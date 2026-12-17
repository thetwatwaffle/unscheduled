/** Title screen. */
import * as Phaser from "phaser";
import { playMusic } from "../audio";
import { FACTIONS, GAME_SUBTITLE, GAME_TITLE } from "../config";
import { SCENES } from "../events";
import { COLORS, FONT, makeButton, restartOnResize } from "./ui";

export class MenuScene extends Phaser.Scene {
  constructor() {
    super(SCENES.Menu);
  }

  create(): void {
    playMusic(this.game, "title");
    const { width, height } = this.scale;
    const size = Math.round(Math.min(64, Math.max(26, width / 13)));
    const wrap = { width: width - 40 };
    const title = this.add.text(width / 2, height * 0.3, GAME_TITLE, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: "bold", color: COLORS.text, align: "center", wordWrap: wrap }).setOrigin(0.5);
    const sub = this.add.text(width / 2, title.y + title.height / 2 + 14, GAME_SUBTITLE, { fontFamily: FONT, fontSize: `${Math.max(15, Math.round(size * 0.36))}px`, color: "#c4b5fd", align: "center", wordWrap: wrap }).setOrigin(0.5, 0);
    this.add.text(width / 2, sub.y + sub.height + 10, `Fight for ${FACTIONS.player}`, { fontFamily: FONT, fontSize: "14px", color: COLORS.dim }).setOrigin(0.5, 0);
    const start = () => this.scene.start(SCENES.CharacterSelect);
    makeButton(this, width / 2, height * 0.66, "Start", start);
    this.input.keyboard?.once("keydown-ENTER", start);
    this.input.keyboard?.once("keydown-SPACE", start);
    restartOnResize(this);
  }
}
