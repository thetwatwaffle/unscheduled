import { z } from "zod";
import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const FEEDBACK_INTERVAL_DAYS = 7;
export const feedbackSchema = z.string().trim().min(1, "Enter a response, even None, N/A, or No Comment.").max(4000);
export function feedbackDue(lastSubmitted: string | null, now: number, joinedAt: string | null = null) {
  const baseline = lastSubmitted ?? joinedAt;
  return baseline !== null && now >= Date.parse(baseline) + FEEDBACK_INTERVAL_DAYS * 86400000;
}
export const benefitsOptions = queryOptions({
  queryKey: ["membership-benefits"], staleTime: 0,
  queryFn: async () => {
    const { data, error } = await supabase.from("membership_benefits").select("tier,benefits");
    if (error) throw new Error("Membership benefits could not be loaded.");
    return data;
  },
});
export function feedbackStatusOptions(userId: string) {
  return queryOptions({
    queryKey: ["feedback-status", userId], refetchInterval: 60_000, staleTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("member_feedback_status");
      const status = data?.[0];
      if (error || !status) throw new Error("Weekly feedback could not be checked.");
      return status;
    },
  });
}
export const adminFeedbackOptions = queryOptions({
  queryKey: ["admin-feedback"], refetchInterval: 60_000,
  queryFn: async () => {
    const { data, error } = await supabase.from("member_feedback").select("id,user_id,body,submitted_at,reviewed_at,profiles!member_feedback_user_id_fkey(display_name)").order("submitted_at", { ascending: false });
    if (error) throw new Error("Member feedback could not be loaded.");
    return data;
  },
});