/** Names shared by the scenes, kept in one place to avoid typos. */
export const SCENES = { Boot: "Boot", Menu: "Menu", CharacterSelect: "CharacterSelect", Game: "Game", UI: "UI", Transition: "Transition" } as const;

/** Events on game.events, used between GameScene and the HUD scene. */
export const EV = {
  /** (snapshot: RunSnapshot) health, armor, energy, coins, powder or lives changed. */
  RunChanged: "run:changed",
  /** (state: WeaponState) the held weapons or the active slot changed. */
  WeaponsChanged: "weapons:changed",
  /** (info: HoverInfo | null) the floor weapon or vendor item the player is standing on. */
  Hover: "ui:hover",
  /** (banner: Banner) a short message in the middle of the screen ("CLEAR", "Wave 2/3"). */
  Banner: "ui:banner",
  /** (state: MapState) rooms, the player's room, chests, the vendor or the portal changed (for the minimap). */
  MapChanged: "map:changed",
  /** (buffIds: string[]) the player stepped into the portal: the game is paused until a card is picked. */
  BuffChoice: "buff:choice",
  /** HUD -> game: (buffId: string) the card that was picked. */
  BuffPicked: "buff:picked",
  /** (end: RunEnd) the run ended, by death or by clearing the level. */
  RunEnded: "run:ended",
  /** (status: BossStatus | null) the boss's health or shield changed; null hides the bar. */
  BossChanged: "boss:changed",
  /** (intro: BossIntro) the boss's name card. */
  BossIntro: "boss:intro",
  /** HUD -> game: on to the next level after a victory. */
  Continue: "ui:continue",
  /** HUD -> game: start a fresh run with the same character. */
  Retry: "ui:retry",
  /** HUD -> game: back to character select. */
  CharacterSelect: "ui:characterSelect",
} as const;

/** Registry key holding the latest RunSnapshot. */
export const REG_RUN = "run";
/** Registry key holding the latest WeaponState. */
export const REG_WEAPONS = "weapons";
/** Registry key holding the latest MapState. */
export const REG_MAP = "map";
/** Registry key: true while a press that began on a HUD button is held, so it does not also fire the weapon. */
export const REG_UI_PRESS = "uiPress";
/** Registry key holding the latest BossStatus (null when there is no boss bar). */
export const REG_BOSS = "boss";
/** Registry key holding the shared PadState (touch controls). */
export const REG_PAD = "pad";
/** Registry key holding the UseLabel: what the touch SWAP button does right now. */
export const REG_USE = "use";
/** Registry key holding the page's callbacks (see GameHost in createGame.ts). */
export const REG_HOST = "host";

export interface Banner { text: string; /** Big = the room-clear flash. */ big: boolean }

export interface WeaponState { slots: [string | null, string | null]; index: 0 | 1 }

/** The pop-up for what the player is standing on: a weapon (stats come from the registry) or a refill. */
export interface HoverInfo { weaponId?: string; name?: string; description?: string; /** Items-atlas frame. */ icon?: string; price?: number; tip: string }

export interface RunEnd { victory: boolean; stage: string; levelId: number; /** False = the summary's Continue leads to "To be continued". */ hasNextLevel: boolean }

export interface BossIntro { title: string; faction: string }
