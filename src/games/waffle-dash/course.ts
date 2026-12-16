// Deterministic course generation: every player in a party races the exact same layout.

export type ObjKind = "syrup" | "fork" | "butter" | "jam" | "bacon";

export interface CourseObj {
  id: number;
  kind: ObjKind;
  s: number;
  d: number;
  r: number;
  side: -1 | 1;
  period: number;
  phase: number;
  reach: number;
  taken: boolean;
}

export const MAX_JAM_ON_COURSE = 9;
export const MAX_BACON_ON_COURSE = 5;

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const OPENING: ObjKind[] = ["jam", "syrup", "fork", "bacon", "butter"];

/** `slipSpread`: how far from the middle of the lane a spin-out hazard can sit. */
export function generateCourse(total: number, seed: number, slipSpread = 105): CourseObj[] {
  const rng = mulberry32(seed);
  const out: CourseObj[] = [];
  let id = 0;
  let s = 900;
  let slot = 0;
  let jams = 0;
  let bacons = 0;
  const push = (kind: ObjKind, at: number, d: number, r: number, extra?: Partial<CourseObj>) => {
    out.push({ id: id++, kind, s: at, d, r, side: 1, period: 2, phase: 0, reach: 0, taken: false, ...extra });
  };

  while (s < total - 450) {
    const p = s / total; // 0..1 progress: difficulty ramps modestly with it
    let kind: ObjKind;
    const preset = OPENING[slot];
    if (preset) kind = preset;
    else {
      const roll = rng();
      kind = roll < 0.3 ? "fork" : roll < 0.5 ? "syrup" : roll < 0.68 ? "butter" : roll < 0.89 ? "jam" : "bacon";
    }
    if (kind === "bacon" && bacons >= MAX_BACON_ON_COURSE) kind = "jam";
    if (kind === "jam" && jams >= MAX_JAM_ON_COURSE) kind = "syrup";

    if (kind === "fork") {
      const side: -1 | 1 = rng() < 0.5 ? -1 : 1;
      const period = lerp(2.5, 1.75, p);
      const phase = rng() * period;
      const double = p > 0.45 && rng() < 0.5;
      const reach = double ? 140 : lerp(150, 185, p);
      push("fork", s, 0, 20, { side, period, phase, reach });
      if (double) {
        const other: -1 | 1 = side === 1 ? -1 : 1;
        push("fork", s, 0, 20, { side: other, period, phase: phase + period / 2, reach });
      }
    } else if (kind === "syrup") {
      push("syrup", s, (rng() * 2 - 1) * 85, 58 + rng() * 14);
    } else if (kind === "butter") {
      const d = (rng() * 2 - 1) * slipSpread;
      push("butter", s, d, 24);
      if (p > 0.5 && rng() < 0.4) push("butter", s + 70, d > 0 ? d - 110 : d + 110, 24);
    } else if (kind === "jam") {
      jams++;
      push("jam", s, (rng() * 2 - 1) * 105, 24);
    } else {
      bacons++;
      push("bacon", s, (rng() * 2 - 1) * 105, 24);
    }
    slot++;
    s += lerp(520, 380, p) * (0.85 + rng() * 0.3);
  }
  out.sort((a, b) => a.s - b.s);
  return out;
}

/** 0 = fully retracted at the sideline, 1 = fully thrust across the lane. */
export function forkExtension(o: CourseObj, t: number): number {
  const ph = (((t + o.phase) % o.period) + o.period) % o.period / o.period;
  if (ph < 0.5) return 0;
  if (ph < 0.6) {
    const k = (ph - 0.5) / 0.1;
    return 1 - (1 - k) * (1 - k);
  }
  if (ph < 0.85) return 1;
  return 1 - (ph - 0.85) / 0.15;
}

/** True during the short wiggle just before a fork thrusts out. */
export function forkWarning(o: CourseObj, t: number): boolean {
  const ph = (((t + o.phase) % o.period) + o.period) % o.period / o.period;
  return ph >= 0.32 && ph < 0.5;
}
