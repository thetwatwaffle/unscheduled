import projectUnscheduledCover from "@/assets/games/project-unscheduled-cover.png.asset.json";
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
  {
    slug: "project-unscheduled",
    to: "/games/project-unscheduled",
    title: "PROJECT: UNSCHEDULED",
    tagline: "Federal Forces vs. The Waffle Resistance",
    description: "Top-down roguelike shooter. Blast through Federal Forces across three maps per level and take down The Health Czar to keep the powder legal.",
    players: "1 player · keyboard, mouse or touch",
    themeClass: "project-unscheduled",
    cover: { url: projectUnscheduledCover.url, width: 512, height: 512, alt: "PROJECT: UNSCHEDULED cover" },
  },
] as const;

export type GameEntry = (typeof gameCatalog)[number];
