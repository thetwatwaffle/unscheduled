/** Details for the Games page tile. Copy these into src/games/catalog.ts. */
export const BREAKFAST_CLUB_CATALOG = {
  slug: "breakfast-club",
  to: "/games/breakfast-club",
  title: "Breakfast Club",
  tagline: "Thirteen heroes. One angry kitchen.",
  description:
    "Pick a breakfast hero, blast through kitchens and gardens that change every run, and open the cereal box for toys that power up your attacks.",
  players: "1 player · keyboard, mouse or touch",
  themeClass: "breakfast-club",
  cover: {
    file: "breakfast-club-poster.webp",
    width: 720,
    height: 960,
    shape: "poster",
    alt: "Breakfast Club poster: The Waffler with his waffle laser rifle in front of the Milk Wizard, Syrup, Egg Ninja, Bambi Bacon and the rest of the breakfast heroes in a lamplit kitchen",
  },
} as const;
