/**
 * The Prize Pops cereal box. Opening it gives one toy, and each toy changes every attack for the rest of the run.
 * Toys stack, and the box never gives one you already have. The numbers are starting values: change them freely.
 */
export type ToyId =
  | "double"
  | "flaming"
  | "ice"
  | "poison"
  | "cereal"
  | "faster"
  | "explosive"
  | "buttered"
  | "syrup"
  | "milky";

export interface Toy {
  id: ToyId;
  /** Read out as "You got the ... Toy!" */
  name: string;
  effect: string;
  says: string;
  /** Colour of the bullet's glow and of the pop-up. */
  colour: number;
}
/** In the same order as the pictures in toys.webp. */
export const TOYS: readonly Toy[] = [
  {
    id: "double",
    name: "Space Ship",
    effect: "Double Bullets",
    says: "Every shot fires twice.",
    colour: 0x5bd4ff,
  },
  {
    id: "flaming",
    name: "Fire Dragon",
    effect: "Flaming Bullets",
    says: "Hits can set enemies on fire.",
    colour: 0xff7a2b,
  },
  {
    id: "ice",
    name: "Wind-Up Penguin",
    effect: "Ice Bullets",
    says: "Hits can freeze enemies solid.",
    colour: 0x9adfff,
  },
  {
    id: "poison",
    name: "Rubber Snake",
    effect: "Poison Bullets",
    says: "Hits poison enemies over time.",
    colour: 0x6bd65a,
  },
  {
    id: "cereal",
    name: "Yo-Yo",
    effect: "Cereal Bullets",
    says: "Hits bounce to one more enemy for half damage.",
    colour: 0xc98bff,
  },
  {
    id: "faster",
    name: "Race Car",
    effect: "Faster Bullets",
    says: "Shots fly much faster. Weapons without bullets attack faster.",
    colour: 0x6db0ff,
  },
  {
    id: "explosive",
    name: "Jack-in-the-Box",
    effect: "Explosive Bullets",
    says: "Hits explode and hurt everyone close by.",
    colour: 0xff9a2b,
  },
  {
    id: "buttered",
    name: "Roller Skate",
    effect: "Buttered Bullets",
    says: "Hits can make enemies slip and slide.",
    colour: 0xffd95a,
  },
  {
    id: "syrup",
    name: "Sticky Hand",
    effect: "Syrup Bullets",
    says: "Hits slow enemies down.",
    colour: 0xffa62b,
  },
  {
    id: "milky",
    name: "Silly Glasses",
    effect: "Milky Bullets",
    says: "Hits blind enemies, so they shoot wide.",
    colour: 0xf3f7fb,
  },
];
export const TOY_RULES = {
  /** Chance per hit, 0 to 1. */
  flamingChance: 0.35,
  iceChance: 0.2,
  butteredChance: 0.25,
  poisonMs: 4000,
  burnMs: 2500,
  freezeMs: 1200,
  slipMs: 900,
  slowMs: 2000,
  blindMs: 3000,
  cerealDamage: 0.5,
  cerealRange: 90,
  explosiveDamage: 0.5,
  explosiveRadius: 32,
  fasterShots: 1.6,
  /** Time between attacks for weapons that fire no bullets. */
  fasterAttacks: 0.8,
};

/** A cereal box waits at the start of level 1, then every third level: 1, 4, 7, 10... */
export const BOX_EVERY = 3;
export const hasCerealBox = (level: number): boolean => (level - 1) % BOX_EVERY === 0;

export function toyById(id: ToyId): Toy {
  const found = TOYS.find((t) => t.id === id);
  if (!found) throw new Error(`Unknown toy ${id}`);
  return found;
}
/** A random toy you don't have yet, or null once you own all ten. */
export function pickToy(owned: readonly ToyId[], random: () => number = Math.random): Toy | null {
  const left = TOYS.filter((t) => !owned.includes(t.id));
  return left[Math.floor(random() * left.length)] ?? null;
}
