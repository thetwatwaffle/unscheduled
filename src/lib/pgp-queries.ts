import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const pgpPublicOptions = queryOptions({ queryKey: ["pgp-public-keys"], queryFn: async () => {
  const rows: import("@/integrations/supabase/types").Database["public"]["Tables"]["pgp_public_keys"]["Row"][] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("pgp_public_keys").select("*").order("user_id").range(offset, offset + 499);
    if (error) throw new Error("PGP public keys could not be loaded.");
    rows.push(...data); if (data.length < 500) return rows;
  }
} });
export const pgpBackupOptions = (userId: string) => queryOptions({ queryKey: ["pgp-backup", userId], queryFn: async () => {
  const { data, error } = await supabase.from("pgp_key_backups").select("*").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Your encrypted key backup could not be loaded.");
  return data;
} });
export const pgpMessagesOptions = (userId: string) => queryOptions({ queryKey: ["pgp-messages", userId], refetchInterval: 5000, queryFn: async () => {
  const rows: import("@/integrations/supabase/types").Database["public"]["Tables"]["pgp_messages"]["Row"][] = [];
  for (let offset = 0; ; offset += 500) {
    const { data, error } = await supabase.from("pgp_messages").select("*").or(`sender_id.eq.${userId},recipient_id.eq.${userId}`).order("created_at").order("id").range(offset, offset + 499);
    if (error) throw new Error("Encrypted messages could not be loaded.");
    rows.push(...data); if (data.length < 500) return rows;
  }
} });
export function downloadPgpFile(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/pgp-keys" }));
  const link = document.createElement("a"); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}