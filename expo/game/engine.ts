// Pure, fixed-timestep race simulation. No DOM, no randomness beyond the seeded course.
import { getTrack, HALF_W, LAPS } from "./track";
import { forkExtension, generateCourse, type CourseObj } from "./course";
import { DEFAULT_TRACK_ID, getTrackDef } from "./tracks";

export const STEPS_PER_SEC = 120;
export const STEP = 1 / STEPS_PER_SEC;
export const PLAYER_R = 26;
/** A clean run with no pickups and no hits takes exactly this long. */
export const NO_EVENT_TIME = 42;
/** Catch-up floor: no run can last longer than this. */
export const HARD_LIMIT = 58;
export const BOOST_SECONDS = 2;
export const BOOST_MULT = 1.55;
export const INVINCIBLE_SECONDS = 3;
export const MAX_JAM = 3;
export const MAX_BACON = 2;
export const LAT_SPEED = 560;
export const COURSE_SEED = getTrackDef(DEFAULT_TRACK_ID).seed;

const secs = (n: number) => Math.round(n * STEPS_PER_SEC);

export type EventType =
  | "tick"
  | "go"
  | "jam"
  | "bacon_pick"
  | "boost"
  | "bacon"
  | "bacon_end"
  | "syrup"
  | "fork"
  | "butter"
  | "smash"
  | "lap"
  | "finish";

export interface Input {
  /** -1 (left) .. 1 (right) */
  x: number;
  /** 0..1 */
  brake: number;
  /** Edge-triggered: true for the step in which the button was pressed. */
  boost: boolean;
  bacon: boolean;
}

export interface Runner {
  dist: number;
  d: number;
  vd: number;
  speed: number;
  jam: number;
  bacon: number;
  sticky: boolean;
  boostUntil: number;
  invUntil: number;
  stunUntil: number;
  slipUntil: number;
  safeUntil: number;
}

export interface GameState {
  status: "countdown" | "running" | "finished";
  countdown: number;
  /** Completed simulation steps since GO. */
  steps: number;
  elapsed: number;
  total: number;
  lapLen: number;
  baseSpeed: number;
  /** Forward speed kept while spinning out; set by the track. */
  slipSpeed: number;
  objs: CourseObj[];
  cursor: number;
  lap: number;
  p: Runner;
  finishMs: number | null;
  events: EventType[];
}

export interface GameOptions {
  /** Which course to race; defaults to the first track. */
  trackId?: string | undefined;
  seed?: number;
  /** Tests can pass an explicit object list (e.g. an empty course). */
  objs?: CourseObj[];
  countdown?: number;
}

export function createGame(opts: GameOptions = {}): GameState {
  const def = getTrackDef(opts.trackId);
  const track = getTrack(def.id);
  const total = track.length * LAPS;
  return {
    status: "countdown",
    countdown: opts.countdown ?? 3,
    steps: 0,
    elapsed: 0,
    total,
    lapLen: track.length,
    baseSpeed: total / NO_EVENT_TIME,
    slipSpeed: def.slipSpeed,
    objs: opts.objs ?? generateCourse(total, opts.seed ?? def.seed, def.slipSpread),
    cursor: 0,
    lap: 1,
    p: {
      dist: 0,
      d: 0,
      vd: 0,
      speed: 0,
      jam: 0,
      bacon: 0,
      sticky: false,
      boostUntil: 0,
      invUntil: 0,
      stunUntil: 0,
      slipUntil: 0,
      safeUntil: 0,
    },
    finishMs: null,
    events: [],
  };
}

export const isBoosting = (g: GameState) => g.steps < g.p.boostUntil;
export const isInvincible = (g: GameState) => g.steps < g.p.invUntil;
export const isStunned = (g: GameState) => g.steps < g.p.stunUntil;
export const isSlipping = (g: GameState) => g.steps < g.p.slipUntil;
export const isBlinking = (g: GameState) => g.steps < g.p.safeUntil && !isInvincible(g);
export const boostLeft = (g: GameState) => Math.max(0, g.p.boostUntil - g.steps) * STEP;
export const invincibleLeft = (g: GameState) => Math.max(0, g.p.invUntil - g.steps) * STEP;

function startBoost(g: GameState, n: number) {
  g.p.boostUntil = Math.max(g.p.boostUntil, n) + secs(BOOST_SECONDS);
  g.events.push("boost");
}

function startBacon(g: GameState, n: number) {
  // Exactly INVINCIBLE_SECONDS of simulation time, counted in whole steps.
  g.p.invUntil = n + secs(INVINCIBLE_SECONDS);
  g.events.push("bacon");
}

export function step(g: GameState, input: Input): void {
  if (g.status === "finished") return;
  if (g.status === "countdown") {
    const before = Math.ceil(g.countdown);
    g.countdown -= STEP;
    if (g.countdown <= 1e-9) {
      g.countdown = 0;
      g.status = "running";
      g.events.push("go");
    } else if (Math.ceil(g.countdown) < before) g.events.push("tick");
    return;
  }

  const n = g.steps;
  const p = g.p;
  const h = STEP;

  if (n === p.invUntil && n > 0) g.events.push("bacon_end");

  let stunned = n < p.stunUntil;
  if (input.boost && p.jam > 0 && n >= p.boostUntil && !stunned) {
    p.jam--;
    startBoost(g, n);
  }
  if (input.bacon && p.bacon > 0 && n >= p.invUntil) {
    p.bacon--;
    startBacon(g, n);
  }
  let invincible = n < p.invUntil;

  // --- collisions -----------------------------------------------------------------
  while (g.cursor < g.objs.length && (g.objs[g.cursor]?.s ?? Infinity) < p.dist - 200) g.cursor++;
  let sticky = false;
  for (let i = g.cursor; i < g.objs.length; i++) {
    const o = g.objs[i];
    if (!o) break;
    const ds = o.s - p.dist;
    if (ds > 200) break;
    const dd = o.d - p.d;
    if (o.kind === "jam" || o.kind === "bacon") {
      if (o.taken || ds * ds + dd * dd > (PLAYER_R + o.r) ** 2) continue;
      o.taken = true;
      if (o.kind === "jam") {
        g.events.push("jam");
        if (p.jam < MAX_JAM) p.jam++;
        else startBoost(g, n); // pockets full: use it right away
      } else {
        g.events.push("bacon_pick");
        if (p.bacon < MAX_BACON) p.bacon++;
        else {
          startBacon(g, n);
          invincible = true;
        }
      }
    } else if (o.kind === "syrup") {
      const rx = o.r + PLAYER_R * 0.5;
      const ry = o.r * 0.75 + PLAYER_R * 0.5;
      if ((dd * dd) / (rx * rx) + (ds * ds) / (ry * ry) < 1 && !invincible) sticky = true;
    } else if (o.kind === "butter") {
      if (o.taken || ds * ds + dd * dd > (PLAYER_R + o.r) ** 2) continue;
      if (invincible) {
        o.taken = true;
        g.events.push("smash");
      } else if (n >= p.safeUntil && n >= p.slipUntil) {
        // A runner who is already sliding glides over the next pat instead of chaining slips.
        o.taken = true;
        p.slipUntil = n + secs(0.9);
        p.vd = (dd > 0 ? -1 : 1) * 520; // fling sideways, away from the pat
        g.events.push("butter");
      }
    } else {
      const ext = forkExtension(o, g.elapsed);
      if (ext < 0.12 || Math.abs(ds) > 20 + PLAYER_R * 0.7) continue;
      const tip = HALF_W - ext * o.reach;
      if (p.d * o.side <= tip - PLAYER_R * 0.8) continue;
      if (invincible) {
        if (!o.taken) {
          o.taken = true;
          g.events.push("smash");
        }
      } else if (n >= p.safeUntil && !stunned) {
        p.stunUntil = n + secs(0.8);
        p.safeUntil = n + secs(2);
        p.speed *= 0.2;
        p.vd = -o.side * 260;
        stunned = true;
        g.events.push("fork");
      }
    }
  }
  if (sticky && !p.sticky) g.events.push("syrup");
  p.sticky = sticky;

  // --- lateral movement -----------------------------------------------------------
  const slipping = n < p.slipUntil;
  const control = stunned ? 0 : slipping ? 0.2 : sticky ? 0.55 : 1;
  const x = Math.max(-1, Math.min(1, input.x));
  const targetVd = x * LAT_SPEED * control;
  p.vd += (targetVd - p.vd) * Math.min(1, h * (slipping ? 2.2 : stunned ? 6 : 14));
  p.d += p.vd * h;
  const lim = HALF_W - PLAYER_R;
  if (p.d > lim) {
    p.d = lim;
    if (p.vd > 0) p.vd = slipping ? -p.vd * 0.5 : 0;
  } else if (p.d < -lim) {
    p.d = -lim;
    if (p.vd < 0) p.vd = slipping ? -p.vd * 0.5 : 0;
  }

  // --- forward movement -----------------------------------------------------------
  const boosting = n < p.boostUntil;
  let mult = 1;
  if (boosting) mult = BOOST_MULT * (sticky ? 0.8 : 1);
  else {
    if (sticky) mult *= 0.5;
    if (slipping) mult *= g.slipSpeed;
    mult *= 1 - 0.4 * Math.max(0, Math.min(1, input.brake));
  }
  if (stunned) mult = 0.12;
  const target = g.baseSpeed * mult;
  p.speed += (target - p.speed) * Math.min(1, h * (target > p.speed ? 5 : 9));
  // Catch-up floor so a race can never drag past HARD_LIMIT seconds.
  const remaining = g.total - p.dist;
  // It only engages once the time lost leaves no slack, so hazards keep their full bite before then.
  const slack = HARD_LIMIT - g.elapsed - remaining / g.baseSpeed;
  if (slack <= 0) {
    const floor = remaining / Math.max(0.25, HARD_LIMIT - g.elapsed);
    if (p.speed < floor) p.speed = floor;
  }

  const prev = p.dist;
  p.dist += p.speed * h;
  g.steps = n + 1;

  if (p.dist >= g.total) {
    const frac = (g.total - prev) / (p.dist - prev || 1);
    g.finishMs = Math.round((n + frac) * STEP * 1000);
    g.elapsed = g.finishMs / 1000;
    p.dist = g.total;
    g.status = "finished";
    g.events.push("finish");
    return;
  }
  g.elapsed = g.steps * STEP;
  const lap = Math.min(LAPS, Math.floor(p.dist / g.lapLen) + 1);
  if (lap !== g.lap) {
    g.lap = lap;
    g.events.push("lap");
  }
}
