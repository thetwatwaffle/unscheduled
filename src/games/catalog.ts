/** `shape` picks the tile's picture frame: "wide" pads a small picture in a 4:3 frame, "box" and "poster" show tall art nearly edge to edge (10:11 and 3:4). */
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
    cover: { file: "waffle-dash-box.webp", width: 720, height: 789, shape: "box", alt: "Waffle Dash game box: the golden waffle scientist sprinting down a syrup race track past pancakes, cereal and a donut" },
  },
  {
    slug: "project-unscheduled",
    to: "/games/project-unscheduled",
    title: "PROJECT: UNSCHEDULED",
    tagline: "Federal Forces vs. The Waffle Resistance",
    description: "Top-down roguelike shooter. Blast through Federal Forces across three maps per level and take down Dr. Schedule to keep the powder legal.",
    players: "1 player · keyboard, mouse or touch",
    themeClass: "project-unscheduled",
    cover: { file: "project-unscheduled-poster.webp", width: 720, height: 960, shape: "poster", alt: "PROJECT: UNSCHEDULED poster: the waffle scientist sliding across a kitchen floor, firing a waffle blaster at federal agents in black suits" },
  },
  {
    slug: "breakfast-club",
    to: "/games/breakfast-club",
    title: "Breakfast Club",
    tagline: "Thirteen heroes. One angry kitchen.",
    description: "Pick a breakfast hero, blast through kitchens and gardens that change every run, and open the cereal box for toys that power up your attacks.",
    players: "1 player · keyboard, mouse or touch",
    // Not "breakfast-club": that class is the game's own full-screen wrapper, which would stretch the tile over the page once its styles have loaded.
    themeClass: "breakfast-club-tile",
    cover: { file: "breakfast-club-poster.webp", width: 720, height: 960, shape: "poster", alt: "Breakfast Club poster: The Waffler with his waffle laser rifle in front of the Milk Wizard, Syrup, Egg Ninja, Bambi Bacon and the rest of the breakfast heroes in a lamplit kitchen" },
  },
] as const;

/** Every cover file, for one address request on the Games page. */
export const COVER_FILES: readonly string[] = gameCatalog.map((game) => game.cover.file);

export type GameEntry = (typeof gameCatalog)[number];
