import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { AccessChoice, MemberFeature, MembershipTierId } from "./membership-tiers";

export type MemberAccessData = {
  tier: MembershipTierId;
  minimums: Partial<Record<MemberFeature, MembershipTierId>>;
  overrides: Partial<Record<MemberFeature, AccessChoice>>;
};

export const memberAccessOptions = queryOptions({
  queryKey: ["member-access"],
  staleTime: 30_000,
  refetchInterval: 60_000,
  refetchOnWindowFocus: "always",
  queryFn: async (): Promise<MemberAccessData> => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) throw new Error("Please sign in again.");
    const [tierResult, policyResult, overrideResult] = await Promise.all([
      supabase.from("member_tiers").select("tier").eq("user_id", auth.user.id).maybeSingle(),
      supabase.from("member_feature_policies").select("feature,minimum_tier"),
      supabase.from("member_feature_overrides").select("feature,access").eq("user_id", auth.user.id),
    ]);
    if (tierResult.error || policyResult.error || overrideResult.error) throw new Error("Membership access could not be checked.");
    return {
      tier: tierResult.data?.tier ?? "disciple",
      minimums: Object.fromEntries(policyResult.data.map((row) => [row.feature, row.minimum_tier])),
      overrides: Object.fromEntries(overrideResult.data.map((row) => [row.feature, row.access])),
    };
  },
});

export const adminMemberAccessOptions = queryOptions({
  queryKey: ["admin-member-access"],
  staleTime: 15_000,
  queryFn: async () => {
    const [tiers, policies, overrides, rooms, roomAccess, founding] = await Promise.all([
      supabase.from("member_tiers").select("user_id,tier,grant_kind,updated_at"),
      supabase.from("member_feature_policies").select("feature,minimum_tier").order("feature"),
      supabase.from("member_feature_overrides").select("user_id,feature,access"),
      supabase.from("chat_rooms").select("id,name,parent_id,minimum_tier").order("position").order("created_at"),
      supabase.from("chat_room_access").select("room_id,user_id,access"),
      supabase.from("founding_settings").select("launch_date,required_ms").eq("singleton", true).single(),
    ]);
    const error = tiers.error ?? policies.error ?? overrides.error ?? rooms.error ?? roomAccess.error ?? founding.error;
    if (error || !founding.data) throw new Error("Member access settings could not be loaded.");
    return {
      tiers: tiers.data ?? [], policies: policies.data ?? [],
      overrides: (overrides.data ?? []).map((row) => ({ ...row, access: row.access as AccessChoice })),
      rooms: rooms.data ?? [],
      roomAccess: (roomAccess.data ?? []).map((row) => ({ ...row, access: row.access as AccessChoice })),
      founding: founding.data,
    };
  },
});

export function memberTextOptions(routePath: string) {
  return queryOptions({
    queryKey: ["member-text", routePath],
    staleTime: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from("member_text_overrides")
        .select("id,route_path,source_hash,source_text,replacement_text,updated_at")
        .eq("route_path", routePath).order("updated_at", { ascending: false });
      if (error) throw new Error("Page text could not be loaded.");
      return data;
    },
  });
}

export const allMemberTextOptions = queryOptions({
  queryKey: ["member-text", "all"],
  staleTime: 15_000,
  queryFn: async () => {
    const { data, error } = await supabase.from("member_text_overrides")
      .select("id,route_path,source_hash,source_text,replacement_text,updated_at")
      .order("updated_at", { ascending: false });
    if (error) throw new Error("Saved page text could not be loaded.");
    return data;
  },
});

export type SitePageMark = {
  id: string;
  routePath: string;
  selector: string;
  anchorText: string;
  note: string;
  offsetX: number;
  offsetY: number;
  pageX: number;
  pageY: number;
};

type SitePageMarkRow = {
  id: string;
  route_path: string;
  selector: string;
  anchor_text: string;
  note: string;
  offset_x: number;
  offset_y: number;
  page_x: number;
  page_y: number;
};

function pageMark(row: SitePageMarkRow): SitePageMark {
  return {
    id: row.id, routePath: row.route_path, selector: row.selector, anchorText: row.anchor_text,
    note: row.note, offsetX: row.offset_x, offsetY: row.offset_y, pageX: row.page_x, pageY: row.page_y,
  };
}

const markColumns = "id,route_path,selector,anchor_text,note,offset_x,offset_y,page_x,page_y";

export function sitePageMarksOptions(routePath: string) {
  return queryOptions({
    queryKey: ["site-page-marks", routePath],
    staleTime: 30_000,
    queryFn: async (): Promise<SitePageMark[]> => {
      const { data, error } = await supabase.from("site_page_marks").select(markColumns)
        .eq("route_path", routePath).order("created_at", { ascending: true });
      if (error) throw new Error("Page marks could not be loaded.");
      return (data ?? []).map(pageMark);
    },
  });
}

export const allSitePageMarksOptions = queryOptions({
  queryKey: ["site-page-marks", "all"],
  staleTime: 15_000,
  queryFn: async (): Promise<SitePageMark[]> => {
    const { data, error } = await supabase.from("site_page_marks").select(markColumns)
      .order("updated_at", { ascending: false });
    if (error) throw new Error("Page marks could not be loaded.");
    return (data ?? []).map(pageMark);
  },
});
