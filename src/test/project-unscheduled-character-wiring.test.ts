import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { GAME_FILES } from "@/games/project-unscheduled/assetFiles";
import { ASSET_MANIFEST } from "@/games/project-unscheduled/assetManifest";
import { ANIM_NAMES, animKey, buildAnimSpecs, CHARACTERS, drawnDir4, getCharacter, playKey, previewFrame, TEMP_LOADOUT, type CharacterDef } from "@/games/project-unscheduled/characters";
import { getStatus } from "@/games/project-unscheduled/combat/status";
import { DIR8 } from "@/games/project-unscheduled/directions";
import { selectLayout } from "@/games/project-unscheduled/hud/selectLayout";
import { getSummon } from "@/games/project-unscheduled/summons";
import { getWeapon } from "@/games/project-unscheduled/weapons";

const TEMPS = CHARACTERS.filter((c) => c.id.startsWith("character_"));
const NAMED = CHARACTERS.filter((c) => !c.id.startsWith("character_"));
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

  it("characters with their own art for all 8 facings keep exactly the animations they had", () => {
    for (const c of NAMED) for (const anim of ANIM_NAMES) for (const dir of DIR8) {
      expect(playKey(c, anim, dir), `${c.id} ${anim} ${dir}`).toBe(animKey(c.id, anim, dir));
    }
  });

  it("a temporary character's walk does not restart when turning between a straight facing and the diagonal drawn with it", () => {
    const SAME_ROW = { S: "S", SE: "S", E: "E", NE: "E", N: "N", NW: "N", W: "W", SW: "W" } as const;
    for (const c of TEMPS) {
      for (const anim of ["idle", "run", "boost"] as const) {
        for (const dir of DIR8) expect(playKey(c, anim, dir), `${c.id} ${anim} ${dir}`).toBe(`${c.id}:${anim}_${SAME_ROW[dir]}`);
        expect(new Set(DIR8.map((dir) => playKey(c, anim, dir))).size).toBe(4);
      }
    }
  });

  it("a hit or a knock-out keeps the side a temporary character was drawn facing", () => {
    for (const c of TEMPS) {
      expect(DIR8.map((dir) => drawnDir4(c, dir))).toEqual(["S", "S", "E", "E", "N", "N", "W", "W"]);
      for (const anim of ["hit", "dizzy", "stuck"] as const) {
        expect(playKey(c, anim, "NE")).toBe(`${c.id}:${anim}_E`);
        expect(playKey(c, anim, "SW")).toBe(`${c.id}:${anim}_W`);
        // The frame shown is the same row the walk uses for that facing.
        const specs = buildAnimSpecs(c);
        const start = (key: string | null) => specs.find((s) => s.key === key)?.start;
        for (const dir of DIR8) expect(start(playKey(c, anim, dir)), `${c.id} ${anim} ${dir}`).toBe(start(playKey(c, "run", dir)));
      }
    }
    // Sheets with real diagonal art snap the usual way.
    expect(DIR8.map((dir) => drawnDir4(getCharacter("labcoat"), dir))).toEqual(["S", "S", "E", "N", "N", "N", "W", "S"]);
  });

  it("a missing animation falls back to idle, and a sheet with no idle holds a still frame", () => {
    const base = getCharacter("character_01");
    const without = (drop: (key: string) => boolean): CharacterDef => ({ ...base, blocks: Object.fromEntries(Object.entries(base.blocks ?? {}).filter(([key]) => !drop(key))) });
    const noRun = without((key) => key.startsWith("run_"));
    expect(playKey(noRun, "run", "E")).toBe("character_01:idle_E");
    expect(playKey(noRun, "boost", "E")).toBe("character_01:boost_E");
    const noHit = without((key) => key.startsWith("hit_"));
    expect(playKey(noHit, "hit", "NW")).toBe("character_01:idle_N");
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

  it("the ten temporary characters share one clearly marked placeholder loadout; named characters are not marked", () => {
    expect(TEMPS).toHaveLength(10);
    for (const c of TEMPS) {
      expect(c.temporary, c.id).toBe(true);
      expect(c.stats).toEqual(TEMP_LOADOUT.stats);
      expect(c.signatureWeapon).toBe(TEMP_LOADOUT.signatureWeapon);
      expect(c.skill).toMatchObject({ id: "shadow_dash", name: TEMP_LOADOUT.skill.name, cooldownMs: 3000, durationMs: 220 });
      expect(c.passive).toBeUndefined();
    }
    // The placeholder is no stronger than a named character: the same numbers as the first roster entry, with a common gun.
    expect(TEMP_LOADOUT.stats).toEqual(getCharacter("kryptic").stats);
    expect(getWeapon(TEMP_LOADOUT.signatureWeapon)).toMatchObject({ rarity: "common", kind: "gun" });
    for (const c of NAMED) expect(c.temporary, c.id).toBeUndefined();
  });
});

describe("character selection", () => {
  it("every one of the 21 characters gets a card on a desktop, a phone and a phone on its side", () => {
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
