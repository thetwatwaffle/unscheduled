/**
 * Status effects: what a weapon, a passive or a floor hazard can put on a target.
 * A status is ONE entry in STATUSES, built from the generic effects below, so a new
 * one needs no code. Times are game ms. No Phaser here.
 */
export type EffectId = "slow" | "dot" | "confused" | "disarmed" | "slide" | "invisible";

export interface StatusDef {
  id: string;
  name: string;
  effects: EffectId[];
  durationMs: number;
  /** refresh = a new application restarts the timer; stack = it also adds a stack (up to maxStacks). */
  stack: "refresh" | "stack";
  maxStacks?: number;
  /** slow: speed is multiplied by this (0.3 = a 70% slow). */
  speedMult?: number;
  /** dot: damage per tick (per stack) and the gap between ticks. */
  dotDamage?: number;
  dotEveryMs?: number;
  /** Items-atlas animation drawn over the target while it lasts. */
  overlay?: string;
  /** Colour of the damage numbers of its ticks. */
  color?: string;
}

const s = (def: StatusDef): StatusDef => def;

export const STATUSES: Record<string, StatusDef> = {
  /** Syrup Gun: about a 70% slow plus damage over time. */
  sticky: s({ id: "sticky", name: "Sticky", effects: ["slow", "dot"], durationMs: 4000, stack: "refresh", speedMult: 0.3, dotDamage: 1, dotEveryMs: 800, overlay: "overlay/sticky", color: "#fbbf24" }),
  /** Green Plasma Gun: the enemy targets and shoots its allies. */
  confused: s({ id: "confused", name: "Confused", effects: ["confused"], durationMs: 2000, stack: "refresh", overlay: "overlay/confused" }),
  /** Cheese Cannon: cannot shoot and slides around. */
  greased: s({ id: "greased", name: "Greased", effects: ["disarmed", "slide"], durationMs: 3000, stack: "refresh", overlay: "overlay/greased" }),
  /** Cheese Cannon's stream: damage over time. */
  cheesed: s({ id: "cheesed", name: "Cheesed", effects: ["dot"], durationMs: 2500, stack: "refresh", dotDamage: 1, dotEveryMs: 500, color: "#fde047" }),
  /** Funky Skunky's gas cloud. */
  poisoned: s({ id: "poisoned", name: "Poisoned", effects: ["dot"], durationMs: 15000, stack: "refresh", dotDamage: 1, dotEveryMs: 1000, color: "#86efac" }),
  /** JayDaRasta's smoke cloud (on the player): enemies cannot target him. */
  smoked: s({ id: "smoked", name: "Hidden", effects: ["invisible"], durationMs: 10000, stack: "refresh" }),
  /** Floor hazards. */
  chilled: s({ id: "chilled", name: "Chilled", effects: ["slow"], durationMs: 1200, stack: "refresh", speedMult: 0.45, color: "#7dd3fc" }),
  burning: s({ id: "burning", name: "Burning", effects: ["dot"], durationMs: 2500, stack: "refresh", dotDamage: 1, dotEveryMs: 500, color: "#fb923c" }),
  toxic: s({ id: "toxic", name: "Poisoned", effects: ["dot"], durationMs: 4000, stack: "refresh", dotDamage: 1, dotEveryMs: 800, color: "#a3e635" }),
  maple: s({ id: "maple", name: "Maple", effects: ["slow"], durationMs: 400, stack: "refresh", speedMult: 0.28, color: "#f59e0b" }),
  foam: s({ id: "foam", name: "Foam", effects: ["slow"], durationMs: 400, stack: "refresh", speedMult: 0.34, color: "#f8fafc" }),
};

export const getStatus = (id: string): StatusDef | undefined => STATUSES[id];

interface Active { def: StatusDef; until: number; stacks: number; nextTick: number }

/** The statuses on one target. */
export class StatusSet {
  private readonly active = new Map<string, Active>();

  /** Puts a status on (or refreshes / stacks it). durationMs overrides the entry's own. */
  apply(def: StatusDef, now: number, durationMs = def.durationMs): void {
    const had = this.active.get(def.id);
    if (had && now < had.until) {
      had.until = Math.max(had.until, now + durationMs);
      if (def.stack === "stack") had.stacks = Math.min(def.maxStacks ?? 5, had.stacks + 1);
      return;
    }
    this.active.set(def.id, { def, until: now + durationMs, stacks: 1, nextTick: now + (def.dotEveryMs ?? 1000) });
  }

  /** Is this effect in force? */
  has(effect: EffectId, now: number): boolean {
    for (const a of this.active.values()) if (now < a.until && a.def.effects.includes(effect)) return true;
    return false;
  }

  hasStatus(id: string, now: number): boolean {
    const a = this.active.get(id);
    return a !== undefined && now < a.until;
  }

  /** Time left of a status, ms (0 = not on). */
  left(id: string, now: number): number {
    return Math.max(0, (this.active.get(id)?.until ?? 0) - now);
  }

  /** Speed multiplier from every slow in force (the strongest one wins). */
  speedMult(now: number): number {
    let mult = 1;
    for (const a of this.active.values()) if (now < a.until && a.def.effects.includes("slow")) mult = Math.min(mult, a.def.speedMult ?? 1);
    return mult;
  }

  /** Damage-over-time that came due since the last call, one entry per status; also drops what ran out. */
  tick(now: number): { amount: number; color: string }[] {
    const out: { amount: number; color: string }[] = [];
    for (const [id, a] of this.active) {
      if (a.def.effects.includes("dot")) {
        const every = Math.max(50, a.def.dotEveryMs ?? 1000);
        let amount = 0;
        while (a.nextTick <= now && a.nextTick <= a.until) {
          amount += (a.def.dotDamage ?? 1) * a.stacks;
          a.nextTick += every;
        }
        if (amount > 0) out.push({ amount, color: a.def.color ?? "#ffffff" });
      }
      if (now >= a.until) this.active.delete(id);
    }
    return out;
  }

  /** The overlay animation to draw right now, if any (the newest status wins). */
  overlay(now: number): string | null {
    let found: string | null = null;
    for (const a of this.active.values()) if (now < a.until && a.def.overlay) found = a.def.overlay;
    return found;
  }

  clear(): void {
    this.active.clear();
  }
}
