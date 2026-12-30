import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeCheck } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Linked = { discord_name: string | null };

export function DiscordBadge({ profile }: { profile: Linked }) {
  if (!profile.discord_name) return null;
  return <p className="mt-3 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
    <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-hidden />
    <span className="min-w-0 break-words">Discord: <span className="text-foreground">{profile.discord_name}</span> · Verified by staff</span>
  </p>;
}

/** Staff only: the Discord account number is private, so it is fetched on its own and the database refuses anyone else. */
export function DiscordLinkForm({ userId, profile }: { userId: string; profile: Linked }) {
  const linked = useQuery({ queryKey: ["member-discord-id", userId], staleTime: 0, gcTime: 0, queryFn: async () => {
    const { data, error } = await supabase.rpc("member_discord_id", { _target: userId });
    if (error) throw new Error("The Discord link could not be loaded.");
    return data ?? "";
  } });
  if (linked.isPending) return null;
  if (linked.isError) return <p role="alert" className="mt-8 max-w-3xl border-t border-border pt-6 text-sm text-destructive">The Discord link could not be loaded.</p>;
  return <DiscordLinkFields key={linked.data} userId={userId} profile={profile} linkedId={linked.data} />;
}

function DiscordLinkFields({ userId, profile, linkedId }: { userId: string; profile: Linked; linkedId: string }) {
  const qc = useQueryClient();
  const [id, setId] = useState(linkedId);
  const [name, setName] = useState(profile.discord_name ?? "");
  const save = useMutation({
    mutationFn: async (clear: boolean) => {
      const { error } = await supabase.rpc("set_member_discord_link", { _target: userId, _discord_user_id: clear ? "" : id.trim(), _discord_name: clear ? "" : name.trim() });
      if (error) throw new Error(error.message.includes("unique") || error.message.includes("duplicate") ? "That Discord account is already linked to another member." : "Discord link could not be saved.");
    },
    onSuccess: (_d, clear) => { if (clear) { setId(""); setName(""); } toast.success(clear ? "Discord link removed." : "Discord account linked and verified."); void qc.invalidateQueries({ queryKey: ["member-profiles"] }); void qc.invalidateQueries({ queryKey: ["member-discord-id", userId] }); },
    onError: (e) => toast.error(e.message),
  });
  const valid = /^[0-9]{15,21}$/.test(id.trim()) && name.trim().length >= 2 && name.trim().length <= 32;
  return <section className="mt-8 max-w-3xl border-t border-border pt-6">
    <h2 className="font-display text-xl">Staff: link Discord</h2>
    <p className="mt-2 text-sm text-muted-foreground">Only link after confirming this member owns the Discord account, for example by a message from them in the server.</p>
    <form className="mt-4 grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (valid) save.mutate(false); }}>
      <div><label htmlFor="discordId" className="text-sm">Discord user ID</label><Input id="discordId" aria-required inputMode="numeric" value={id} onChange={(e) => setId(e.target.value)} className="mt-2" autoComplete="off" /></div>
      <div><label htmlFor="discordName" className="text-sm">Discord username</label><Input id="discordName" value={name} maxLength={32} onChange={(e) => setName(e.target.value)} className="mt-2" autoComplete="off" /></div>
      <div className="flex flex-wrap gap-3 sm:col-span-2">
        <Button type="submit" disabled={!valid || save.isPending}>Link &amp; verify</Button>
        {linkedId && <Button type="button" variant="outline" disabled={save.isPending} onClick={() => save.mutate(true)}>Remove link</Button>}
      </div>
    </form>
  </section>;
}
