import type { Database } from "@/integrations/supabase/types";

type ProfileRow = Database["public"]["Tables"]["member_profiles"]["Row"];
export type NameCard = { user_id: string; display_name: string; avatar_path: string | null };

/**
 * A member whose tier does not include the member directory can read only their own profile.
 * The site still sends them other members' usernames and profile pictures, so chat, reviews and
 * messages can label people; everything else about those members stays empty.
 */
export function withNameCards(profiles: ProfileRow[], cards: NameCard[]): ProfileRow[] {
  const known = new Set(profiles.map((profile) => profile.user_id));
  const extra = cards.filter((card) => !known.has(card.user_id)).map((card): ProfileRow => ({
    user_id: card.user_id, display_name: card.display_name, avatar_path: card.avatar_path,
    banner_path: null, bio: "", favorite_product_id: null, favorite_vendor_id: null,
    discord_name: null, discord_user_id: null, discord_verified_at: null, discord_verified_by: null,
  }));
  if (extra.length === 0) return profiles;
  return [...profiles, ...extra].sort((a, b) => a.display_name.localeCompare(b.display_name));
}
