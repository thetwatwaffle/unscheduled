/** Rules for achievements and badges. The database enforces the same limits (set_shown_badges, badges table). */
export const MAX_SHOWN_BADGES = 3;

export const BADGE_RULES = ["chat_messages", "voice_minutes", "waffle_dash_place", "active_time_place", "orders_completed", "reviews_written", "tournament_wins", "member_days", "vendor_sales", "vendor_clean_sales"] as const;
export type BadgeRule = (typeof BADGE_RULES)[number];
export type BadgeAudience = "member" | "vendor";

/** How each milestone reads in the admin menu, and which kind of badge it suits. */
export const BADGE_RULE_LABELS: Record<BadgeRule, { label: string; audience: BadgeAudience }> = {
  chat_messages: { label: "Group chat messages sent", audience: "member" },
  voice_minutes: { label: "Minutes in voice chat", audience: "member" },
  waffle_dash_place: { label: "Place on a Waffle Dash leaderboard", audience: "member" },
  active_time_place: { label: "Place for most active time", audience: "member" },
  orders_completed: { label: "Completed orders", audience: "member" },
  reviews_written: { label: "Reviews written", audience: "member" },
  tournament_wins: { label: "Waffle Dash tournament wins", audience: "member" },
  member_days: { label: "Days as a member", audience: "member" },
  vendor_sales: { label: "Completed sales", audience: "vendor" },
  vendor_clean_sales: { label: "Completed sales with no disputes", audience: "vendor" },
};

export function isBadgeRule(value: string | null): value is BadgeRule {
  return value !== null && (BADGE_RULES as readonly string[]).includes(value);
}

/** Place badges belong to whoever holds the place right now; the rest count up to a number. */
export const PLACE_RULES: readonly BadgeRule[] = ["waffle_dash_place", "active_time_place"];
export function isPlaceRule(rule: string | null): boolean {
  return isBadgeRule(rule) && PLACE_RULES.includes(rule);
}

/** Mirrors the track ids in src/games/waffle-dash/tracks.ts and the badges table. */
export const BADGE_TRACKS = [{ id: "breakfast-table", name: "Breakfast Table" }, { id: "the-internet", name: "The Internet" }] as const;

export function ordinal(place: number): string {
  const tens = place % 100;
  const suffix = tens >= 11 && tens <= 13 ? "th" : place % 10 === 1 ? "st" : place % 10 === 2 ? "nd" : place % 10 === 3 ? "rd" : "th";
  return `${place}${suffix}`;
}

function trackLabel(detail: string | null): string {
  const name = BADGE_TRACKS.find((track) => track.id === detail)?.name ?? "Waffle Dash";
  return name.startsWith("The ") ? name : `the ${name}`;
}

function voiceTime(minutes: number): string {
  if (minutes % 60 === 0) return plural(minutes / 60, "hour", "hours");
  return plural(minutes, "minute", "minutes");
}

const plural = (count: number, one: string, many: string) => `${count.toLocaleString("en-US")} ${count === 1 ? one : many}`;

/** One plain sentence saying how a badge is earned. */
export function badgeRequirement(rule: string | null, threshold: number | null, detail: string | null = null): string {
  if (!isBadgeRule(rule) || threshold === null) return "Handed out by TRS admins.";
  switch (rule) {
    case "chat_messages": return `Send ${plural(threshold, "message", "messages")} in group chat.`;
    case "voice_minutes": return `Spend ${voiceTime(threshold)} in voice chat.`;
    case "waffle_dash_place": return `Hold ${ordinal(threshold)} place on ${trackLabel(detail)} leaderboard. It moves on when someone beats the time.`;
    case "active_time_place": return `Hold ${ordinal(threshold)} place for the most active time on TRS.`;
    case "orders_completed": return `Complete ${plural(threshold, "order", "orders")}.`;
    case "reviews_written": return `Write ${plural(threshold, "review", "reviews")}.`;
    case "tournament_wins": return `Win ${plural(threshold, "Waffle Dash tournament", "Waffle Dash tournaments")}.`;
    case "member_days": return `Be a member for ${plural(threshold, "day", "days")}.`;
    case "vendor_sales": return `Complete ${plural(threshold, "sale", "sales")} as a vendor.`;
    case "vendor_clean_sales": return `Complete ${plural(threshold, "sale", "sales")} as a vendor with no disputes.`;
  }
}

/** Taps a badge on or off the "shown beside my name" list. A fourth badge is refused, never swapped in. */
export function toggleShownBadge(shown: readonly string[], badgeId: string): { shown: string[]; refused: boolean } {
  if (shown.includes(badgeId)) return { shown: shown.filter((id) => id !== badgeId), refused: false };
  if (shown.length >= MAX_SHOWN_BADGES) return { shown: [...shown], refused: true };
  return { shown: [...shown, badgeId], refused: false };
}

/** Admin page grouping. A badge sits in one owner-named category; names differing only in capitals count as the same one. */
export const DEFAULT_BADGE_CATEGORY = "Other";
export const MAX_CATEGORY_LENGTH = 40;

/** Reuses the existing spelling of a category so "chat" does not start a second "Chat" group. */
export function resolveBadgeCategory(typed: string, existing: readonly string[]): string {
  const name = typed.trim().replace(/\s+/g, " ");
  return existing.find((category) => category.toLowerCase() === name.toLowerCase()) ?? name;
}

/** Categories in A to Z order with "Other" last; badges keep the order they arrived in. */
export function groupBadgesByCategory<T extends { category: string }>(badges: readonly T[]): { category: string; badges: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const badge of badges) groups.set(badge.category, [...(groups.get(badge.category) ?? []), badge]);
  return [...groups.entries()].map(([category, list]) => ({ category, badges: list })).sort((a, b) =>
    Number(a.category === DEFAULT_BADGE_CATEGORY) - Number(b.category === DEFAULT_BADGE_CATEGORY) || a.category.localeCompare(b.category, "en", { sensitivity: "base" }));
}

/**
 * "Still to earn" list: one badge per kind, the next in line. Count badges show the smallest number not yet reached
 * (never one below a badge already held); place badges show the place just above the member's own, or the lowest place
 * when they hold none. Hand-out badges have no line and all stay listed.
 */
export function badgesStillToEarn<T extends { id: string; rule: string | null; threshold: number | null; detail: string | null }>(badges: readonly T[], heldIds: ReadonlySet<string>): T[] {
  const next = new Set<string>();
  const lines = new Map<string, T[]>();
  for (const badge of badges) {
    if (badge.rule === null || badge.threshold === null) continue;
    const key = `${badge.rule}|${badge.detail ?? ""}`;
    lines.set(key, [...(lines.get(key) ?? []), badge]);
  }
  for (const line of lines.values()) {
    // Easiest first: small counts for count badges, 3rd before 2nd before 1st for places.
    const direction = isPlaceRule(line[0]?.rule ?? null) ? -1 : 1;
    const ordered = [...line].sort((a, b) => direction * ((a.threshold ?? 0) - (b.threshold ?? 0)));
    let best = -1;
    ordered.forEach((badge, i) => { if (heldIds.has(badge.id)) best = i; });
    const upcoming = ordered[best + 1];
    if (upcoming) next.add(upcoming.id);
  }
  return badges.filter((badge) => !heldIds.has(badge.id) && (badge.rule === null || badge.threshold === null || next.has(badge.id)));
}
