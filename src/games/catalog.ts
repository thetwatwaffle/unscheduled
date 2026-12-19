/** Cover pictures are members-only: `cover.file` names a file under covers/ in private storage, never an open address. */
export const COVER_FOLDER = "covers/";

/**
 * Every game a member can open. Add one entry per game: the Games page draws a
 * tile for each, and the catalog test checks each one sits behind member sign-in.
 */
export const gameCatalog = [
  {
    slug: "waffle-dash",
    to: "/games/waffle-dash",
    title: "Waffle Dash",
    tagline: "Breakfast Table Marathon",
    description: "Race three laps around the breakfast table or through the internet. Dodge the hazards, grab the power-ups, and post the fastest time.",
    players: "1–12 players · pass and play on one device",
    themeClass: "waffle-dash",
    cover: { file: "waffle-dash.png", width: 256, height: 256, alt: "The golden waffle scientist wearing a white lab coat and black hoodie" },
  },
  {
    slug: "project-unscheduled",
    to: "/games/project-unscheduled",
    title: "PROJECT: UNSCHEDULED",
    tagline: "Federal Forces vs. The Waffle Resistance",
    description: "Top-down roguelike shooter. Blast through Federal Forces across three maps per level and take down Dr. Schedule to keep the powder legal.",
    players: "1 player · keyboard, mouse or touch",
    themeClass: "project-unscheduled",
    cover: { file: "project-unscheduled.png", width: 512, height: 512, alt: "PROJECT: UNSCHEDULED cover" },
  },
] as const;

/** Every cover file, for one address request on the Games page. */
export const COVER_FILES: readonly string[] = gameCatalog.map((game) => game.cover.file);

export type GameEntry = (typeof gameCatalog)[number];
