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
  /** A secret character: hidden until the member has finished this many races of their own. */
  readonly unlockRaces?: number;
}

/** Must match the secret-character check in record_waffle_dash_run. */
export const SECRET_UNLOCK_RACES = 5;
export const SECRET_CHARACTER_ID = "santa-waffle";

export const DEFAULT_CHARACTER_ID = "classic-waffle";

export const CHARACTERS: readonly Character[] = [
  { id: DEFAULT_CHARACTER_ID, name: "Classic Waffle", blurb: "The waffle scientist in a lab coat and black hoodie.", status: "ready" },
  { id: "kryptic", name: "Kryptic", blurb: "Hooded purple alchemist.", status: "ready" },
  { id: "rasta-scientist", name: "JayDaRasta", blurb: "White coat, big ideas.", status: "ready" },
  { id: "waffle-professor", name: "Professor Provolone", blurb: "Smiley scholar in a graduation cap.", status: "ready" },
  { id: "funky-skunky", name: "Funky Skunky", blurb: "Skunk scientist in gold shades.", status: "ready" },
  { id: "tentacle-wizard", name: "DerpaCheef", blurb: "Pink tentacled wizard.", status: "ready" },
  { id: "masked-operative", name: "Pseyesjay", blurb: "Masked tactical runner.", status: "ready" },
  { id: "grey-alien", name: "Human", blurb: "Tuxedo, bow tie and a fedora.", status: "ready" },
  { id: "dj-speaker", name: "Teejmo", blurb: "Brings the bass.", status: "ready" },
  { id: "straw-hat", name: "Trom", blurb: "Peace, love and a straw hat.", status: "ready" },
  { id: "thinklikeh20", name: "Thinklikeh20", blurb: "Wild-haired scientist with a cigar.", status: "ready" },
  { id: "syrup", name: "Syrup", blurb: "Smooth syrup drop in shades.", status: "ready" },
  { id: "joe-b", name: "Joe B", blurb: "Rottweiler in a lab coat.", status: "ready" },
  { id: "nymphmare", name: "Nymphmare", blurb: "Platinum hair and a black cat.", status: "ready" },
  { id: "crusader", name: "Crusader", blurb: "Sword, shield and a white cross.", status: "ready" },
  { id: SECRET_CHARACTER_ID, name: "Santa TwatWaffler", blurb: "Secret runner with a sack of presents.", status: "ready", unlockRaces: SECRET_UNLOCK_RACES },
];

const BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));
const FALLBACK: Character = CHARACTERS[0] ?? { id: DEFAULT_CHARACTER_ID, name: "Classic Waffle", blurb: "", status: "ready" };

export const isPlayableCharacter = (id: unknown): id is string => typeof id === "string" && BY_ID.get(id)?.status === "ready";

/** Anything unknown or not yet playable resolves to the classic waffle. */
export const resolveCharacterId = (id: unknown): string => (isPlayableCharacter(id) ? id : DEFAULT_CHARACTER_ID);

export const getCharacter = (id: unknown): Character => BY_ID.get(resolveCharacterId(id)) ?? FALLBACK;

/** Santa's UTC season: all of December and January, exactly matching the database clock check. */
export const isSantaSeason = (now: Date = new Date()): boolean => now.getUTCMonth() === 11 || now.getUTCMonth() === 0;

/** Seasonal characters cannot be picked or restored from an old party outside their season. */
export const isCharacterInSeason = (id: unknown, now: Date = new Date()): boolean => id !== SECRET_CHARACTER_ID || isSantaSeason(now);

/** Secret characters need both their season and enough finished races; everyone else is always open. */
export function isCharacterUnlocked(id: unknown, racesFinished: number, now: Date = new Date()): boolean {
  if (!isPlayableCharacter(id) || !isCharacterInSeason(id, now)) return false;
  const need = BY_ID.get(id)?.unlockRaces;
  return need === undefined || racesFinished >= need;
}

/** The characters a member may see and pick: a locked or out-of-season secret is not listed at all. */
export const visibleCharacters = (racesFinished: number, now: Date = new Date()): readonly Character[] =>
  CHARACTERS.filter((c) => isCharacterInSeason(c.id, now) && (c.unlockRaces === undefined || racesFinished >= c.unlockRaces));

/** True for the one counted in-season race that takes a member over the line. `before` is unknown when the count had not loaded. */
export const justUnlockedSecret = (before: number | undefined, after: number, now: Date = new Date()): boolean =>
  isSantaSeason(now) && after >= SECRET_UNLOCK_RACES && (before === undefined ? after === SECRET_UNLOCK_RACES : before < SECRET_UNLOCK_RACES);
