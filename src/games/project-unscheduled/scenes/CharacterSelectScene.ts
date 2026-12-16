/** Pick a character: one card per entry in the characters registry. */
import * as Phaser from "phaser";
import { animKey, CHARACTERS, type CharacterDef } from "../characters";
import { FRAME } from "../config";
import { SCENES } from "../events";
import { playVoice } from "../voice";
import { COLORS, FONT, makeButton, restartOnResize } from "./ui";

/** Full-bar values for the stat bars. */
const STAT_MAX = { maxHp: 8, maxArmor: 8, maxEnergy: 240, speed: 160 } as const;
const STAT_ROWS = [
  { key: "maxHp", label: "HP", color: COLORS.hp },
  { key: "maxArmor", label: "Armor", color: COLORS.armor },
  { key: "maxEnergy", label: "Energy", color: COLORS.energy },
  { key: "speed", label: "Speed", color: COLORS.speed },
] as const;

export class CharacterSelectScene extends Phaser.Scene {
  private selected = 0;
  private frames: Phaser.GameObjects.Rectangle[] = [];

  constructor() {
    super(SCENES.CharacterSelect);
  }

  init(data: { selected?: number }): void {
    this.selected = Phaser.Math.Clamp(data.selected ?? this.selected, 0, CHARACTERS.length - 1);
  }

  create(): void {
    const { width, height } = this.scale;
    this.frames = [];
    this.add.text(width / 2, 30, "Choose your character", { fontFamily: FONT, fontSize: "24px", fontStyle: "bold", color: COLORS.text }).setOrigin(0.5);

    // Side by side on wide screens, stacked on phones.
    const n = CHARACTERS.length;
    const wide = width >= 720;
    const top = 62;
    const bottom = height - 82;
    const gap = 12;
    CHARACTERS.forEach((def, i) => {
      if (wide) {
        const w = Math.min(250, (width - 40 - gap * (n - 1)) / n);
        const h = Math.min(400, bottom - top);
        const x0 = width / 2 - (n * w + (n - 1) * gap) / 2;
        this.card(def, i, x0 + i * (w + gap), top + (bottom - top - h) / 2, w, h, false);
      } else {
        const h = Math.min(170, (bottom - top - gap * (n - 1)) / n);
        this.card(def, i, 14, top + i * (h + gap), width - 28, h, true);
      }
    });

    makeButton(this, width / 2, height - 44, "Play", () => this.confirm());
    const kb = this.input.keyboard;
    kb?.on("keydown-LEFT", () => this.select(this.selected - 1));
    kb?.on("keydown-UP", () => this.select(this.selected - 1));
    kb?.on("keydown-RIGHT", () => this.select(this.selected + 1));
    kb?.on("keydown-DOWN", () => this.select(this.selected + 1));
    kb?.on("keydown-ENTER", () => this.confirm());
    kb?.on("keydown-SPACE", () => this.confirm());
    kb?.on("keydown-ESC", () => this.scene.start(SCENES.Menu));
    this.highlight();
    restartOnResize(this, () => ({ selected: this.selected }));
  }

  /** One character card. `compact` puts the portrait on the left for phone layouts. */
  private card(def: CharacterDef, index: number, x: number, y: number, w: number, h: number, compact: boolean): void {
    const frame = this.add.rectangle(x, y, w, h, COLORS.panel).setOrigin(0).setStrokeStyle(2, COLORS.panelEdge);
    frame.setInteractive({ useHandCursor: true }).on("pointerup", () => {
      // First tap picks the card; tapping the picked card again starts the run.
      if (this.selected === index) this.confirm();
      else this.select(index);
    });
    this.frames.push(frame);

    const spriteH = compact ? Math.min(84, h - 24) : Math.min(120, h * 0.34);
    const sx = compact ? x + 16 + spriteH / 2 : x + w / 2;
    const feetY = compact ? y + h / 2 + spriteH / 2 : y + 18 + spriteH;
    this.add.sprite(sx, feetY, def.sheet.key, 0).setOrigin(0.5, def.sheet.originY).setScale(spriteH / FRAME).play(animKey(def.id, "idle", "S"));

    const tx = compact ? x + 32 + spriteH : x + 14;
    const tw = x + w - 14 - tx;
    let ty = compact ? y + 10 : feetY + 12;
    const name = this.add.text(tx, ty, def.name, { fontFamily: FONT, fontSize: compact ? "16px" : "18px", fontStyle: "bold", color: COLORS.text, wordWrap: { width: tw } });
    ty += name.height + 4;
    const rowH = compact ? Math.max(13, Math.min(18, (y + h - 28 - ty) / STAT_ROWS.length)) : 20;
    for (const row of STAT_ROWS) {
      const value = def.stats[row.key];
      const labelW = 50;
      this.add.text(tx, ty, row.label, { fontFamily: FONT, fontSize: "12px", color: COLORS.dim });
      const barW = Math.max(20, tw - labelW - 30);
      this.add.rectangle(tx + labelW, ty + 7, barW, 7, 0x000000, 0.5).setOrigin(0, 0.5);
      this.add.rectangle(tx + labelW, ty + 7, barW * Math.min(1, value / STAT_MAX[row.key]), 7, row.color).setOrigin(0, 0.5);
      this.add.text(tx + tw, ty, String(value), { fontFamily: FONT, fontSize: "12px", color: COLORS.text }).setOrigin(1, 0);
      ty += rowH;
    }
    this.add.text(tx, ty + 2, `Skill: ${def.skill.name}`, { fontFamily: FONT, fontSize: "13px", fontStyle: "bold", color: "#c4b5fd", wordWrap: { width: tw } });
    if (!compact) {
      this.add.text(tx, ty + 24, def.skill.description, { fontFamily: FONT, fontSize: "12px", color: COLORS.dim, wordWrap: { width: tw } });
    }
  }

  private select(index: number): void {
    const next = Phaser.Math.Wrap(index, 0, CHARACTERS.length);
    if (next === this.selected) return;
    this.selected = next;
    this.highlight();
    const def = CHARACTERS[next];
    if (def) playVoice(def.id, "select");
  }

  private highlight(): void {
    this.frames.forEach((frame, i) => {
      const on = i === this.selected;
      frame.setStrokeStyle(on ? 3 : 2, on ? COLORS.accentHover : COLORS.panelEdge).setFillStyle(on ? 0x2a2543 : COLORS.panel);
    });
  }

  private confirm(): void {
    const def = CHARACTERS[this.selected];
    if (!def) return;
    playVoice(def.id, "select");
    this.scene.start(SCENES.Game, { characterId: def.id });
  }
}
