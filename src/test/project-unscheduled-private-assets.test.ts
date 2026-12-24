import { existsSync, readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { GAME_FILES } from "@/games/project-unscheduled/assetFiles";
import { assetUrl, setAssetUrls } from "@/games/project-unscheduled/assetUrls";
import { ASSET_ROOT } from "@/games/project-unscheduled/config";

afterEach(() => setAssetUrls(new Map()));

it("gives no address for a game file until the signed-in member's addresses arrive", () => {
  expect(assetUrl(`${ASSET_ROOT}/characters/bambi_bacon.png`)).toBe("");
  setAssetUrls(new Map([["characters/bambi_bacon.png", "https://private.example/bambi_bacon.png?token=t"]]));
  expect(assetUrl(`${ASSET_ROOT}/characters/bambi_bacon.png`)).toBe("https://private.example/bambi_bacon.png?token=t");
  expect(assetUrl(`${ASSET_ROOT}/characters/other.png`)).toBe("");
});

it("keeps the game's artwork and sound out of the site's open files", () => {
  expect(existsSync("public/game")).toBe(false);
  expect(GAME_FILES.length).toBeGreaterThan(100);
  // Game code must hand Phaser a private address, never the logical path.
  for (const file of ["src/games/project-unscheduled/scenes/BootScene.ts", "src/games/project-unscheduled/audio.ts"]) {
    const loads = readFileSync(file, "utf8").split("\n").filter((line) => /\.load\.(image|atlas|spritesheet|audio|json)\(/.test(line));
    expect(loads.length).toBeGreaterThan(0);
    for (const line of loads) expect(line).not.toMatch(/\.load\.\w+\([^)]*(entry\.(path|json)|ASSET_ROOT)/);
  }
});
