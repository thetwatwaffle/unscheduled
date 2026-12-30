import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type Badge = { id: string; name: string; description: string; audience: string; category: string; rule: string | null; threshold: number | null; detail: string | null; image_path: string | null };
export type ShownBadge = Pick<Badge, "id" | "name" | "description" | "image_path">;
export type HeldBadge = { user_id: string; badge_id: string; earned_at: string; awarded_by: string | null; shown_position: number | null };

const BADGE_COLUMNS = "id,name,description,audience,category,rule,threshold,detail,image_path";

/** Every badge that exists, the same list for every member. */
export const badgesOptions = queryOptions({
  queryKey: ["badges", "list"],
  staleTime: 60_000,
  queryFn: async (): Promise<Badge[]> => {
    const { data, error } = await supabase.from("badges").select(BADGE_COLUMNS).order("audience").order("created_at").order("id").limit(1000);
    if (error) throw new Error("Badges could not be loaded.");
    return data;
  },
});

/** The badges each member chose to show beside their name, in their order. One shared list for the whole site. */
export const shownBadgesOptions = queryOptions({
  queryKey: ["badges", "shown"],
  staleTime: 60_000,
  refetchInterval: 120_000,
  queryFn: async (): Promise<Record<string, ShownBadge[]>> => {
    const rows: { user_id: string; badge_id: string; shown_position: number | null; badges: ShownBadge | null }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("member_badges").select("user_id,badge_id,shown_position,badges(id,name,description,image_path)")
        .not("shown_position", "is", null).order("user_id").order("shown_position").range(offset, offset + 999);
      if (error) throw new Error("Badges could not be loaded.");
      rows.push(...data);
      if (data.length < 1000) break;
    }
    const byMember: Record<string, ShownBadge[]> = {};
    for (const row of rows) if (row.badges) (byMember[row.user_id] ??= []).push(row.badges);
    return byMember;
  },
});

/** One member's earned badges. */
export const memberBadgesOptions = (userId: string) => queryOptions({
  queryKey: ["badges", "held", userId],
  queryFn: async (): Promise<HeldBadge[]> => {
    const { data, error } = await supabase.from("member_badges").select("user_id,badge_id,earned_at,awarded_by,shown_position").eq("user_id", userId).order("earned_at").order("badge_id");
    if (error) throw new Error("Badges could not be loaded.");
    return data;
  },
});

/** Who holds what, for the admin page. */
export const allHeldBadgesOptions = queryOptions({
  queryKey: ["badges", "held-all"],
  queryFn: async (): Promise<HeldBadge[]> => {
    const rows: HeldBadge[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("member_badges").select("user_id,badge_id,earned_at,awarded_by,shown_position").order("user_id").order("badge_id").range(offset, offset + 999);
      if (error) throw new Error("Badges could not be loaded.");
      rows.push(...data);
      if (data.length < 1000) break;
    }
    return rows;
  },
});

/** How far the signed-in member is toward each kind of milestone. */
export const myBadgeProgressOptions = queryOptions({
  queryKey: ["badges", "progress"],
  queryFn: async (): Promise<Record<string, number>> => {
    const { data, error } = await supabase.rpc("my_badge_progress");
    if (error) throw new Error("Badge progress could not be loaded.");
    return Object.fromEntries(data.map((row) => [row.rule, row.reached]));
  },
});
