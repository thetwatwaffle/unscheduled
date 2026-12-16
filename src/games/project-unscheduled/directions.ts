/** Direction helpers. Screen coordinates: +x is east, +y is south. */

/** The 8 facings, in the order the character sheets store them. */
export const DIR8 = ["S", "SE", "E", "NE", "N", "NW", "W", "SW"] as const;
export type Dir8 = (typeof DIR8)[number];

/** The 4 facings used by hit / dizzy / stuck, in sheet order. */
export const DIR4 = ["S", "E", "N", "W"] as const;
export type Dir4 = (typeof DIR4)[number];

/** Clockwise from east in 45° steps, matching Math.atan2 with y pointing down. */
const BY_SECTOR: readonly Dir8[] = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];

/** 8-way facing for a movement vector, or null when the vector is zero. */
export function dirFromVector(x: number, y: number): Dir8 | null {
  if (x === 0 && y === 0) return null;
  const sector = Math.round(Math.atan2(y, x) / (Math.PI / 4));
  return BY_SECTOR[((sector % 8) + 8) % 8] ?? "S";
}

const SNAP: Record<Dir8, Dir4> = {
  S: "S", SE: "S", SW: "S",
  N: "N", NE: "N", NW: "N",
  E: "E", W: "W",
};

/** Nearest of S/E/N/W for the 4-direction animations. */
export function snapDir4(dir: Dir8): Dir4 {
  return SNAP[dir];
}

/** Unit vector for a facing. */
export function dirVector(dir: Dir8): { x: number; y: number } {
  const i = BY_SECTOR.indexOf(dir);
  const a = (i * Math.PI) / 4;
  return { x: Math.cos(a), y: Math.sin(a) };
}
