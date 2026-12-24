/** One map: builds it, runs the player, combat, enemies and rooms, and owns the run's rules. */
import * as Phaser from "phaser";
import { getBoss, type BossStatus } from "../bosses";
import { playJingle, playMusic } from "../audio";
import { applyBuff, rollBuffs } from "../buffs";
import { getCharacter, type CharacterDef } from "../characters";
import { GameClock } from "../clock";
import { CheeseWalls } from "../combat/cheeseWall";
import { DamageSystem } from "../combat/damage";
import { NeonFx } from "../combat/neonFx";
import { HazardSystem } from "../combat/hazards";
import { BreakfastHazardSystem } from "../combat/breakfastHazardSystem";
import { rollBonus } from "../combat/pickups.rules";
import { EnemySystem } from "../combat/enemySystem";
import type { DropRoll } from "../combat/loot";
import { MeleeSystem } from "../combat/melee";
import { PickupSystem } from "../combat/pickups";
import { ProjectileSystem } from "../combat/projectiles";
import { hasLineOfSight, pickTarget } from "../combat/rules";
import { playCue, sfx } from "../combat/sound";
import { getStatus, StatusSet } from "../combat/status";
import { WeaponRig } from "../combat/weapons";
import { AUTO_AIM_TILES, BARREL_BLAST, BUFF_CHOICES, ENERGY_DROPS, MIN_MAX_ENERGY, BULLET_HEIGHT, CAMERA_LERP, DEBUG, DESKTOP_TILES_ACROSS, HIT_INVULN_MS, HIT_STOP_MS, KILL_VOICE, isDevMode, MIN_TILES_DOWN, PHONE_MAX_WIDTH, PHONE_TILES_ACROSS, REVIVE_BURST_RADIUS, REVIVE_INVULN_MS, TILE } from "../config";
import { dirVector } from "../directions";
import { generateBossRoom } from "../dungeon/bossRoom";
import { generateDungeon, type Dungeon } from "../dungeon/generator";
import { PropSystem } from "../dungeon/props";
import { themeLayout } from "../dungeon/themeLayout";
import { RoomDressing } from "../dungeon/roomDressing";
import { DungeonMap, tilesetData } from "../dungeon/tilemap";
import { biomeForTheme } from "../levelTheme";
import { WorldLook } from "./look";
import { getEnemy } from "../enemies";
import { Dummy } from "../entities/Dummy";
import { Player } from "../entities/Player";
import { Summon } from "../entities/Summon";
import { PassiveTimer } from "../passives";
import { getSummon } from "../summons";
import { EV, REG_BOSS, REG_MAP, REG_PAD, REG_RUN, REG_UI_PRESS, REG_USE, REG_WEAPONS, SCENES, type Banner, type BossIntro, type HoverInfo, type RunEnd } from "../events";
import { flash, shake } from "../fx";
import type { MapState } from "../hud/minimap";
import { newPad, type PadState, type UseLabel } from "../hud/pad";
import { bossMapDef, levelBoss, getLevel, hasNextLevel, nextStage, roomRange, stageCard, stageLabel, type Stage } from "../levels";
import { BossFight } from "../rooms/bossFight";
import { getOwnedUpgrades } from "../ownership";
import { RoomDirector } from "../rooms/director";
import { RunState } from "../run";
import { isThemeId, THEMES, type ThemeDef } from "../themes";
import { applyUpgrades } from "../upgrades";
import { VendorSystem } from "../vendor/vendor";
import { playVoice } from "../voice";
import type { TransitionScene } from "./TransitionScene";
import { FONT } from "./ui";

type Keys = Record<"W" | "A" | "S" | "D" | "SPACE" | "Q" | "E" | "K" | "N" | "T", Phaser.Input.Keyboard.Key>;

/** What the player takes through the portal to the next map. */
export interface Carry { run: RunState; slots: [string | null, string | null]; index: 0 | 1 }
export interface GameSceneData { characterId?: string; levelId?: number; mapIndex?: number; /** The level's boss stage instead of a map. */ boss?: boolean; carry?: Carry }

export class GameScene extends Phaser.Scene {
  private def!: CharacterDef;
  private levelId = 1;
  private mapIndex = 0;
  private dungeon!: Dungeon;
  private player!: Player;
  private run!: RunState;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys | undefined;
  private keys: Keys | undefined;
  private reticle!: Phaser.GameObjects.Graphics;
  private hurtFlash: Phaser.Tweens.Tween | undefined;
  theme!: ThemeDef;
  map!: DungeonMap;
  props!: PropSystem;
  dressing!: RoomDressing;
  neon!: NeonFx;
  /** Every living enemy; the player's weapons hit what is in here. */
  enemies!: Phaser.Physics.Arcade.Group;
  damage!: DamageSystem;
  enemySystem!: EnemySystem;
  projectiles!: ProjectileSystem;
  private look!: WorldLook;
  pickups!: PickupSystem;
  rig!: WeaponRig;
  director!: RoomDirector;
  vendor!: VendorSystem;
  cheese!: CheeseWalls;
  hazards!: HazardSystem;
  breakfast!: BreakfastHazardSystem;
  /** Only on the boss stage. */
  bossFight: BossFight | null = null;
  private stage: Stage = 0;
  /** True during the boss intro: the player cannot act or be hurt. */
  private frozen = false;
  /** Time left of the freeze after a critical hit. */
  private hitStopMs = 0;
  private lastKillVoiceAt = -Infinity;
  private useLabel: UseLabel = "SWAP";
  /** True while the buff cards or the run summary are up. */
  private halted = false;
  /** False while create() is still wiring the map's systems together. */
  private built = false;
  /** This map's played time: every cooldown, spawn delay and gameplay timer reads it. A fresh one per map. */
  clock = new GameClock();
  /** True from the moment a transition starts until this scene is torn down: nothing can be done any more. */
  private leaving = false;
  /** True while the curtain is still opening on a freshly built map. */
  private arriving = false;
  /** The character's automatic ability on this map (null when it has none). */
  private passive: PassiveTimer | null = null;
  private summons: Summon[] = [];
  /** Status effects on the player (the smoke cloud's invisibility). */
  private readonly playerStatus = new StatusSet();
  /** Counts builds, so something that answers late (owned upgrades) never touches a later map. */
  private buildId = 0;

  constructor() {
    super(SCENES.Game);
  }

  create(data: GameSceneData): void {
    this.halted = false;
    this.built = false;
    this.leaving = false;
    this.arriving = true;
    const build = ++this.buildId;
    // A fresh clock at 0 for this map; the last map's clock and its timers are gone for good.
    this.clock.clear();
    this.clock = new GameClock();
    this.resetShared();
    this.resetEngine();
    this.def = getCharacter(data.characterId ?? "");
    this.levelId = data.levelId ?? 1;
    const level = getLevel(this.levelId);
    // Test switches (only with ?dev=1): ?theme=swamp, ?map=2 (start on that map), ?enemy=marksman (waves of one type).
    const params = isDevMode() ? new URLSearchParams(window.location.search) : null;
    // ?map=boss starts on the boss stage.
    const devMap = Number(params?.get("map") ?? 0);
    const bossDef = getBoss(levelBoss(level).id);
    const onBoss = Boolean(bossDef) && (data.boss ?? (data.mapIndex === undefined && params?.get("map") === "boss"));
    this.mapIndex = onBoss ? level.maps.length - 1 : data.mapIndex ?? (devMap >= 1 && devMap <= level.maps.length ? devMap - 1 : 0);
    this.stage = onBoss ? "boss" : this.mapIndex;
    this.frozen = false;
    this.hitStopMs = 0;
    this.bossFight = null;
    this.useLabel = "SWAP";
    this.lastKillVoiceAt = -Infinity;
    const mapDef = onBoss ? bossMapDef(level) : level.maps[this.mapIndex] ?? level.maps[0];
    if (!mapDef) throw new Error("The level has no maps");
    const forced = params?.get("theme") ?? null;
    this.theme = THEMES[isThemeId(forced) ? forced : mapDef.theme];

    const seed = Math.floor(Math.random() * 0xffffffff);
    const tileset = tilesetData(this, this.theme);
    const layout = themeLayout(this.theme, tileset);
    this.dungeon = onBoss ? generateBossRoom(layout) : generateDungeon(seed, roomRange(mapDef), layout);
    this.map = new DungeonMap(this, this.dungeon, this.theme, seed);
    const biome = biomeForTheme(this.theme.id);
    this.dressing = new RoomDressing(this, this.dungeon, biome, seed);
    this.map.dressing = this.dressing;
    this.neon = new NeonFx(this, biome);
    this.props = new PropSystem(this, this.dungeon, this.theme, tileset.props);
    if (DEBUG.roomLabels) {
      for (const room of this.dungeon.rooms) this.add.text(room.cx * TILE, (room.y + 1) * TILE, room.type, { fontFamily: FONT, fontSize: "24px", color: "#ffffff" }).setOrigin(0.5, 0).setAlpha(0.5);
    }

    const start = this.dungeon.start;
    this.player = new Player(this, start.cx * TILE, (start.cy + 0.5) * TILE, this.def);
    this.physics.add.collider(this.player, this.map.ground);
    this.physics.add.collider(this.player, this.props.solids);

    // Combat: damage, enemies and their bullets, the player's bullets and swings, pickups, held weapons.
    this.enemies = this.physics.add.group();
    const mods = () => this.run.mods;
    this.damage = new DamageSystem(this, this.enemies, this.props, Math.random, mods, this.clock);
    this.damage.onCue = (sound) => playCue(this, sound);
    this.passive = this.def.passive ? new PassiveTimer(this.def.passive) : null;
    this.summons = [];
    this.playerStatus.clear();
    this.damage.onExplosion = (x, y, radius, amount) => this.blastPlayer(x, y, radius, amount);
    this.damage.onCrit = () => { this.hitStopMs = HIT_STOP_MS; };
    this.props.onExplosion = (x, y, radius, amount) => {
      this.damage.blast(x, y, radius, BARREL_BLAST.enemyDamage);
      this.blastPlayer(x, y, radius, amount);
      this.breakfast.noteBlast(x, y, radius);
    };
    // Every broken crate or barrel gives a little energy back.
    this.props.onBreak = (x, y) => {
      for (let i = 0; i < ENERGY_DROPS.brokenProp; i++) this.pickups.spawn("energy", x, y, 26);
      if (Math.random() < 0.4) this.pickups.spawn("heart", x, y, 28);
      if (Math.random() < 0.45) this.pickups.spawn("coin", x, y, 24);
      for (const kind of rollBonus("prop", Math.random)) this.pickups.spawn(kind, x, y, 30);
    };
    this.hazards = new HazardSystem(this, this.damage, this.clock);
    this.breakfast = new BreakfastHazardSystem(this, this.dungeon, this.props, this.damage, this.clock, (amount) => this.damagePlayer(amount), () => this.player);
    this.damage.onAreaBlast = (x, y, radius) => this.breakfast.noteBlast(x, y, radius);
    this.pickups = new PickupSystem(this, this.clock);
    // Practice targets in the start room, only with ?dev=1.
    if (isDevMode() && !onBoss) this.spawnDummies(start.cx * TILE, (start.cy - 1.5) * TILE);
    this.pickups.onCollect = (kind) => {
      this.publishRun();
      this.bossFight?.collected(kind);
    };
    this.pickups.onHover = () => this.publishHover();
    this.enemySystem = new EnemySystem(this, this.enemies, this.dungeon, this.map, this.props, this.damage, {
      player: () => this.player,
      damagePlayer: (amount) => this.damagePlayer(amount),
      drop: (x, y, loot) => this.dropLoot(x, y, loot),
      levelId: this.levelId,
      playerHidden: () => this.playerHidden,
    }, this.clock, Math.random, this.neon);
    this.enemySystem.onDeath = () => {
      this.run.tally.kills += 1;
      // The kill line: every few kills, and never back to back.
      if (this.run.tally.kills % KILL_VOICE.every === 0 && this.clock.now - this.lastKillVoiceAt >= KILL_VOICE.minGapMs) {
        this.lastKillVoiceAt = this.clock.now;
        playVoice(this.def.id, "kill");
      }
    };
    // Hits on enemies use the enemy effects atlas's spark.
    this.damage.onImpact = (x, y) => { if (!this.enemySystem.efx.play("hit_spark", x, y, { scale: 0.5 })) this.damage.fx("fx/hit_spark", x, y); };
    this.cheese = new CheeseWalls(this);
    this.enemySystem.shots.extraBlocker = this.cheese.blocks;
    this.projectiles = new ProjectileSystem(this, this.map.blocksBullets, this.props, this.damage, mods, this.neon, () => biome.fx.player);
    this.projectiles.onPuddle = (hazard, x, y) => {
      this.hazards.spawn(hazard, x, y, "enemies");
      if (hazard === "fire") this.breakfast.noteShot(x, y + BULLET_HEIGHT, true);
    };
    const melee = new MeleeSystem(this, this.props, this.damage, this.enemySystem.shots, this.neon);
    this.rig = new WeaponRig(this, this.player, this.map.blocksBullets, this.projectiles, melee, this.damage, this.clock, this.def.signatureWeapon, this.neon);
    this.rig.onStaffSlam = (x, y, aim) => this.milkSlam(x, y, aim);
    this.rig.onShot = (weapon, cue) => {
      sfx(this, "shot", weapon.sound);
      if (cue) playCue(this, cue);
    };
    this.rig.onChange = (state) => {
      // The reload sting marks a weapon coming to hand (there is no reloading in this game).
      if (this.built) playCue(this, "reload");
      this.registry.set(REG_WEAPONS, state);
      this.game.events.emit(EV.WeaponsChanged, state);
    };
    this.reticle = this.add.graphics().setDepth(1e6 + 1).setVisible(false);
    this.reticle.lineStyle(3, 0xff3b3b, 1).strokeCircle(0, 0, 20).lineBetween(-28, 0, -12, 0).lineBetween(12, 0, 28, 0).lineBetween(0, -28, 0, -12).lineBetween(0, 12, 0, 28);

    const onlyEnemy = params?.get("enemy") ?? undefined;
    this.director = new RoomDirector(this, this.dungeon, this.map, this.enemySystem, this.pickups, {
      levelId: this.levelId, mapIndex: this.mapIndex, map: mapDef, boss: onBoss, onlyEnemy: onlyEnemy && getEnemy(onlyEnemy) ? onlyEnemy : undefined,
    }, {
      banner: (text, big) => this.game.events.emit(EV.Banner, { text, big } satisfies Banner),
      changed: () => this.publishMap(),
      roomCleared: (room) => {
        this.run.tally.roomsCleared += 1;
        this.dressing.stampAftermath(room);
        // A guaranteed burst of energy on every clear.
        for (let i = 0; i < ENERGY_DROPS.roomClear; i++) this.pickups.spawn("energy", this.player.x, this.player.y, 70);
      },
      portalEntered: () => this.offerBuffs(),
      chestOpened: (x, y) => {
        sfx(this, "chest");
        for (const kind of rollBonus("chest", Math.random)) this.pickups.spawn(kind, x, y, 60);
      },
    }, this.clock);
    this.vendor = new VendorSystem(this, {
      levelId: this.levelId, map: mapDef,
      safeRooms: () => this.dungeon.rooms.filter((r) => this.director.tracker.phase(r.id) === "cleared"),
      freeCells: (room) => this.enemySystem.freeCells(room),
      locked: () => this.director.locked,
      run: () => this.run,
      held: () => this.rig.slots.filter((id): id is string => id !== null),
      giveWeapon: (id) => this.takeWeapon(id),
      dropWeapon: (id, x, y) => this.pickups.spawnWeapon(id, x, y, 20),
      banner: (text) => this.game.events.emit(EV.Banner, { text, big: false } satisfies Banner),
      theme: biome,
      floatText: (x, y, text, color) => this.damage.floatText(x, y, text, color, 16),
      changed: () => {
        this.publishRun();
        this.publishMap();
        this.publishHover();
      },
    }, this.clock);

    const cam = this.cameras.main;
    cam.setBackgroundColor(0x000000).setRoundPixels(true);
    cam.startFollow(this.player, true, CAMERA_LERP, CAMERA_LERP);
    this.look = new WorldLook(this, this.theme, this.dungeon);
    this.applyZoom();
    this.scale.on("resize", this.applyZoom, this);

    this.cursors = this.input.keyboard?.createCursorKeys();
    this.keys = this.input.keyboard?.addKeys("W,A,S,D,SPACE,Q,E,K,N,T") as Keys | undefined;
    // Right-click is not used; stop the browser menu from covering the game.
    this.input.mouse?.disableContextMenu();

    if (data.carry) {
      // Arriving through a portal: the same run and weapons continue, on this map's clock.
      data.carry.run.startMap();
      this.setRun(data.carry.run);
      this.rig.load(data.carry.slots, data.carry.index);
    } else {
      // A new run starts on base stats, then owned upgrades are applied as soon as they are known.
      // The signature weapon is always slot 1; a "starting weapon" upgrade arrives in slot 2.
      const sig = this.def.signatureWeapon;
      const base = { ...this.def.stats, maxEnergy: Math.max(MIN_MAX_ENERGY, this.def.stats.maxEnergy), startingWeapon: sig };
      this.setRun(new RunState(applyUpgrades(base, {})));
      this.rig.load([sig, null], 0);
      void getOwnedUpgrades().then((owned) => {
        if (build !== this.buildId) return;
        const untouched = this.rig.slots[1] === null;
        this.setRun(new RunState(applyUpgrades(base, owned)));
        const extra = this.run.stats.startingWeapon;
        if (untouched && extra !== sig) this.rig.load([sig, extra], 0);
      });
    }

    if (onBoss && bossDef) {
      this.bossFight = new BossFight(this, {
        def: bossDef, dungeon: this.dungeon, map: this.map, props: this.props, enemies: this.enemySystem, damage: this.damage, pickups: this.pickups, player: this.player,
        damagePlayer: (amount) => this.damagePlayer(amount),
        freeze: (on) => { this.frozen = on; },
        status: (status) => this.publishBoss(status),
        intro: (def) => {
          this.game.events.emit(EV.BossIntro, { title: def.title, faction: def.faction } satisfies BossIntro);
          playVoice(this.def.id, "bossIntro");
        },
        banner: (text, big) => this.game.events.emit(EV.Banner, { text, big } satisfies Banner),
        dropChest: (x, y, roomId, weaponId) => this.director.dropChest(x, y, roomId, "boss", weaponId),
        bossEvent: (kind, x, y) => {
          if (kind === "slam") {
            sfx(this, "stamp");
            const puddle = bossDef.patterns.ring.slamPuddle;
            if (puddle) this.hazards.spawn(puddle, x, y, "player");
          } else playCue(this, "boss_phase_sting");
        },
        levelClear: () => this.levelClear(),
      }, this.clock);
    }
    this.publishBoss(null);
    this.registry.set(REG_USE, this.useLabel);
    this.built = true;
    this.publishMap();
    this.game.events.on(EV.Continue, this.continueRun, this);
    this.game.events.on(EV.Retry, this.retry, this);
    this.game.events.on(EV.CharacterSelect, this.toCharacterSelect, this);
    this.game.events.on(EV.BuffPicked, this.buffPicked, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      // Nothing of this map may act again: its timers go, late answers are ignored, shared input is let go.
      this.buildId++;
      this.clock.clear();
      this.look.destroy();
      this.dressing.destroy();
      this.damage.extra.length = 0;
      this.resetShared();
      this.scale.off("resize", this.applyZoom, this);
      this.game.events.off(EV.BuffPicked, this.buffPicked, this);
      this.game.events.off(EV.Continue, this.continueRun, this);
      this.game.events.off(EV.Retry, this.retry, this);
      this.game.events.off(EV.CharacterSelect, this.toCharacterSelect, this);
    });

    // Music for where we are: the map's theme, or the boss's own track.
    playMusic(this.game, onBoss ? "boss" : this.theme.id);

    // The HUD runs as its own scene on top, unaffected by the camera zoom.
    if (this.scene.isActive(SCENES.UI)) this.scene.get(SCENES.UI).scene.restart();
    else this.scene.launch(SCENES.UI);

    // The stage card on black, then the fade-in; the player can act once the curtain has opened.
    const card = stageCard(this.levelId, this.stage, onBoss && bossDef ? bossDef.title : this.theme.name);
    this.curtain.reveal(card, () => { if (build === this.buildId) this.arriving = false; });
  }

  private get curtain(): TransitionScene {
    return this.scene.get(SCENES.Transition) as TransitionScene;
  }

  /** What is shared with the HUD and outlives one build of this scene: a HUD press and the touch buttons. */
  private resetShared(): void {
    this.registry.set(REG_UI_PRESS, false);
    const pad = this.pad();
    pad.x = 0;
    pad.y = 0;
    pad.fire = false;
    pad.skill = false;
    pad.use = false;
  }

  /** The engine parts a previous build may have left paused, slowed or mid-effect. Only valid while the scene is up. */
  private resetEngine(): void {
    this.input.keyboard?.resetKeys();
    this.input.enabled = true;
    this.physics.world.isPaused = false;
    this.physics.world.timeScale = 1;
    this.tweens.timeScale = 1;
    this.time.timeScale = 1;
    this.time.paused = false;
    this.cameras.main.resetFX();
  }

  /**
   * THE way to leave this map: input locks, the screen fades to black, then the scene is rebuilt
   * with `next` (a fresh clock and fresh systems) or, for null, the character select opens.
   */
  private travel(next: GameSceneData | null): void {
    if (this.leaving) return;
    this.leaving = true;
    this.game.events.emit(EV.Hover, null);
    const build = this.buildId;
    this.curtain.cover(() => {
      if (build !== this.buildId) return;
      if (next) {
        this.scene.restart(next);
        return;
      }
      this.scene.stop(SCENES.UI);
      this.scene.start(SCENES.CharacterSelect);
      this.curtain.reveal(null);
    });
  }

  override update(_time: number, delta: number): void {
    this.updateLook(delta);
    // A transition is under way: the map holds still and nothing can be done.
    if (this.leaving || this.arriving) {
      this.physics.world.isPaused = this.leaving;
      this.player.step(this.clock.now, delta, 0, 0);
      this.reticle.setVisible(false);
      return;
    }
    // Hit-stop: everything holds still for a moment after a critical hit.
    if (this.hitStopMs > 0) {
      this.hitStopMs -= delta;
      this.physics.world.isPaused = true;
      return;
    }
    this.physics.world.isPaused = false;
    const k = this.keys;
    const c = this.cursors;
    const pad = this.pad();
    // Keyboard, or the on-screen joystick when it is being used.
    const usingStick = pad.x !== 0 || pad.y !== 0;
    const x = usingStick ? pad.x : (k?.D.isDown || c?.right.isDown ? 1 : 0) - (k?.A.isDown || c?.left.isDown ? 1 : 0);
    const y = usingStick ? pad.y : (k?.S.isDown || c?.down.isDown ? 1 : 0) - (k?.W.isDown || c?.up.isDown ? 1 : 0);
    const skillTap = pad.skill, useTap = pad.use;
    pad.skill = false;
    pad.use = false;
    if (this.frozen) {
      // The boss intro: stand still and watch. The clock waits too.
      const held = this.clock.now;
      this.player.step(held, delta, 0, 0);
      this.reticle.setVisible(false);
      this.run.setInvulnerable(held, 200);
      this.bossFight?.update(held, true);
      return;
    }
    if (this.run.dead) {
      this.player.step(this.clock.now, delta, 0, 0);
      this.reticle.setVisible(false);
      return;
    }
    // Played time moves on only here; timers that came due (a wave, a burst shot) run inside this call.
    this.clock.advance(delta);
    const time = this.clock.now;
    this.run.tally.timeMs += delta;

    const skillKey = Boolean(k && Phaser.Input.Keyboard.JustDown(k.SPACE)) || skillTap;
    const usedSkill = skillKey && this.player.tryUseSkill(time, x, y);
    if (usedSkill) {
      // Shadow Dash: nothing can hurt the player for the length of the dash.
      if (this.def.skill.id === "shadow_dash") {
        this.run.setInvulnerable(time, this.def.skill.durationMs);
        playCue(this, "dash");
      }
      playVoice(this.def.id, "skill");
    }
    // Test hotkey (only with ?dev=1): K deals 1 damage.
    if (k && isDevMode() && Phaser.Input.Keyboard.JustDown(k.K)) this.damagePlayer(1);
    // Test hotkey (only with ?dev=1): T makes the passive ready right now.
    if (k && isDevMode() && Phaser.Input.Keyboard.JustDown(k.T)) this.passive?.skip(time);
    // Test hotkey (only with ?dev=1): N skips to the next stage.
    if (k && isDevMode() && Phaser.Input.Keyboard.JustDown(k.N)) {
      this.devSkip();
      return;
    }

    // Aim: the nearest enemy in sight (generous auto-aim), else the mouse, else where the character faces.
    const pointer = this.input.activePointer;
    const hand = this.rig.hand();
    const targets = this.damage.targets();
    const feet = { x: this.player.x, y: this.player.y };
    // A self-aiming weapon looks as far as it reaches.
    const held = this.rig.current;
    const aimRange = Math.max(AUTO_AIM_TILES * TILE, held?.autoTarget ? held.projectile?.range ?? 0 : 0);
    const locked = targets[pickTarget(feet, targets, aimRange, (t) => hasLineOfSight(this.map.blocksBullets, feet, t))];
    let aim: number;
    if (locked) {
      const circle = locked.hitCircle();
      aim = Math.atan2(circle.y - hand.y, circle.x - hand.x);
      this.reticle.setPosition(circle.x, circle.y).setVisible(true).setScale(1 + Math.sin(time / 120) * 0.08);
    } else {
      this.reticle.setVisible(false);
      if (pad.active && pointer.wasTouch) {
        const v = dirVector(this.player.dir);
        aim = Math.atan2(v.y, v.x);
      } else {
        pointer.updateWorldPoint(this.cameras.main);
        aim = Math.atan2(pointer.worldY - hand.y, pointer.worldX - hand.x);
      }
    }
    // Hold left click (or hold a finger down) to fire at the weapon's rate.
    // Touch: only the FIRE button fires (a thumb on the joystick must not). Mouse: hold left click.
    // A mouse still fires on a touch-screen laptop after the screen was touched once.
    const trigger = pad.fire || (!pointer.wasTouch && pointer.isDown && pointer.leftButtonDown() && this.registry.get(REG_UI_PRESS) !== true);
    // Cheese Wall rises across the aim, a little in front of the player.
    if (usedSkill && this.def.skill.id === "cheese_wall") this.cheese.spawn(this.player.x, this.player.y, aim, time, this.def.skill.durationMs);
    const doubled = this.def.skill.id === "dual_wield" && this.player.isSkillActive(time);

    // Status effects on the player: a chill slows, fire and poison bite (the usual hurt window applies).
    this.hazards.update(this.player, (status) => this.playerStatus.apply(status, time));
    this.props.update(this.clock.now);
    this.breakfast.update(this.projectiles.group.getChildren() as unknown as { x: number; y: number; active: boolean }[]);
    const patch = this.breakfast.playerPatchStatus();
    if (patch) {
      const status = getStatus(patch);
      if (status) this.playerStatus.apply(status, time);
    }
    this.player.slow = Math.min(this.playerStatus.speedMult(time), this.breakfast.playerSlow());
    for (const tick of this.playerStatus.tick(time)) this.damagePlayer(tick.amount);
    this.player.step(time, delta, x, y, trigger ? aim : undefined);
    const shot = this.rig.update(time, aim, trigger, this.run, doubled);
    if (shot.fired) this.run.noteFired(time);
    if (shot.energyUsed) this.publishRun();
    if (k && Phaser.Input.Keyboard.JustDown(k.Q)) this.rig.swap();
    if (k && Phaser.Input.Keyboard.JustDown(k.E)) this.interact();
    // The touch SWAP button uses whatever is underfoot, and swaps weapons when nothing is.
    if (useTap) {
      if (this.useLabel === "SWAP") this.rig.swap();
      else this.interact();
    }

    this.neon.hideShots();
    this.projectiles.update(delta);
    this.updatePassive(time, delta);
    this.enemySystem.update(time, delta);
    this.neon.ringsUnder(this.player, this.enemySystem.alive().map((e) => ({ x: e.x, y: e.y })));
    this.damage.update();
    this.pickups.update(time, delta, this.player.x, this.player.y, this.run);
    this.director.update(time, this.player.x, this.player.y);
    this.vendor.update(delta, this.player.x, this.player.y);
    this.cheese.update(time);
    this.bossFight?.update(time, this.director.current === this.dungeon.exit.id);
    const label: UseLabel = this.vendor.hover() ? "BUY" : this.director.chestInReach ? "OPEN" : this.pickups.hovered ? "PICK UP" : "SWAP";
    if (label !== this.useLabel) {
      this.useLabel = label;
      this.registry.set(REG_USE, label);
    }
    if (this.run.tick(time)) this.publishRun();
    // Energy trickles back out of combat: the doors are open, or the guns have been quiet for a while.
    if (this.run.regenEnergy(time, delta, !this.director.locked)) this.publishRun();
  }

  /** True while enemies cannot target the player (a smoke cloud). */
  get playerHidden(): boolean {
    return this.playerStatus.has("invisible", this.clock.now);
  }

  /** The character being played (the HUD shows its head). */
  get character(): CharacterDef {
    return this.def;
  }

  /** Passive name and cooldown for the HUD; null when the character has none. */
  passiveStatus(): { name: string; cooldownMs: number; cooldownLeftMs: number; active: boolean; icon: { key: string; frame: number | string } } | null {
    const t = this.passive;
    if (!t) return null;
    const now = this.clock.now;
    return { name: t.def.name, cooldownMs: t.def.everyMs, cooldownLeftMs: t.cooldownLeft(now), active: t.isActive(now) || this.summons.length > 0, icon: t.def.icon };
  }

  /** The automatic ability: fires by itself whenever its cooldown is up and there is an enemy to use it on. */
  private updatePassive(time: number, delta: number): void {
    for (const s of this.summons) s.update(delta);
    this.summons = this.summons.filter((s) => !s.done);
    const hidden = this.playerHidden;
    // Hidden in smoke the character goes see-through (unless a hurt blink is running).
    if (!this.hurtFlash?.isPlaying()) this.player.setAlpha(hidden ? 0.45 : 1);
    const timer = this.passive;
    if (!timer) return;
    const def = timer.def;
    const targets = this.damage.targets();
    const nearest = (x: number, y: number, max = TILE * 12) => {
      let best: (typeof targets)[number] | null = null, bestDist = max;
      for (const t of targets) {
        const d = Math.hypot(t.x - x, t.y - y);
        if (t.active && d <= bestDist) { best = t; bestDist = d; }
      }
      return best;
    };
    // An aura keeps hold of enemies that arrive while it is still up.
    if (def.kind === "aura" && timer.isActive(time)) {
      for (const t of targets) if (!this.damage.statusOf(t).hasStatus(def.status, time)) this.damage.applyStatus(t, def.status, timer.activeUntil - time);
    }
    const target = nearest(this.player.x, this.player.y);
    if (!timer.tryTrigger(time, target !== null) || !target) return;
    if (def.sound) playCue(this, def.sound);
    this.damage.floatText(this.player.x, this.player.y - 110, def.name, "#c4b5fd", 16);
    const home = () => ({ x: this.player.x, y: this.player.y });
    if (def.kind === "summon") {
      const look = getSummon(def.summon);
      if (!look) return;
      // Travellers start at the player; the rest rise next to the target, on the player's side of it.
      const a = Math.atan2(this.player.y - target.y, this.player.x - target.x);
      const at = look.travel ? home() : { x: target.x + Math.cos(a) * look.standOff, y: target.y + Math.sin(a) * look.standOff * 0.6 };
      this.summons.push(new Summon(this, look, at.x, at.y, {
        target, hits: def.hits, home,
        strike: (t, dx, dy) => { this.damage.strike(t, Math.round(def.damage * def.mult), dx, dy, 220); },
        retarget: (x, y) => nearest(x, y, TILE * 6),
        ...(def.durationMs ? { holdMs: def.durationMs } : {}),
      }));
      return;
    }
    const cloud = def.cloud ? getSummon(def.cloud) : undefined;
    const noHits = { target: null, hits: 0, home, strike: () => undefined, retarget: () => null, holdMs: def.durationMs };
    if (def.kind === "aura") {
      for (const t of targets) this.damage.applyStatus(t, def.status, def.durationMs);
      if (cloud) this.summons.push(new Summon(this, cloud, this.player.x, this.player.y, noHits));
    } else {
      const status = getStatus(def.status);
      if (status) this.playerStatus.apply(status, time, def.durationMs);
      if (cloud) this.summons.push(new Summon(this, cloud, this.player.x, this.player.y, { ...noHits, follow: () => ({ x: this.player.x, y: this.player.y - 30 }) }));
    }
  }

  /** Spoon Staff slam: a milk splash, then a Milk Monster that hits the nearest enemy. */
  private milkSlam(x: number, y: number, aim: number): void {
    const splashX = x + Math.cos(aim) * 54;
    const splashY = y + Math.sin(aim) * 54;
    this.neon?.muzzle(splashX, splashY, aim, 0xd8f6ff);
    this.damage.blast(splashX, splashY, 46, 4);
    const target = this.damage.targets().find((t) => Math.hypot(t.x - splashX, t.y - splashY) < 220);
    if (!target) return;
    const blob = this.add.circle(splashX, splashY, 16, 0xe8f7ff, 0.92).setStrokeStyle(3, 0x7dd3fc).setDepth(splashY + TILE);
    this.tweens.add({
      targets: blob, x: target.x, y: target.y, duration: 280,
      onComplete: () => {
        this.damage.strike(target, 8, target.x - splashX, target.y - splashY, 180);
        this.neon?.muzzle(target.x, target.y, aim, 0xd8f6ff);
        blob.destroy();
      },
    });
  }

  /** Skill name and cooldown for the HUD. */
  skillStatus(): { name: string; cooldownMs: number; cooldownLeftMs: number; active: boolean } {
    const now = this.clock.now;
    return { name: this.def.skill.name, cooldownMs: this.def.skill.cooldownMs, cooldownLeftMs: this.player.skillCooldownLeft(now), active: this.player.isSkillActive(now) };
  }

  /** Three stand-still targets that can be shot, swung at and blown up; each drops a couple of coins and comes back. */
  private spawnDummies(x: number, y: number): void {
    const look = getEnemy("field_agent")?.sprite;
    if (!look) return;
    for (const dx of [-2, 0, 2]) {
      const dummy = new Dummy(this, x + dx * TILE, y, look.key, look.anims["idle_S"]?.start ?? 0, look.originY, this.clock);
      dummy.onDefeated = (px, py) => { for (let i = 0; i < 2; i++) this.pickups.spawn("coin", px, py, 30); };
      this.physics.add.collider(dummy, this.map.ground);
      this.damage.extra.push(dummy);
    }
  }

  /** Every source of damage to the player goes through here. */
  damagePlayer(amount: number): void {
    const now = this.clock.now;
    const result = this.run.damage(amount, now);
    if (result === "ignored") return;
    this.publishRun();
    if (result === "hurt") {
      sfx(this, "hurt");
      this.player.playHit(now);
      playVoice(this.def.id, "hurt");
      shake(this, 90, 0.004);
      this.flashPlayer(HIT_INVULN_MS);
    } else if (result === "revived") {
      this.revive();
    } else {
      this.hurtFlash?.stop();
      this.player.setAlpha(1);
      this.player.knockOut();
      this.rig.hide();
      playVoice(this.def.id, "death");
      this.endRun(false);
    }
  }

  /** An explosion that can hurt the player (barrels, exploding enemies). */
  private blastPlayer(x: number, y: number, radius: number, amount: number): void {
    if (Phaser.Math.Distance.Between(x, y, this.player.x, this.player.y - BULLET_HEIGHT * 0.5) <= radius) this.damagePlayer(amount);
  }

  /** The character blinks for as long as it cannot be hurt. */
  private flashPlayer(ms: number): void {
    this.hurtFlash?.stop();
    this.player.setAlpha(1);
    this.hurtFlash = this.tweens.add({
      targets: this.player, alpha: 0.25, duration: 100, yoyo: true,
      repeat: Math.max(0, Math.floor(ms / 200) - 1),
      onComplete: () => this.player.setAlpha(1),
    });
  }

  /** Extra life spent: flash for the invulnerable window and blast nearby threats away. */
  private revive(): void {
    const { x, y } = this.player;
    this.flashPlayer(REVIVE_INVULN_MS);
    const ring = this.add.circle(x, y, 8).setStrokeStyle(4, 0xfde68a, 1).setDepth(1e6);
    this.tweens.add({ targets: ring, radius: REVIVE_BURST_RADIUS, alpha: 0, duration: 350, onComplete: () => ring.destroy() });
    flash(this, 180, 255, 240, 200);
    this.enemySystem.shots.clearNear(x, y, REVIVE_BURST_RADIUS);
    for (const e of this.enemySystem.alive()) {
      if (Phaser.Math.Distance.Between(x, y, e.x, e.y) > REVIVE_BURST_RADIUS) continue;
      const a = Phaser.Math.Angle.Between(x, y, e.x, e.y);
      e.push(Math.cos(a) * 840, Math.sin(a) * 840);
    }
  }

  /** What a dead enemy leaves behind. */
  private dropLoot(x: number, y: number, loot: DropRoll): void {
    for (let i = 0; i < loot.coins; i++) this.pickups.spawn("coin", x, y, 44);
    for (let i = 0; i < loot.energy; i++) this.pickups.spawn("energy", x, y, 44);
    if (loot.heart) this.pickups.spawn("heart", x, y, 44);
    if (loot.weaponId) this.pickups.spawnWeapon(loot.weaponId, x, y, 30);
    for (const kind of rollBonus("enemy", Math.random)) this.pickups.spawn(kind, x, y, 44);
  }

  /**
   * E (and, on touch, the swap button once it arrives): buy the vendor item
   * being stood on, else open the chest within reach, else take the floor weapon.
   */
  interact(): void {
    if (this.vendor.tryBuy() || this.director.openNearChest()) return;
    const id = this.pickups.takeHovered();
    if (id) this.takeWeapon(id);
  }

  /** Puts a weapon in the player's hands; the weapon it replaces is dropped at their feet. */
  private takeWeapon(id: string): void {
    sfx(this, "pickup");
    const dropped = this.rig.pickUp(id);
    if (dropped) this.pickups.spawnWeapon(dropped, this.player.x, this.player.y, 40);
  }

  /** Into the portal: the game stops while the player picks one of three buffs. */
  private offerBuffs(): void {
    this.halted = true;
    this.game.events.emit(EV.Hover, null);
    this.game.events.emit(EV.BuffChoice, rollBuffs(Math.random, BUFF_CHOICES).map((b) => b.id));
    this.scene.pause();
  }

  /** A card was picked: apply it, then on to the next map (or the boss room after the last map). */
  private buffPicked(id: string): void {
    if (!this.halted || this.run.dead) return;
    applyBuff(id, this.run);
    this.publishRun();
    playVoice(this.def.id, "levelClear");
    this.toNextStage();
  }

  /** On to the next map, or the boss room after the last map, with the same run and weapons. */
  private toNextStage(): void {
    const level = getLevel(this.levelId);
    const next = nextStage(level, this.mapIndex);
    const { slots, index } = this.rig.state();
    const carry: Carry = { run: this.run, slots, index };
    if (next === "boss") {
      // A level whose boss is not in the registry simply ends in victory here.
      if (!getBoss(levelBoss(level).id)) this.endRun(true);
      else this.travel({ characterId: this.def.id, levelId: this.levelId, boss: true, carry });
      return;
    }
    this.travel({ characterId: this.def.id, levelId: this.levelId, mapIndex: next, carry });
  }

  /** Test switch (only with ?dev=1): straight to the next stage; from the boss room, back to the first map. */
  devSkip(): void {
    if (!isDevMode() || this.run.dead || this.halted) return;
    if (this.stage === "boss") {
      const { slots, index } = this.rig.state();
      this.travel({ characterId: this.def.id, levelId: this.levelId, mapIndex: 0, carry: { run: this.run, slots, index } });
    } else this.toNextStage();
  }

  /** Both powders are safe: the banner, the voice, then the run summary. */
  private levelClear(): void {
    this.run.setInvulnerable(this.clock.now, 60_000);
    this.game.events.emit(EV.Banner, { text: `THE POWDER IS SAFE — LEVEL ${this.levelId} CLEAR`, big: true } satisfies Banner);
    sfx(this, "clear");
    playVoice(this.def.id, "levelClear");
    this.clock.after(2600, () => this.endRun(true));
  }

  /** "Continue" on the victory summary: the next level, with the same run and weapons. */
  private continueRun(): void {
    if (!hasNextLevel(this.levelId)) return;
    const { slots, index } = this.rig.state();
    this.travel({ characterId: this.def.id, levelId: this.levelId + 1, mapIndex: 0, carry: { run: this.run, slots, index } });
  }

  private publishBoss(status: BossStatus | null): void {
    this.registry.set(REG_BOSS, status);
    this.game.events.emit(EV.BossChanged, status);
  }

  /** The touch controls' state (made on first use, shared with the HUD scene). */
  private pad(): PadState {
    let pad = this.registry.get(REG_PAD) as PadState | undefined;
    if (!pad) {
      pad = newPad();
      this.registry.set(REG_PAD, pad);
    }
    return pad;
  }

  /** Death or victory: the HUD shows the run summary. */
  private endRun(victory: boolean): void {
    this.halted = true;
    playJingle(this.game, victory ? "victory" : "gameover");
    this.publishRun();
    this.game.events.emit(EV.Hover, null);
    this.game.events.emit(EV.RunEnded, { victory, stage: stageLabel(this.levelId, this.stage), levelId: this.levelId, hasNextLevel: hasNextLevel(this.levelId) } satisfies RunEnd);
  }

  /** True when the pause menu may open (not while the buff cards or the summary are up). */
  get pausable(): boolean {
    return !this.halted && !this.run.dead && !this.frozen && !this.leaving && !this.arriving;
  }

  /** What the player is standing on: a vendor item first, else a floor weapon. */
  private publishHover(): void {
    const weapon = this.pickups.hovered;
    const info: HoverInfo | null = this.vendor.hover() ?? (weapon ? { weaponId: weapon.id, tip: "E: pick up" } : null);
    this.game.events.emit(EV.Hover, info);
  }

  /** Everything the minimap and the stage label need. */
  private publishMap(): void {
    // The director reports once while it is still being built; the first full state follows from create().
    if (!this.built) return;
    const chests = this.director.chestRooms();
    const state: MapState = {
      stage: stageLabel(this.levelId, this.stage),
      rooms: this.dungeon.rooms.map((r) => ({ id: r.id, gx: r.gx, gy: r.gy, type: r.type, phase: this.director.tracker.phase(r.id), links: [...r.links], chest: chests.includes(r.id) })),
      current: this.director.current,
      vendorRoom: this.vendor.roomId,
      portalOpen: this.director.portalOpen,
    };
    this.registry.set(REG_MAP, state);
    this.game.events.emit(EV.MapChanged, state);
  }

  private setRun(run: RunState): void {
    this.run = run;
    this.player.setSpeedStat(run.stats.speed);
    this.publishRun();
  }

  private publishRun(): void {
    const snapshot = this.run.snapshot();
    this.registry.set(REG_RUN, snapshot);
    this.game.events.emit(EV.RunChanged, snapshot);
  }

  /** A new run always starts from the first map. */
  private retry(): void {
    this.travel({ characterId: this.def.id, levelId: 1, mapIndex: 0 });
  }

  private toCharacterSelect(): void {
    this.travel(null);
  }

  /** Zoom to show the wanted number of tiles; a tile is a whole number of pixels so tiles meet without gaps. */
  private applyZoom(): void {
    const { width, height } = this.scale;
    const across = width < PHONE_MAX_WIDTH ? PHONE_TILES_ACROSS : DESKTOP_TILES_ACROSS;
    const tilePx = Math.min(width / across, height / MIN_TILES_DOWN);
    this.cameras.main.setZoom(Math.max(16, Math.round(tilePx)) / TILE);
    this.look.resize();
  }

  /** Drop shadows, outlines and drifting particles follow whatever is on the floor right now. */
  private updateLook(delta: number): void {
    const standing = [this.player, ...(this.enemies.getChildren() as Phaser.GameObjects.Sprite[]), ...(this.damage.extra as unknown as Phaser.GameObjects.Sprite[]), ...this.vendor.sprites()];
    this.look.update(delta, standing, this.pickups.sprites());
    this.dressing.update(this.clock.now, this.player.x, this.player.y);
  }
}
