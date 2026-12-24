/**
 * Breakfast Kitchen hazards and traps. Rules only: no Phaser.
 * Live play and unit tests share this simulation.
 */
import { TILE } from "./config";

export const BREAKFAST_HAZARD_NAMES = [
  "syrup_barrel_explosive",
  "espresso_tank",
  "grease_fryer",
  "waffle_griddle_trap",
  "toaster_mine",
  "whipped_cream_canister",
] as const;

export type BreakfastHazardName = (typeof BREAKFAST_HAZARD_NAMES)[number];

export const FLOOR_TRAPS = new Set<string>(["waffle_griddle_trap", "toaster_mine"]);
export const SOLID_HAZARDS = new Set<string>([
  "syrup_barrel_explosive",
  "espresso_tank",
  "grease_fryer",
  "whipped_cream_canister",
]);
export const EXPLOSIVE_HAZARDS = new Set<string>([
  "syrup_barrel_explosive",
  "espresso_tank",
  "grease_fryer",
  "whipped_cream_canister",
  "toaster_mine",
]);

export const HAZARD = {
  syrup: { telegraphMs: 280, blastRadius: TILE * 2, playerDamage: 2, enemyDamage: 10, puddleRadius: 72, puddleMs: 8000, slowMult: 0.28 },
  espresso: { delayMs: 500, ringRadius: TILE * 1.85, burnDamage: 2, knockback: 280 },
  grease: { slickRadius: 80, slickMs: 10000, fireMs: 3600, fireDamage: 1, fireEveryMs: 450 },
  waffle: { coolMs: 1800, warnMs: 700, activeMs: 900, searDamage: 1, searEveryMs: 400, radius: 28 },
  toaster: { triggerRadius: 46, shotSpeed: 300, shotDamage: 1, shotLifeMs: 900, shotRadius: 10 },
  cream: { rocketSpeed: 340, bounceMs: 1400, foamRadius: 66, foamMs: 5200, slowMult: 0.34, rocketRadius: 14 },
} as const;

export type HitCause = "bullet" | "blast" | "melee" | "fire" | "step";
export type PatchKind = "maple" | "grease" | "fire" | "foam" | "steam";
export type WafflePhase = "cool" | "warn" | "active";
export type HazardPhase = "idle" | "telegraph" | "spent";
export type Team = "player" | "enemy";

export interface HazardActor {
  id: string;
  team: Team;
  x: number;
  y: number;
  hp: number;
  slow: number;
  burningUntil: number;
  vx: number;
  vy: number;
}

export interface HazardBody {
  id: string;
  name: BreakfastHazardName;
  x: number;
  y: number;
  hp: number;
  phase: HazardPhase;
  readyAt: number;
  wafflePhase: WafflePhase;
  waffleUntil: number;
  lastSearAt: number;
  rocketVx: number;
  rocketVy: number;
  rocketUntil: number;
}

export interface FloorPatch {
  kind: PatchKind;
  x: number;
  y: number;
  r: number;
  until: number;
  lastTick: number;
}

export interface ToastShot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  until: number;
}

export type HazardEvent =
  | { kind: "telegraph"; id: string; name: BreakfastHazardName }
  | { kind: "blast"; x: number; y: number; radius: number; playerDamage: number; enemyDamage: number }
  | { kind: "steam"; x: number; y: number; radius: number; damage: number; knockback: number }
  | { kind: "patch"; patch: FloorPatch }
  | { kind: "toast"; shots: ToastShot[] }
  | { kind: "rocket"; id: string }
  | { kind: "foam"; x: number; y: number }
  | { kind: "sear"; actorId: string; damage: number }
  | { kind: "ignite"; x: number; y: number };

export function isBreakfastHazard(name: string): name is BreakfastHazardName {
  return (BREAKFAST_HAZARD_NAMES as readonly string[]).includes(name);
}

export function isFloorTrap(name: string): boolean {
  return FLOOR_TRAPS.has(name);
}

export function wafflePhaseAt(now: number, offsetMs = 0): WafflePhase {
  const cycle = HAZARD.waffle.coolMs + HAZARD.waffle.warnMs + HAZARD.waffle.activeMs;
  const t = ((now + offsetMs) % cycle + cycle) % cycle;
  if (t < HAZARD.waffle.coolMs) return "cool";
  if (t < HAZARD.waffle.coolMs + HAZARD.waffle.warnMs) return "warn";
  return "active";
}

export function inPatch(patch: { x: number; y: number; r: number }, x: number, y: number): boolean {
  const dx = (x - patch.x) / patch.r;
  const dy = (y - patch.y) / (patch.r * 0.72);
  return dx * dx + dy * dy <= 1;
}

const HAZARD_HP: Record<BreakfastHazardName, number> = {
  syrup_barrel_explosive: 3,
  espresso_tank: 2,
  grease_fryer: 2,
  waffle_griddle_trap: Infinity,
  toaster_mine: 1,
  whipped_cream_canister: 1,
};

export class BreakfastHazardSim {
  readonly hazards: HazardBody[] = [];
  readonly patches: FloorPatch[] = [];
  readonly shots: ToastShot[] = [];
  readonly actors: HazardActor[] = [];
  now = 0;
  private nextId = 1;
  readonly blocked: (x: number, y: number) => boolean;

  constructor(blocked: (x: number, y: number) => boolean = () => false) {
    this.blocked = blocked;
  }

  addHazard(name: BreakfastHazardName, x: number, y: number, id = `h${this.nextId++}`): HazardBody {
    const body: HazardBody = {
      id,
      name,
      x,
      y,
      hp: HAZARD_HP[name],
      phase: "idle",
      readyAt: 0,
      wafflePhase: "cool",
      waffleUntil: 0,
      lastSearAt: -Infinity,
      rocketVx: 0,
      rocketVy: 0,
      rocketUntil: 0,
    };
    this.hazards.push(body);
    return body;
  }

  addActor(actor: Partial<HazardActor> & Pick<HazardActor, "id" | "team" | "x" | "y">): HazardActor {
    const full: HazardActor = { hp: 10, slow: 1, burningUntil: 0, vx: 0, vy: 0, ...actor };
    this.actors.push(full);
    return full;
  }

  hazard(id: string): HazardBody | undefined {
    return this.hazards.find((h) => h.id === id);
  }

  hit(id: string, cause: HitCause = "bullet"): HazardEvent[] {
    const body = this.hazard(id);
    if (!body || body.phase === "spent") return [];
    if (body.name === "waffle_griddle_trap") return [];
    if (body.phase === "telegraph") return [];
    if (body.rocketUntil > this.now) return [];
    body.hp -= cause === "blast" ? 99 : 1;
    return this.arm(body, cause);
  }

  stepActor(id: string, x: number, y: number): HazardEvent[] {
    const actor = this.actors.find((a) => a.id === id);
    if (!actor) return [];
    actor.x = x;
    actor.y = y;
    return this.proximity(actor);
  }

  bulletAt(x: number, y: number, cause: HitCause = "bullet"): HazardEvent[] {
    const events: HazardEvent[] = [];
    for (const body of this.hazards) {
      if (body.phase === "spent" || body.rocketUntil > this.now) continue;
      if (Math.hypot(body.x - x, body.y - y) <= 28) events.push(...this.hit(body.id, cause));
    }
    events.push(...this.igniteGrease(x, y, cause));
    return events;
  }

  blastAt(x: number, y: number, radius: number): HazardEvent[] {
    const events: HazardEvent[] = [];
    for (const body of [...this.hazards]) {
      if (body.phase === "spent") continue;
      if (Math.hypot(body.x - x, body.y - y) <= radius) events.push(...this.hit(body.id, "blast"));
    }
    events.push(...this.igniteGrease(x, y, "blast", radius));
    return events;
  }

  tick(dtMs: number): HazardEvent[] {
    this.now += Math.max(0, dtMs);
    const events: HazardEvent[] = [];
    for (const body of this.hazards) {
      if (body.name === "waffle_griddle_trap" && body.phase !== "spent") {
        body.wafflePhase = wafflePhaseAt(this.now);
        if (body.wafflePhase === "active") events.push(...this.sear(body));
      }
      if (body.phase === "telegraph" && this.now >= body.readyAt) events.push(...this.resolve(body));
      if (body.rocketUntil > 0) events.push(...this.flyRocket(body, dtMs));
    }
    events.push(...this.flyShots(dtMs));
    events.push(...this.tickPatches());
    this.applySlows();
    for (const actor of this.actors) events.push(...this.proximity(actor));
    return events;
  }

  private arm(body: HazardBody, cause: HitCause): HazardEvent[] {
    switch (body.name) {
      case "syrup_barrel_explosive":
        if (cause === "blast") return this.resolve(body);
        body.phase = "telegraph";
        body.readyAt = this.now + HAZARD.syrup.telegraphMs;
        return [{ kind: "telegraph", id: body.id, name: body.name }];
      case "espresso_tank":
        if (cause === "blast") return this.resolve(body);
        body.phase = "telegraph";
        body.readyAt = this.now + HAZARD.espresso.delayMs;
        return [{ kind: "telegraph", id: body.id, name: body.name }];
      case "grease_fryer":
        return this.resolve(body);
      case "waffle_griddle_trap":
        return [];
      case "toaster_mine":
        return this.resolve(body);
      case "whipped_cream_canister":
        if (cause === "step") return [];
        return this.launchCream(body);
      default: {
        const never: never = body.name;
        return never;
      }
    }
  }

  private resolve(body: HazardBody): HazardEvent[] {
    body.phase = "spent";
    switch (body.name) {
      case "syrup_barrel_explosive": {
        const events: HazardEvent[] = [
          { kind: "blast", x: body.x, y: body.y, radius: HAZARD.syrup.blastRadius, playerDamage: HAZARD.syrup.playerDamage, enemyDamage: HAZARD.syrup.enemyDamage },
        ];
        this.hurtActors(body.x, body.y, HAZARD.syrup.blastRadius, HAZARD.syrup.playerDamage, HAZARD.syrup.enemyDamage, 0);
        const patch = this.addPatch("maple", body.x, body.y, HAZARD.syrup.puddleRadius, HAZARD.syrup.puddleMs);
        events.push({ kind: "patch", patch });
        events.push(...this.blastAt(body.x, body.y, HAZARD.syrup.blastRadius));
        return events;
      }
      case "espresso_tank": {
        this.hurtActors(body.x, body.y, HAZARD.espresso.ringRadius, HAZARD.espresso.burnDamage, HAZARD.espresso.burnDamage, HAZARD.espresso.knockback);
        const patch = this.addPatch("steam", body.x, body.y, HAZARD.espresso.ringRadius, 700);
        return [
          { kind: "steam", x: body.x, y: body.y, radius: HAZARD.espresso.ringRadius, damage: HAZARD.espresso.burnDamage, knockback: HAZARD.espresso.knockback },
          { kind: "patch", patch },
        ];
      }
      case "grease_fryer": {
        const patch = this.addPatch("grease", body.x, body.y, HAZARD.grease.slickRadius, HAZARD.grease.slickMs);
        return [{ kind: "patch", patch }];
      }
      case "waffle_griddle_trap":
        return [];
      case "toaster_mine": {
        const shots: ToastShot[] = [
          { x: body.x, y: body.y, vx: 0, vy: -HAZARD.toaster.shotSpeed, until: this.now + HAZARD.toaster.shotLifeMs },
          { x: body.x, y: body.y, vx: HAZARD.toaster.shotSpeed, vy: 0, until: this.now + HAZARD.toaster.shotLifeMs },
          { x: body.x, y: body.y, vx: 0, vy: HAZARD.toaster.shotSpeed, until: this.now + HAZARD.toaster.shotLifeMs },
          { x: body.x, y: body.y, vx: -HAZARD.toaster.shotSpeed, vy: 0, until: this.now + HAZARD.toaster.shotLifeMs },
        ];
        this.shots.push(...shots);
        return [{ kind: "toast", shots }];
      }
      case "whipped_cream_canister":
        return this.popCream(body);
      default: {
        const never: never = body.name;
        return never;
      }
    }
  }

  private launchCream(body: HazardBody): HazardEvent[] {
    const angle = (this.now % 360) * (Math.PI / 180) + 0.7;
    body.rocketVx = Math.cos(angle) * HAZARD.cream.rocketSpeed;
    body.rocketVy = Math.sin(angle) * HAZARD.cream.rocketSpeed;
    body.rocketUntil = this.now + HAZARD.cream.bounceMs;
    body.phase = "telegraph";
    return [{ kind: "rocket", id: body.id }];
  }

  private popCream(body: HazardBody): HazardEvent[] {
    body.phase = "spent";
    body.rocketUntil = 0;
    const patch = this.addPatch("foam", body.x, body.y, HAZARD.cream.foamRadius, HAZARD.cream.foamMs);
    return [{ kind: "foam", x: body.x, y: body.y }, { kind: "patch", patch }];
  }

  private flyRocket(body: HazardBody, dtMs: number): HazardEvent[] {
    if (body.phase === "spent") return [];
    const dt = dtMs / 1000;
    let nx = body.x + body.rocketVx * dt;
    let ny = body.y + body.rocketVy * dt;
    if (this.blocked(nx, body.y)) {
      body.rocketVx *= -1;
      nx = body.x + body.rocketVx * dt;
    }
    if (this.blocked(body.x, ny) || this.blocked(nx, ny)) {
      body.rocketVy *= -1;
      ny = body.y + body.rocketVy * dt;
    }
    body.x = nx;
    body.y = ny;
    if (this.now >= body.rocketUntil) return this.popCream(body);
    return [];
  }

  private flyShots(dtMs: number): HazardEvent[] {
    const dt = dtMs / 1000;
    const events: HazardEvent[] = [];
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const shot = this.shots[i];
      if (!shot) continue;
      shot.x += shot.vx * dt;
      shot.y += shot.vy * dt;
      if (this.now >= shot.until || this.blocked(shot.x, shot.y)) {
        this.shots.splice(i, 1);
        continue;
      }
      for (const actor of this.actors) {
        if (Math.hypot(actor.x - shot.x, actor.y - shot.y) > HAZARD.toaster.shotRadius + 12) continue;
        actor.hp -= HAZARD.toaster.shotDamage;
        events.push({ kind: "sear", actorId: actor.id, damage: HAZARD.toaster.shotDamage });
        this.shots.splice(i, 1);
        break;
      }
    }
    return events;
  }

  private proximity(actor: HazardActor): HazardEvent[] {
    const events: HazardEvent[] = [];
    for (const body of this.hazards) {
      if (body.name !== "toaster_mine" || body.phase !== "idle") continue;
      if (Math.hypot(actor.x - body.x, actor.y - body.y) <= HAZARD.toaster.triggerRadius) events.push(...this.hit(body.id, "step"));
    }
    return events;
  }

  private sear(body: HazardBody): HazardEvent[] {
    const events: HazardEvent[] = [];
    if (this.now - body.lastSearAt < HAZARD.waffle.searEveryMs) return events;
    let hit = false;
    for (const actor of this.actors) {
      if (Math.hypot(actor.x - body.x, actor.y - body.y) > HAZARD.waffle.radius) continue;
      actor.hp -= HAZARD.waffle.searDamage;
      events.push({ kind: "sear", actorId: actor.id, damage: HAZARD.waffle.searDamage });
      hit = true;
    }
    if (hit) body.lastSearAt = this.now;
    return events;
  }

  private igniteGrease(x: number, y: number, cause: HitCause, radius = 12): HazardEvent[] {
    if (cause !== "bullet" && cause !== "blast" && cause !== "fire") return [];
    const events: HazardEvent[] = [];
    for (const patch of this.patches) {
      if (patch.kind !== "grease") continue;
      if (!inPatch({ ...patch, r: patch.r + radius }, x, y) && Math.hypot(patch.x - x, patch.y - y) > patch.r + radius) continue;
      patch.kind = "fire";
      patch.until = this.now + HAZARD.grease.fireMs;
      patch.lastTick = this.now;
      events.push({ kind: "ignite", x: patch.x, y: patch.y });
    }
    return events;
  }

  private tickPatches(): HazardEvent[] {
    const events: HazardEvent[] = [];
    for (let i = this.patches.length - 1; i >= 0; i--) {
      const patch = this.patches[i];
      if (!patch) continue;
      if (this.now >= patch.until) {
        this.patches.splice(i, 1);
        continue;
      }
      if (patch.kind !== "fire") continue;
      if (this.now - patch.lastTick < HAZARD.grease.fireEveryMs) continue;
      patch.lastTick = this.now;
      for (const actor of this.actors) {
        if (!inPatch(patch, actor.x, actor.y)) continue;
        actor.hp -= HAZARD.grease.fireDamage;
        actor.burningUntil = this.now + 800;
        events.push({ kind: "sear", actorId: actor.id, damage: HAZARD.grease.fireDamage });
      }
    }
    return events;
  }

  private applySlows(): void {
    for (const actor of this.actors) {
      actor.slow = 1;
      for (const patch of this.patches) {
        if (!inPatch(patch, actor.x, actor.y)) continue;
        if (patch.kind === "maple") actor.slow = Math.min(actor.slow, HAZARD.syrup.slowMult);
        if (patch.kind === "foam") actor.slow = Math.min(actor.slow, HAZARD.cream.slowMult);
      }
    }
  }

  private hurtActors(x: number, y: number, radius: number, playerDamage: number, enemyDamage: number, knockback: number): void {
    for (const actor of this.actors) {
      const dist = Math.hypot(actor.x - x, actor.y - y);
      if (dist > radius) continue;
      actor.hp -= actor.team === "player" ? playerDamage : enemyDamage;
      if (knockback > 0) {
        const len = dist || 1;
        actor.vx += ((actor.x - x) / len) * knockback;
        actor.vy += ((actor.y - y) / len) * knockback;
      }
      if (playerDamage > 0 || enemyDamage > 0) actor.burningUntil = Math.max(actor.burningUntil, this.now + 600);
    }
  }

  private addPatch(kind: PatchKind, x: number, y: number, r: number, ms: number): FloorPatch {
    const patch: FloorPatch = { kind, x, y, r, until: this.now + ms, lastTick: this.now };
    this.patches.push(patch);
    return patch;
  }
}
