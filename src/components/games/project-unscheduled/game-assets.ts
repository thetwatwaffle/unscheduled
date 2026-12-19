/** Asks private storage for the signed-in member's short-lived addresses of the game's files. */
import { GAME_FILES } from "@/games/project-unscheduled/assetFiles";
import { clearPrivateGameFiles, loadPrivateGameFiles } from "@/components/games/private-game-files";

export function loadGameAssetUrls(): Promise<Map<string, string>> {
  return loadPrivateGameFiles("project-unscheduled/", GAME_FILES);
}

/** Forget the addresses, e.g. on sign-out. */
export function clearGameAssetUrls(): void {
  clearPrivateGameFiles();
}
