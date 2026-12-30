import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { badgesStillToEarn, groupBadgesByCategory, resolveBadgeCategory, badgeRequirement, BADGE_RULES, isPlaceRule, MAX_SHOWN_BADGES, toggleShownBadge } from "@/lib/badges";
import { vaultSectionTools } from "@/lib/vault-tools";

const sql = readdirSync("drizzle/migrations").filter((file) => /^01(6[6-9]|7\d)_.*badge/.test(file)).sort()
  .map((file) => readFileSync(`drizzle/migrations/${file}`, "utf8")).join("\n");

describe("badges beside a name", () => {
  it("lets a member show up to 3 badges", () => {
    expect(MAX_SHOWN_BADGES).toBe(3);
    expect(toggleShownBadge(["a", "b"], "c")).toEqual({ shown: ["a", "b", "c"], refused: false });
  });
  it("refuses a fourth badge instead of swapping one out", () => {
    expect(toggleShownBadge(["a", "b", "c"], "d")).toEqual({ shown: ["a", "b", "c"], refused: true });
  });
  it("takes a chosen badge off when it is tapped again and keeps the order of the rest", () => {
    expect(toggleShownBadge(["a", "b", "c"], "b")).toEqual({ shown: ["a", "c"], refused: false });
  });
  it("enforces the limit and ownership in the database too", () => {
    expect(sql).toContain("IF cardinality(_ids) > 3 THEN RAISE EXCEPTION 'You can show up to 3 badges.'");
    expect(sql).toContain("You can only show badges you have earned.");
    expect(sql).toMatch(/CHECK \(shown_position BETWEEN 1 AND 3\)/);
  });
});

describe("earning badges", () => {
  it("words the owner's starting achievements", () => {
    expect(badgeRequirement("chat_messages", 1)).toBe("Send 1 message in group chat.");
    expect(badgeRequirement("chat_messages", 5000)).toBe("Send 5,000 messages in group chat.");
    expect(badgeRequirement("voice_minutes", 10)).toBe("Spend 10 minutes in voice chat.");
    expect(badgeRequirement("voice_minutes", 360)).toBe("Spend 6 hours in voice chat.");
    expect(badgeRequirement("waffle_dash_place", 2, "the-internet")).toContain("Hold 2nd place on The Internet leaderboard.");
    expect(badgeRequirement("waffle_dash_place", 1, "breakfast-table")).toContain("Hold 1st place on the Breakfast Table leaderboard.");
    expect(badgeRequirement("active_time_place", 3)).toBe("Hold 3rd place for the most active time on TRS.");
    expect(badgeRequirement(null, null)).toBe("Handed out by TRS admins.");
  });
  it("knows every milestone the database accepts", () => {
    for (const rule of BADGE_RULES) expect(sql).toContain(`'${rule}'`);
    expect(isPlaceRule("waffle_dash_place")).toBe(true);
    expect(isPlaceRule("chat_messages")).toBe(false);
  });
  it("keeps hidden badges private and hand-outs with admins", () => {
    expect(sql).toContain("USING (user_id = (SELECT auth.uid()) OR shown_position IS NOT NULL OR (SELECT public.has_role((SELECT auth.uid()), 'admin')))");
    expect(sql).toContain("IF _user = _me AND NOT public.is_site_owner() THEN RAISE EXCEPTION 'You cannot give a badge to yourself.'");
    expect(sql).toContain("REVOKE ALL ON FUNCTION public.place_badge_holders() FROM PUBLIC, anon, authenticated;");
    expect(sql).not.toMatch(/GRANT[^;]*ON public\.member_voice_time TO authenticated/);
  });
  it("counts voice time on the site's clock, never faster than real time", () => {
    expect(sql).toContain("WHEN now() - t.last_beat_at < interval '2 minutes' THEN floor(extract(epoch FROM now() - t.last_beat_at))::integer ELSE 0 END");
  });
  it("lists the badge tool for admins only", () => {
    expect(vaultSectionTools.admin).toContain("badges");
    expect(vaultSectionTools.mod).not.toContain("badges");
  });
});

describe("badge categories", () => {
  it("groups badges by category with Other last", () => {
    const groups = groupBadgesByCategory([{ id: "a", category: "Voice Chat" }, { id: "b", category: "Other" }, { id: "c", category: "Chat" }, { id: "d", category: "Voice Chat" }]);
    expect(groups.map((group) => group.category)).toEqual(["Chat", "Voice Chat", "Other"]);
    expect(groups[1]?.badges.map((badge) => badge.id)).toEqual(["a", "d"]);
  });

  it("adds a badge to an existing category instead of a near-duplicate", () => {
    expect(resolveBadgeCategory("  voice   chat ", ["Chat", "Voice Chat"])).toBe("Voice Chat");
    expect(resolveBadgeCategory("Seasonal", ["Chat"])).toBe("Seasonal");
  });
});

describe("still to earn", () => {
  const place = (id: string, threshold: number, detail = "the-internet") => ({ id, rule: "waffle_dash_place", threshold, detail });
  const chat = (id: string, threshold: number) => ({ id, rule: "chat_messages", threshold, detail: null });
  const gift = { id: "gift", rule: null, threshold: null, detail: null };
  const list = [place("first", 1), place("second", 2), place("third", 3), place("other-third", 3, "breakfast-table"), chat("c1", 1), chat("c100", 100), chat("c1000", 1000), gift];
  const ids = (held: string[]) => badgesStillToEarn(list, new Set(held)).map((badge) => badge.id);
  it("hides 3rd place from a member holding 2nd place and shows only 1st", () => {
    expect(ids(["second"])).toEqual(["first", "other-third", "c1", "gift"]);
  });
  it("shows only the next badge in line", () => {
    expect(ids([])).toEqual(["third", "other-third", "c1", "gift"]);
    expect(ids(["third", "c1"])).toEqual(["second", "other-third", "c100", "gift"]);
    expect(ids(["first", "c1", "c100", "c1000"])).toEqual(["other-third", "gift"]);
  });
});
