import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

/** Pre-launch tool: the one allowed account views, and acts in, the site as another member. */
export const VIEW_AS_MAX_HOURS = 2;
export const VIEW_AS_BANNER_HEIGHT = "2.25rem";

export const startViewAsSchema = z.object({ targetUserId: z.string().uuid() });
export const setViewAsEnabledSchema = z.object({ enabled: z.boolean() });

const statusSchema = z.object({ enabled: z.boolean(), canUse: z.boolean(), isOwner: z.boolean() });
const currentSchema = z.object({ active: z.boolean(), username: z.string().optional(), expiresAt: z.string().optional() });
export type ViewAsStatus = z.infer<typeof statusSchema>;
export type ViewAsCurrent = z.infer<typeof currentSchema>;

export const viewAsStatusOptions = queryOptions({
  queryKey: ["view-as-status"],
  staleTime: 10_000,
  queryFn: async (): Promise<ViewAsStatus> => {
    const { data, error } = await supabase.rpc("prelaunch_view_as_status");
    if (error) throw new Error("View as member could not be checked.");
    return statusSchema.parse(data);
  },
});

export const viewAsCurrentOptions = queryOptions({
  queryKey: ["view-as-current"],
  staleTime: 0,
  refetchInterval: 15_000,
  queryFn: async (): Promise<ViewAsCurrent> => {
    const { data, error } = await supabase.rpc("view_as_current");
    if (error) throw new Error("View as member could not be checked.");
    return currentSchema.parse(data);
  },
});

/** Admin accounts are never viewable, so one admin can't become another or reach owner powers. */
export function canViewAsTarget(level: string, isSelf: boolean) {
  return !isSelf && level !== "admin";
}

export const VIEW_AS_UNAVAILABLE = "That account can't be viewed right now.";
