import { useMemo, useState } from "react";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { memberAccountsOptions } from "@/lib/account-queries";
import { outfitPacksOptions, setOutfitPack } from "@/lib/waffle-dash-outfits";
import { OUTFIT_PACK_PRICE_LABEL, OUTFIT_SLOTS, PACK_CHARACTERS, ownsPack } from "@/games/waffle-dash/outfits";

export function OutfitPackManager() {
  const { data: members } = useSuspenseQuery(memberAccountsOptions);
  const { data: packs } = useSuspenseQuery(outfitPacksOptions);
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [memberId, setMemberId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const shown = useMemo(() => {
    const term = search.trim().toLowerCase();
    return members.filter((m) => !term || m.username.toLowerCase().includes(term) || m.display_name.toLowerCase().includes(term));
  }, [members, search]);
  const member = members.find((m) => m.id === memberId);
  const count = (id: string) => packs.filter((p) => p.userId === id).length;

  async function toggle(userId: string, characterId: string, enabled: boolean) {
    setBusy(characterId); setError("");
    const ok = await setOutfitPack(userId, characterId, enabled);
    if (!ok) setError("That pack could not be changed. Please try again.");
    await client.invalidateQueries({ queryKey: outfitPacksOptions.queryKey });
    setBusy(null);
  }

  return <section aria-labelledby="outfit-packs-heading">
    <Button asChild variant="outline" className="mb-3">
      <a href="https://dashboard.stripe.com" target="_blank" rel="noopener noreferrer">Open Stripe dashboard ↗</a>
    </Button>
    <h1 id="outfit-packs-heading" className="mt-3 font-display text-4xl font-semibold">Outfit packs</h1>
    <p className="mt-4 max-w-2xl text-sm leading-6 text-muted-foreground">Each Waffle Dash character has one pack at {OUTFIT_PACK_PRICE_LABEL} with {OUTFIT_SLOTS.length} outfits: {OUTFIT_SLOTS.map((o) => o.name).join(", ")}. Once a member has paid you directly, find them here and switch their pack on. This page does not take or verify payments.</p>

    <label className="mt-8 block text-xs uppercase tracking-widest text-muted-foreground" htmlFor="outfit-pack-search">Find a member</label>
    <Input id="outfit-pack-search" className="mt-2 max-w-sm" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Username" />
    <ul className="mt-5 max-h-72 divide-y divide-border overflow-y-auto border-y border-border">
      {shown.map((m) => <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
        <div className="min-w-0"><p className="truncate text-sm font-medium">{m.display_name}</p><p className="truncate font-mono text-xs text-muted-foreground">{m.username} · {count(m.id)} {count(m.id) === 1 ? "pack" : "packs"}</p></div>
        <Button size="sm" variant={m.id === memberId ? "default" : "outline"} aria-pressed={m.id === memberId} onClick={() => { setMemberId(m.id); setError(""); }}>{m.id === memberId ? "Selected" : "Select"}</Button>
      </li>)}
      {shown.length === 0 && <li className="py-4 text-sm text-muted-foreground">No members match.</li>}
    </ul>

    {member && <section className="mt-10" aria-labelledby="outfit-pack-member-heading">
      <h2 id="outfit-pack-member-heading" className="font-mono text-xs uppercase tracking-widest text-primary">Packs for {member.display_name}</h2>
      {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
      <ul className="mt-3 divide-y divide-border border-y border-border">
        {PACK_CHARACTERS.map((c) => {
          const owned = ownsPack(packs, member.id, c.id);
          return <li key={c.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3">
            <div className="min-w-0"><p className="truncate text-sm font-medium">{c.name}</p><p className="font-mono text-xs text-muted-foreground">{owned ? "Pack switched on" : "No pack"}</p></div>
            <Button size="sm" variant={owned ? "outline" : "default"} disabled={busy !== null} aria-label={`${owned ? "Switch off" : "Switch on"} ${c.name} pack for ${member.display_name}`} onClick={() => { void toggle(member.id, c.id, !owned); }}>{busy === c.id ? "Saving…" : owned ? "Switch off" : "Switch on"}</Button>
          </li>;
        })}
      </ul>
    </section>}
  </section>;
}
