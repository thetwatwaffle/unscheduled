import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseOwnedPacks, type OwnedPack } from "@/games/waffle-dash/outfits";

/** Outfit packs the caller may see: their own, or every member's for an admin (row-level security decides). */
export const outfitPacksOptions = queryOptions({
  queryKey: ["waffle-dash-outfit-packs"],
  queryFn: async (): Promise<OwnedPack[]> => {
    const { data, error } = await supabase.from("waffle_dash_outfit_packs").select("user_id,character_id").order("user_id").order("character_id");
    if (error) throw new Error("Could not load outfit packs.");
    return parseOwnedPacks(data);
  },
  staleTime: 30_000,
  retry: 1,
});

/** Admin only (checked in the database). Resolves to false whenever the change was not confirmed. Never throws. */
export async function setOutfitPack(userId: string, characterId: string, enabled: boolean): Promise<boolean> {
  try {
    const { error } = await supabase.rpc("set_waffle_dash_outfit_pack", { _user_id: userId, _character_id: characterId, _enabled: enabled });
    return !error;
  } catch {
    return false;
  }
}
