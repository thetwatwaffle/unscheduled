import { readdirSync, readFileSync } from "node:fs";
import { afterEach, expect, it } from "vitest";
import { COVER_FILES, gameCatalog } from "@/games/catalog";
import { markWaffleAssetsUnavailable, setWaffleAssetUrls, WAFFLE_DASH_FILES, waffleAssetUrl, waffleAssetsUnavailable } from "@/games/waffle-dash/assetUrls";
import { OUTFIT_ATLASES } from "@/games/waffle-dash/outfit-atlases";

afterEach(() => setWaffleAssetUrls(new Map()));

it("gives no address for a Waffle Dash file until the signed-in member's addresses arrive", () => {
  expect(waffleAssetUrl("waffle-scientist-atlas.png")).toBe("");
  setWaffleAssetUrls(new Map([["waffle-scientist-atlas.png", "https://private.example/atlas.png?token=t"]]));
  expect(waffleAssetUrl("waffle-scientist-atlas.png")).toBe("https://private.example/atlas.png?token=t");
  expect(waffleAssetUrl("kryptic.mp3")).toBe("");
  markWaffleAssetsUnavailable();
  expect(waffleAssetUrl("waffle-scientist-atlas.png")).toBe("");
  expect(waffleAssetsUnavailable()).toBe(true);
});

it("keeps game pictures and sound out of the files that ship to everyone", () => {
  // Only drawing data may stay beside the code; pictures, sound and open-address pointers may not.
  expect(readdirSync("src/assets/games").filter((name) => /\.(png|webp|jpe?g|mp3|ogg|wav)$|\.asset\.json$/.test(name))).toEqual([]);
  for (const file of ["src/games/catalog.ts", "src/games/waffle-dash/waffle-sprites.ts", "src/games/waffle-dash/outfit-atlases.ts", "src/games/waffle-dash/kryptic-sprites.ts", "src/games/waffle-dash/audio.ts"]) {
    expect(readFileSync(file, "utf8")).not.toMatch(/@\/assets\/games\/[^"]+\.(png|webp|mp3)|\.asset\.json/);
  }
});

it("keeps outfit sheets out of the shared file list and names every cover as a private file", () => {
  // Outfit sheets are never in the list every member fetches: only a pack's owner asks for them.
  const known = new Set<string>(WAFFLE_DASH_FILES);
  for (const file of Object.values(OUTFIT_ATLASES)) expect(known.has(file)).toBe(false);
  expect(COVER_FILES).toHaveLength(gameCatalog.length);
  for (const game of gameCatalog) expect(game.cover).not.toHaveProperty("url");
});
