/** Fetches the game's private files with the signed-in member's session; music follows once the game can start. */
import { GAME_FILES } from "@/games/project-unscheduled/assetFiles";
import { clearPrivateGameFiles, loadPrivateGameFiles } from "@/components/games/private-game-files";

const isMusic = (file: string) => file.startsWith("audio_music/") && !file.endsWith(".json");

export function loadGameAssetUrls(onMore?: (urls: Map<string, string>) => void): Promise<Map<string, string>> {
  return loadPrivateGameFiles("project-unscheduled/", GAME_FILES, { later: isMusic, onMore });
}

/** Drop the files held in memory, e.g. on sign-out. */
export function clearGameAssetUrls(): void {
  clearPrivateGameFiles();
}
