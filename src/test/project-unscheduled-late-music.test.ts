import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { onAssetUrls, setAssetUrls } from "@/games/project-unscheduled/assetUrls";

it("tells the game each time more files arrive, until it stops listening", () => {
  const tell = vi.fn();
  const stop = onAssetUrls(tell);
  setAssetUrls(new Map([["audio_music/bgm_title.ogg", "blob:title"]]));
  expect(tell).toHaveBeenCalledTimes(1);
  stop();
  setAssetUrls(new Map());
  expect(tell).toHaveBeenCalledTimes(1);
});

it("replays the wanted background track once its files arrive", () => {
  const audio = readFileSync("src/games/project-unscheduled/audio.ts", "utf8");
  expect(audio).toMatch(/if \(!found && loop && wanted === name\) missed = \{ name, fadeMs \};/);
  expect(audio).toMatch(/onAssetUrls\(\(\) => \{[\s\S]*?request\(game, late\.name, true, late\.fadeMs\);/);
});
