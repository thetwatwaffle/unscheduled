/**
 * Buff registry: the cards offered at each portal. A buff is ONE entry below:
 * add an entry and it joins the draw. apply() changes the run (its stats or its
 * mods) once, at the moment the card is picked; the combat code reads run.mods.
 * No Phaser here.
 */
import type { Rng } from "./combat/rules";
import type { RunState } from "./run";

export interface BuffDef {
  id: string;
  name: string;
  description: string;
  /** Picture on the card: a perk icon (ui_v2 atlas) or a frame of the items atlas. */
  icon: { atlas: "items" | "perk"; frame: string };
  apply(run: RunState): void;
}

const items = (frame: string) => ({ atlas: "items", frame }) as const;
const perk = (frame: string) => ({ atlas: "perk", frame }) as const;

export const BUFFS: BuffDef[] = [
  { id: "bouncing_bullets", name: "Bouncing Bullets", description: "Bullets bounce off walls 1 more time.", icon: items("proj/bubble"), apply: (r) => { r.mods.bounce += 1; } },
  { id: "extra_pellets", name: "Extra Pellets", description: "+2 projectiles for spread weapons.", icon: items("icon/shotgun"), apply: (r) => { r.mods.extraPellets += 2; } },
  { id: "thick_armor", name: "Thick Armor", description: "+2 maximum armor.", icon: perk("perk_max_armor"), apply: (r) => { r.stats.maxArmor += 2; r.armor += 2; } },
  { id: "energy_saver", name: "Energy Saver", description: "Weapons cost 25% less energy.", icon: perk("perk_max_energy"), apply: (r) => { r.mods.energyCostMult *= 0.75; } },
  { id: "quick_hands", name: "Quick Hands", description: "+15% fire rate.", icon: perk("perk_fire_rate"), apply: (r) => { r.mods.fireRateMult *= 1.15; } },
  { id: "critical_eye", name: "Critical Eye", description: "+10% crit chance.", icon: perk("perk_crit_chance"), apply: (r) => { r.mods.critBonus += 0.1; } },
  // Taking it again halves the coins needed (30, 15, then never fewer than 10).
  { id: "vampire_coins", name: "Vampire Coins", description: "Heal 1 HP for every 30 coins collected.", icon: perk("perk_luck"), apply: (r) => { r.mods.coinsPerHeal = r.mods.coinsPerHeal > 0 ? Math.max(10, Math.round(r.mods.coinsPerHeal / 2)) : 30; } },
  { id: "big_magnet", name: "Big Magnet", description: "Coins fly to you from twice as far.", icon: perk("perk_coin_magnet"), apply: (r) => { r.mods.magnetMult *= 2; } },
  { id: "sturdy", name: "Sturdy", description: "+1 maximum HP.", icon: perk("perk_max_hp"), apply: (r) => { r.stats.maxHp += 1; r.hp += 1; } },
  { id: "melee_master", name: "Melee Master", description: "+50% melee damage.", icon: perk("perk_weapon_damage"), apply: (r) => { r.mods.meleeMult += 0.5; } },
  { id: "explosive_ends", name: "Explosive Ends", description: "Bullets have a 10% chance to explode.", icon: items("fx/explosion_01"), apply: (r) => { r.mods.explodeChance += 0.1; } },
  { id: "waffle_power", name: "Waffle Power", description: "+10% move speed.", icon: perk("perk_move_speed"), apply: (r) => { r.stats.speed *= 1.1; } },
];

export function getBuff(id: string): BuffDef | undefined {
  return BUFFS.find((b) => b.id === id);
}

/** `count` different buffs picked at random. */
export function rollBuffs(rng: Rng, count: number, defs: readonly BuffDef[] = BUFFS): BuffDef[] {
  const pool = [...defs];
  const out: BuffDef[] = [];
  while (out.length < count && pool.length > 0) {
    const [picked] = pool.splice(Math.floor(rng() * pool.length), 1);
    if (picked) out.push(picked);
  }
  return out;
}

/** Applies a picked buff to the run and records it. Returns false for an unknown id. */
export function applyBuff(id: string, run: RunState): boolean {
  const def = getBuff(id);
  if (!def) return false;
  def.apply(run);
  run.buffs.push(def.id);
  return true;
}
