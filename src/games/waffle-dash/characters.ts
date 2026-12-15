// The runner roster. Pure data: a character is a look and a name, never a stat.
// The engine does not import this file, so every character races with the same physics and hitbox.

export type CharacterStatus = "ready" | "art-pending";

export interface Character {
  /** Permanent once playable: account bests are stored under it. Never rename or reuse one. */
  readonly id: string;
  readonly name: string;
  readonly blurb: string;
  /** "art-pending" entries are listed but cannot be picked, raced or saved. */
  readonly status: CharacterStatus;
}

export const DEFAULT_CHARACTER_ID = "classic-waffle";

export const CHARACTERS: readonly Character[] = [
  { id: DEFAULT_CHARACTER_ID, name: "Classic Waffle", blurb: "The original runner in red sneakers.", status: "ready" },
  { id: "kryptic", name: "Kryptic", blurb: "Hooded purple alchemist.", status: "ready" },
  { id: "rasta-scientist", name: "Rasta Scientist", blurb: "White coat, big ideas.", status: "ready" },
  { id: "waffle-professor", name: "Waffle Professor", blurb: "Yellow waffle in a graduation cap.", status: "art-pending" },
  { id: "funky-skunky", name: "Funky Skunky", blurb: "Skunk scientist in gold shades.", status: "ready" },
  { id: "tentacle-wizard", name: "Tentacle Wizard", blurb: "Pink tentacled wizard.", status: "ready" },
  { id: "masked-operative", name: "Masked Operative", blurb: "Masked tactical runner.", status: "ready" },
  { id: "grey-alien", name: "Grey Alien", blurb: "Formal suit and hat.", status: "art-pending" },
  { id: "dj-speaker", name: "DJ Speaker", blurb: "Brings the bass.", status: "art-pending" },
  { id: "straw-hat", name: "Straw Hat", blurb: "Peace, love and a straw hat.", status: "ready" },
  { id: "thinklikeh20", name: "Thinklikeh20", blurb: "Wild-haired scientist with a cigar.", status: "ready" },
  { id: "syrup", name: "Syrup", blurb: "Smooth syrup drop in shades.", status: "ready" },
  { id: "joe-b", name: "Joe B", blurb: "Rottweiler in a lab coat.", status: "ready" },
  { id: "nymphmare", name: "Nymphmare", blurb: "Platinum hair and a black cat.", status: "ready" },
];

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
const FALLBACK: Character = CHARACTERS[0] ?? { id: DEFAULT_CHARACTER_ID, name: "Classic Waffle", blurb: "", status: "ready" };

export const isPlayableCharacter = (id: unknown): id is string => typeof id === "string" && BY_ID.get(id)?.status === "ready";

/** Anything unknown or not yet playable resolves to the classic waffle. */
export const resolveCharacterId = (id: unknown): string => (isPlayableCharacter(id) ? id : DEFAULT_CHARACTER_ID);

export const getCharacter = (id: unknown): Character => BY_ID.get(resolveCharacterId(id)) ?? FALLBACK;
