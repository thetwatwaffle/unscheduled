import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";

/** The weekly "What's new" pop-up. Entries live in whats_new_posts and are put up for the owner, never from the website. */
const itemsSchema = z.array(z.object({ title: z.string().min(1), text: z.string().default("") })).min(1);
export type WhatsNewItem = z.infer<typeof itemsSchema>[number];
export type WhatsNewPost = { id: string; title: string; intro: string; items: WhatsNewItem[]; badgeIds: string[] };

/** Turns a stored entry into one the pop-up can draw; an entry with a broken list is skipped rather than shown half-empty. */
export function readWhatsNewPost(row: { id: string; title: string; intro: string; items: unknown; badge_ids: string[] } | null): WhatsNewPost | null {
  if (!row) return null;
  const items = itemsSchema.safeParse(row.items);
  return items.success ? { id: row.id, title: row.title, intro: row.intro, items: items.data, badgeIds: row.badge_ids } : null;
}

/** A member sees each update once: only the newest one, and only until they close it. */
export function whatsNewToShow(latest: WhatsNewPost | null, seenPostId: string | null): WhatsNewPost | null {
  return latest && latest.id !== seenPostId ? latest : null;
}

/** The newest update that has started, with whether this member already closed it. */
export const whatsNewOptions = (userId: string) => queryOptions({
  queryKey: ["whats-new", userId],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<WhatsNewPost | null> => {
    const [post, seen] = await Promise.all([
      supabase.from("whats_new_posts").select("id,title,intro,items,badge_ids").order("show_from", { ascending: false }).order("id").limit(1).maybeSingle(),
      supabase.from("whats_new_seen").select("post_id").eq("user_id", userId).maybeSingle(),
    ]);
    // A failed check shows nothing now; it is asked again on the next visit.
    if (post.error || seen.error) throw new Error("Updates could not be checked.");
    return whatsNewToShow(readWhatsNewPost(post.data), seen.data?.post_id ?? null);
  },
});
