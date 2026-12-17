import { queryOptions, type QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type FormDraft = Record<string, Json>;
export const formDraftOptions = (userId: string, formKey: string) => queryOptions({
  queryKey: ["form-drafts", userId, formKey],
  staleTime: 0,
  gcTime: 0,
  queryFn: async (): Promise<FormDraft> => {
    const { data, error } = await supabase.from("member_form_drafts").select("field_key,value").eq("user_id", userId).eq("form_key", formKey);
    if (error) throw new Error("Your saved draft could not be loaded. Please retry before editing.");
    return Object.fromEntries(data.map(row => [row.field_key, row.value]));
  },
});

export function draftText(draft: FormDraft, key: string, fallback: string) {
  const value = draft[key];
  return typeof value === "string" ? value : fallback;
}

export async function writeFormDraft(userId: string, formKey: string, key: string, value: Json, client?: QueryClient) {
  if (value === null) throw new Error("A draft value is required.");
  if (/password|secret|passphrase|token|^pin|pin$|unlock.?code|emergency.?code/i.test(key)) throw new Error("Security details cannot be saved as drafts.");
  const { data, error } = await supabase.from("member_form_drafts").upsert({ user_id: userId, form_key: formKey, field_key: key, value, updated_at: new Date().toISOString() }).select("field_key").single();
  if (error || !data) throw new Error("Autosave failed. Your typing is still here. Check your connection and leave the field again to retry.");
  client?.setQueryData<FormDraft>(formDraftOptions(userId, formKey).queryKey, previous => ({ ...previous, [key]: value }));
}

export async function clearFormDraft(userId: string, formKey: string, key?: string) {
  let request = supabase.from("member_form_drafts").delete().eq("user_id", userId).eq("form_key", formKey);
  if (key) request = request.eq("field_key", key);
  const { error } = await request;
  if (error) throw new Error("Saved, but the editing draft could not be cleared. Please retry.");
}