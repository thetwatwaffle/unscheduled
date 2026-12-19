// The courses a party can race. A track changes the layout, the look and the wording; the
// rules, the lap count and the clean-run time are the same on every one.
import type { ObjKind } from "./course";

export interface ItemText {
  name: string;
  text: string;
}

export interface FxCue {
  text: string;
  color: string;
  burst: string[];
}

export interface TrackDef {
  /** Permanent: account bests are stored under it. Must also be listed in record_waffle_dash_run. */
  id: string;
  name: string;
  tagline: string;
  blurb: string;
  /** Where the runner runs, for "3 laps …" sentences. */
  place: string;
  seed: number;
  /** Centerline radius factor for angle t, and the two half-axes. */
  radius: (t: number) => number;
  ax: number;
  ay: number;
  /** How far from the middle of the lane a spin-out hazard can sit. */
  slipSpread: number;
  /** Forward speed kept while spinning out (1 = full speed). */
  slipSpeed: number;
  items: Record<ObjKind, ItemText>;
  hud: { boost: string; boostHint: string; shield: string; stun: string; slip: string; sticky: string };
  fx: { pickBoost: FxCue; pickShield: FxCue; boost: FxCue; sticky: FxCue; stun: FxCue; slip: FxCue };
}

export const DEFAULT_TRACK_ID = "breakfast-table";
export const INTERNET_TRACK_ID = "the-internet";

export const TRACKS: readonly TrackDef[] = [
  {
    id: DEFAULT_TRACK_ID,
    name: "Breakfast Table",
    tagline: "Breakfast Table Marathon",
    blurb: "Forks, syrup and butter. Grab jam and bacon.",
    place: "of the breakfast table",
    seed: 20261215,
    radius: (t) => 1 + 0.16 * Math.cos(2 * t) + 0.09 * Math.sin(3 * t),
    ax: 1100,
    ay: 820,
    slipSpread: 105,
    slipSpeed: 0.85,
    items: {
      jam: { name: "Strawberry jam", text: "Grab it, then tap BOOST for a 2-second sprint. Hold up to 3; a fourth is used on the spot." },
      bacon: { name: "Bacon", text: "Grab it, then tap BACON for exactly 3 seconds of glowing invincibility: smash through forks and butter, glide over syrup. Hold up to 2." },
      syrup: { name: "Syrup puddle", text: "Sticky! Halves your speed and dulls your steering while you wade through it." },
      fork: { name: "Forks", text: "Stab in from the sides on a rhythm. A red ! warns you just before. Getting poked stuns you and wastes any boost. Brake to let one pass." },
      butter: { name: "Butter pat", text: "Sends you spinning sideways, almost out of control for about a second." },
    },
    hud: { boost: "Jam boost", boostHint: "Jam sprint", shield: "Bacon", stun: "Forked! Stunned", slip: "Buttered! Sliding", sticky: "Sticky syrup: slow" },
    fx: {
      pickBoost: { text: "+JAM", color: "#ff8fa0", burst: ["#e5383b", "#ff8fa0", "#fff4dc"] },
      pickShield: { text: "+BACON", color: "#ffc940", burst: ["#ffc940", "#f39a82", "#fff4dc"] },
      boost: { text: "JAM BOOST!", color: "#ff8fa0", burst: ["#e5383b", "#ff9f1c", "#ffe45c"] },
      sticky: { text: "STICKY!", color: "#e9a45c", burst: ["#9a4a10", "#c26a1c"] },
      stun: { text: "OUCH!", color: "#ff6b6b", burst: ["#ffffff", "#e5383b", "#d5dbe4"] },
      slip: { text: "WHOA!", color: "#ffe45c", burst: ["#ffe45c", "#fff2a1"] },
    },
  },
  {
    id: INTERNET_TRACK_ID,
    name: "The Internet",
    tagline: "Information Superhighway",
    blurb: "Live wires, viruses and error pop-ups. Grab bolts and USB sticks.",
    place: "through the internet",
    seed: 20261216,
    radius: (t) => 1 + 0.13 * Math.cos(3 * t) + 0.07 * Math.sin(2 * t + 0.8),
    ax: 1040,
    ay: 900,
    slipSpread: 55,
    slipSpeed: 0.3,
    items: {
      jam: { name: "Lightning bolt", text: "Grab it, then tap BOOST for a 2-second sprint. Hold up to 3; a fourth is used on the spot." },
      bacon: { name: "USB stick", text: "Grab it, then tap USB for exactly 3 seconds of glowing invincibility: smash through live wires and error pop-ups, glide over viruses. Hold up to 2." },
      syrup: { name: "Computer virus", text: "Infected! Halves your speed and dulls your steering while you wade through it." },
      fork: { name: "Live wires", text: "Whip in from the sides on a rhythm, sparking. A yellow ! warns you just before. Getting zapped stuns you and wastes any boost. Brake to let one pass." },
      butter: { name: "Error pop-up", text: "Floats near the middle of the lane. Run into it and you all but stop and spin out for about a second." },
    },
    hud: { boost: "Bolt boost", boostHint: "Bolt sprint", shield: "USB", stun: "Zapped! Stunned", slip: "Error! Spinning out", sticky: "Virus: slowed" },
    fx: {
      pickBoost: { text: "+BOLT", color: "#6fd3ff", burst: ["#2f9bff", "#6fd3ff", "#eaf8ff"] },
      pickShield: { text: "+USB", color: "#ffc940", burst: ["#ffc940", "#c8d2e0", "#fff4dc"] },
      boost: { text: "OVERCLOCK!", color: "#6fd3ff", burst: ["#2f9bff", "#6fd3ff", "#ffffff"] },
      sticky: { text: "VIRUS!", color: "#7dff9c", burst: ["#1fbf5a", "#7dff9c"] },
      stun: { text: "ZAP!", color: "#ffe45c", burst: ["#ffffff", "#ffe45c", "#6fd3ff"] },
      slip: { text: "ERROR!", color: "#ff6b6b", burst: ["#ff4d4f", "#ffffff"] },
    },
  },
];

export const isTrackId = (value: unknown): value is string => typeof value === "string" && TRACKS.some((t) => t.id === value);

/** Unknown or missing ids fall back to the first track, so old saved parties stay valid. */
export function getTrackDef(id?: string | undefined): TrackDef {
  return TRACKS.find((t) => t.id === id) ?? (TRACKS[0] as TrackDef);
}
