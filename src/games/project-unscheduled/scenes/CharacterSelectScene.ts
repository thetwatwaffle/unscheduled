/** Pick a character: one card per entry in the characters registry, in pages that fit the screen. */
import * as Phaser from "phaser";
import { playMusic } from "../audio";
import { sfx } from "../combat/sound";
import { CHARACTERS, previewFrame, type CharacterDef } from "../characters";
import { MIN_MAX_ENERGY } from "../config";
import { SCENES } from "../events";
import { selectLayout } from "../hud/selectLayout";
import { playVoice } from "../voice";
import { getWeapon } from "../weapons";
import { COLORS, FONT, makeButton, restartOnResize } from "./ui";

/** Full-bar values for the stat bars. */
const STAT_MAX = { maxHp: 8, maxArmor: 8, maxEnergy: 320, speed: 170 } as const;
const STAT_ROWS = [
  { key: "maxHp", label: "HP", color: COLORS.hp },
  { key: "maxArmor", label: "Armor", color: COLORS.armor },
  { key: "maxEnergy", label: "Energy", color: COLORS.energy },
  { key: "speed", label: "Speed", color: COLORS.speed },
] as const;

/** Shown on the card of a character whose weapon, skill and numbers are stand-ins. */
const TEMP_NOTE = "Temporary loadout";

export class CharacterSelectScene extends Phaser.Scene {
  private selected = 0;
  private page = 0;
  private perPage = 1;
  private frames = new Map<number, Phaser.GameObjects.Rectangle>();

  constructor() {
    super(SCENES.CharacterSelect);
  }

  init(data: { selected?: number }): void {
    this.selected = Phaser.Math.Clamp(data.selected ?? this.selected, 0, CHARACTERS.length - 1);
  }

  create(): void {
    playMusic(this.game, "title");
    const { width, height } = this.scale;
    this.frames = new Map();
    this.add.text(width / 2, 30, "Choose your character", { fontFamily: FONT, fontSize: "24px", fontStyle: "bold", color: COLORS.text }).setOrigin(0.5);

    const n = CHARACTERS.length;
    const L = selectLayout(width, height, n);
    this.perPage = L.perPage;
    this.page = Math.floor(this.selected / L.perPage);
    const top = 58, gap = 10;
    const first = this.page * L.perPage;
    const shown = CHARACTERS.slice(first, first + L.perPage);
    const usedCols = Math.min(L.cols, shown.length);
    const x0 = L.wide ? width / 2 - (usedCols * L.cardW + (usedCols - 1) * gap) / 2 : 14;
    shown.forEach((def, i) => {
      const col = i % L.cols, row = Math.floor(i / L.cols);
      this.card(def, first + i, x0 + col * (L.cardW + gap), top + row * (L.cardH + gap), L.cardW, L.cardH, !L.wide);
    });

    // Paging: arrows either side of the page count, above the Play button.
    const navY = height - 86;
    if (L.pages > 1) {
      const arrow = (x: number, text: string, to: number) => {
        const t = this.add.text(x, navY, text, { fontFamily: FONT, fontSize: "26px", fontStyle: "bold", color: COLORS.text, backgroundColor: "#2a2543", padding: { x: 14, y: 4 } }).setOrigin(0.5).setInteractive({ useHandCursor: true });
        t.on("pointerup", () => this.toPage(to));
      };
      arrow(width / 2 - 86, "‹", this.page - 1);
      arrow(width / 2 + 86, "›", this.page + 1);
      this.add.text(width / 2, navY, `${this.page + 1} / ${L.pages}`, { fontFamily: FONT, fontSize: "15px", color: COLORS.dim }).setOrigin(0.5);
      // A swipe turns the page on phones.
      this.input.on("pointerup", (p: Phaser.Input.Pointer) => {
        const dx = p.upX - p.downX;
        if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(p.upY - p.downY) * 1.5) this.toPage(this.page + (dx < 0 ? 1 : -1));
      });
    }

    makeButton(this, width / 2, height - 40, "Play", () => this.confirm());
    const kb = this.input.keyboard;
    kb?.on("keydown-LEFT", () => this.select(this.selected - 1));
    kb?.on("keydown-RIGHT", () => this.select(this.selected + 1));
    kb?.on("keydown-UP", () => this.select(this.selected - L.cols));
    kb?.on("keydown-DOWN", () => this.select(this.selected + L.cols));
    kb?.on("keydown-ENTER", () => this.confirm());
    kb?.on("keydown-SPACE", () => this.confirm());
    kb?.on("keydown-ESC", () => this.scene.start(SCENES.Menu));
    this.highlight();
    restartOnResize(this, () => ({ selected: this.selected }));
  }

  /** One character card. `compact` puts the portrait on the left for phone layouts. */
  private card(def: CharacterDef, index: number, x: number, y: number, w: number, h: number, compact: boolean): void {
    const frame = this.add.rectangle(x, y, w, h, COLORS.panel).setOrigin(0).setStrokeStyle(2, COLORS.panelEdge);
    frame.setInteractive({ useHandCursor: true }).on("pointerup", (p: Phaser.Input.Pointer) => {
      // A swipe is not a tap.
      if (Math.abs(p.upX - p.downX) > 30) return;
      // First tap picks the card; tapping the picked card again starts the run.
      if (this.selected === index) this.confirm();
      else this.select(index);
    });
    this.frames.set(index, frame);

    const art = compact ? Math.min(92, h - 16) : Math.min(104, h * 0.36, w - 24);
    const px = compact ? x + 10 + art / 2 : x + w / 2;
    const py = compact ? y + h / 2 : y + 8 + art / 2;
    // Each card shows its own character sheet, standing and facing the player (not the legacy UI portrait atlas).
    this.add.image(px, py, def.sheet.key, previewFrame(def)).setOrigin(0.5).setDisplaySize(art, art);

    const tx = compact ? x + 20 + art : x + 10;
    const tw = x + w - 10 - tx;
    let ty = compact ? y + 6 : y + 12 + art;
    const name = this.add.text(tx, ty, def.name, { fontFamily: FONT, fontSize: compact ? "15px" : "15px", fontStyle: "bold", color: COLORS.text, wordWrap: { width: tw } });
    ty += name.height + 1;
    const weapon = getWeapon(def.signatureWeapon);
    const gun = this.add.text(tx, ty, weapon?.name ?? "", { fontFamily: FONT, fontSize: "12px", fontStyle: "bold", color: "#fbbf24", wordWrap: { width: tw } });
    ty += gun.height + 3;
    const below = (compact ? 1 : 2) * 15;
    const rowH = Math.max(10, Math.min(15, (y + h - 6 - below - ty) / STAT_ROWS.length));
    for (const row of STAT_ROWS) {
      const value = row.key === "maxEnergy" ? Math.max(MIN_MAX_ENERGY, def.stats.maxEnergy) : def.stats[row.key];
      const labelW = 44;
      const size = rowH < 13 ? "10px" : "11px";
      this.add.text(tx, ty, row.label, { fontFamily: FONT, fontSize: size, color: COLORS.dim });
      const barW = Math.max(20, tw - labelW - 28);
      this.add.rectangle(tx + labelW, ty + 6, barW, 6, 0x000000, 0.5).setOrigin(0, 0.5);
      this.add.rectangle(tx + labelW, ty + 6, barW * Math.min(1, value / STAT_MAX[row.key]), 6, row.color).setOrigin(0, 0.5);
      this.add.text(tx + tw, ty, String(value), { fontFamily: FONT, fontSize: size, color: COLORS.text }).setOrigin(1, 0);
      ty += rowH;
    }
    const extra = compact ? `${def.skill.name}${def.passive ? ` · ${def.passive.name}` : ""}${def.temporary ? ` · ${TEMP_NOTE}` : ""}` : `Skill: ${def.skill.name}`;
    this.add.text(tx, ty + 1, extra, { fontFamily: FONT, fontSize: "11px", fontStyle: "bold", color: "#c4b5fd" }).setCrop(0, 0, tw, 16);
    if (!compact && !def.passive && def.temporary) this.add.text(tx, ty + 15, TEMP_NOTE, { fontFamily: FONT, fontSize: "11px", color: COLORS.dim }).setCrop(0, 0, tw, 16);
    if (!compact && def.passive) this.add.text(tx, ty + 15, `Passive: ${def.passive.name}`, { fontFamily: FONT, fontSize: "11px", fontStyle: "bold", color: "#86efac" }).setCrop(0, 0, tw, 16);
  }

  private toPage(page: number): void {
    const pages = Math.ceil(CHARACTERS.length / this.perPage);
    const next = Phaser.Math.Wrap(page, 0, pages);
    if (next === this.page) return;
    this.scene.restart({ selected: Math.min(CHARACTERS.length - 1, next * this.perPage) });
  }

  private select(index: number): void {
    const next = Phaser.Math.Wrap(index, 0, CHARACTERS.length);
    if (next === this.selected) return;
    this.selected = next;
    const def = CHARACTERS[next];
    if (def) playVoice(def.id, "select");
    sfx(this, "click");
    // Stepping past the edge of a page turns it.
    if (Math.floor(next / this.perPage) !== this.page) this.scene.restart({ selected: next });
    else this.highlight();
  }

  private highlight(): void {
    for (const [i, frame] of this.frames) {
      const on = i === this.selected;
      frame.setStrokeStyle(on ? 3 : 2, on ? COLORS.accentHover : COLORS.panelEdge).setFillStyle(on ? 0x2a2543 : COLORS.panel);
    }
  }

  private confirm(): void {
    const def = CHARACTERS[this.selected];
    if (!def) return;
    playVoice(def.id, "select");
    sfx(this, "confirm");
    this.scene.start(SCENES.Game, { characterId: def.id });
  }
}
