import waffleDashCover from "@/assets/games/waffle-scientist-portrait.png.asset.json";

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
    cover: { url: waffleDashCover.url, width: 256, height: 256, alt: "The golden waffle scientist wearing a white lab coat and black hoodie" },
  },
] as const;

export type GameEntry = (typeof gameCatalog)[number];
