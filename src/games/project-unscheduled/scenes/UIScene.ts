/**
 * The HUD, drawn on top of the map by its own scene so the camera zoom never
 * touches it: bars, coins, powder, stage, minimap, weapon slots, skill ring,
 * the stand-on pop-up, and the pause, buff and run-summary screens.
 */
import * as Phaser from "phaser";
import { ITEM_FRAMES, ITEMS_ATLAS, itemTex, UI_ATLAS, UI_V2_ATLAS } from "../assetManifest";
import { getVolume, nextVolume, setVolume } from "../audio";
import type { BossStatus } from "../bosses";
import { getBuff } from "../buffs";
import { previewFrame } from "../characters";
import { energyCost } from "../combat/rules";
import { sfx } from "../combat/sound";
import { ENERGY_REGEN, FACTIONS, isDevMode, PHONE_MAX_WIDTH } from "../config";
import type { GameHost } from "../createGame";
import { EV, REG_BOSS, REG_HOST, REG_MAP, REG_PAD, REG_RUN, REG_UI_PRESS, REG_USE, REG_WEAPONS, SCENES, type Banner, type BossIntro, type HoverInfo, type RunEnd, type WeaponState } from "../events";
import { reducedMotion } from "../fx";
import { formatTime, minimapView, type MapState } from "../hud/minimap";
import { newPad, type PadState, type UseLabel } from "../hud/pad";
import { TouchControls } from "../hud/touch";
import type { RunSnapshot } from "../run";
import { isMuted, setMuted } from "../settings";
import { getWeapon, RARITY_COLOR, weaponStatLines } from "../weapons";
import type { GameScene } from "./GameScene";
import { COLORS, FONT, INK, makeButton, nineSlice, panelWithBanner, uiInfo, type ButtonKind } from "./ui";

/** The three stat bars, top to bottom: bar art from the cartoon kit, icon from ui_v2. */
const BARS = [{ bar: "hp", icon: "hud_hp" }, { bar: "armor", icon: "hud_armor" }, { bar: "energy", icon: "hud_energy" }] as const;
/** Stat bars are drawn at this share of their 288x40 art, one every BAR_STEP px. */
const BAR_SCALE = 0.72, BAR_STEP = 31, BAR_H = 40;
/** Narrowest a bar fill can be before its round end squashes. */
const FILL_MIN = 22;
/** Where the bars start, right of the character's head. */
const BARS_X = 66;
const MARGIN = 8;
/** Side of the minimap, before the HUD scale. */
const MINIMAP = 132;
/** Minimap grid: a 24px room every 34px, joined by corridor pieces (the kit's 28px rooms at MM_SCALE). */
const MM_STEP = 34, MM_SCALE = 0.85;
/** Weapon slot art is 136px; the held weapon's slot is drawn bigger. */
const SLOT = 136;
const SLOT_BIG = 0.66, SLOT_SMALL = 0.45;
/** The boss bar's art: 760x60 with the fill window starting 9px in, 742 wide. */
const BOSS_BAR = { w: 760, h: 60, x: 9, fill: 742, plateH: 76 } as const;

type Overlay = { kind: "pause" } | { kind: "buffs"; ids: string[] } | { kind: "summary"; end: RunEnd } | { kind: "tbc" };
type Text = Phaser.GameObjects.Text;
type Image = Phaser.GameObjects.Image;

const label = (size: number, color = "#ffffff", bold = true): Phaser.Types.GameObjects.Text.TextStyle =>
  ({ fontFamily: FONT, fontSize: `${size}px`, fontStyle: bold ? "bold" : "normal", color, stroke: INK, strokeThickness: 4 });

export class UIScene extends Phaser.Scene {
  private topLeft!: Phaser.GameObjects.Container;
  private topRight!: Phaser.GameObjects.Container;
  private bottomRight!: Phaser.GameObjects.Container;
  private bars: { fill: Phaser.GameObjects.NineSlice; width: number; text: Text }[] = [];
  private hearts!: Phaser.GameObjects.Container;
  private coins!: Text;
  private powder!: { powder_7oh: Text; powder_mgm15: Text };
  private stage!: Text;
  private minimap!: Phaser.GameObjects.Container;
  private slots: { frame: Image; icon: Image }[] = [];
  private costBadge!: Image;
  private cost!: Text;
  private ring!: Phaser.GameObjects.Graphics;
  private skillText!: Text;
  private skillName!: Text;
  private hint!: Text;
  private banner!: Text;
  private popup: Phaser.GameObjects.Container | undefined;
  private hover: HoverInfo | null = null;
  private overlay: Overlay | null = null;
  private overlayBox: Phaser.GameObjects.Container | undefined;
  private costMult = 1;
  private minimapParts: Phaser.GameObjects.GameObject[] = [];
  /** The keyboard skill ring; on touch the SKILL button shows the cooldown instead. */
  private skillParts: (Image | Text | Phaser.GameObjects.Graphics)[] = [];
  private touch: TouchControls | undefined;
  private bossBar!: Phaser.GameObjects.Container;
  private bossFill!: Image;
  private bossTrail!: Image;
  private bossShield!: Phaser.GameObjects.Rectangle;
  private bossName!: Text;
  private bossPlate!: Image;
  /** Share of the bar the pale "recent damage" trail still covers. */
  private trail = 1;
  private card: Phaser.GameObjects.Container | undefined;
  private rotateHint!: Text;
  /** The passive's little cooldown icon under the stat panel (hidden for characters without one). */
  private passiveBox!: Phaser.GameObjects.Container;
  private passiveIcon!: Phaser.GameObjects.Sprite;
  private passiveRing!: Phaser.GameObjects.Graphics;
  private passiveText!: Text;
  private lowEnergy!: Text;
  private energyLow = false;
  private keys!: { icon: Image; text: Text };

  constructor() {
    super(SCENES.UI);
  }

  private get gameScene(): GameScene {
    return this.scene.get(SCENES.Game) as GameScene;
  }

  private get host(): GameHost | undefined {
    return this.registry.get(REG_HOST) as GameHost | undefined;
  }

  create(): void {
    this.overlay = null;
    this.overlayBox = undefined;
    this.popup = undefined;
    this.hover = null;
    this.touch = undefined;
    this.card = undefined;
    this.buildTopLeft();
    this.buildTopRight();
    this.buildBottomRight();
    this.buildBossBar();
    this.rotateHint = this.add.text(0, 0, "Tip: turn your phone sideways for a wider view", label(13, "#e9d5ff", false)).setOrigin(0.5).setAlpha(0).setDepth(9);
    this.banner = this.add.text(0, 0, "", { ...label(28), strokeThickness: 6, align: "center" }).setOrigin(0.5).setAlpha(0).setDepth(10);
    const keys = `WASD / arrows: move   Hold click: fire   Q: swap   E: use   Space: skill   Esc: pause${isDevMode() ? "   K: take damage, N: next stage, T: passive ready (dev)" : ""}`;
    this.hint = this.add.text(12, 0, keys, label(12, COLORS.dim, false)).setOrigin(0, 1);

    const run = this.registry.get(REG_RUN) as RunSnapshot | undefined;
    if (run) this.renderRun(run);
    const weapons = this.registry.get(REG_WEAPONS) as WeaponState | undefined;
    if (weapons) this.renderWeapons(weapons);
    const map = this.registry.get(REG_MAP) as MapState | undefined;
    if (map) this.renderMap(map);
    this.renderBoss((this.registry.get(REG_BOSS) as BossStatus | null | undefined) ?? null);
    // On-screen controls: straight away on phones and tablets, otherwise the first time the screen is touched.
    const device = this.sys.game.device;
    if (this.pad().active || (device.input.touch && (device.os.android || device.os.iOS || device.os.iPad))) this.enableTouch();
    this.layout();

    const ev = this.game.events;
    const listeners: [string, (...args: never[]) => void][] = [
      [EV.RunChanged, this.renderRun], [EV.WeaponsChanged, this.renderWeapons], [EV.MapChanged, this.renderMap],
      [EV.Hover, this.showHover], [EV.Banner, this.showBanner], [EV.BossChanged, this.renderBoss], [EV.BossIntro, this.showBossCard],
      [EV.BuffChoice, (ids: string[]) => this.open({ kind: "buffs", ids })],
      [EV.RunEnded, (end: RunEnd) => this.open({ kind: "summary", end })],
    ];
    for (const [name, fn] of listeners) ev.on(name, fn, this);
    this.scale.on("resize", this.layout, this);
    const togglePause = () => this.togglePause();
    this.input.keyboard?.on("keydown-ESC", togglePause);
    this.input.keyboard?.on("keydown-P", togglePause);
    const release = () => this.registry.set(REG_UI_PRESS, false);
    // A press on an open screen (a buff card, a menu button) must not fire the weapon when play resumes.
    const press = (pointer: Phaser.Input.Pointer) => {
      if (this.overlay) this.registry.set(REG_UI_PRESS, true);
      if (pointer.wasTouch && !this.touch) {
        this.enableTouch();
        this.layout();
      }
    };
    // The game pauses itself when the tab is hidden or the window loses focus.
    const autoPause = () => { if (!this.overlay) this.togglePause(); };
    this.game.events.on(Phaser.Core.Events.BLUR, autoPause);
    this.game.events.on(Phaser.Core.Events.HIDDEN, autoPause);
    this.input.on("pointerdown", press);
    this.input.on("pointerup", release);
    this.input.on("pointerupoutside", release);
    this.host?.hudShown(true);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      for (const [name, fn] of listeners) ev.off(name, fn, this);
      this.scale.off("resize", this.layout, this);
      this.input.keyboard?.off("keydown-ESC", togglePause);
      this.input.keyboard?.off("keydown-P", togglePause);
      this.input.off("pointerdown", press);
      this.game.events.off(Phaser.Core.Events.BLUR, autoPause);
      this.game.events.off(Phaser.Core.Events.HIDDEN, autoPause);
      this.touch?.release();
      this.input.off("pointerup", release);
      this.input.off("pointerupoutside", release);
      this.registry.set(REG_UI_PRESS, false);
      this.host?.hudShown(false);
    });
  }

  // ---------------------------------------------------------------- building

  /** The character's head in a ring, three stat bars beside it, and under them the passive's cooldown and the spare lives. */
  private buildTopLeft(): void {
    const def = this.gameScene.character;
    const ring = this.add.graphics().fillStyle(0x221634, 0.9).fillCircle(30, 46, 30).lineStyle(3, 0xd9b8ff, 1).strokeCircle(30, 46, 30);
    // No drawn head yet (temporary characters): the sheet's own standing frame.
    const head = (def.hudHead ? this.add.image(30, 46, UI_V2_ATLAS, def.hudHead) : this.add.image(30, 46, def.sheet.key, previewFrame(def))).setOrigin(0.5).setDisplaySize(54, 54);
    const parts: Phaser.GameObjects.GameObject[] = [ring, head];
    this.bars = BARS.map(({ bar, icon }, i) => {
      // Trough, fill (9-sliced to value/max so its round end survives), frame, number; then the icon overlapping the left end.
      const inner = uiInfo(this, `bar_${bar}_bg`).inner ?? { x: 9, y: 9, w: 270, h: 22 };
      const cut = uiInfo(this, `bar_${bar}_fill`).nineSlice ?? { left: 22, top: 14, right: 22, bottom: 16 };
      const bg = this.add.image(0, 0, UI_ATLAS, `bar_${bar}_bg`).setOrigin(0);
      const fill = this.add.nineslice(inner.x, 0, UI_ATLAS, `bar_${bar}_fill`, inner.w, BAR_H, cut.left, cut.right, cut.top, cut.bottom).setOrigin(0);
      const frame = this.add.image(0, 0, UI_ATLAS, `bar_${bar}_frame`).setOrigin(0);
      const text = this.add.text(144, BAR_H / 2 - 1, "", label(17)).setOrigin(0.5);
      const y = 2 + i * BAR_STEP;
      parts.push(this.add.container(BARS_X + 14, y, [bg, fill, frame, text]).setScale(BAR_SCALE));
      parts.push(this.add.image(BARS_X + 10, y + (BAR_H * BAR_SCALE) / 2, UI_V2_ATLAS, icon).setOrigin(0.5).setDisplaySize(32, 32));
      return { fill, width: inner.w, text };
    });
    const below = 2 + BARS.length * BAR_STEP + 16;
    // The passive's cooldown icon, then one small heart per extra life.
    const ps = this.gameScene.passiveStatus();
    this.passiveIcon = this.add.sprite(0, 0, ps?.icon.key ?? (def.hudHead ? UI_V2_ATLAS : def.sheet.key), ps?.icon.frame ?? def.hudHead ?? previewFrame(def)).setOrigin(0.5);
    this.passiveIcon.setDisplaySize(30, 30);
    this.passiveRing = this.add.graphics();
    this.passiveText = this.add.text(24, 0, "", label(12, "#86efac")).setOrigin(0, 0.5);
    this.passiveBox = this.add.container(BARS_X + 22, below, [this.add.circle(0, 0, 19, 0x221634, 0.9), this.passiveIcon, this.passiveRing, this.passiveText]).setVisible(ps !== null);
    this.hearts = this.add.container(BARS_X + (ps ? 150 : 8), below - 9);
    this.lowEnergy = this.add.text(BARS_X + 14 + 288 * BAR_SCALE + 6, 2 + 2 * BAR_STEP + (BAR_H * BAR_SCALE) / 2, "LOW\nENERGY", { ...label(11, "#7dd3fc"), align: "left", lineSpacing: -3 }).setOrigin(0, 0.5).setVisible(false);
    this.topLeft = this.add.container(MARGIN, MARGIN, [...parts, this.hearts, this.passiveBox, this.lowEnergy]);
  }

  /** Right-aligned: everything sits at negative x from the corner. */
  private buildTopRight(): void {
    // The round button swaps faces; its symbol follows the pressed face 4px down.
    const pause = this.add.image(-25, 25, UI_ATLAS, "btn_round_normal").setOrigin(0.5).setScale(0.62);
    const symbol = this.add.image(-25, 25 - 2 * 0.62, UI_ATLAS, "icon_pause").setOrigin(0.5).setScale(0.62);
    // setFrame would move the origin to the frame's own pivot, so the origin is left alone on every swap.
    const face = (name: string, down = false) => { pause.setFrame(name, false, false); symbol.setY(25 + (down ? 2 : -2) * 0.62); };
    pause.setInteractive({ useHandCursor: true })
      .on("pointerover", () => face("btn_round_hover"))
      .on("pointerout", () => face("btn_round_normal"))
      .on("pointerdown", () => { this.registry.set(REG_UI_PRESS, true); face("btn_round_pressed", true); })
      .on("pointerup", () => { face("btn_round_normal"); this.togglePause(); });
    // Coin pill: the kit's pill stretched sideways, the ui_v2 coin at its left, the count in gold.
    const pillW = 164, pillScale = 0.75;
    const cx = -56 - pillW * pillScale;
    const cut = uiInfo(this, "counter_pill").nineSlice ?? { left: 30, top: 24, right: 30, bottom: 28 };
    const pill = this.add.nineslice(cx, 4, UI_ATLAS, "counter_pill", pillW, 56, cut.left, cut.right, cut.top, cut.bottom).setOrigin(0).setScale(pillScale);
    const coin = this.add.image(cx + 24, 4 + 26 * pillScale, UI_V2_ATLAS, "hud_coins").setOrigin(0.5).setDisplaySize(30, 30);
    this.coins = this.add.text(cx + 46, 4 + 26 * pillScale, "0", label(17, "#ffecaa")).setOrigin(0, 0.5);

    // Second row: the two powder counters, then the stage.
    const row = 64;
    this.stage = this.add.text(0, row, "", label(18, "#e9d5ff")).setOrigin(1, 0.5);
    const counter = (frame: string, x: number) => {
      const icon = this.add.image(x, row, ITEMS_ATLAS, frame).setOrigin(0.5).setScale(0.4);
      const text = this.add.text(x + 15, row, "0", label(15)).setOrigin(0, 0.5);
      return { icon, text };
    };
    const a = counter(ITEM_FRAMES.pickups.powder_7oh, -164), b = counter(ITEM_FRAMES.pickups.powder_mgm15, -112);
    this.powder = { powder_7oh: a.text, powder_mgm15: b.text };
    // Vendor keycards: shown only while the player holds one.
    const key = this.add.image(-220, row, UI_V2_ATLAS, "hud_keys").setOrigin(0.5).setDisplaySize(26, 26);
    const keyText = this.add.text(-204, row, "0", label(15)).setOrigin(0, 0.5);
    this.keys = { icon: key, text: keyText };

    const top = 86;
    // Background and frame are 9-sliced to a square (at 0.6 so their rims stay in proportion), with the rooms in between.
    const mm = (frame: string) => {
      const c = uiInfo(this, frame).nineSlice ?? { left: 30, top: 30, right: 30, bottom: 34 };
      return this.add.nineslice(0, top, UI_ATLAS, frame, MINIMAP / 0.6, MINIMAP / 0.6, c.left, c.right, c.top, c.bottom).setOrigin(1, 0).setScale(0.6);
    };
    const bg = mm("minimap_bg");
    this.minimap = this.add.container(-MINIMAP / 2, top + MINIMAP / 2 - 1);
    const frame = mm("minimap_frame");
    this.minimapParts = [bg, this.minimap, frame];
    this.topRight = this.add.container(0, MARGIN, [pause, symbol, pill, coin, this.coins, this.stage, a.icon, a.text, b.icon, b.text, key, keyText, bg, this.minimap, frame]);
  }

  /** The held weapon (big, with its energy cost), the other slot (small) and the skill ring. */
  private buildBottomRight(): void {
    const big = SLOT * SLOT_BIG, small = SLOT * SLOT_SMALL;
    const make = (x: number, scale: number, frame: string) => ({
      frame: this.add.image(x, 0, UI_ATLAS, frame).setOrigin(1, 1).setScale(scale),
      // The icon sits in the slot's window, a touch above the middle of the art.
      icon: this.add.image(x - (SLOT * scale) / 2, -(SLOT * scale) * 0.515, ITEMS_ATLAS).setOrigin(0.5).setScale(scale * 0.8).setVisible(false),
    });
    // slots[0] always shows the held weapon, slots[1] the other one.
    this.slots = [make(0, SLOT_BIG, "weapon_slot_selected"), make(-big - 6, SLOT_SMALL, "weapon_slot")];
    // The round badge on the slot's corner carries the energy cost.
    this.costBadge = this.add.image(-big + 12, -14, UI_ATLAS, "weapon_cost_badge").setOrigin(0.5).setScale(0.8);
    this.cost = this.add.text(-big + 12, -15, "", label(12, "#e0f2fe")).setOrigin(0.5);

    const rx = -big - small - 46, ry = -34;
    // Atlas frames can carry their own pivot, so origins are always set explicitly.
    const round = this.add.image(rx, ry, UI_ATLAS, "btn_round_normal").setOrigin(0.5).setScale(0.62);
    this.ring = this.add.graphics({ x: rx, y: ry });
    this.skillText = this.add.text(rx, ry - 1, "", label(12)).setOrigin(0.5);
    this.skillName = this.add.text(rx, ry - 36, "", label(11, "#d9b8ff")).setOrigin(0.5, 1);
    this.skillParts = [round, this.ring, this.skillText, this.skillName];
    this.bottomRight = this.add.container(0, 0, [...this.slots.flatMap((s) => [s.frame, s.icon]), this.costBadge, this.cost, round, this.ring, this.skillText, this.skillName]);
  }

  /** The trough, a pale trail of recent damage, the fill, a thin shield strip, the frame, and his nameplate above. */
  private buildBossBar(): void {
    const top = BOSS_BAR.plateH * 0.62;
    const piece = (frame: string) => this.add.image(0, top, UI_ATLAS, frame).setOrigin(0);
    const bg = piece("boss_bar_bg");
    // Trail and fill are cropped, not stretched, so the phase ticks drawn in the fill stay at 1/3 and 2/3.
    this.bossTrail = piece("boss_bar_fill_damage");
    this.bossFill = piece("boss_bar_fill");
    this.bossShield = this.add.rectangle(BOSS_BAR.x, top + 41, BOSS_BAR.fill, 6, 0x7dd3fc).setOrigin(0).setVisible(false);
    const frame = piece("boss_bar_frame");
    // A nameplate with the name drawn in when the kit has one for this boss, else the blank one with the name on it.
    this.bossPlate = this.add.image(BOSS_BAR.w / 2, 0, UI_ATLAS, "boss_nameplate").setOrigin(0.5, 0);
    this.bossName = this.add.text(BOSS_BAR.w / 2, 35, "", label(26)).setOrigin(0.5);
    this.bossBar = this.add.container(0, 0, [bg, this.bossTrail, this.bossFill, this.bossShield, frame, this.bossPlate, this.bossName]).setVisible(false).setDepth(4);
  }

  private pad(): PadState {
    let pad = this.registry.get(REG_PAD) as PadState | undefined;
    if (!pad) {
      pad = newPad();
      this.registry.set(REG_PAD, pad);
    }
    return pad;
  }

  private enableTouch(): void {
    if (this.touch) return;
    this.touch = new TouchControls(this, this.pad(), () => this.overlay !== null);
    for (const part of this.skillParts) part.setVisible(false);
  }

  // ---------------------------------------------------------------- updating

  override update(): void {
    const game = this.gameScene;
    if (!game.scene.isActive() && !game.scene.isPaused()) return;
    const s = game.skillStatus();
    const left = s.cooldownMs > 0 ? Phaser.Math.Clamp(s.cooldownLeftMs / s.cooldownMs, 0, 1) : 0;
    // The ring fills clockwise as the cooldown runs down, and glows when the skill is ready.
    this.ring.clear().lineStyle(5, 0x221634, 0.9).strokeCircle(0, 0, 28);
    this.ring.lineStyle(5, s.active ? 0xfde047 : left > 0 ? 0x8b5cf6 : 0x4ade80, 1).beginPath()
      .arc(0, 0, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - left), false).strokePath();
    this.skillText.setText(s.active ? "ON" : left > 0 ? (s.cooldownLeftMs / 1000).toFixed(1) : "Space");
    this.skillName.setText(s.name);
    const p = game.passiveStatus();
    if (p) {
      const wait = p.cooldownMs > 0 ? Phaser.Math.Clamp(p.cooldownLeftMs / p.cooldownMs, 0, 1) : 0;
      this.passiveRing.clear().lineStyle(4, 0x221634, 0.9).strokeCircle(0, 0, 19);
      this.passiveRing.lineStyle(4, p.active ? 0xfde047 : wait > 0 ? 0x8b5cf6 : 0x4ade80, 1).beginPath()
        .arc(0, 0, 19, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - wait), false).strokePath();
      this.passiveIcon.setAlpha(wait > 0 && !p.active ? 0.55 : 1);
      this.passiveText.setText(p.active ? p.name : wait > 0 ? `${Math.ceil(p.cooldownLeftMs / 1000)}s` : "READY");
    }
    // Low energy: the warning blinks (it just stays lit for players who asked for less motion).
    this.lowEnergy.setVisible(this.energyLow).setAlpha(this.energyLow && !reducedMotion() ? 0.55 + 0.45 * Math.sin(performance.now() / 140) : 1);
    if (this.touch) {
      this.touch.drawSkill(left, s.active);
      this.touch.setUseLabel((this.registry.get(REG_USE) as UseLabel | undefined) ?? "SWAP");
    }
  }

  private renderRun(run: RunSnapshot): void {
    const rows: [number, number][] = [[run.hp, run.maxHp], [run.armor, run.maxArmor], [run.energy, run.maxEnergy]];
    rows.forEach(([value, max], i) => {
      const bar = this.bars[i];
      if (!bar) return;
      const ratio = max > 0 ? Phaser.Math.Clamp(value / max, 0, 1) : 0;
      // The fill never gets narrower than its round ends: any value above zero still shows a sliver.
      bar.fill.setVisible(ratio > 0).setSize(Math.max(FILL_MIN, bar.width * ratio), BAR_H);
      bar.text.setText(`${value}/${max}`);
    });
    this.energyLow = run.maxEnergy > 0 && run.energy <= run.maxEnergy * ENERGY_REGEN.lowShare;
    this.bars[2]?.text.setColor(this.energyLow ? "#fca5a5" : "#ffffff");
    // One small heart per extra life.
    if (this.hearts.length !== run.livesRemaining) {
      this.hearts.removeAll(true);
      for (let i = 0; i < run.livesRemaining; i++) this.hearts.add(this.add.image(i * 20, 0, UI_V2_ATLAS, "hud_hp").setOrigin(0).setDisplaySize(18, 18));
    }
    this.coins.setText(String(run.coins));
    this.keys.icon.setVisible(run.keycards > 0);
    this.keys.text.setVisible(run.keycards > 0).setText(String(run.keycards));
    this.powder.powder_7oh.setText(String(run.powder.powder_7oh));
    this.powder.powder_mgm15.setText(String(run.powder.powder_mgm15));
    if (run.mods.energyCostMult !== this.costMult) {
      this.costMult = run.mods.energyCostMult;
      const weapons = this.registry.get(REG_WEAPONS) as WeaponState | undefined;
      if (weapons) this.renderWeapons(weapons);
    }
  }

  private renderWeapons(state: WeaponState): void {
    const held = getWeapon(state.slots[state.index] ?? "");
    const other = getWeapon(state.slots[state.index === 0 ? 1 : 0] ?? "");
    [held, other].forEach((def, i) => {
      const slot = this.slots[i];
      if (!slot) return;
      slot.icon.setVisible(Boolean(def));
      if (def) slot.icon.setTexture(itemTex(def.sprite.icon), def.sprite.icon).setOrigin(0.5);
    });
    this.costBadge.setVisible(Boolean(held));
    // Weapons that pay only every few shots show the cost with a "÷".
    const every = held?.energyEvery ?? 1;
    this.cost.setText(held ? `${energyCost(held, this.costMult)}${every > 1 ? `/${every}` : ""}` : "");
  }

  private renderMap(state: MapState): void {
    this.stage.setText(state.stage);
    this.minimap.removeAll(true);
    // The boss stage is one arena: no map needed, and the space goes to his health bar.
    const arena = state.rooms.some((r) => r.type === "boss");
    for (const part of this.minimapParts) (part as Image).setVisible(!arena);
    if (arena) return;
    const view = minimapView(state);
    if (view.rooms.length === 0) return;
    // Centre what is shown inside the window.
    const xs = view.rooms.map((r) => r.gx), ys = view.rooms.map((r) => r.gy);
    const ox = (Math.min(...xs) + Math.max(...xs)) / 2, oy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const at = (gx: number, gy: number) => ({ x: (gx - ox) * MM_STEP, y: (gy - oy) * MM_STEP });
    for (const link of view.links) {
      const p = at(link.gx, link.gy);
      this.minimap.add(this.add.image(p.x, p.y, UI_ATLAS, link.orient === "h" ? "mm_corridor_h" : "mm_corridor_v").setOrigin(0.5).setScale(MM_SCALE));
    }
    for (const room of view.rooms) {
      const p = at(room.gx, room.gy);
      const tile = this.add.image(p.x, p.y, UI_ATLAS, room.look === "current" ? "mm_room_current" : room.look === "visited" ? "mm_room_visited" : "mm_room_unvisited").setOrigin(0.5).setScale(MM_SCALE);
      if (room.look !== "unvisited") {
        if (room.icon === "vendor" || room.kind === "shop") tile.setTint(0xc4b5fd);
        else if (room.icon === "chest" || room.kind === "chest") tile.setTint(0xfde68a);
        else if (room.icon === "exit" || room.kind === "exit") tile.setTint(0x7dd3fc);
        else if (room.icon === "boss" || room.kind === "boss") tile.setTint(0xfca5a5);
        else if (room.cleared) tile.setTint(0x86efac);
        else if (room.look === "current") tile.setTint(0xffe08a);
      }
      this.minimap.add(tile);
      const here = room.look === "current";
      // A marker shares the room with the player dot by moving to its corner.
      if (room.icon) this.minimap.add(this.add.image(p.x + (here ? 7 : 0), p.y - (here ? 7 : 0), UI_ATLAS, `mm_icon_${room.icon}`).setOrigin(0.5).setScale(MM_SCALE));
      if (here) this.minimap.add(this.add.image(p.x - (room.icon ? 4 : 0), p.y + (room.icon ? 4 : 0), UI_ATLAS, "mm_icon_player").setOrigin(0.5).setScale(MM_SCALE));
    }
  }

  private renderBoss(status: BossStatus | null): void {
    this.tweens.killTweensOf(this);
    this.bossBar.setVisible(status !== null);
    if (!status) {
      this.trail = 1;
      return;
    }
    const ratio = Phaser.Math.Clamp(status.hp / status.maxHp, 0, 1);
    const crop = (image: Image, share: number) => image.setCrop(0, 0, image.frame.width * share, image.frame.height);
    crop(this.bossFill, (BOSS_BAR.x + BOSS_BAR.fill * ratio) / BOSS_BAR.w);
    const plate = nameplateFrame(status.title);
    const named = this.textures.get(UI_ATLAS).has(plate);
    this.bossPlate.setFrame(named ? plate : "boss_nameplate", false, false);
    this.bossName.setText(named ? "" : status.title);
    this.bossShield.setVisible(status.shield > 0).setSize(BOSS_BAR.fill * Phaser.Math.Clamp(status.shield / status.shieldMax, 0, 1), 6);
    // The pale trail lingers, then shrinks to the new health.
    this.trail = Math.max(this.trail, ratio);
    const trail = () => crop(this.bossTrail, (BOSS_BAR.x + BOSS_BAR.fill * this.trail) / BOSS_BAR.w);
    trail();
    this.tweens.add({ targets: this, trail: ratio, delay: 350, duration: 400, onUpdate: trail });
  }

  /** The boss's name card: slides in, holds, fades. */
  private showBossCard(intro: BossIntro): void {
    this.card?.destroy();
    const { width, height } = this.scale;
    const w = Math.min(460, width - 24), h = 118;
    // His nameplate heads the card when the kit has one; otherwise the name is written out.
    const plate = nameplateFrame(intro.title);
    const named = this.textures.get(UI_ATLAS).has(plate);
    const head = named
      ? this.add.image(0, -h / 2 + 8, UI_ATLAS, plate).setOrigin(0.5).setScale(Math.min(1, (w - 20) / 440))
      : this.add.text(0, -h / 2 + 30, intro.title, { ...label(w < 400 ? 22 : 28, "#ffecaa"), strokeThickness: 5 }).setOrigin(0.5);
    const sub = this.add.text(0, h / 2 - 34, intro.faction, label(15, "#d9b8ff", false)).setOrigin(0.5);
    const card = this.add.container(width / 2, height * 0.72, [nineSlice(this, 0, 0, "panel_pause", w, h), head, sub]).setDepth(50).setAlpha(0);
    this.card = card;
    const slide = reducedMotion() ? 0 : 40;
    card.x -= slide;
    this.tweens.add({ targets: card, alpha: 1, x: width / 2, duration: 300, ease: "Quad.easeOut" });
    this.tweens.add({ targets: card, alpha: 0, delay: 2200, duration: 350, onComplete: () => { card.destroy(); if (this.card === card) this.card = undefined; } });
  }

  /** The pop-up for what the player is standing on: a floor weapon or a vendor item (null hides it). */
  private showHover(info: HoverInfo | null): void {
    this.hover = info;
    this.popup?.destroy();
    this.popup = undefined;
    if (!info) return;
    const def = info.weaponId ? getWeapon(info.weaponId) : undefined;
    const w = 262, h = def ? 164 : 122;
    const left = -w / 2, top = -h / 2;
    const parts: Phaser.GameObjects.GameObject[] = [nineSlice(this, 0, 0, "panel_pause", w, h)];
    const frame = def?.sprite.icon ?? info.icon;
    if (frame) parts.push(this.add.image(left + 46, top + 46, itemTex(frame), frame).setOrigin(0.5).setScale(0.5));
    const name = this.add.text(left + 86, top + 16, def?.name ?? info.name ?? "", { fontFamily: FONT, fontSize: "16px", fontStyle: "bold", color: def ? RARITY_COLOR[def.rarity] : COLORS.text, wordWrap: { width: w - 100 } });
    const sub = this.add.text(left + 86, name.y + name.height + 2, def?.rarity ?? info.description ?? "", { fontFamily: FONT, fontSize: "12px", color: COLORS.dim, wordWrap: { width: w - 100 } });
    parts.push(name, sub);
    if (def) {
      weaponStatLines(def).forEach((line, i) =>
        parts.push(this.add.text(left + 18 + (i % 2) * (w / 2 - 10), top + 84 + Math.floor(i / 2) * 20, `${line.label}: ${line.value}`, { fontFamily: FONT, fontSize: "13px", color: COLORS.text })));
    }
    const tip = info.price === undefined ? info.tip : `${info.tip} for ${info.price} coins`;
    parts.push(this.add.text(0, h / 2 - 18, tip, { fontFamily: FONT, fontSize: "12px", fontStyle: "bold", color: info.price === undefined ? "#c4b5fd" : "#fde68a" }).setOrigin(0.5, 1));
    this.popup = this.add.container(0, 0, parts).setDepth(5);
    this.layout();
  }

  /** A short message mid-screen: "CLEAR" flashes big, wave numbers are smaller. */
  private showBanner(b: Banner): void {
    this.tweens.killTweensOf(this.banner);
    const maxSize = Math.max(18, Math.min(b.big ? 72 : 26, this.scale.width / (b.big ? 6 : 16)));
    this.banner.setText(b.text).setFontSize(maxSize).setColor(b.big ? "#fde047" : "#ffffff").setWordWrapWidth(this.scale.width - 40).setAlpha(1).setScale(b.big ? 0.4 : 1);
    this.tweens.add({ targets: this.banner, scale: 1, duration: b.big ? 260 : 1, ease: "Back.easeOut" });
    this.tweens.add({ targets: this.banner, alpha: 0, delay: b.big ? 1100 : 1500, duration: 400 });
  }

  /** Sizes the HUD to the window and puts each corner in place. */
  private layout(): void {
    const { width, height } = this.scale;
    const s = Phaser.Math.Clamp(Math.min(width / 820, height / 560), 0.62, 1.2);
    this.topLeft.setScale(s);
    this.topRight.setPosition(width - MARGIN, MARGIN).setScale(s);
    // With on-screen buttons in the right corner, the weapon slots move to the bottom left.
    const slotsWide = SLOT * (SLOT_BIG + SLOT_SMALL) + 6;
    this.bottomRight.setPosition(this.touch ? MARGIN + slotsWide * s : width - MARGIN, height - MARGIN).setScale(s);
    this.touch?.layout(width, height);
    // The key hints are for keyboards; phones have no room for them.
    this.hint.setPosition(12, height - 10).setVisible(width >= PHONE_MAX_WIDTH && !this.touch);
    // Boss bar: along the bottom on a keyboard (clear of the weapon slots). With thumbs down there, or no room,
    // it goes top centre, shrunk to fit between the corner panels; on a narrow screen it sits just under them.
    const full = Math.min(0.8, (width - 16) / BOSS_BAR.w);
    const roomBelow = width - 2 * (slotsWide * s + 90 * s + MARGIN) >= BOSS_BAR.w * full;
    const between = width - 2 * 345 * s - 16;
    const below = !this.touch && roomBelow, above = !below && between >= 300;
    const bs = above ? Math.min(full, between / BOSS_BAR.w) : full;
    const barH = (BOSS_BAR.plateH * 0.62 + BOSS_BAR.h) * bs;
    this.bossBar.setScale(bs).setPosition(width / 2 - (BOSS_BAR.w / 2) * bs, below ? height - barH - 26 : above ? MARGIN : MARGIN + 132 * s);
    // A gentle nudge in portrait; the game stays playable either way.
    this.tweens.killTweensOf(this.rotateHint);
    this.rotateHint.setPosition(width / 2, height * 0.42).setAlpha(0);
    if (this.touch && height > width) {
      this.rotateHint.setAlpha(1);
      this.tweens.add({ targets: this.rotateHint, alpha: 0, delay: 4000, duration: 600 });
    }
    this.banner.setPosition(width / 2, height * 0.3);
    const ps = Math.min(1, (width - 16) / 262);
    // On touch the pop-up sits above the slots on the left, clear of the buttons.
    this.popup?.setPosition(this.touch ? MARGIN + 131 * ps : width / 2, height - 100 * s - 104).setScale(ps);
    if (this.overlay) this.drawOverlay();
  }

  // ---------------------------------------------------------------- screens

  private togglePause(): void {
    if (this.overlay?.kind === "pause") this.close(true);
    else if (!this.overlay && this.gameScene.scene.isActive() && this.gameScene.pausable) {
      this.scene.pause(SCENES.Game);
      this.open({ kind: "pause" });
    }
  }

  private open(overlay: Overlay): void {
    this.overlay = overlay;
    this.touch?.release();
    this.drawOverlay();
  }

  /** resume = let the game carry on (the pause menu's Resume). */
  private close(resume: boolean): void {
    this.overlay = null;
    this.overlayBox?.destroy();
    this.overlayBox = undefined;
    this.input.keyboard?.removeAllListeners("keydown-ONE").removeAllListeners("keydown-TWO").removeAllListeners("keydown-THREE").removeAllListeners("keydown-R");
    if (resume) this.scene.resume(SCENES.Game);
  }

  /** Draws the open screen in a box centred on the window, shrunk to fit small screens. */
  private drawOverlay(): void {
    const overlay = this.overlay;
    this.overlayBox?.destroy();
    if (!overlay) return;
    const { width, height } = this.scale;
    const dim = this.add.rectangle(0, 0, width, height, 0x000000, 0.72).setOrigin(0).setInteractive();
    const box = this.add.container(width / 2, height / 2);
    const size = overlay.kind === "pause" ? this.drawPause(box) : overlay.kind === "buffs" ? this.drawBuffs(box, overlay.ids, width < PHONE_MAX_WIDTH)
      : overlay.kind === "tbc" ? this.drawToBeContinued(box) : this.drawSummary(box, overlay.end);
    box.setScale(Math.min(1, (width - 16) / size.w, (height - 16) / size.h));
    this.overlayBox = this.add.container(0, 0, [dim, box]).setDepth(100);
  }

  private title(text: string, y: number, size = 34): Text {
    return this.add.text(0, y, text, { fontFamily: FONT, fontSize: `${size}px`, fontStyle: "bold", color: COLORS.text, stroke: INK, strokeThickness: 6 }).setOrigin(0.5);
  }

  /** A column of buttons starting at y; returns the y after the last one. */
  private buttons(box: Phaser.GameObjects.Container, y: number, width: number, items: [string, () => void, ButtonKind?][]): number {
    for (const [text, onClick, kind] of items) {
      box.add(makeButton(this, 0, y + 32, text, onClick, width, kind));
      y += 70;
    }
    return y;
  }

  private restart = (): void => {
    this.close(false);
    this.game.events.emit(EV.Retry);
  };

  private toCharacterSelect = (): void => {
    this.close(false);
    this.game.events.emit(EV.CharacterSelect);
  };

  private exit = (): void => {
    this.host?.exit();
  };

  private drawPause(box: Phaser.GameObjects.Container): { w: number; h: number } {
    const w = 340, h = 590;
    const pct = (v: number) => (v <= 0 ? "off" : `${Math.round(v * 100)}%`);
    box.add(panelWithBanner(this, "pause", w, h));
    this.buttons(box, -h / 2 + 56, w - 64, [
      ["Resume", () => this.close(true)],
      ["Restart run", this.restart, "danger"],
      ["Character select", this.toCharacterSelect, "secondary"],
      [`Sound: ${isMuted() ? "off" : "on"}`, () => { setMuted(this.game, !isMuted()); this.drawOverlay(); }, "secondary"],
      [`Music volume: ${pct(getVolume("music"))}`, () => { setVolume(this.game, "music", nextVolume(getVolume("music"))); this.drawOverlay(); }, "secondary"],
      [`Effects volume: ${pct(getVolume("sfx"))}`, () => { setVolume(this.game, "sfx", nextVolume(getVolume("sfx"))); sfx(this, "confirm"); this.drawOverlay(); }, "secondary"],
      ["Exit to games", this.exit, "secondary"],
    ]);
    // The banner stands half above the panel.
    return { w, h: h + 84 };
  }

  /** Three cards side by side, or stacked on a phone. Click a card or press 1, 2 or 3. */
  private drawBuffs(box: Phaser.GameObjects.Container, ids: string[], stacked: boolean): { w: number; h: number } {
    const cw = stacked ? 320 : 216, ch = stacked ? 112 : 262, gap = 14;
    const n = ids.length;
    const w = stacked ? cw : n * cw + (n - 1) * gap, h = (stacked ? n * ch + (n - 1) * gap : ch) + 70;
    box.add(this.title("Choose a buff", -h / 2 + 22, 30));
    const keys = ["ONE", "TWO", "THREE"];
    ids.forEach((id, i) => {
      const buff = getBuff(id);
      if (!buff) return;
      const x = stacked ? 0 : (i - (n - 1) / 2) * (cw + gap);
      const y = -h / 2 + 70 + ch / 2 + (stacked ? i * (ch + gap) : 0);
      const pick = () => {
        sfx(this, "confirm");
        this.close(false);
        this.game.events.emit(EV.BuffPicked, id);
      };
      const panel = nineSlice(this, 0, 0, "panel_pause", cw, ch);
      const icon = this.add.image(stacked ? -cw / 2 + 56 : 0, stacked ? 0 : -ch / 2 + 66, buff.icon.atlas === "perk" ? UI_V2_ATLAS : itemTex(buff.icon.frame), buff.icon.frame).setOrigin(0.5);
      icon.setScale((buff.icon.atlas === "perk" ? 76 : 64) / Math.max(icon.width, icon.height));
      const tx = stacked ? -cw / 2 + 104 : 0, wrap = stacked ? cw - 124 : cw - 40;
      const name = this.add.text(tx, stacked ? -ch / 2 + 20 : -ch / 2 + 116, buff.name, { fontFamily: FONT, fontSize: "18px", fontStyle: "bold", color: "#fde68a", align: stacked ? "left" : "center", wordWrap: { width: wrap } }).setOrigin(stacked ? 0 : 0.5, 0);
      const text = this.add.text(tx, name.y + name.height + 6, buff.description, { fontFamily: FONT, fontSize: "14px", color: COLORS.text, align: stacked ? "left" : "center", wordWrap: { width: wrap } }).setOrigin(stacked ? 0 : 0.5, 0);
      const key = this.add.text(cw / 2 - 18, ch / 2 - 18, String(i + 1), { fontFamily: FONT, fontSize: "13px", color: COLORS.dim }).setOrigin(1, 1);
      const hit = this.add.zone(0, 0, cw, ch).setInteractive({ useHandCursor: true })
        .on("pointerover", () => panel.setTint(0xe9d5ff))
        .on("pointerout", () => panel.clearTint())
        .on("pointerup", pick);
      box.add(this.add.container(x, y, [panel, icon, name, text, key, hit]));
      const keyName = keys[i];
      if (keyName) this.input.keyboard?.removeAllListeners(`keydown-${keyName}`).once(`keydown-${keyName}`, pick);
    });
    return { w, h };
  }

  /** Death or victory: time, rooms cleared, enemies defeated, coins and powder saved. */
  private drawSummary(box: Phaser.GameObjects.Container, end: RunEnd): { w: number; h: number } {
    const run = this.registry.get(REG_RUN) as RunSnapshot | undefined;
    const w = 360, h = 520;
    const top = -h / 2;
    // Victory gets the gold-rimmed panel; a defeat the muted one. Each banner has its word drawn in.
    box.add(panelWithBanner(this, end.victory ? "victory" : "gameover", w, h));
    box.add(this.add.text(0, top + 70, end.victory ? `Level ${end.levelId} clear: the powder is safe` : `The ${FACTIONS.enemy} got you on ${end.stage}`, { ...label(15, "#d9b8ff", false), align: "center", wordWrap: { width: w - 60 } }).setOrigin(0.5));
    const tally = run?.tally;
    const rows: [string, string][] = [
      ["Time", formatTime(tally?.timeMs ?? 0)],
      ["Rooms cleared", String(tally?.roomsCleared ?? 0)],
      ["Enemies defeated", String(tally?.kills ?? 0)],
      ["Coins collected", String(tally?.coinsCollected ?? 0)],
    ];
    rows.forEach(([name, value], i) => {
      const y = top + 116 + i * 28;
      box.add([
        this.add.text(-w / 2 + 34, y, name, { fontFamily: FONT, fontSize: "16px", color: COLORS.text }).setOrigin(0, 0.5),
        this.add.text(w / 2 - 34, y, value, { fontFamily: FONT, fontSize: "16px", fontStyle: "bold", color: "#fde68a" }).setOrigin(1, 0.5),
      ]);
    });
    // Powder saved: both jars with their counts.
    const py = top + 116 + rows.length * 28 + 6;
    box.add(this.add.text(-w / 2 + 34, py, "Powder saved", { fontFamily: FONT, fontSize: "16px", color: COLORS.text }).setOrigin(0, 0.5));
    (["powder_mgm15", "powder_7oh"] as const).forEach((id, i) => {
      const x = w / 2 - 34 - i * 62;
      box.add([
        this.add.text(x, py, String(run?.powder[id] ?? 0), { fontFamily: FONT, fontSize: "16px", fontStyle: "bold", color: "#fde68a" }).setOrigin(1, 0.5),
        this.add.image(x - 30, py, ITEMS_ATLAS, ITEM_FRAMES.pickups[id]).setOrigin(0.5).setScale(0.42),
      ]);
    });
    this.buttons(box, top + 282, w - 72, [
      end.victory ? ["Continue", () => this.continueRun(end), "gold"] : ["Retry", this.restart],
      ["Character select", this.toCharacterSelect, "secondary"],
      ["Exit to games", this.exit, "secondary"],
    ]);
    if (!end.victory) this.input.keyboard?.removeAllListeners("keydown-R").once("keydown-R", this.restart);
    return { w, h: h + 84 };
  }

  /** Continue after a win: the next level when levels.ts has one, otherwise the "To be continued" screen. */
  private continueRun(end: RunEnd): void {
    if (!end.hasNextLevel) {
      this.open({ kind: "tbc" });
      return;
    }
    this.close(false);
    this.game.events.emit(EV.Continue);
  }

  private drawToBeContinued(box: Phaser.GameObjects.Container): { w: number; h: number } {
    const w = 360, h = 370;
    const top = -h / 2;
    box.add(panelWithBanner(this, "victory", w, h, "To be continued"));
    box.add(this.add.text(0, top + 84, `${FACTIONS.player} holds the line. The next level is on its way.`, { ...label(15, "#d9b8ff", false), align: "center", wordWrap: { width: w - 64 } }).setOrigin(0.5));
    this.buttons(box, top + 132, w - 72, [
      ["Play again", this.restart],
      ["Character select", this.toCharacterSelect, "secondary"],
      ["Exit to games", this.exit, "secondary"],
    ]);
    return { w, h: h + 84 };
  }
}

/** The kit's nameplate frame for a boss title: "DR. SCHEDULE" -> boss_nameplate_dr_schedule. */
function nameplateFrame(title: string): string {
  return `boss_nameplate_${title.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")}`;
}
