import waffleDashCover from "@/assets/games/waffle-dash-cover.webp.asset.json";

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
    description: "Race a waffle three laps around the breakfast table. Dodge forks, syrup and butter, grab jam and bacon, and post the fastest time.",
    players: "1–12 players · pass and play on one device",
    themeClass: "waffle-dash",
    cover: { url: waffleDashCover.url, width: 1200, height: 900, alt: "A grinning waffle in red sneakers sprinting across a gingham tablecloth past bacon, butter, jam and a fork" },
  },
] as const;

export type GameEntry = (typeof gameCatalog)[number];
