import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAME_FILES } from "@/games/project-unscheduled/assetFiles";
import { ASSET_MANIFEST } from "@/games/project-unscheduled/assetManifest";
import { ANIM_NAMES, buildAnimSpecs, CHARACTERS, drawnDir4, getCharacter, playKey, previewFrame, type CharacterDef } from "@/games/project-unscheduled/characters";
import { getStatus } from "@/games/project-unscheduled/combat/status";
import { DIR8 } from "@/games/project-unscheduled/directions";
import { selectLayout } from "@/games/project-unscheduled/hud/selectLayout";
import { getSummon } from "@/games/project-unscheduled/summons";
import { getWeapon } from "@/games/project-unscheduled/weapons";

const source = (file: string) => readFileSync(`src/games/project-unscheduled/${file}`, "utf8");

describe("character sheets load with a fallback", () => {
  it("every character's sheet is a listed private file with a stand-in figure for when it is missing", () => {
    for (const c of CHARACTERS) {
      expect(GAME_FILES, c.id).toContain(`characters/${c.id}.png`);
      const entry = ASSET_MANIFEST.characters[c.sheet.key];
      expect(entry, c.id).toMatchObject({ kind: "spritesheet", frame: { frameWidth: c.sheet.frameWidth, frameHeight: c.sheet.frameHeight }, placeholder: { shape: "humanoid" } });
      expect(entry?.required, c.id).toBeFalsy();
    }
  });
});

describe("animation mapping", () => {
  it("every animation the game can ask for exists, for every character and facing", () => {
    for (const c of CHARACTERS) {
      const keys = new Set(buildAnimSpecs(c).map((s) => s.key));
      for (const anim of ANIM_NAMES) for (const dir of DIR8) {
        const key = playKey(c, anim, dir);
        expect(key, `${c.id} ${anim} ${dir}`).not.toBeNull();
        expect(keys.has(key ?? ""), `${c.id} ${anim} ${dir} -> ${key}`).toBe(true);
      }
    }
  });

  it("a walk does not restart when turning between a straight facing and the diagonal drawn with it", () => {
    const SAME_ROW = { S: "S", SE: "S", E: "E", NE: "E", N: "N", NW: "N", W: "W", SW: "W" } as const;
    for (const c of CHARACTERS) {
      for (const anim of ["idle", "run", "boost"] as const) {
        for (const dir of DIR8) expect(playKey(c, anim, dir), `${c.id} ${anim} ${dir}`).toBe(`${c.id}:${anim}_${SAME_ROW[dir]}`);
        expect(new Set(DIR8.map((dir) => playKey(c, anim, dir))).size).toBe(4);
      }
    }
  });

  it("a hit or a knock-out keeps the side a character was drawn facing", () => {
    for (const c of CHARACTERS) {
      expect(DIR8.map((dir) => drawnDir4(c, dir))).toEqual(["S", "S", "E", "E", "N", "N", "W", "W"]);
      for (const anim of ["hit", "dizzy", "stuck"] as const) {
        expect(playKey(c, anim, "NE")).toBe(`${c.id}:${anim}_E`);
        expect(playKey(c, anim, "SW")).toBe(`${c.id}:${anim}_W`);
        const specs = buildAnimSpecs(c);
        const start = (key: string | null) => specs.find((s) => s.key === key)?.start;
        for (const dir of DIR8) expect(start(playKey(c, anim, dir)), `${c.id} ${anim} ${dir}`).toBe(start(playKey(c, "run", dir)));
      }
    }
  });

  it("a missing animation falls back to idle, and a sheet with no idle holds a still frame", () => {
    const base = getCharacter("bambi_bacon");
    const without = (drop: (key: string) => boolean): CharacterDef => ({ ...base, blocks: Object.fromEntries(Object.entries(base.blocks ?? {}).filter(([key]) => !drop(key))) });
    const noRun = without((key) => key.startsWith("run_"));
    expect(playKey(noRun, "run", "E")).toBe("bambi_bacon:idle_E");
    expect(playKey(noRun, "boost", "E")).toBe("bambi_bacon:boost_E");
    const noHit = without((key) => key.startsWith("hit_"));
    expect(playKey(noHit, "hit", "NW")).toBe("bambi_bacon:idle_N");
    expect(playKey({ ...base, blocks: {} }, "run", "S")).toBeNull();
    const player = source("entities/Player.ts");
    expect(player).toContain("playKey(this.def, anim, this.dir)");
    expect(player).toContain("this.setFrame(previewFrame(this.def), false, false)");
  });
});

describe("weapon and ability wiring", () => {
  const game = source("scenes/GameScene.ts");

  it("every character starts with a real weapon and one of the three skills the game runs", () => {
    for (const c of CHARACTERS) {
      expect(getWeapon(c.signatureWeapon), c.id).toBeDefined();
      expect(["shadow_dash", "cheese_wall", "dual_wield"], c.id).toContain(c.skill.id);
      expect(game).toContain(`this.def.skill.id === "${c.skill.id}"`);
      expect(c.skill.durationMs, c.id).toBeGreaterThan(0);
      expect(c.skill.cooldownMs, c.id).toBeGreaterThan(c.skill.durationMs);
      expect(c.skill.name.length, c.id).toBeGreaterThan(0);
    }
    expect(game).toContain("this.def.signatureWeapon");
    expect(game).toContain("this.def.passive ? new PassiveTimer(this.def.passive) : null");
  });

  it("every passive points at a summon or status that exists", () => {
    for (const c of CHARACTERS) {
      const p = c.passive;
      if (!p) continue;
      expect(p.everyMs, c.id).toBeGreaterThan(0);
      if (p.kind === "summon") expect(getSummon(p.summon), c.id).toBeDefined();
      else expect(getStatus(p.status), c.id).toBeDefined();
    }
  });

  it("Bambi Bacon keeps Quick Step and the black-cat summon, and starts with the Bacon Rifle", () => {
    const bambi = getCharacter("bambi_bacon");
    expect(bambi.signatureWeapon).toBe("bambi_bacon");
    expect(getWeapon(bambi.signatureWeapon)?.name).toBe("Bacon Rifle");
    expect(bambi.skill).toMatchObject({ id: "shadow_dash", name: "Quick Step" });
    expect(bambi.passive).toMatchObject({ kind: "summon", id: "black_cat", summon: "black_cat", everyMs: 6000, firstMs: 3000, hits: 3, mult: 2, sound: "black_cat_swipe" });
    expect(bambi.stats).toEqual({ maxHp: 6, maxArmor: 4, maxEnergy: 270, speed: 150 });
    expect(GAME_FILES).toContain("summons/black_cat.png");
    expect(GAME_FILES).toContain("audio_abilities/abilities/ability_black_cat_swipe.ogg");
  });

  it("each breakfast character starts with its D2 signature weapon", () => {
    expect(getCharacter("labcoat_waffle")).toMatchObject({ signatureWeapon: "labcoat_waffle", skill: { name: "Waffle Roll" } });
    expect(getCharacter("syrup")).toMatchObject({ signatureWeapon: "syrup", skill: { name: "Double Pour" } });
    expect(getCharacter("sunnyside_shinobi")).toMatchObject({ signatureWeapon: "sunnyside_shinobi", skill: { name: "Ninja Dash" } });
    expect(getCharacter("margaret_mozzarella").signatureWeapon).toBe("margaret_mozzarella");
    expect(getCharacter("cinnamon_roll_randy").signatureWeapon).toBe("cinnamon_roll_randy");
    expect(getCharacter("brewmaster_joe").signatureWeapon).toBe("brewmaster_joe");
    expect(getWeapon("labcoat_waffle")?.name).toBe("Waffle Gun");
    expect(getWeapon("syrup")?.name).toBe("Syrup Gun");
    expect(getWeapon("milk_wizard")?.name).toBe("Spoon Staff");
    expect(getWeapon("cinnamon_roll_randy")?.name).toBe("Cinnamon Bow");
    expect(getWeapon("brewmaster_joe")?.name).toBe("Espresso Shotty");
    expect(getWeapon("margaret_mozzarella")?.name).toBe("String-Cheese Railgun");
    expect(getWeapon("sunnyside_shinobi")?.name).toBe("Dual-Wield Sunnyside Katanas");
  });

  it("Milk Wizard summons a 15-second Milk Monster through the existing summon hook", () => {
    const milk = getCharacter("milk_wizard");
    expect(milk.signatureWeapon).toBe("milk_wizard");
    expect(milk.passive).toMatchObject({ kind: "summon", id: "milk_monster", summon: "sea_monster", durationMs: 15000, everyMs: 30000 });
    expect(game).toContain("...(def.durationMs ? { holdMs: def.durationMs } : {})");
    expect(source("entities/Summon.ts")).toContain("A timed fighter (the Milk Monster)");
  });
});

describe("character selection", () => {
  it("every one of the 8 characters gets a card on a desktop, a phone and a phone on its side", () => {
    for (const [w, h] of [[1280, 800], [390, 844], [844, 390], [768, 1024]] as const) {
      const L = selectLayout(w, h, CHARACTERS.length);
      expect(L.perPage * L.pages, `${w}x${h}`).toBeGreaterThanOrEqual(CHARACTERS.length);
      expect((L.pages - 1) * L.perPage, `${w}x${h}`).toBeLessThan(CHARACTERS.length);
      expect(L.cardW, `${w}x${h}`).toBeGreaterThan(100);
    }
  });

  it("a card shows the character's own standing frame, name, weapon, stats, skill and the temporary note", () => {
    const select = source("scenes/CharacterSelectScene.ts");
    expect(select).toContain("this.add.image(px, py, def.sheet.key, previewFrame(def))");
    expect(select).toContain("def.name");
    expect(select).toContain("getWeapon(def.signatureWeapon)");
    expect(select).toContain("def.skill.name");
    expect(select).toContain('const TEMP_NOTE = "Temporary loadout"');
    expect(select).toContain("def.temporary");
    for (const c of CHARACTERS) {
      const frames = c.sheet.frames ?? Math.max(...buildAnimSpecs(c).map((s) => s.end)) + 1;
      expect(previewFrame(c), c.id).toBeLessThan(frames);
      expect(c.temporary, c.id).toBeUndefined();
    }
  });
});

describe("touch controls stay independent of character art", () => {
  it("the game reads the shared pad for movement, fire, skill and swap, and only FIRE fires on touch", () => {
    const game = source("scenes/GameScene.ts");
    expect(game).toContain("const usingStick = pad.x !== 0 || pad.y !== 0;");
    expect(game).toContain("const trigger = pad.fire ||");
    expect(game).toContain("const skillTap = pad.skill, useTap = pad.use;");
    const touch = source("hud/touch.ts");
    for (const label of ['"FIRE"', '"SWAP"', '"SKILL"']) expect(touch).toContain(label);
    expect(touch).not.toContain("characters");
  });
});
