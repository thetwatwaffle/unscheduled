import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { ASSET_MANIFEST } from "@/games/project-unscheduled/assetManifest";
import { GAME_FILES } from "@/games/project-unscheduled/assetFiles";
import { assetUrl, setAssetUrls } from "@/games/project-unscheduled/assetUrls";
import { animKey, buildAnimSpecs, CHARACTERS, DEFAULT_CHARACTER_ID, getCharacter, previewFrame, resolveCharacterId, sheetProblem } from "@/games/project-unscheduled/characters";
import manifest from "@/games/project-unscheduled/data/roster_manifest.json";
import { getWeapon } from "@/games/project-unscheduled/weapons";

const entries = manifest.characters as unknown as Record<string, { file: string; frameSize: number; columns: number; rows?: number; origin: { x: number; y: number }; anims: Record<string, { start: number; frames: number; fps: number; loop: boolean }> }>;

const IDS = ["bambi_bacon", "labcoat_waffle", "syrup", "margaret_mozzarella", "cinnamon_roll_randy", "milk_wizard", "brewmaster_joe", "sunnyside_shinobi"] as const;
const NAMES = ["Bambi Bacon", "Lab-Coat Waffle", "S.Y.R.U.P.", "Margaret Mozzarella", "Cinnamon Roll Randy", "Milk Wizard", "Brewmaster Joe", "Sunny-Side Shinobi"] as const;
const LEGACY = ["kryptic", "provolone", "rasta", "twat_waffler", "trs_scientist", "ghillie", "tentacle_sorcerer", "rasta_ninja", "labcoat", "funky_skunky", "character_01", "character_02", "character_03", "character_04", "character_05", "character_06", "character_07", "character_08", "character_09", "character_10"] as const;

afterEach(() => setAssetUrls(new Map()));

describe("the eight breakfast characters", () => {
  it("are the whole playable roster with unique, stable ids and display names", () => {
    expect(CHARACTERS).toHaveLength(8);
    expect(new Set(CHARACTERS.map((c) => c.id)).size).toBe(8);
    expect(CHARACTERS.map((c) => c.id)).toEqual([...IDS]);
    expect(CHARACTERS.map((c) => c.name)).toEqual([...NAMES]);
    expect(DEFAULT_CHARACTER_ID).toBe("bambi_bacon");
    for (const id of IDS) {
      const c = getCharacter(id);
      expect(c.id).toBe(id);
      expect(getWeapon(c.signatureWeapon), id).toBeDefined();
    }
    expect(Object.keys(entries).sort()).toEqual([...IDS].sort());
  });

  it("each load their own sheet from private storage under the exact uploaded key", () => {
    for (const id of IDS) {
      const c = getCharacter(id);
      const file = `characters/${id}.png`;
      expect(GAME_FILES).toContain(file);
      expect(c.sheet.key).toBe(`char.${id}`);
      const entry = ASSET_MANIFEST.characters[c.sheet.key];
      expect(entry).toMatchObject({ kind: "spritesheet", frame: { frameWidth: 128, frameHeight: 128 } });
      expect(assetUrl(entry?.path ?? "")).toBe("");
      setAssetUrls(new Map([[file, `https://private.example/${id}.png?token=t`]]));
      expect(assetUrl(entry?.path ?? "")).toBe(`https://private.example/${id}.png?token=t`);
    }
    expect(new Set(IDS.map((id) => getCharacter(id).sheet.url)).size).toBe(8);
    expect(GAME_FILES.filter((f) => f.startsWith("characters/"))).toEqual(IDS.map((id) => `characters/${id}.png`).sort());
  });

  it("are 768x512 sheets: 6 columns x 4 rows of 128px frames, 24 frames, feet at 0.95", () => {
    for (const id of IDS) {
      const { sheet } = getCharacter(id);
      expect(sheet, id).toMatchObject({ frameWidth: 128, frameHeight: 128, columns: 6, frames: 24, originY: 0.95 });
      expect([sheet.frameWidth * sheet.columns, (sheet.frameHeight * (sheet.frames ?? 0)) / sheet.columns]).toEqual([768, 512]);
      expect(entries[id]).toMatchObject({ file: `${id}.png`, frameSize: 128, columns: 6, rows: 4, origin: { x: 0.5, y: 0.95 } });
    }
  });

  it("animate from their own manifest entry: one row per facing, 36 keys, all inside the 24 frames", () => {
    const ROW = { S: 0, N: 6, W: 12, E: 18 } as const;
    for (const id of IDS) {
      const c = getCharacter(id);
      const anims = entries[id]?.anims ?? {};
      expect(Object.keys(anims)).toHaveLength(36);
      expect(c.blocks).toBe(anims);
      const specs = buildAnimSpecs(c);
      expect(specs).toHaveLength(36);
      const of = (key: string) => specs.find((s) => s.key === key);
      const STILL = { idle: { fps: 6, loop: true }, hit: { fps: 8, loop: false }, dizzy: { fps: 8, loop: true }, stuck: { fps: 8, loop: true } } as const;
      for (const dir of ["S", "N", "W", "E"] as const) {
        const start = ROW[dir];
        expect(of(animKey(id, "run", dir)), `${id} run ${dir}`).toEqual({ key: `${id}:run_${dir}`, start, end: start + 5, fps: 10, loop: true });
        expect(of(animKey(id, "boost", dir)), `${id} boost ${dir}`).toEqual({ key: `${id}:boost_${dir}`, start, end: start + 5, fps: 14, loop: true });
        for (const still of ["idle", "hit", "dizzy", "stuck"] as const) {
          expect(of(`${id}:${still}_${dir}`), `${id} ${still} ${dir}`).toEqual({ key: `${id}:${still}_${dir}`, start, end: start, ...STILL[still] });
          expect(anims[`${still}_${dir}`]).toEqual({ start, frames: 1, ...STILL[still] });
        }
        expect(anims[`run_${dir}`]).toEqual({ start, frames: 6, fps: 10, loop: true });
        expect(anims[`boost_${dir}`]).toEqual({ start, frames: 6, fps: 14, loop: true });
      }
      for (const [diagonal, cardinal] of [["SE", "S"], ["SW", "W"], ["NE", "E"], ["NW", "N"]] as const) {
        const start = ROW[cardinal];
        expect(anims[`idle_${diagonal}`], `${id} idle ${diagonal}`).toEqual({ start, frames: 1, fps: 6, loop: true });
        expect(anims[`run_${diagonal}`], `${id} run ${diagonal}`).toEqual({ start, frames: 6, fps: 10, loop: true });
        expect(anims[`boost_${diagonal}`], `${id} boost ${diagonal}`).toEqual({ start, frames: 6, fps: 14, loop: true });
        expect(of(animKey(id, "run", diagonal))).toMatchObject({ start, end: start + 5, fps: 10, loop: true });
        for (const still of ["hit", "dizzy", "stuck"] as const) expect(anims[`${still}_${diagonal}`]).toBeUndefined();
      }
      expect(Math.max(...specs.map((s) => s.end))).toBe(23);
      expect(Math.min(...specs.map((s) => s.start))).toBe(0);
    }
  });

  it("show their own standing frame on the select card and HUD instead of a shared portrait", () => {
    for (const id of IDS) {
      const c = getCharacter(id);
      expect(c.portrait).toBeNull();
      expect(c.hudHead).toBeNull();
      expect(previewFrame(c)).toBe(0);
    }
    const select = readFileSync("src/games/project-unscheduled/scenes/CharacterSelectScene.ts", "utf8");
    expect(select).toContain("this.add.image(px, py, def.sheet.key, previewFrame(def))");
  });

  it("refuse a sheet that is not the expected grid rather than animating the wrong frames", () => {
    const c = getCharacter("bambi_bacon");
    expect(sheetProblem(c, 768, 512)).toBeNull();
    expect(sheetProblem(c, 2048, 1792)).toMatch(/expected 768 wide/);
    expect(sheetProblem(c, 768, 640)).toMatch(/expected 768x512 \(24 frames\), found 30 frames/);
    expect(sheetProblem(c, 768, 500)).toMatch(/whole number of 128px rows/);
    const boot = readFileSync("src/games/project-unscheduled/scenes/BootScene.ts", "utf8");
    expect(boot).toContain("sheetProblem(def, source.width, source.height)");
  });

  it("falls retired saved ids back to a playable character without crashing", () => {
    expect(resolveCharacterId("labcoat")).toBe("bambi_bacon");
    expect(getCharacter("labcoat").id).toBe("bambi_bacon");
    expect(resolveCharacterId("twat_waffler")).toBe("labcoat_waffle");
    expect(resolveCharacterId("rasta_ninja")).toBe("sunnyside_shinobi");
    expect(resolveCharacterId("syrup")).toBe("syrup");
    for (const id of LEGACY) {
      const resolved = resolveCharacterId(id);
      expect(IDS, id).toContain(resolved);
      expect(getCharacter(id).id).toBe(resolved);
    }
    expect(getCharacter("").id).toBe(DEFAULT_CHARACTER_ID);
    expect(getCharacter("not_a_character").id).toBe(DEFAULT_CHARACTER_ID);
  });
});
